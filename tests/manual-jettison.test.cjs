"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const {createController} = require("../lib/controller");
const {createOreHandling} = require("../lib/oreHandling");
const {installHUD} = require("../lib/hud");
const capture = require("./support/lyra.cjs");

const warning = "Jettison requires a dedicated ore or mining hold.";
const travel = "Jettison is unavailable during travel or Defense.";

function fixture(hold, prior = {}, ore = []) {
  const session = {characterID: 42, shipID: 10};
  const ship = {itemID: 10, mode: "STOP"};
  const scene = {systemID: 30, getShipEntityForSession: () => ship};
  const cargo = [{itemID: 2, typeID: 1230, quantity: 47}];
  const can = [], reads = [], activity = [];
  const received = capture(session);
  let probes = 0;
  const native = {
    list(_, id, flag) {
      reads.push([id, flag]);
      return id === 50 ? can : flag === 5 ? cargo : ore;
    },
    type: id => id === 23 ? {capacity: 27500} : {categoryID: 25, volume: id === 16265 ? 1000 : 0.1},
    can: () => null,
    jettison(_, ids) {
      for (const id of ids) {
        const index = ore.findIndex(row => row.itemID === id);
        assert.ok(index >= 0);
        can.push(...ore.splice(index, 1));
      }
      return {containerID: 50, jettisonedToCanIDs: ids};
    }
  };
  const api = {oreHold() { probes++; return hold; }};
  const controller = createController(() => api, () => ({getSceneForSession: () => scene}),
    assert.fail, {get: () => prior}, null, null, null, null, {
      oreHandling: createOreHandling("", {native, save: () => "", logError: assert.fail}),
      activity: {emit: (_, s, e) => activity.push(e.key), observe: () => activity.push("observe")}
    });
  class Service {}
  installHUD(Service, {jettison: controller.jettison, snapshot: () => ({})});
  const rpc = () => JSON.parse(new Service().Handle_AutoMiningJettison([], session));
  return {rpc, ship, session, reads, activity, received, can, cargo, probes: () => probes};
}

test("manual jettison reports an unsupported hold without reading cargo or replaying a previous success", () => {
  const previous = {oreStatus: "Ore jettisoned; this can will be reused.",
    jettisonCan: {containerID: 40}, jettisonEvent: {id: "old", quantity: 3}};
  for (const hold of [null, {}, {flagID: 0}, {flagID: 5}, {flagID: 155}]) {
    for (const state of [{}, previous]) {
      const f = fixture(hold, state);
      assert.deepEqual(f.rpc(), {success: false, message: warning});
      assert.deepEqual(f.reads, []);
      assert.deepEqual(f.activity, []);
      assert.equal(f.cargo[0].quantity, 47);
      assert.equal(f.can.length, 0);
      f.received();
    }
  }
});

test("travel and defense reject manual jettison before probing for a dedicated hold", () => {
  for (const changes of [{pendingWarp: true}, {mode: "WARP"}, {pendingDock: true}, {cloaked: true},
    {shieldCapacity: 100, conditionState: {shieldCharge: 0.1}}]) {
    const f = fixture(null, {defenseEnabled: true, defenseShieldThreshold: 40});
    Object.assign(f.ship, changes);
    assert.deepEqual(f.rpc(), {success: false, message: travel});
    assert.equal(f.probes(), 0);
    f.received();
  }
});

for (const flagID of [134, 182]) {
  test("manual jettison distinguishes an empty hold from cargo and confirms ore and ice once on flag " + flagID, () => {
    const empty = fixture({flagID});
    assert.equal(empty.rpc().oreHandling.status, "No ore to jettison.");
    empty.received();
    for (const typeID of [1230, 16265]) {
      const f = fixture({flagID}, {}, [{itemID: 1, typeID, quantity: 2}]);
      const reply = f.rpc();
      assert.equal(reply.success, true);
      assert.equal(reply.oreHandling.jettisonEvent.quantity, 2);
      assert.equal(f.can[0].typeID, typeID);
      assert.equal(f.cargo[0].quantity, 47);
      assert.ok(f.reads.every(([id, flag]) => id === 50 || flag === flagID));
      assert.equal(f.rpc().oreHandling.status, "No ore to jettison.");
      f.received("jettison");
    }
  });
}
