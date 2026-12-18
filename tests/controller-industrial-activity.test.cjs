"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { createController } = require("../lib/controller");
function fixture({ modules = [] } = {}) {
  let state, time = 0, visible = true, serial = 0;
  const calls = [], errors = [];
  const session = { characterID: 42, shipid: 100, sendNotification() {} };
  const ship = { kind: "ship", itemID: 100, position: { x: 0, y: 0, z: 0 }, velocity: { x: 0, y: 0, z: 0 }, mode: "STOP",
    activeModuleEffects: new Map(), lockedTargets: new Map(), pendingTargetLocks: new Map() };
  const scene = { systemID: 300, sessions: new Map([[42, session]]), getShipEntityForSession: () => visible ? ship : null,
    getCurrentSimTimeMs: () => 100000 + time, removeTarget() {}, cancelAddTarget() {}, stop: () => true };
  let blocked = false;
  const industrial = { snapshot(session, s, scene, entity, now) { state = s; calls.push(["snapshot", entity, now]); return { modules: [...modules], fuel: {}, status: blocked ? "Waiting for industrial core cycle before departure." : "", travelBlocked: blocked }; },
    tick(session, s, scene, ship, now) { calls.push(["tick", now]); }, resume(s, ship) { calls.push(["resume", ship]); }, stop() {},
    requestDeparture() { return !blocked; } };
  const activity = { emit(session, s, event) { calls.push(["event", event]); }, observe() {} };
  const ore = { tick(session, s) { if (s.oreMode === "jettison") { s.jettisonEvent = { id: `jet:${++serial}`, quantity: 100 }; s.stackEvent = { id: `stack:${serial}`, merged: 2 }; } },
    jettison(session, s) { s.jettisonEvent = { id: `manual:${++serial}`, quantity: 100 }; return {}; }, view: () => ({}) };
  const destinations = { storage: () => ({ key: "personal" }), cargo: () => [], totals: () => ({ 1: 10 }), fuelQuantity: () => 200,
    station: () => ({ stationID: 600 }) };
  const api = { modules: () => [], candidates: () => [], surveyGrid: () => "belt", surveyResource: () => 11, oreHold: () => ({ flagID: 134, full: false }), miningSite: () => true };
  const controller = createController(() => api, () => ({ getSceneForSession: () => visible ? scene : null }), e => errors.push(e), null, null,
    destinations, null, null, { industrial, activity, oreHandling: ore });
  controller.snapshot(session); state.hudReady = true;
  controller.command(session, { action: "on" });
  return { controller, session, ship, scene, api, calls, errors, get s() { return state; }, block: value => { blocked = value; },
    visible: value => { visible = value; }, tick(at) { time = at; controller.tick(scene, at); assert.deepEqual(errors, []); },
    events: () => calls.filter(c => c[0] === "event").map(c => c[1]) };
}
test("booster without lasers waits for core release, then unloads only its dedicated full hold", () => {
  for (const flagID of [134, 182]) {
    const f = fixture();
    Object.assign(f.s, { job:"boosting", coreEnabled:true, boostUnload:true, haulThreshold:87, oreMode:"leave",
      haulEnabled:false, stationID:600, storageKey:"personal", haulClientReady:true, mineDrones:false });
    const trips = [];
    f.session.sendNotification = (name, channel, data) => { if (name === "OnAutoMiningHaul") trips.push(JSON.parse(data[0])); };
    let full = false;
    f.api.oreHold = (scene, ship, ores, now, threshold, withoutLasers) => {
      assert.equal(threshold, 87); assert.equal(withoutLasers, true);
      return { flagID, full, used:100 };
    };
    f.tick(1000); assert.equal(f.s.haul, null);
    full=true; f.block(true); f.tick(7000);
    assert.match(f.s.status, /core cycle/); assert.equal(trips.length, 0);
    f.block(false); f.tick(9000);
    assert.equal(trips.length, 1, f.s.status);
    assert.equal(trips[0].purpose, "ore"); assert.equal(trips[0].flagID,flagID);
    assert.equal(trips[0].station.stationID,600);
    assert.equal(f.s.haul.phase,"outbound"); assert.equal(f.s.job, "boosting");
  }
});
test("a transfer during the last core cycle cancels the booster trip and releases industrial automation", () => {
  const f=fixture();
  Object.assign(f.s,{job:"boosting",boostUnload:true,coreEnabled:true,stationID:600,haulClientReady:true});
  let full=true;
  f.api.oreHold=()=>({flagID:182,full});
  f.block(true); f.tick(1000);
  const prior=f.calls.filter(c=>c[0]==="resume").length;
  assert.equal(f.s.boostUnloadWaiting,true);
  full=false; f.block(false); f.tick(2500);
  assert.equal(f.s.haul,null); assert.equal(f.s.boostUnloadWaiting,false);
  assert.equal(f.calls.filter(c=>c[0]==="resume").length,prior+1);
});
test("inherited Mining unload choice cannot send a booster home", () => {
  const f = fixture();
  Object.assign(f.s, { job:"boosting", oreMode:"unload", haulEnabled:true, stationID:600, haulClientReady:true });
  f.api.oreHold = () => ({flagID:182, full:true});
  f.tick(1000); assert.equal(f.s.haul,null); assert.equal(f.s.enabled,true);
});
test("same-scene warp arrival resumes industrial latch using simulation time", () => {
  const f = fixture(); f.s.job = "boosting"; f.s.coreEnabled = true; f.ship.mode = "WARP"; f.tick(1000);
  const before = f.calls.filter(c => c[0] === "resume").length;
  f.ship.mode = "STOP"; f.tick(2000);
  assert.equal(f.calls.filter(c => c[0] === "resume").length, before + 1);
  assert.equal(f.events().at(-1).key, "resumed");
  assert(f.calls.some(c => c[0] === "tick" && c[1] === 102000));
});
test("a ship ID is not a player session and a stale pilot cannot act on another ship", () => {
  for (const kind of ["pseudo", "noSocket", "offline", "closed", "disconnected", "npc", "pilot", "character", "ship", "alias", "otherShip", "replacement"]) {
    const f = fixture();
    Object.assign(f.session, { socket: {}, _space: { shipID: 100 } });
    Object.assign(f.ship, { session: f.session, characterID: 42, pilotCharacterID: 42 });
    f.s.oreMode = "jettison";
    if (kind === "pseudo") { delete f.session.socket; delete f.session.sendNotification; delete f.session.shipid; }
    if (kind === "noSocket") delete f.session.socket;
    if (kind === "alias") f.session.charid = 43;
    if (kind === "otherShip") f.session.shipid = 101;
    if (kind === "offline") f.session._abyssalOfflineSession = true;
    if (kind === "closed") f.session.socket.destroyed = true;
    if (kind === "disconnected") f.session._characterControlDisconnected = true;
    if (kind === "npc") f.ship.nativeNpc = true;
    if (kind === "pilot") f.ship.pilotCharacterID = 43;
    if (kind === "character") f.ship.characterID = 43;
    if (kind === "ship") f.session._space.shipID = 101;
    if (kind === "replacement") f.ship.session = { ...f.session };
    const count = f.calls.length;
    f.tick(1000);
    assert.equal(f.controller.clientReady(f.session, 1), false, kind);
    assert.match(f.controller.command(f.session, { action: "on" }), /character session/, kind);
    assert.throws(() => f.controller.jettison(f.session), /character session/, kind);
    assert.equal(f.calls.length, count, kind);
  }
});
test("Defense core waiting preserves danger and refreshes snapshot", () => {
  const f = fixture(); f.block(true); f.s.defenseEnabled = true; f.s.defenseShieldEnabled = true; f.s.defenseShieldThreshold = 30;
  f.ship.shieldCapacity = 100; f.ship.conditionState = { shieldCharge: 0.1 }; f.tick(1000);
  assert.equal(f.s.defenseStatus, "Defense retreat: low shield.");
  assert.equal(f.s.industrialSnapshot.travelBlocked, true); assert.equal(f.s.haul, null);
});
test("confirmed automatic and manual ore events use distinct operation ids", () => {
  const f = fixture(); f.s.oreMode = "jettison"; f.tick(1000); f.tick(2000); f.controller.jettison(f.session);
  const events = f.events();
  assert.deepEqual(events.map(e => e.key), ["jettisonComplete", "stackComplete", "jettisonComplete", "stackComplete", "jettisonComplete"]);
  assert.equal(new Set(events.map(e => e.id)).size, events.length);
});

test("manual jettison works in pickup and fleet-hangar modes without changing the saved mode",()=>{
 for(const mode of ["pickup","fleetHangar"]){
  const f=fixture();f.s.oreMode=mode;f.ship.mode="FOLLOW";
  f.controller.jettison(f.session);
  assert.equal(f.events().at(-1).key,"jettisonComplete");assert.equal(f.s.oreMode,mode);
 }
});

test("manual jettison still refuses actual travel, docking, cloak and Defense retreat",()=>{
 for(const changes of [{pendingWarp:true},{mode:"WARP"},{pendingDock:true},{dockingTargetID:600},{cloaked:true}]){
  const f=fixture();Object.assign(f.ship,changes);assert.throws(()=>f.controller.jettison(f.session),/travel or Defense/);
 }
 const f=fixture();f.s.defenseEnabled=true;f.s.defenseShieldEnabled=true;f.s.defenseShieldThreshold=30;
 f.ship.shieldCapacity=100;f.ship.conditionState={shieldCharge:0.1};
 assert.throws(()=>f.controller.jettison(f.session),/travel or Defense/);
});

test("manual pause accepts only this boosting ship's industrial modules and Start clears it",()=>{
 const f=fixture({modules:[{itemID:501,typeID:62590,kind:"core"}]});f.s.job="boosting";f.tick(1000);
 assert.equal(f.controller.manualModuleStop(f.session,501),true);
 assert.equal(f.s.manualModuleStops.get(501),100);assert.equal(f.s.enabled,true);
 assert.equal(f.controller.manualModuleStop(f.session,999),false);
 f.s.job="mining";assert.equal(f.controller.manualModuleStop(f.session,501),false);f.s.job="boosting";
 f.controller.command(f.session,{action:"on"});assert.equal(f.s.manualModuleStops.size,0);
});
test("verified unloading and restocking phases emit completion and returned position emits resumed", () => {
  const f = fixture(); const id = "trip-1";
  const op = { id, phase: "unloading", shipID: 100, station: { stationID: 600 }, storage: { key: "personal" }, storageKey: "personal",
    items: [{ typeID: 1, quantity: 10 }], before: {}, flagID: 134, origin: { systemID: 300, x: 0, y: 0, z: 0 }, changed: Date.now(), heartbeat: Date.now() };
  f.s.haul = op; f.s.storageKey = "personal"; f.session.stationID = 600;
  f.controller.haulAction(f.session, id, "unloaded"); assert.equal(f.events().at(-1).key, "oreComplete");
  op.phase = "resupplying"; op.fuel = { typeID: 16272, storageKey: "personal" }; op.fuelPlan = { requiredUnits: 100 };
  f.controller.haulAction(f.session, id, "resupplied"); assert.equal(f.events().at(-1).key, "fuelComplete");
  delete f.session.stationID; op.phase = "returning";
  assert.equal(f.controller.haulAction(f.session, id, "position").atOrigin, true);
  f.controller.haulAction(f.session, id, "complete"); assert.equal(f.events().at(-1).key, "resumed"); assert.equal(f.s.haul, null);
});
test("docked snapshot presents stable read-only ship identity without activation", () => {
  const f = fixture(); f.visible(false); f.session.stationID = 600;
  f.controller.snapshot(f.session); const first = f.calls.at(-1)[1];
  f.controller.snapshot(f.session); const second = f.calls.at(-1)[1];
  assert.equal(first.kind, "ship"); assert.equal(first.itemID, 100); assert.equal(first.pilotCharacterID, 42);
  assert.equal(first, second); assert.equal(f.calls.filter(c => c[0] === "tick").length, 0);
});
test("fleet stop requires boss and rechecks online character and current membership", () => {
  const fleet = { members: new Map([1, 2, 3, 4, 5].map(id => [id, {}])) }, other = {};
  const sessions = new Map([1, 2, 3, 4, 5].map(characterID => [characterID, { characterID, socket: { destroyed: characterID === 5 } }]));
  const preferences = { get: id => ({ enabled: id !== 3 }), save() {} };
  const controller = createController(() => ({ modules: () => [] }), () => ({ getSceneForSession: () => null }), () => {}, preferences,
    null, null, null, null, { getFleet: id => id === 4 ? other : fleet, getSession: id => sessions.get(id), isFleetBoss: (current, id) => current === fleet && id === 1 });
  assert.equal(controller.snapshot(sessions.get(1)).canStopFleet, true);
  assert.equal(controller.snapshot(sessions.get(2)).canStopFleet, false);
  assert.throws(() => controller.stopFleet(sessions.get(2)), /current fleet boss/);
  assert.deepEqual(controller.stopFleet(sessions.get(1)), { stopped: 2, recallOrdered: 0, recallFailed: 0 });
  assert.equal(controller.snapshot(sessions.get(1)).enabled, false);
  assert.equal(controller.snapshot(sessions.get(2)).enabled, false);
  assert.equal(controller.snapshot(sessions.get(4)).enabled, true);
  assert.equal(controller.snapshot(sessions.get(5)).enabled, true);
});
test("fuel trip is cancelled when target cycles change", () => {
  const f = fixture();
  f.s.fuelEnabled = true; f.s.fuelStationID = 600; f.s.stationID = 600;
  f.s.haul = { id: "fuel-1", purpose: "fuel", phase: "outbound", shipID: 100, flagID: 134,
    station: { stationID: 600 }, storage: { key: "personal" }, items: [] };
  const snapshot = f.controller.snapshot(f.session), settings = snapshot.settings;
  settings.fuelTargetCycles++;
  f.controller.applySettings(f.session, JSON.stringify({ settings, revision: snapshot.revision }));
  assert.equal(f.s.haul, null); assert.equal(f.s.enabled, false);
});



function fleetRecallFixture({ throws = false } = {}) {
  const order = [], fleet = { members: new Map([[1, {}], [2, {}], [3, {}]]) };
  const sessions = new Map([1, 2, 3].map(characterID => [characterID, { characterID, shipid: characterID * 100 }]));
  const entities = [
    { kind: "drone", itemID: 11, ownerID: 1, controllerID: 100, family: "mining" },
    { kind: "drone", itemID: 12, ownerID: 1, controllerID: 100, family: "fighter" },
    { kind: "drone", itemID: 13, ownerID: 2, controllerID: 100 },
    { kind: "drone", itemID: 14, ownerID: 1, controllerID: 999 },
    { kind: "ship", itemID: 15, ownerID: 1, controllerID: 100 },
    { kind: "drone", itemID: 21, ownerID: 2, controllerID: 200 },
    { kind: "drone", itemID: 31, ownerID: 3, controllerID: 300 },
  ];
  const scenes = new Map([1, 2, 3].map(id => [sessions.get(id), {
    droneEntityIDs: new Set(entities.map(e => e.itemID)), getEntityByID: id => entities.find(e => e.itemID === id),
    getShipEntityForSession: () => ({ kind: "ship", itemID: id * 100 }),
  }]));
  // Native ship identity is stable between enumeration and command.
  for (const [s, scene] of scenes) { const ship = scene.getShipEntityForSession(); scene.getShipEntityForSession = () => ship; }
  const droneRuntime = { isDroneEntity: entity => entity?.kind === "drone", commandReturnBay(session, ids) {
    order.push(["recall", session.characterID, ids]);
    if (throws && session.characterID === 2) throw Error("native recall failure");
    return { type: "dict", entries: session.characterID === 1 ? [[12, "denied"]] : [] };
  } };
  const prefs = { get: id => ({ enabled: id !== 3 }), save(id) { order.push(["stop", id]); } };
  const controller = createController(() => ({ modules: () => [] }), () => ({ getSceneForSession: s => scenes.get(s) }), () => {}, prefs,
    null, null, null, null, { getFleet: () => fleet, getSession: id => sessions.get(id), isFleetBoss: (f, id) => id === 1, droneRuntime });
  return { controller, sessions, order };
}
test("fleet Stop recalls owned controlled miners and fighters, including already-OFF pilots", () => {
  const f = fleetRecallFixture();
  assert.deepEqual(f.controller.stopFleet(f.sessions.get(1)), { stopped: 2, recallOrdered: 3, recallFailed: 1 });
  assert.deepEqual(f.order, [["stop", 1], ["stop", 2], ["recall", 1, [11, 12]], ["recall", 2, [21]], ["recall", 3, [31]]]);
});
test("recall failure cannot undo stops or prevent other fleet recalls", () => {
  const f = fleetRecallFixture({ throws: true });
  assert.deepEqual(f.controller.stopFleet(f.sessions.get(1)), { stopped: 2, recallOrdered: 2, recallFailed: 2 });
  assert.equal(f.controller.snapshot(f.sessions.get(1)).enabled, false);
  assert.equal(f.controller.snapshot(f.sessions.get(2)).enabled, false);
  assert.deepEqual(f.order.at(-1), ["recall", 3, [31]]);
});
test("unauthorized fleet pilot cannot issue Stop or any drone recalls", () => {
  const f = fleetRecallFixture();
  assert.throws(() => f.controller.stopFleet(f.sessions.get(2)), /current fleet boss/);
  assert.deepEqual(f.order, []);
});
test("departure refusal resumes only after safe native result, never while travel is pending", () => {
  const f = fixture(); f.block(true); f.controller.prepareDeparture(f.session);
  let resumes = f.calls.filter(c => c[0] === "resume").length;
  f.ship.pendingWarp = true; f.controller.departureRefused(f.session);
  assert.equal(f.calls.filter(c => c[0] === "resume").length, resumes);
  f.ship.pendingWarp = false; f.controller.departureRefused(f.session);
  assert.equal(f.calls.filter(c => c[0] === "resume").length, resumes + 1);
  assert.equal(f.s.departureStatus, "");
});
