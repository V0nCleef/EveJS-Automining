"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const path = require("node:path"), Module = require("node:module");
for(const type of [16265,28444,1230,1223])test('Lyra only confirms real jetcan and fleet deposits for '+type,()=>{
  const f=fixture(),received=require('./support/lyra.cjs')(f.miner);
  f.dump();received();f.add(type,2);f.auto(false);received();f.auto(true);received('jettison');
  const g=fixture(),delivery=require('./support/lyra.cjs')(g.miner);
  g.add(type,2);g.access(false);g.receive();delivery();
  const h=fixture(),ok=require('./support/lyra.cjs')(h.miner);
  h.add(type,2);h.add(type,1);h.receive();ok('fleetDelivery');
});

const { createOreHandling } = require("../lib/oreHandling");
const { createFleetOre } = require("../lib/fleetOre");

// Exercise the production native adapters, including their classification
// predicates. Stub only stock services, not the mod's ore selection or transfers.
function fixture({ classification = true } = {}) {
  const root = path.join(__dirname, ".ice-inventory-fixture"), rows = [], calls = [], cans = new Map();
  const types = {
    23: { capacity: 55000 },
    16265: { name: "White Glaze", categoryID: 25, groupID: 465, kind: "ice", volume: 1000 },
    28444: { name: "Compressed White Glaze", categoryID: 25, groupID: 465, kind: "ice", volume: 100, compressed: true },
    1230: { name: "Veldspar", categoryID: 25, groupID: 462, kind: "ore", volume: 0.1 },
    1223: { name: "Bistot", categoryID: 25, groupID: 451, kind: "ore", volume: 16 },
    16272: { name: "Heavy Water", categoryID: 4, groupID: 423, volume: 0.4 },
    900001: { categoryID: 2, groupID: 711, kind: "gas", volume: 1 },
    900002: { categoryID: 8, groupID: 663, volume: 1 },
    900003: { categoryID: 25, groupID: 519, volume: 1 },
  };
  let serial = 1000, guestAccess = true;
  const miner = { characterID: 2, shipID: 102 }, booster = { characterID: 1, shipID: 101 };
  const sessions = new Map([[1, booster], [2, miner]]);
  const ships = new Map([...sessions].map(([id, s]) => [id, { kind: "ship", itemID: s.shipID, mode: "STOP", radius: 100,
    position: { x: (id - 1) * 1000, y: 0, z: 0 } }]));
  const states = new Map([[1, { enabled: true, job: "boosting", receiveFleetOre: true,
    receiveFleetAcceptCompressed: true, receiveFleetAcceptUncompressed: true }],
  [2, { enabled: true, job: "mining", oreMode: "fleetHangar", stackOreHold: false, stackFleetHangar: false }]]);
  const capacities = new Map([["101:134", 20000], ["101:155", 5000], ["102:134", 100000]]);
  const fleet = { fleetID: 7, members: new Map([[1, {}], [2, {}]]) };
  const scene = { systemID: 300, getShipEntityForSession: s => ships.get(s.characterID),
    getLivePublicGridClusterKeyForEntity: () => "public-ice-belt", getEntityByID: id => cans.get(id) };
  function add(typeID, quantity, locationID = 102, flagID = 134, ownerID = locationID === 101 ? 1 : 2) {
    const row = { itemID: serial++, typeID, quantity, locationID, flagID, ownerID };
    rows.push(row); return row;
  }
  const amount = (typeID, locationID, flagID) => rows.filter(r => r.typeID === typeID && r.locationID === locationID && r.flagID === flagID).reduce((n, r) => n + r.quantity, 0);
  const used = (id, flag) => rows.filter(r => r.locationID === id && r.flagID === flag).reduce((n, r) => n + r.quantity * types[r.typeID].volume, 0);
  function capacity(id, flag) { return { capacity: cans.has(id) ? types[23].capacity : capacities.get(`${id}:${flag}`) || 0, used: used(id, flag) }; }
  class Broker {
    Handle_GetInventoryFromId([id]) { this._makeBoundSubstruct({ id }); }
    Handle_GetCapacity([flag]) { return { args: { entries: Object.entries(capacity(this._getBoundContext().id, flag)) } }; }
    Handle_Add([itemID, source], session, { flag, qty: quantity }) {
      const target = this._getBoundContext().id, row = rows.find(r => r.itemID === itemID);
      assert.equal(row.locationID, source); assert(quantity > 0 && quantity <= row.quantity);
      const addedVolume = target === source && flag === row.flagID ? 0 : quantity * types[row.typeID].volume;
      assert(used(target, flag) + addedVolume <= capacity(target, flag).capacity + 1e-8);
      calls.push({ kind: "move", source, target, typeID: row.typeID, quantity, flag });
      row.quantity -= quantity; add(row.typeID, quantity, target, flag, target === 101 ? 1 : session.characterID);
    }
    Handle_StackAll() { throw Error("No stacking expected in this fixture"); }
  }
  const classify = type => type?.kind ? { kind: type.kind } : null;
  const stock = {
    "services/inventory/itemTypeRegistry.js": { resolveItemByTypeID: id => types[id] },
    "services/inventory/itemStore.js": {
      listContainerItems: (owner, id, flag) => rows.filter(r => r.locationID === id && (flag == null || r.flagID === flag) && (owner == null || r.ownerID === owner) && r.quantity > 0),
      findItemById: id => cans.get(id) || [...ships.values()].find(s => s.itemID === id)
    },
    "services/inventory/invBrokerService.js": Broker,
    "services/mining/miningInventory.js": { classifyMiningMaterialType: classify },
    "services/mining/miningIndustry.js": { isCompressedType: id => types[id]?.compressed === true },
    "services/fleets/fleetRuntime.js": { getFleetForCharacter: id => fleet.members.has(id) ? fleet : null },
    "space/destiny/identity/interactionScope.js": { canEntitiesInteractLocally: () => true },
    "services/ship/shipServiceAccess.js": { canUseShipServiceFlag: () => guestAccess },
    "space/runtime.js": { getSimulationTimeMsForSession: () => 0 },
    "services/ship/jettisonRuntime.js": { jettisonItemsForSession(session, ids) {
      const id = serial++, can = { itemID: id, typeID: 23, locationID: 300, position: { ...ships.get(2).position }, expiresAtMs: 999999 };
      cans.set(id, can); capacities.set(`${id}:0`, types[23].capacity);
      for (const itemID of ids) {
        const row = rows.find(r => r.itemID === itemID); assert(row.quantity * types[row.typeID].volume <= types[23].capacity);
        calls.push({ kind: "jettison", typeID: row.typeID, quantity: row.quantity });
        row.locationID = id; row.flagID = 0;
      }
      return { containerID: id, jettisonedToCanIDs: ids };
    } },
  };
  function run(action) {
    const original = Module._load;
    Module._load = function(request, parent, isMain) {
      for (const [name, service] of Object.entries(stock)) if (request === path.join(root, "server/src", name)) return service;
      return original.apply(this, arguments);
    };
    try { return action(); } finally { Module._load = original; }
  }
  const ore = createOreHandling(root, { logError: () => {} });
  const reception = createFleetOre({ root, getSpace: () => ({ getSceneForSession: () => scene }),
    getSession: id => sessions.get(id), getState: s => states.get(s.characterID), logError: () => {} });
  // The fallback path is supported for authored/custom adapters without a classifier.
  const fallback = classification ? null : createOreHandling("", { logError: () => {}, native: {
    type: id => types[id], list: (_, id, flag) => rows.filter(r => r.locationID === id && r.flagID === flag && r.quantity > 0),
    simTime: () => 0, can: id => cans.get(id), capacity: (_, id, flag) => capacity(id, flag),
    jettison: stock["services/ship/jettisonRuntime.js"].jettisonItemsForSession,
    move: (s, target, source, ids, quantity) => { const b = new Broker(); b._getBoundContext = () => ({ id: target }); b.Handle_Add([ids[0], source], s, { flag: 0, qty: quantity }); }
  } });
  return { miner, rows, calls, states, ships, capacities, fleet, add, amount, used, run,
    access: value => { guestAccess = value; },
    dump: () => run(() => (fallback || ore).jettison(miner, states.get(2), scene, ships.get(2), { flagID: 134 }, 0, { manual: true })),
    auto: full => run(() => { states.get(2).oreMode = "jettison"; return (fallback || ore).tick(miner, states.get(2), scene, ships.get(2), { flagID: 134, full }, 0); }),
    receive: () => run(() => reception.tick(booster, states.get(1), scene, ships.get(1), null, 0)),
  };
}

for (const [name, typeID] of [["White Glaze", 16265], ["compressed White Glaze", 28444], ["Veldspar", 1230], ["Bistot", 1223]]) {
  test(`manual jettison includes ${name} through the production native adapter`, () => {
    const f = fixture(); f.add(typeID, 2); f.add(16272, 10); f.dump();
    assert.equal(f.amount(typeID, 102, 134), 0);
    assert.equal(f.states.get(2).jettisonEvent?.quantity, 2);
    assert.equal(f.amount(16272, 102, 134), 10, "fuel stays aboard");
  });
  test(`automatic jettison includes ${name} only at the full-hold threshold`, () => {
    const f = fixture(); f.add(typeID, 2); f.auto(false); assert.equal(f.calls.length, 0);
    f.auto(true); assert.equal(f.amount(typeID, 102, 134), 0);
  });
  test(`Hulk-to-Orca fleet reception includes ${name} through both inventory hops`, () => {
    const f = fixture(); f.add(typeID, 2); f.add(16272, 10); const result = f.receive();
    assert.equal(f.amount(typeID, 102, 134), 0);
    assert.equal(f.amount(typeID, 101, 134), 2);
    assert.deepEqual(f.calls.map(c => c.flag), [155, 134]);
    assert.equal(result.event?.quantity, 2); assert.equal(result.event.storedUnits, 2);
    assert.equal(f.amount(16272, 102, 134), 10);
  });
}

test("large White Glaze stacks split at whole-block jetcan capacity", () => {
  const f = fixture(); f.add(16265, 70); f.dump();
  assert.equal(f.amount(16265, 102, 134), 15);
  assert.equal(f.states.get(2).jettisonEvent?.quantity, 55);
  assert.equal(f.used(f.states.get(2).jettisonCan.containerID, 0), 55000);
});

test("fleet hangar capacity transfers only whole ice blocks and conserves quantities", () => {
  const f = fixture(); f.capacities.set("101:155", 2500); f.add(16265, 5); f.receive();
  assert.equal(f.amount(16265, 102, 134), 3); assert.equal(f.amount(16265, 101, 134), 2);
  assert.equal(f.rows.reduce((n, r) => n + r.quantity, 0), 5);
});

for (const compressedOnly of [false, true]) test(`ice respects ${compressedOnly ? "compressed" : "raw"}-only receiver policy`, () => {
  const f = fixture(); Object.assign(f.states.get(1), { receiveFleetAcceptCompressed: compressedOnly, receiveFleetAcceptUncompressed: !compressedOnly });
  f.add(16265, 2); f.add(28444, 2); f.receive();
  assert.equal(f.amount(compressedOnly ? 28444 : 16265, 101, 134), 2);
  assert.equal(f.amount(compressedOnly ? 16265 : 28444, 102, 134), 2);
});

for (const change of [f => f.access(false), f => f.fleet.members.delete(2), f => { f.ships.get(2).position.x = 10000; },
  f => { f.states.get(1).receiveFleetOre = false; }]) test("ice fleet transfer preserves access, fleet, range and opt-in gates", () => {
  const f = fixture(); f.add(16265, 2); change(f); f.receive();
  assert.equal(f.amount(16265, 102, 134), 2); assert.equal(f.calls.length, 0);
});

test("ice can refill an existing tracked jetcan", () => {
  const f = fixture(); f.add(1230, 10); f.dump(); const id = f.states.get(2).jettisonCan.containerID;
  f.add(16265, 2); f.dump();
  assert.equal(f.amount(16265, id, 0), 2); assert.equal(f.calls.filter(c => c.kind === "jettison").length, 1);
});

test("mixed ice and ore jettison leaves fuel, gas, crystals and artifacts aboard", () => {
  const f = fixture(); for (const id of [16265, 1230, 1223, 16272, 900001, 900002, 900003]) f.add(id, 2);
  f.auto(true);
  assert.deepEqual(f.rows.filter(r => r.locationID === 102 && r.quantity > 0).map(r => r.typeID), [16272, 900001, 900002, 900003]);
});

test("fallback jettison classification includes ice while retaining non-resource exclusions", () => {
  const f = fixture({ classification: false }); f.add(16265, 2); f.add(16272, 2); f.dump();
  assert.equal(f.amount(16265, 102, 134), 0); assert.equal(f.amount(16272, 102, 134), 2);
});
