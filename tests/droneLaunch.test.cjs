"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createDroneLaunch, validGroupKey } = require("../lib/droneLaunch");
const { createController } = require("../lib/controller");

function fixture() {
  let now = 0, pending = false, resource = 99, grid = "belt";
  const messages = [], ship = { itemID: 10, kind: "ship", mode: "STOP" };
  const session = { characterID: 42, shipID: 10, sendNotification: (_, __, args) => messages.push(JSON.parse(args[0])) };
  const scene = { getShipEntityForSession: () => ship, sessions: new Map([[42, session]]) };
  const space = { getSceneForSession: () => scene };
  const api = { surveyGrid: () => grid, surveyResource: () => resource, modules: () => [], candidates: () => [] };
  const s = { characterID: 42, enabled: true, launchDrones: true, droneClientReady: true, droneGroupKey: '["Miners","123"]' };
  let elapsed = 0;
  const drones = createDroneLaunch({ getAPI: () => api, getSpace: () => space, pendingDeparture: () => pending, clock: () => now, elapsed: () => elapsed });
  return { s, ship, session, scene, space, api, drones, messages,
    wait(ms) { elapsed += ms; },
    arrive() { drones.arrival(session, s, scene, ship, now); },
    advance() { now += 31000; }, pending() { pending = true; }, noOre() { resource = null; }, gate() { grid = "gate"; },
    claim() { return drones.claim(session, s, messages.at(-1).id); } };
}

test("arrival sends once, consumes one grant and accepts only stable native group IDs", () => {
  const f = fixture(); f.drones.arm(f.s); f.arrive(); f.arrive();
  assert.equal(f.messages.length, 1); assert.equal(f.claim().groupKey, f.s.droneGroupKey);
  assert.throws(() => f.claim(), /no longer/);
  f.drones.result(f.s, f.messages[0].id, "Launch requested"); assert.equal(f.s.droneStatus, "Launch requested");
  assert.ok(validGroupKey('["Fighters","456"]')); assert.ok(!validGroupKey('Miners')); assert.ok(!validGroupKey('["Miners"]'));
});

test("expired, changed-group, departure, stopped, wrong-ship, changed-grid and warp requests cannot launch", () => {
  for (const change of [f => f.advance(), f => f.s.droneGroupKey = '["Fighters","456"]', f => f.pending(),
    f => f.s.enabled = false, f => f.ship.itemID = 11, f => f.gate(), f => f.ship.pendingWarp = true,
    f => f.s.haul = {}, f => f.session.stationID = 600]) {
    const f = fixture(); f.drones.arm(f.s); f.arrive(); change(f);
    assert.throws(() => f.claim(), /no longer/);
  }
});

test("gates, travel, hauling, disabled opt-in and clients without the feature do not launch", () => {
  for (const change of [f => f.noOre(), f => f.ship.pendingWarp = true, f => f.pending(),
    f => f.s.haul = {}, f => f.s.launchDrones = false, f => f.s.droneClientReady = false]) {
    const f = fixture(); f.drones.arm(f.s); change(f); f.arrive(); assert.equal(f.messages.length, 0);
  }
});

test("stale belt grid at a station cannot authorize a drone launch", () => {
  const f = fixture();
  f.api.miningSite = () => false;
  f.drones.arm(f.s);
  f.arrive();
  assert.equal(f.messages.length, 0);
  f.api.miningSite = () => true;
  f.arrive();
  assert.equal(f.messages.length, 0); // bounded retry interval
  f.advance();
  f.arrive();
  assert.equal(f.messages.length, 1);
  f.api.miningSite = () => false;
  assert.throws(() => f.claim(), /no longer/);
});

test("rat fighter launch works without arrival launch or remaining ore, but still needs rat opt-in", () => {
  const f = fixture(); f.s.launchDrones = false; f.s.ratDefenseEnabled = true;
  f.s.ratFighterGroupKey = '["Fighters","456"]'; f.noOre();
  assert.equal(f.drones.requestGroup(f.session, f.s, f.scene, f.ship, f.s.ratFighterGroupKey, "ratFighters"), true);
  assert.equal(f.claim().groupKey, f.s.ratFighterGroupKey);
  f.s.ratDefenseEnabled = false;
  assert.equal(f.drones.requestGroup(f.session, f.s, f.scene, f.ship, f.s.ratFighterGroupKey, "ratFighters"), false);
});

test("controller launches on Start at a belt and again after a later warp, without HUD polling", () => {
  const f = fixture();
  const c = createController(() => f.api, () => f.space);
  let snap = c.snapshot(f.session);
  c.applySettings(f.session, JSON.stringify({ revision: snap.revision,
    settings: { ...snap.settings, launchDrones: true, droneGroupKey: f.s.droneGroupKey } }));
  c.dronesReady(f.session); c.command(f.session, { action: "on" }); c.tick(f.scene, 1000);
  assert.equal(f.messages.length, 1);
  c.droneClaim(f.session, f.messages[0].id); c.tick(f.scene, 2000); assert.equal(f.messages.length, 1);
  f.ship.pendingWarp = true; c.tick(f.scene, 2100);
  f.ship.pendingWarp = false; f.ship.mode = "WARP"; c.tick(f.scene, 3000);
  f.ship.mode = "STOP"; c.tick(f.scene, 4000); assert.equal(f.messages.length, 2);
  c.command(f.session, { action: "off" }); assert.throws(() => c.droneClaim(f.session, f.messages[1].id), /no longer/);
});

test("queued fleet warp, alignment, warp and landing reject deferred launches without blocking normal movement",()=>{
  for(const kind of ["arrival","ratFighters","ratMiners","pve"]) {
    for(const phase of ["queue","formation","joining","align","warp","landing"]) {
      const f=fixture(),{s,session,scene,ship,drones}=f;
      const key=s.droneGroupKey;
      Object.assign(s,{job:kind==="pve"?"pve":"mining",ratDefenseEnabled:true,pveDronesEnabled:true,
        ratMiningGroupKey:key,ratFighterGroupKey:key,pveDroneGroupKey:key});
      scene.hasQueuedMovementChange=()=>true;
      ship.mode="GOTO";
      const request=()=>drones.requestGroup(session,s,scene,ship,key,kind);
      assert.equal(request(),true);
      const old=f.messages[0].id;
      scene.hasQueuedWarpOrder=entity=>phase==="queue"&&entity===ship;
      scene.isEntityJoiningSessionFleetWarp=(pilot,entity)=>phase==="joining"&&pilot===session&&entity===ship;
      ship.fleetWarpFormationQueuedWarp=phase==="formation";
      if(phase==="align")ship.pendingWarp={};
      if(phase==="warp")ship.mode="WARP";
      if(phase==="landing")session._space={pilotWarpVisibilityHandoff:{landingPending:true,shipID:ship.itemID}};
      assert.throws(()=>drones.claim(session,s,old),/no longer/);
      assert.equal(request(),false);
      drones.inspect(session,s,scene,ship);
      assert.equal(f.messages.length,1);
      scene.hasQueuedWarpOrder=()=>false;
      scene.isEntityJoiningSessionFleetWarp=()=>false;
      ship.fleetWarpFormationQueuedWarp=false;ship.pendingWarp=null;ship.mode="STOP";
      session._space={pilotWarpVisibilityHandoff:{landingPending:true,shipID:999}};
      drones.inspect(session,s,scene,ship);
      assert.throws(()=>drones.claim(session,s,old),/no longer/);
      if (phase!=="warp" && phase!=="landing") {
        assert.equal(request(),false);
        f.wait(9999);
        assert.equal(request(),false);
        f.wait(1);
      }
      assert.equal(request(),true);
      assert.notEqual(f.messages[1].id,old);
      assert.equal(f.claim().groupKey,key);
    }
  }
});

test("manual recall requires actual transit and live ore in a different pocket before rearming",()=>{
  const f=fixture(),{s,session,scene,ship,drones,api}=f;
  let grid=1,ore=500;
  api.surveyGrid=()=>grid;api.surveyResource=()=>ore;api.miningSite=()=>true;
  scene.systemID=300;
  ship.dungeonCurrentInstanceID=80;ship.dungeonCurrentRoomKey="room:entry";
  drones.manualRecall(s,scene,ship);
  const inspect=()=>{drones.inspect(session,s,scene,ship);f.arrive();};
  const warp=()=>{ship.mode="WARP";inspect();ship.mode="STOP";};
  grid=2;ore=501;f.wait(120000);drones.arm(s);inspect();
  assert.equal(f.messages.length,0);
  warp();inspect();assert.equal(f.messages.length,0);
  warp();grid=3;ore=null;ship.dungeonCurrentInstanceID=81;
  inspect();assert.equal(f.messages.length,0);
  f.wait(1001);ore=502;inspect();assert.equal(f.messages.length,1);
  assert.equal(f.claim().groupKey,s.droneGroupKey);
});

test("manual hold outlasts all launch timers with no grant for fighters, miners, PvE or arrival",()=>{
  const f=fixture(),{s,session,scene,ship,drones}=f;
  scene.systemID=300;
  drones.manualRecall(s,scene,ship);
  f.wait(100000);f.advance();
  for (const kind of ["arrival","ratFighters","ratMiners","pve"]) {
    Object.assign(s,{job:kind==="pve"?"pve":"mining",ratDefenseEnabled:true,pveDronesEnabled:true});
    assert.equal(drones.requestGroup(session,s,scene,ship,s.droneGroupKey,kind),false);
  }
  assert.equal(f.messages.length,0);
});

test("cancelled queued fighter dispatch releases its one-shot request and rejects old results",()=>{
  const f=fixture(),{s,session,scene,ship,drones}=f;
  s.ratDefenseEnabled=true;s.ratFighterGroupKey=s.droneGroupKey;
  assert(drones.requestGroup(session,s,scene,ship,s.droneGroupKey,"ratFighters"));
  s.ratFighterRequested=true;s.nextRatLaunch=999999;
  scene.hasQueuedWarpOrder=()=>true;
  drones.inspect(session,s,scene,ship);
  scene.hasQueuedWarpOrder=()=>false;
  assert.equal(drones.result(s,f.messages[0].id,"late"),null);
  assert.equal(s.ratFighterRequested,false);assert.equal(s.nextRatLaunch,0);
  assert.throws(()=>f.claim(),/no longer/);
});

test("native WARP before effectStamp is a cancellable align for arrivals and fighters",()=>{
  for (const kind of ["arrival","ratFighters"]) {
    const f=fixture(),{s,session,scene,ship,drones}=f;
    s.ratDefenseEnabled=true;
    const request=()=>drones.requestGroup(session,s,scene,ship,s.droneGroupKey,kind);
    ship.mode="WARP"; ship.effectStamp=-1;
    drones.inspect(session,s,scene,ship);
    f.wait(2100); ship.mode="STOP";
    drones.inspect(session,s,scene,ship);
    assert.equal(request(),false);
    f.wait(9999); assert.equal(request(),false);
    f.wait(1); assert.equal(request(),true);
    ship.mode="WARP"; ship.effectStamp=-1;
    drones.inspect(session,s,scene,ship);
    ship.effectStamp=0;
    drones.inspect(session,s,scene,ship);
    ship.mode="STOP"; ship.effectStamp=-1;
    drones.inspect(session,s,scene,ship);
    assert.equal(request(),true);
  }
});

test("a cancelled native WARP align cannot clear a manual hold on a changed grid",()=>{
  const f=fixture(),{s,session,scene,ship,drones,api}=f;
  scene.systemID=300; api.miningSite=()=>true;
  drones.manualRecall(s,scene,ship);
  ship.mode="WARP"; ship.effectStamp=-1;
  drones.inspect(session,s,scene,ship);
  api.surveyGrid=()=>"other"; api.surveyResource=()=>101;
  ship.mode="STOP";
  drones.inspect(session,s,scene,ship);
  f.wait(12000);
  drones.inspect(session,s,scene,ship);
  assert(s.manualDroneHold);
  assert.equal(drones.requestGroup(session,s,scene,ship,s.droneGroupKey,"arrival"),false);
});

test("a second cancelled align restarts grace without holding the next successful warp",()=>{
  const f=fixture(),{s,session,scene,ship,drones}=f;
  function align(pending) {
    ship.pendingWarp=pending;
    drones.inspect(session,s,scene,ship);
  }
  align({}); f.wait(30000); align(null);
  f.advance(); // simulation time and grant expiry cannot shorten grace
  f.wait(9500); f.arrive();
  align({}); align(null);
  f.wait(9999); f.arrive(); assert.equal(f.messages.length,0);
  f.wait(1); f.arrive(); assert.equal(f.messages.length,1);
  align({}); align(null);
  assert.throws(()=>f.claim(),/no longer/);
  align({}); ship.mode="WARP"; align(null);
  f.arrive(); assert.equal(f.messages.length,1);
  ship.mode="STOP"; align(null); f.arrive();
  assert.equal(f.messages.length,2);
  assert.equal(f.claim().groupKey,s.droneGroupKey);
});

test("cancelled warp is scoped to the current pilot and ship, and ordinary movement stays eligible",()=>{
  const f=fixture(),{s,session,scene,ship,drones}=f;
  ship.pendingWarp={}; drones.inspect(session,s,scene,ship);
  ship.pendingWarp=null; drones.inspect(session,s,scene,ship);
  const other=fixture();
  other.session.characterID=other.s.characterID=99;
  other.ship.mode="GOTO"; other.scene.hasQueuedMovementChange=()=>true;
  drones.arm(other.s); drones.arrival(other.session,other.s,other.scene,other.ship,100);
  assert.equal(other.messages.length,1);
  drones.arm(s); f.arrive(); assert.equal(f.messages.length,0);
  ship.itemID=session.shipID=11;
  drones.inspect(session,s,scene,ship); f.arrive(); assert.equal(f.messages.length,1);
});

test("fighter-only rat response waits ten seconds without spending its retry or replaying old grants",()=>{
  const f=fixture(),{s,session,scene,ship,drones}=f;
  const {createRatDefense}=require("../lib/ratDefense");
  const defense=createRatDefense(null,{getAPI:()=>f.api,drones,native:{isDroneEntity:()=>false}});
  Object.assign(s,{job:"mining",shipID:10,launchDrones:false,ratDefenseEnabled:true,
    ratMiningGroupKey:"",ratFighterGroupKey:'["Fighters","456"]'});
  scene.getGridBubbleIDForEntity=()=>42;
  scene.dynamicEntities=new Map([[91,{itemID:91,kind:"ship",nativeNpc:true,operatorKind:"asteroidBeltRat"}]]);
  const tick=now=>{drones.inspect(session,s,scene,ship);defense.tick(session,s,scene,ship,now);};
  tick(0);const membership=f.messages.shift();
  defense.setGroups(session,s,{...membership,miningIDs:[],fighterIDs:[222]});
  tick(1000); const old=f.messages.shift();
  assert.equal(old.kind,"ratFighters");
  ship.pendingWarp={}; drones.inspect(session,s,scene,ship);
  ship.pendingWarp=null; tick(2000);
  assert.throws(()=>drones.claim(session,s,old.id),/no longer/);
  f.wait(9999); tick(11999); assert.equal(f.messages.length,0);
  f.wait(1); tick(12000);
  assert.equal(f.messages.length,1); assert.equal(f.messages[0].kind,"ratFighters");
  assert.notEqual(f.messages[0].id,old.id);
  assert.equal(f.claim().groupKey,s.ratFighterGroupKey);
});
