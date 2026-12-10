"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const { createController } = require("../lib/controller");
const { createHaulDestinations } = require("../lib/haulDestinations");
const { installHUD } = require("../lib/hud");

// Exercise the real destination discovery and snapshot/RPC code. Inventory,
// equipment and roster providers are stand-ins; this is not a live bot benchmark.
function fixture(job = "mining") {
  const calls = [], session = { characterID: 42, shipID: 10, corporationID: 99 };
  const ship = { itemID: 10, kind: "ship" }, scene = { getShipEntityForSession: () => ship };
  const stations = new Map([600, 601, 602, 603].map(stationID => [stationID,
    { stationID, stationName: "Station " + stationID, solarSystemID: 300 }]));
  const inventory = Array.from({ length: 1000 }, (_, i) => ({ itemID: i + 100, typeID: 34, singleton: 0 }));
  const providers = {
    "worldData.js": { ensureLoaded: () => ({ stationsById: stations, solarSystemsById: new Map() }) },
    "itemStore.js": { listContainerItems() { calls.push("inventory"); return inventory.map(row => ({ ...row })); } },
    "corporationRuntimeState.js": { getCorporationOffices: () => [] },
    "invBrokerService.js": class {}, "itemTypeRegistry.js": { resolveItemByTypeID: () => ({ name: "Material" }) },
    "cargoContainerRuntime.js": {}, "structureState.js": {},
  };
  const destinations = createHaulDestinations("unused", file => providers[require("node:path").basename(file)]);
  let boss = false;
  const view = (name, value) => () => { calls.push(name); return value; };
  const controller = createController(() => ({ modules: () => [] }), () => ({ getSceneForSession: () => scene }),
    error => { throw Error(error); }, { get: () => ({ job, stationID: 600, fuelStationID: 601,
      transportStationID: 602, pveHomeStationID: 603 }), save() {} }, null, destinations, null, null, {
      industrial: { snapshot: view("industrial", { modules: [] }), stop() {} },
      boosters: { snapshot: view("boosters", []) }, transport: { view: view("transport", { eligible: true }) },
      pve: { view: view("pve", { status: "PVE stopped." }) }, pveAmmo: { view: view("ammo", { ready: false }) },
      fleetGroups: { view: view("fleet", { roster: [] }) },
      getFleet: () => boss ? { fleetID: 77 } : null, isFleetBoss: () => boss,
    });
  class Service {}
  installHUD(Service, controller, () => [{ name: "Veldspar" }]);
  const rpc = (...args) => JSON.parse(new Service().Handle_AutoMiningGetState(args, session));
  return { calls, controller, session, rpc, setBoss(value) { boss = value; } };
}

test("unchanged mining polls avoid hidden inventories, rosters and equipment without losing live status", () => {
  const f = fixture(), initial = f.rpc(false);
  assert.equal(f.calls.filter(c => c === "inventory").length, 3);
  f.calls.length = 0;
  for (let i = 0; i < 20; i++) {
    const response = f.rpc(false, "mining", initial.revision);
    assert.equal(response.success, true);
    assert.deepEqual(response.settings, initial.settings);
    assert.equal(response.revision, initial.revision);
    assert.equal(response.status, initial.status);
    for (const field of ["destination", "storage", "fuelStorage", "transportStorage", "industrial", "pve", "pveAmmo", "transport", "fleet"])
      assert.equal(Object.hasOwn(response, field), false, field);
  }
  assert.deepEqual(f.calls, []);
  f.setBoss(true);
  assert.equal(f.rpc(false, "mining", initial.revision).canStopFleet, true);
});

test("each visible panel receives fresh details without discovering saved storage again", () => {
  const f = fixture("pve"), initial = f.rpc(false);
  for (const [panel, fields, calls] of [
    ["boosters", ["industrial"], ["industrial", "boosters"]],
    ["transport", ["transport"], ["transport"]], ["pve", ["pve", "pveAmmo"], ["ammo", "pve"]],
    ["fleet", ["fleet"], ["fleet"]],
  ]) {
    f.calls.length = 0;
    const response = f.rpc(false, panel, initial.revision);
    for (const field of fields) assert(response[field], field);
    assert.deepEqual(f.calls.sort(), calls.sort());
  }
});

test("initial, reload, changed revision and legacy requests keep the complete snapshot", () => {
  const f = fixture(), revision = f.rpc(false).revision;
  for (const args of [[false], [false, "mining", null], [false, "mining", "stale"],
    [true, "mining", revision], [false, "unknown", revision]]) {
    f.calls.length = 0;
    const response = f.rpc(...args);
    for (const field of ["storage", "fuelStorage", "transportStorage", "pveHomeDestination", "industrial", "pve", "transport", "fleet"])
      assert(response[field], field);
    assert.equal(f.calls.filter(c => c === "inventory").length, 3);
    if (args[0]) assert.equal(response.catalog[0].name, "Veldspar");
  }
  // Match the native wire's supported string representations as well.
  assert.equal(Object.hasOwn(f.rpc(false, Buffer.from("mining"), { type: "wstring", value: revision }), "fleet"), false);
  assert.throws(() => f.controller.snapshot({}, { panel: "mining", revision }), /character session/);
});

test("PVE readiness reuses only its own view and invalidates on settings changes", () => {
  for (const job of ["mining", "pve"]) {
    const f = fixture(job), initial = f.controller.workerSnapshot(f.session);
    assert(initial.storage);
    f.calls.length = 0;
    for (let i = 0; i < 20; i++) {
      const current = f.controller.workerSnapshot(f.session);
      assert.equal(current.partial, true);
      assert.equal(current.revision, initial.revision);
      assert.equal(Object.hasOwn(current, "transport"), false);
      assert.equal(Object.hasOwn(current, "pve"), job === "pve");
    }
    assert.deepEqual([...new Set(f.calls)].sort(), job === "pve" ? ["ammo", "pve"] : []);
    f.controller.applySettings(f.session, JSON.stringify({ revision: initial.revision,
      settings: { ...initial.settings, order: "largest" } }));
    const changed = f.controller.workerSnapshot(f.session);
    assert.notEqual(changed.revision, initial.revision);
    assert(changed.storage);
  }
});

test("compact heartbeat/statistics RPCs preserve actions and errors without hidden snapshots; legacy replies stay full", () => {
  const session = { characterID: 42 }, calls = [];
  let blocked = false;
  const ready = name => (...args) => {
    calls.push(name); assert.equal(args[0], session);
    if (blocked) throw Error("Current action refused");
    return true;
  };
  const controller = {
    snapshot() { calls.push("full"); return { legacy: true }; },
    workerSnapshot() { calls.push("worker"); return { pve: { job: { id: "current", nonce: "live" } } }; },
    transportReady: ready("transport"), fleetReady: ready("fleet"), pveReady: ready("pve"),
    pveHeartbeat: ready("heartbeat"), statistics: ready("statistics"),
  };
  class Service {}
  installHUD(Service, controller, () => []);
  const service = new Service();
  for (const [method, args, name] of [
    ["TransportReady", [], "transport"], ["FleetReady", [], "fleet"],
    ["PVEHeartbeat", ["current"], "heartbeat"], ["Statistics", ["pilot", "session"], "statistics"],
    ["PVEReady", [], "pve"],
  ]) {
    calls.length = 0;
    const reply = JSON.parse(service["Handle_AutoMining" + method]([...args, true], session));
    assert.equal(reply.success, true);
    assert.equal(reply.legacy, undefined);
    assert.deepEqual(calls, method === "PVEReady" ? [name, "worker"] : [name]);
    if (method === "PVEReady") assert.equal(reply.pve.job.nonce, "live");
    calls.length = 0;
    assert.equal(JSON.parse(service["Handle_AutoMining" + method](args, session)).legacy, true);
    assert.deepEqual(calls, [name, "full"]);
    blocked = true; calls.length = 0;
    const refused = JSON.parse(service["Handle_AutoMining" + method]([...args, true], session));
    assert.equal(refused.success, false); assert.match(refused.message, /refused/);
    assert.deepEqual(calls, [name]); blocked = false;
  }
});
