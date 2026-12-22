"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
test('Lyra distinguishes ore return, retreat and blocked storage',()=>{
  const f=fixture(),normal=require('./support/lyra.cjs')(f.session);f.begin();normal('full');
  const g=fixture(),urgent=require('./support/lyra.cjs')(g.session);
  g.hauling.begin(g.session,g.s,g.scene,g.ship,{full:false,flagID:134},{retreat:true,layer:'shield'});urgent('retreat');
  const h=fixture(),error=require('./support/lyra.cjs')(h.session);
  h.destinations.storage=()=>{throw Error('blocked')};h.begin();error('stopped');
});

const { createHauling } = require("../lib/hauling");
const { createController } = require("../lib/controller");
const { createHaulDestinations } = require("../lib/haulDestinations");

function fixture() {
  let now = 0, remaining = [{ itemID: 9, typeID: 100, quantity: 500 }], deposited = 20, available = true;
  const notifications = [], moves = [], saved = [];
  const session = { characterID: 42, shipID: 10, sendNotification: (...args) => notifications.push(args) };
  const ship = { itemID: 10, kind: "ship", mode: "STOP", position: { x: 100, y: 200, z: 300 }, velocity: { x: 0, y: 0, z: 0 } };
  const scene = { systemID: 30, getShipEntityForSession: () => session.stationID ? null : ship, stop: () => { ship.mode = "STOP"; moves.push("stop"); return true; } };
  const space = { getSceneForSession: () => session.stationID ? null : scene,
    warpToPoint: (_, point) => { moves.push(["warp", point]); ship.mode = "WARP"; return { success: true }; },
    gotoPoint: (_, point) => { moves.push(["approach", point]); ship.mode = "GOTO"; ship.targetPoint = point; return true; } };
  const destination = { key: "personal", ownerID: 42, locationID: 600, flagID: 4 };
  const destinations = { station: id => { assert.equal(id, 600); return { stationID: 600, systemID: 31 }; },
    storage: (_, id, key) => { assert.equal(id, 600); if (!available || key !== "personal") throw Error("Storage unavailable"); return destination; },
    cargo: () => remaining, totals: () => ({ 100: deposited }) };
  const s = { job: "mining", enabled: true, haulEnabled: true, haulClientReady: true, stationID: 600, storageKey: "personal" };
  const hauling = createHauling({ destinations, getSpace: () => space, clock: () => now,
    save: (_, value) => { saved.push({ enabled: value.enabled, interrupted: value.haulInterrupted }); return ""; },
    resetMining: () => moves.push("reset") });
  return { s, hauling, session, ship, scene, space, destinations, saved, moves, notifications,
    begin: () => hauling.begin(session, s, scene, ship, { full: true, flagID: 134 }),
    action: action => hauling.action(session, s, s.haul.id, action),
    dock() { session.stationID = 600; }, empty() { remaining = []; }, deposit() { remaining = []; deposited = 520; },
    missing() { available = false; }, advance(ms) { now += ms; } };
}

test("general cargo requires Mining unload, a verified ore list and unchanged stacks", () => {
  const start = f => f.hauling.begin(f.session, f.s, f.scene, f.ship, {full:true, flagID:5});
  for (const [job, oreMode] of [["boosting","unload"],["mining","jettison"],["mining","pickup"],["mining","leave"]]) {
    const f = fixture();
    Object.assign(f.s, {job, oreMode, boostUnload:true});
    assert.equal(start(f),false); assert.deepEqual(f.notifications,[]);
  }
  const f = fixture();
  f.s.oreMode = "unload";
  f.destinations.miningCargo = () => [];
  assert.equal(start(f),false); assert.equal(f.s.holdStatus.noMiningCargo,true);
  const stack = {itemID:9, typeID:28617, quantity:1250};
  f.destinations.miningCargo = () => [stack];
  assert.equal(start(f),true); f.dock(); stack.typeID = 34;
  assert.throws(() => f.action("poll"), /cargo changed/);
  assert.equal(f.s.haul.phase,"outbound");
  assert.throws(() => createHaulDestinations("").cargo(f.session,10,5), /resource selection/);
});

test("cargo trips unload only the approved items and reject missing station gains", () => {
  const f = fixture();
  f.s.oreMode = "unload";
  f.destinations.miningCargo = f.destinations.cargo;
  f.destinations.cargo = () => assert.fail("ordinary cargo must never be enumerated as a dedicated hold");
  f.hauling.begin(f.session,f.s,f.scene,f.ship,{full:true,flagID:5});
  f.dock();
  assert.deepEqual(f.action("poll").items,[{itemID:9,typeID:100,quantity:500}]);
  f.empty(); assert.throws(() => f.action("unloaded"),/confirm ore/);
  f.deposit(); assert.equal(f.action("unloaded").phase,"undocking");
});

test("single-room mining returns use the original agent beacon once and verify the actual landing", () => {
  const f = fixture(), site = {instanceID:21,siteID:80,systemID:30,roomKey:"room:42"};
  f.s.oreMode = "unload";
  f.s.miningAnchor = {systemID:30,x:1e10,y:0,z:0};
  Object.assign(f.ship,{dungeonCurrentInstanceID:21,dungeonCurrentSiteID:80,dungeonCurrentRoomKey:"room:42"});
  f.scene.staticEntitiesByID = new Map([[80,{itemID:80,kind:"missionSite",dungeonSiteInstanceID:21,position:{x:10,y:100,z:200}}]]);
  f.destinations.miningSite = () => site;
  f.space.warpToEntity = (_,id,options) => { f.moves.push([id,options.destinationStaticInstanceID]);return {success:true}; };
  f.begin(); assert.equal(f.s.miningAnchor,null);
  f.dock(); f.action("poll"); f.deposit(); f.action("unloaded");
  delete f.ship.dungeonCurrentInstanceID;
  f.ship.position = {x:1e9,y:0,z:0}; f.session.stationID=0;
  f.advance(100); f.action("poll"); f.advance(3500); f.action("poll"); f.action("poll");
  f.action("position"); f.action("position");
  assert.deepEqual(f.moves,["reset",[80,21]]);
  f.ship.dungeonCurrentInstanceID = 22;
  assert.throws(()=>f.action("position"), /verify the original mining mission/);
});

test("full cycle requires confirmed dock and deposit before undock, then the origin area before resume", () => {
  const f = fixture(); f.begin();
  assert.equal(f.s.haul.phase, "outbound");
  assert.deepEqual(f.saved[0], { enabled: true, interrupted: true });
  assert.deepEqual(f.moves, ["reset"]);
  assert.throws(() => f.action("unloaded"), /Not ready/);
  f.dock(); f.action("poll"); assert.equal(f.s.haul.phase, "unloading");
  assert.throws(() => f.action("unloaded"), /Ore remains/);
  f.deposit(); f.action("unloaded"); assert.equal(f.s.haul.phase, "undocking");
  // Ship finishes undock animation and waits the mandatory post-undock pause before inbound.
  f.session.stationID = 0; f.scene.systemID = 31;
  f.advance(100); f.action("poll"); // First poll records when undock completed (op.undockedAt)
  assert.equal(f.s.haul.phase, "undocking"); // Still waiting for the mandatory pause
  f.advance(3500); f.action("poll"); // Now enough time has elapsed to transition
  assert.equal(f.s.haul.phase, "inbound");
  f.scene.systemID = 30; f.ship.position = { x: 1e9, y: 0, z: 0 }; f.action("poll");
  assert.equal(f.s.haul.phase, "returning");
  f.action("position"); f.action("position"); assert.equal(f.moves.filter(x => x[0] === "warp").length, 1);
  f.ship.mode = "STOP"; f.ship.position = { x: 5100, y: 200, z: 300 }; f.action("position");
  assert.equal(f.moves.at(-1)[0], "approach");
  assert.throws(() => f.action("complete"), /not been reached/);
  f.ship.position = { x: 100, y: 200, z: 300 };
  f.ship.velocity = { x: 30, y: 0, z: 0 };
  assert.equal(f.action("position").atOrigin, true, "Resume while native Stop is still braking");
  f.action("complete"); assert.equal(f.s.haul, null); assert.equal(f.s.enabled, true); assert.equal(f.s.haulInterrupted, false);
});

test("booster confirms delivery and returns to the saved origin without reusing a stale full hold", () => {
  const f = fixture();
  Object.assign(f.s, { job:"boosting", haulEnabled:false, boostUnload:true, holdStatus:{full:true}, nextHaulCheck:99999 });
  assert.equal(f.begin(),true); f.dock(); f.action("poll");
  assert.throws(() => f.action("unloaded"),/Ore remains/);
  f.deposit(); f.action("unloaded");
  f.session.stationID=0; f.advance(100); f.action("poll"); f.advance(3500); f.action("poll");
  f.action("poll"); assert.equal(f.action("position").atOrigin,true); f.action("complete");
  assert.equal(f.s.job,"boosting"); assert.equal(f.s.enabled,true); assert.equal(f.s.haul,null);
  assert.equal(f.s.nextHaulCheck,0); assert.equal(f.s.holdStatus,null);
});

test("Defense retreats without a full hold, unloads, and remains docked with AutoMining off", () => {
  const f = fixture(); f.s.haulEnabled = false;
  assert.equal(f.hauling.begin(f.session, f.s, f.scene, f.ship,
    { full: false, flagID: 134, used: 500 }, { retreat: true, layer: "shield" }), true);
  assert.equal(f.s.haul.retreatLayer, "shield");
  f.dock(); f.action("poll"); assert.equal(f.s.haul.phase, "unloading");
  f.deposit(); f.action("unloaded");
  assert.equal(f.s.haul, null); assert.equal(f.s.enabled, false);
  assert.match(f.s.defenseStatus, /Ore unloaded/);
  assert.equal(f.moves.includes("undock"), false);
});

test("Upwell docking is recognized through structureID before unloading", () => {
  const f = fixture();
  f.begin();
  f.session.structureID = 600;
  f.action("poll");
  assert.equal(f.s.haul.phase, "unloading");
  f.deposit(); f.action("unloaded");
  assert.equal(f.s.haul.phase, "undocking");
});

test("Defense with no ore docks and stops; unconfirmed ore never authorizes undock", () => {
  const empty = fixture(); empty.s.haulEnabled = false; empty.empty();
  empty.hauling.begin(empty.session, empty.s, empty.scene, empty.ship,
    { full: false, flagID: 134, used: 0 }, { retreat: true, layer: "armor" });
  empty.dock(); empty.action("poll");
  assert.equal(empty.s.haul, null); assert.equal(empty.s.enabled, false);
  assert.match(empty.s.defenseStatus, /Docked/);

  const cargo = fixture(); cargo.s.haulEnabled = false;
  cargo.hauling.begin(cargo.session, cargo.s, cargo.scene, cargo.ship,
    { full: false, flagID: 134, used: 500 }, { retreat: true, layer: "armor" });
  cargo.dock(); cargo.action("poll"); cargo.empty();
  assert.throws(() => cargo.action("unloaded"), /selected storage/);
  assert.equal(cargo.s.haul.phase, "unloading");
});

test("emptying ore elsewhere cannot authorize undock; changed storage is not replaced", () => {
  const f = fixture(); f.begin(); f.dock(); f.action("poll"); f.empty();
  assert.throws(() => f.action("unloaded"), /selected storage/);
  assert.equal(f.s.haul.phase, "unloading");
  f.missing(); assert.throws(() => f.action("unloaded"), /Storage unavailable/);
});

test("return warp is requested under gate cloak; only native landing readiness is retried", () => {
  const f = fixture(); f.begin(); f.dock(); f.action("poll"); f.deposit(); f.action("unloaded");
  // Advance past the mandatory post-undock pause before the ship can begin returning.
  f.session.stationID = 0;
  f.advance(100); f.action("poll"); // Record when undock completed
  assert.equal(f.s.haul.phase, "undocking"); // Still waiting for the mandatory pause
  f.advance(3500); f.action("poll"); // Now enough time has elapsed to transition to inbound
  assert.equal(f.s.haul.phase, "inbound");
  f.ship.position = { x: 1e9, y: 0, z: 0 }; f.action("poll");
  f.ship.isCloaked = 1; f.ship.cloaked = true;
  const original = f.space.warpToPoint; let attempts = 0;
  f.space.warpToPoint = (...args) => {
    attempts++;
    if (attempts === 1) return { success: false, errorMsg: "WARP_LANDING_PENDING" };
    return original(...args);
  };
  f.action("position"); assert.equal(attempts, 1); assert.equal(f.s.haul.moving, null);
  f.action("position"); assert.equal(attempts, 2); assert.equal(f.ship.mode, "WARP");
  f.action("position"); assert.equal(attempts, 2);
  f.ship.mode = "STOP"; f.s.haul.moving = null;
  f.space.warpToPoint = () => ({ success: false, errorMsg: "WARP_BLOCKED_BY_CLOAK" });
  assert.throws(() => f.action("position"), /WARP_BLOCKED_BY_CLOAK/);
});

test("return brakes once inside 1 km and never chases braking drift", () => {
  const f = fixture(); f.begin();
  const anchor = { ...f.s.haul.origin };
  f.dock(); f.action("poll"); f.deposit(); f.action("unloaded");
  f.session.stationID = 0; f.advance(100); f.action("poll"); f.advance(3500); f.action("poll");
  f.action("poll");
  f.ship.position = { x: anchor.x + 900, y: anchor.y, z: anchor.z };
  f.ship.velocity = { x: 80, y: 0, z: 0 };
  assert.equal(f.action("position").atOrigin, true);
  assert.equal(f.ship.mode, "STOP");
  f.ship.position.x += 1500;
  for (let i = 0; i < 4; i++) assert.equal(f.action("position").atOrigin, true);
  assert.equal(f.moves.filter(x => x === "stop").length, 1);
  assert.equal(f.moves.filter(x => Array.isArray(x) && x[0] === "approach").length, 0);
  f.action("complete");
  assert.equal(f.s.enabled, true);
  f.begin();
  assert.deepEqual(f.s.haul.origin, anchor, "Braking drift must not shift the next return");
});

function returningFixture() {
  const f = fixture();
  f.begin(); f.dock(); f.action("poll"); f.deposit(); f.action("unloaded");
  f.session.stationID = 0;
  f.advance(100); f.action("poll"); f.advance(3500); f.action("poll"); f.action("poll");
  f.ship.position = { x: 1e9, y: 0, z: 0 };
  f.action("position");
  f.ship.mode = "STOP";
  f.ship.position = { x: 5100, y: 200, z: 300 };
  f.session._space = { pilotWarpVisibilityHandoff: { shipID: f.ship.itemID, landingPending: true } };
  return f;
}

function queuedReturnFixture() {
  const f = returningFixture(), queued = [];
  f.session._space.pilotWarpVisibilityHandoff.landingPending = false;
  f.ship.position = { ...f.s.haul.origin, x: f.s.haul.origin.x + 900 };
  f.ship.mode = "GOTO"; f.ship.targetPoint = f.s.haul.origin;
  f.s.haul.moving = "approach";
  f.scene.hasQueuedMovementChange = () => queued.length > 0;
  f.scene.stop = () => { f.moves.push("queued-stop"); queued.push(() => { f.ship.mode = "STOP"; }); return true; };
  f.flush = () => { for (const apply of queued.splice(0)) apply(); };
  f.queueManual = () => queued.push(() => { f.ship.mode = "FOLLOW"; f.ship.targetPoint = null; });
  return f;
}

test("queued native Stop is not arrival: wait for its tick before acknowledging completion", () => {
  const f = queuedReturnFixture();
  for (let n = 0; n < 3; n++) assert.notEqual(f.action("position").atOrigin, true);
  assert.equal(f.ship.mode, "GOTO");
  assert.equal(f.moves.filter(x => x === "queued-stop").length, 1);
  assert.equal(f.hauling.canMine(f.session, f.s, f.scene, f.ship), false);
  assert.throws(() => f.action("complete"), /not been reached/);
  f.flush();
  assert.equal(f.action("position").atOrigin, true);
  f.action("complete");
  assert.equal(f.s.enabled, true); assert.equal(f.s.haul, null);
});

test("a queued Stop while already in STOP still needs to apply before arrival", () => {
  const f = queuedReturnFixture(); f.ship.mode = "STOP";
  assert.notEqual(f.action("position").atOrigin, true);
  f.flush(); assert.equal(f.action("position").atOrigin, true);
});

test("manual movement queued after return braking wins without a replacement Stop", () => {
  const f = queuedReturnFixture();
  f.action("position"); f.queueManual();
  assert.notEqual(f.action("position").atOrigin, true);
  f.flush();
  assert.throws(() => f.action("position"), /changed manually/);
  assert.equal(f.ship.mode, "FOLLOW");
  assert.equal(f.moves.filter(x => x === "queued-stop").length, 1);
});

test("completion refuses pending manual movement after acknowledged arrival", () => {
  const f = queuedReturnFixture(); f.action("position"); f.flush();
  assert.equal(f.action("position").atOrigin, true);
  f.queueManual();
  assert.throws(() => f.action("complete"), /not been reached/);
  assert.equal(f.hauling.canMine(f.session, f.s, f.scene, f.ship), false);
});

test("return waits through the post-warp landing handoff, then approaches and resumes automatically", () => {
  const f = returningFixture(), tripID = f.s.haul.id;
  const approach = f.space.gotoPoint;
  let rejected = 0;
  f.space.gotoPoint = (...args) => {
    if (f.session._space.pilotWarpVisibilityHandoff.landingPending) { rejected++; return false; }
    return approach(...args);
  };
  assert.doesNotThrow(() => f.action("position"));
  f.advance(3000);
  assert.doesNotThrow(() => f.action("position"));
  assert.equal(rejected, 0, "Do not ask native subwarp to move before landing is ready");
  assert.equal(f.s.enabled, true);
  assert.equal(f.s.haul.id, tripID);
  assert.equal(f.s.haul.moving, "warp");
  f.session._space.pilotWarpVisibilityHandoff.landingPending = false;
  f.action("position");
  assert.equal(f.s.haul.moving, "approach");
  f.ship.position = { x: 100, y: 200, z: 300 };
  f.action("position"); f.action("position"); f.advance(2100);
  assert.equal(f.action("position").atOrigin, true);
  f.action("complete");
  assert.equal(f.s.haul, null);
  assert.equal(f.s.enabled, true);
  assert.equal(f.s.haulInterrupted, false);
  assert.equal(f.s.replan, true);
  assert.equal(f.s.next, 0);
});

test("arrival and completion cannot resume mining before the native landing handoff finishes", () => {
  const f = returningFixture();
  f.ship.position = { x: 100, y: 200, z: 300 };
  f.s.haul.settledAt = 1;
  f.advance(3000);
  assert.throws(() => f.action("complete"), /not been reached/);
  assert.equal(f.action("position").atOrigin, undefined);
  f.advance(3000);
  assert.equal(f.action("position").atOrigin, undefined);
  assert.equal(f.s.enabled, true);
  f.session._space.pilotWarpVisibilityHandoff.landingPending = false;
  assert.equal(f.action("position").atOrigin, true, "A ready landing needs no settling timer");
});

test("a landing handoff for another ship does not delay this ship's return", () => {
  const f = returningFixture();
  f.session._space.pilotWarpVisibilityHandoff.shipID = 99;
  f.action("position");
  assert.equal(f.s.haul.moving, "approach");
});

test("a stalled landing still hits the existing return timeout", () => {
  const f = returningFixture();
  for (let i = 0; i < 301; i++) { f.advance(1000); f.action("poll"); }
  assert.equal(f.s.enabled, false);
  assert.equal(f.s.haul, null);
  assert.match(f.s.haulStatus, /return-position timeout/);
});

test("the arrival radius is 1 km, requires server acknowledgement, and preserves the anchor", () => {
  const f = returningFixture(), anchor = { ...f.s.haul.origin };
  f.session._space.pilotWarpVisibilityHandoff.landingPending = false;
  f.ship.position = { x: anchor.x + 1000, y: anchor.y, z: anchor.z };
  f.ship.velocity = { x: 100, y: 0, z: 0 };
  assert.throws(() => f.action("complete"), /not been reached/);
  assert.equal(f.action("position").atOrigin, true);
  f.action("complete");
  f.begin();
  assert.deepEqual(f.s.haul.origin, anchor);

  const outside = returningFixture();
  outside.session._space.pilotWarpVisibilityHandoff.landingPending = false;
  outside.ship.position = { x: outside.s.haul.origin.x + 1001, y: outside.s.haul.origin.y, z: outside.s.haul.origin.z };
  assert.throws(() => outside.action("complete"), /not been reached/);
  assert.equal(outside.action("position").atOrigin, undefined);
  assert.equal(outside.s.haul.moving, "approach");
});

test("mining may run during our landed return approach, never during warp or somebody else's move", () => {
  const f = returningFixture();
  const allowed = () => f.hauling.canMine(f.session, f.s, f.scene, f.ship);
  assert.equal(allowed(), false);
  f.session._space.pilotWarpVisibilityHandoff.landingPending = false;
  f.action("position");
  assert.equal(allowed(), true);
  f.ship.targetPoint = { x: 99, y: 88, z: 77 };
  assert.equal(allowed(), false);
  f.ship.targetPoint = f.s.haul.origin;
  f.ship.pendingWarp = {};
  assert.equal(allowed(), false);
  delete f.ship.pendingWarp;
  f.s.job = "boosting";
  assert.equal(allowed(), false);
});

test("origin is captured at Start and stays fixed through automatic travel; manual movement replaces it", () => {
  const f = fixture();
  f.hauling.rememberOrigin(f.session, f.s, f.scene, f.ship);
  const initial = { ...f.s.miningAnchor };
  f.ship.position.x += 12000;
  f.hauling.rememberOrigin(f.session, f.s, f.scene, f.ship);
  f.begin();
  assert.deepEqual(f.s.haul.origin, initial, "First full hold must use the initial mining location");
  f.s.haul = null; f.s.haulInterrupted = false;
  f.s.miningAnchorNeedsUpdate = true;
  f.ship.mode = "GOTO";
  f.hauling.rememberOrigin(f.session, f.s, f.scene, f.ship);
  assert.deepEqual(f.s.miningAnchor, initial, "Do not save a partially completed manual move");
  f.ship.mode = "STOP"; f.ship.velocity.x = 8;
  f.hauling.rememberOrigin(f.session, f.s, f.scene, f.ship);
  assert.deepEqual(f.s.miningAnchor, initial, "Let the pilot's manual Stop finish braking");
  f.ship.velocity.x = 0; f.ship.position.x += 400;
  f.hauling.rememberOrigin(f.session, f.s, f.scene, f.ship);
  const manual = { systemID: 30, ...f.ship.position };
  assert.deepEqual(f.s.miningAnchor, manual);
  f.ship.position.x += 6000;
  f.begin();
  assert.deepEqual(f.s.haul.origin, manual, "Later automatic movement keeps the manual origin");
});

test("a hold filling during manual travel uses the current manual position, and another system gets a fresh origin", () => {
  const f = fixture(); f.hauling.rememberOrigin(f.session, f.s, f.scene, f.ship);
  f.s.miningAnchorNeedsUpdate = true; f.ship.position.x += 6000; f.ship.mode = "GOTO";
  f.begin(); assert.deepEqual(f.s.haul.origin, { systemID: 30, ...f.ship.position });
  f.s.haul = null; f.s.haulInterrupted = false;
  f.scene.systemID = 99; f.ship.mode = "STOP"; f.ship.position.x += 9000;
  f.hauling.rememberOrigin(f.session, f.s, f.scene, f.ship);
  assert.deepEqual(f.s.miningAnchor, { systemID: 99, ...f.ship.position });
});

test("a rejected Stop cannot authorize trip completion", () => {
  const f = returningFixture(); f.session._space.pilotWarpVisibilityHandoff.landingPending = false;
  f.ship.position = { ...f.s.haul.origin };
  f.scene.stop = () => false;
  assert.equal(f.action("position").atOrigin, undefined);
  assert.throws(() => f.action("complete"), /not been reached/);
});

test("stale tokens, different ships, timeouts and cancellation never resume mining", () => {
  for (const kind of ["token", "ship", "timeout", "cancel"]) {
    const f = fixture(); f.begin();
    if (kind === "token") {
      assert.throws(() => f.hauling.action(f.session, f.s, "other", "complete"), /no longer active/);
      assert.equal(f.s.haul.phase, "outbound"); continue;
    }
    if (kind === "ship") f.session.shipID = 11;
    if (kind === "timeout") f.advance(46000);
    if (kind === "cancel") f.hauling.cancel(f.session, f.s);
    else f.hauling.observe(f.session, f.s);
    assert.equal(f.s.haul, null); assert.equal(f.s.enabled, false);
  }
});

test("missing capability and default-off cannot depart; two character operations remain independent", () => {
  const f = fixture(); f.s.haulEnabled = false; assert.equal(f.begin(), false);
  f.s.haulEnabled = true; f.s.haulClientReady = false; f.begin(); assert.equal(f.s.enabled, false);
  assert.equal(f.notifications.length, 0);
  const a = fixture(), b = fixture(); a.begin(); b.begin();
  assert.notEqual(a.s.haul.id, b.s.haul.id);
  a.hauling.cancel(a.session, a.s); assert.equal(b.s.haul.phase, "outbound");
});

test("instanced mining locations pause before departure and unrelated movement is preserved", () => {
  const f = fixture(); f.ship.dungeonCurrentInstanceID = 123;
  f.begin(); assert.equal(f.s.haul, null); assert.equal(f.s.enabled, false);
  assert.match(f.s.haulStatus, /instanced or gated/); assert.deepEqual(f.moves, []);
  const a = fixture(); a.begin(); a.s.haul.moving = "approach"; a.ship.mode = "GOTO";
  a.ship.targetPoint = { x: 9999, y: 0, z: 0 };
  a.hauling.cancel(a.session, a.s); assert.equal(a.ship.mode, "GOTO");
});

test("controller preserves interruption marker on login and disables replay until explicit Start", () => {
  const prefs = { get: () => ({ enabled: true, haulEnabled: true, haulInterrupted: true }), save() {} };
  const controller = createController(() => ({}), () => ({ getSceneForSession: () => null }), () => {}, prefs);
  const session = { characterID: 42 };
  assert.equal(controller.snapshot(session).enabled, false);
  assert.match(controller.snapshot(session).status, /Interrupted/);
  controller.command(session, { action: "on" });
  assert.equal(controller.snapshot(session).enabled, true);
});

test("destination discovery scopes personal containers and corporation divisions and revalidates removals", () => {
  const stations = [{ stationID: 600, stationName: "Jita IV - Moon 4", solarSystemID: 30, regionID: 1 },
    { stationID: 601, stationName: "Amarr station", solarSystemID: 40, regionID: 2 }];
  let office = { officeID: 777, stationID: 600 }, container = { itemID: 8, typeID: 12, ownerID: 42, locationID: 600, flagID: 4, singleton: 1 };
  class Broker { constructor() { assert.fail("Discovery must not register an inventory observer"); } _canQueryCorporationHangarFlag(_, flag) { return flag === 116; } }
  const modules = {
    "worldData.js": { ensureLoaded: () => ({ stations, stationsById: new Map(stations.map(s => [s.stationID, s])), solarSystemsById: new Map() }) },
    "itemStore.js": { listContainerItems: (owner, location) => owner === 42 && location === 600 && container ? [container] : [] },
    "corporationRuntimeState.js": { getCorporationOffices: () => office ? [office] : [], getCorporationDivisionNames: () => ({ 2: "Ore" }) },
    "invBrokerService.js": Broker, "itemTypeRegistry.js": { resolveItemByTypeID: () => ({ name: "Ore box" }) },
    "cargoContainerRuntime.js": { isCargoContainerType: () => true },
    "structureState.js": {
      getStructureByID: id => id === 9001 ? { structureID: 9001, itemName: "Home Upwell", solarSystemID: 30 } : null,
      listDockableStructuresForCharacter: session => session.characterID === 42 ? [{ structureID: 9001 }] : [],
      canCharacterDockAtStructure: session => ({ success: session.characterID === 42 }),
    },
  };
  const d = createHaulDestinations("fixture", file => modules[require("node:path").basename(file)]);
  const session = { characterID: 42, corporationID: 99 };
  assert.equal(d.search("Amarr").stations[0].stationID, 601);
  assert.deepEqual(d.resolveStationIDs([601, 600, 601]).stations.map(x => x.stationID), [601, 600]);
  assert.throws(() => d.resolveStationIDs([999]), /existing station/);
  assert.throws(() => d.resolveStationIDs([600, "601"]), /valid station IDs/);
  assert.throws(() => d.resolveStationIDs(Array(31).fill(600)), /up to 30/);
  assert.deepEqual(d.storages(session, 600).map(x => x.key), ["personal", "container:8", "corp:777:116"]);
  assert.throws(() => d.storage({ characterID: 43 }, 600, "container:8"), /no longer available/);
  office = null; container = null;
  assert.throws(() => d.storage(session, 600, "corp:777:116"), /no longer available/);
  assert.throws(() => d.storage(session, 600, "container:8"), /no longer available/);
  assert.throws(() => d.station(999), /existing station/);
  assert.equal(d.search("Home Upwell", session).stations[0].kind, "structure");
  assert.equal(d.resolveStationIDs([9001], session).stations[0].stationID, 9001);
  assert.deepEqual(d.storages(session, 9001).map(x => x.key), ["personal"]);
  office = { officeID: 888, stationID: 9001 };
  assert.deepEqual(d.storages(session, 9001).map(x => x.key), ["personal", "corp:888:116"]);
  assert.equal(d.search("Home Upwell", { characterID: 43 }).stations.length, 0);
  assert.throws(() => d.resolveStationIDs([9001], { characterID: 43 }), /existing station/);
});

test("fuel-only trip accepts empty orehold and confirms resupply before undocking", () => {
  const f = fixture(); f.s.haulEnabled = false; f.empty(); let fuelQuantity = 0;
  f.destinations.fuelPlan = () => ({ requiredUnits: 20, transfers: [{ itemID: 88, quantity: 20, flagID: 133, sourceLocationID: 600 }] });
  f.destinations.fuelQuantity = () => fuelQuantity;
  assert.equal(f.hauling.begin(f.session, f.s, f.scene, f.ship, null, { purpose: "fuel", fuel: { stationID: 600, storageKey: "personal", typeID: 16272, targetUnits: 20 } }), true);
  f.dock(); f.action("poll"); assert.equal(f.s.haul.phase, "resupplying");
  assert.throws(() => f.action("resupplied"), /could not be confirmed/);assert.equal(f.s.haul.phase, "resupplying");
  fuelQuantity = 20; f.action("resupplied"); assert.equal(f.s.haul.phase, "undocking");
});
test("same-station fuel trip unloads ore first then restocks without losing return anchor", () => {
  const f = fixture(); f.destinations.fuelPlan = () => ({ requiredUnits: 20, transfers: [] });
  const fuel = { stationID: 600, storageKey: "personal", typeID: 16272, targetUnits: 20 };
  f.hauling.begin(f.session,f.s,f.scene,f.ship,{flagID:134,full:false},{purpose:"fuel",fuel});f.dock();f.action("poll");
  assert.equal(f.s.haul.phase,"unloading");f.deposit();f.action("unloaded");assert.equal(f.s.haul.phase,"resupplying");
  assert.deepEqual(f.s.haul.origin,{systemID:30,x:100,y:200,z:300});
});
test("Defense escalation invalidates fuel token and remains docked after ore unloading", () => {
  const f=fixture();f.begin();const old=f.s.haul.id;
  assert.equal(f.hauling.escalateDefense(f.session,f.s,f.scene,f.ship,{flagID:134},{layer:"shield"}),true);
  assert.notEqual(f.s.haul.id,old);assert.throws(()=>f.hauling.action(f.session,f.s,old,"complete"),/no longer active/);
  f.dock();f.action("poll");f.deposit();f.action("unloaded");assert.equal(f.s.enabled,false);assert.equal(f.s.haul,null);
});

test("combined trip keeps separate ore destination and fuel source storage", () => {
  const f = fixture();
  const oreStorage = { key: "personal", ownerID: 42, locationID: 600, flagID: 4 };
  const fuelSource = { key: "container:88", ownerID: 42, locationID: 88, flagID: 0 };
  f.destinations.storage = (_,id,key) => { assert.equal(id,600); return key === "personal" ? oreStorage : fuelSource; };
  f.destinations.fuelPlan = (_,ship,fuel) => { assert.equal(fuel.storageKey,"container:88"); return { source: fuelSource, requiredUnits:20, transfers: [{ itemID:9,sourceLocationID:88,quantity:20,flagID:133 }] }; };
  f.hauling.begin(f.session,f.s,f.scene,f.ship,{flagID:134,full:false},{purpose:"fuel",fuel:{stationID:600,storageKey:"container:88",typeID:16272,targetUnits:20}});
  assert.equal(f.s.haul.storage.key,"container:88");f.dock();f.action("poll");assert.equal(f.s.haul.storage.key,"personal");
  f.deposit();f.action("unloaded");assert.equal(f.s.haul.storage.key,"container:88");assert.equal(f.hauling.view(f.s).fuel.transfers[0].sourceLocationID,88);
});
