"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { createPVE } = require("../lib/pve");
const { createPVEMissions } = require("../lib/pveMissions");
const { featureRequest, featurePreferences } = require("../lib/featureSettings");

function fixture(returnMode="stay",chainLimit=0) {
  let now = Date.now();
  const track = { instance: { instanceID: 700, ownership: {characterID: 1}, gateStatesByKey: {} }, roomKey: "room:entry" };
  const ship = { itemID: 400, gridKey:"a", position:{x:0,y:0,z:0}, activeModuleEffects:new Map(),
    lockedTargets:new Set(), pendingTargetLocks:new Set() };
  const session = { characterID:1, shipID:400, stationID:50, socket:{}, sendNotification(){} };
  const progress = { agentID:5, missionSequence:12, dungeonInstanceID:700, dungeonID:42, missionSystemID:20,
    missionKind:"kill", objectiveMode:"dungeon", missionTitle:"Test mission", runtimeStatus:"accepted" };
  const records = {5: progress};
  let tracking = null;
  const actions = [];
  const visibility = { resolveEntityInteractionScope: (ship) => ship.scope || {valid:true,scoped:false},
    canEntitiesInteractLocally: () => true };
  const scene = { systemID:10, staticEntitiesByID:new Map(), dynamicEntities:new Map(), droneEntityIDs:new Set(),
    getGridBubbleIDForEntity: entity => entity.gridKey,
    getShipEntityForSession:()=>ship, getEntityByID(id){return this.dynamicEntities.get(id) || this.staticEntitiesByID.get(id);},
    addTarget(_session,id){actions.push(["lock",id]);ship.lockedTargets.add(id);return {success:true};},
    removeTarget(_session,id){ship.lockedTargets.delete(id);},
    activateGenericModule(_session,item,_effect,opts){actions.push(["fire",opts.targetID]);ship.activeModuleEffects.set(item.itemID,{targetID:opts.targetID});return {success:true};},
    deactivateGenericModule(_session,id){ship.activeModuleEffects.delete(id);},
    followBall(_session,id){actions.push(["follow",id]);ship.mode="FOLLOW";ship.targetEntityID=id;return true;},
    stop(){ship.mode="STOP";ship.targetEntityID=0;},
  };
  const deps = {
    agents: { getAgentByID: id => [5,6].includes(id) ? {agentID:id, stationID:50, solarSystemID:10, ownerName:`Agent ${id}`} : null },
    authority: { isOrdinarySecurityAgent:()=>true },
    listRecords(pilot){assert.equal(pilot,1);return records;},
    records: {
      getMissionRecord(pilot,agent){assert.equal(pilot,1);return records[agent];},
      doAgentAction(){throw Error("Mission automation must not change the journal");},
      evaluateMissionProgress(_pilot, record){return record;},
      AGENT_DIALOGUE_BUTTON_COMPLETE: 22,
      getMissionTurnIn:()=>({kind:"complete",agentID:5,missionSequence:12}),
      getFleetSharePrompt:()=>null,
      async completeMission(pilot,agent,opts){actions.push(["turnIn",pilot,agent.agentID,opts.share]);return {success:true};},
    },
    tracking: { resolveCurrentDungeonForSession:()=>tracking }, visibility,
    warp(pilot,agent){assert.equal(pilot,session);assert.equal(agent,5);actions.push(["warp",agent]);return {success:true};},
    activateGate(pilot,gate){assert.equal(pilot,session);actions.push(["gate",gate]);},
  };
  const s={enabled:true,job:"pve",pveMode:"mission",pveClientReady:true,pveJob:null,pveMissionUseGates:true,pveMissionMaxJumps:2,pveMissionReturnMode:returnMode,pveMissionChainLimit:chainLimit};
  const pve=createPVE({root:"fixture",getSpace:()=>({getSceneForSession:()=>session.stationID ? null : scene}),
    getSession:()=>session,getState:()=>s,getFleet:()=>null,missionNative:deps,
    native:{scope:visibility.resolveEntityInteractionScope,local:visibility.canEntitiesInteractLocally,
      weapons:()=>[{item:{itemID:90},snapshot:{family:"laserTurret",durationMs:1000,optimalRange:5000,
        rawShotDamage:{em:100},activationEffectName:"fire"}}],health:()=>({shield:200}),type:()=>({}),
      drone:{isDroneEntity:entity=>entity?.kind==="drone"}},
    deployment:{routeAction(_session,_state,op,action,payload,destination){actions.push([action,destination]);op.route=payload;return true;},
      view(){throw Error("Mission view must not touch deployment");},idleAnchor:()=>null,cancelRequests(){},cleanup(){}},
    getDockedShip:()=>ship,clock:()=>now,logError:()=>{},save:()=>""});
  s.pveMissionStart = pve.prepareMissionStart(session,s,ship);
  return { session, ship, s, scene, track, deps, pve, progress, actions, records,
    tick(ms=0){now+=ms;pve.tick(session,s,session.stationID?null:scene,ship,now);},
    setRecord(value){records[5]=value;},
    arrive(){tracking=track;ship.scope={valid:true,scoped:true,hasDungeonScope:true,dungeonInstanceID:700};},
    npc(id, overrides={}) {scene.dynamicEntities.set(id,{itemID:id,kind:"ship",gridKey:"a",nativeNpc:true,
      dungeonSiteInstanceID:700,dungeonEncounterKey:"instance:700:wave",position:{x:100,y:0,z:0},...overrides});},
  };
}

test("the actual journal title and agent fill automatically for one accepted mission", () => {
  const f=fixture();
  const mission=createPVEMissions({native:f.deps});
  f.session.stationID=51;
  const accepted=mission.select(f.session,f.s);
  assert.equal(accepted.title,"Test mission");assert.equal(accepted.agentName,"Agent 5");
  assert.equal(accepted.key,"5:12:700");
  f.session.stationID=0;
  assert.deepEqual(mission.select(f.session,f.s),accepted);
  f.setRecord({...f.progress,runtimeStatus:"offered"});
  assert.throws(()=>mission.select(f.session,f.s),/Accept a combat mission/);
  f.setRecord({...f.progress,cargo:{typeID:1}});
  assert.throws(()=>mission.select(f.session,f.s),/no supported accepted combat mission/);
  f.setRecord({...f.progress,expiresAtFileTime:"116444736010000000"});
  assert.throws(()=>mission.select(f.session,f.s),/Accept a combat mission/);
  f.setRecord({...f.progress,objectiveCompleted:true});
  assert.throws(()=>mission.select(f.session,f.s),/already complete/);
  assert.deepEqual(f.actions,[]);
});

test("multiple missions need an exact selection and stale selections do not redirect the ship", () => {
  const f=fixture();
  const mission=createPVEMissions({native:f.deps});
  f.records[6]={...f.progress,agentID:6,missionSequence:13,dungeonInstanceID:701};
  assert.throws(()=>mission.select(f.session,f.s), /Choose an accepted combat mission/);
  assert.equal(mission.select(f.session,f.s,"6:13:701").agentID,6);
  assert.throws(()=>mission.select(f.session,f.s,"5:99:700"), /no longer available/);
  f.setRecord({...f.progress,missionSequence:14});
  f.tick();
  assert.equal(f.s.pveJob,null);assert.equal(f.s.enabled,false);
  assert.match(f.s.pveStatus, /accepted mission changed/);
  assert.deepEqual(f.actions,[]);
});

test("automation binds to the boarded ship and refuses a capsule or ship change before departure", () => {
  const f=fixture();
  assert.throws(()=>f.pve.prepareMissionStart(f.session,f.s,{...f.ship,groupID:29}), /Board your combat ship/);
  f.session.shipID=401;
  f.tick();
  assert.equal(f.s.pveJob,null);assert.equal(f.s.enabled,false);
  assert.match(f.s.pveStatus, /intended combat ship/);
  assert.deepEqual(f.actions,[]);
});

test("completion before departure stops the job without moving the ship", () => {
  const f=fixture();
  f.setRecord({...f.progress,objectiveCompleted:true});
  f.tick();
  assert.equal(f.s.pveJob,null);assert.equal(f.s.enabled,false);
  assert.match(f.s.pveStatus, /objective complete/);
  assert.deepEqual(f.actions,[]);
});

test("a ship parked at an unmaterialized bookmark resumes if the native warp call finds its pocket", () => {
  const f=fixture();
  f.session.stationID=0;f.scene.systemID=20;
  f.deps.warp=()=>{f.arrive();return {success:false,errorMsg:"WARP_DISTANCE_TOO_CLOSE"};};
  f.tick();
  assert.equal(f.s.pveJob.phase,"engaging");
  assert.equal(f.s.enabled,true);
});

test("mission combat reuses PvE weapons and navigation, refuses unrelated targets, and stops on native completion", () => {
  const f=fixture();
  f.tick();
  assert.equal(f.s.pveJob.phase,"undocking");
  assert.equal(f.pve.view(f.session,f.s).job.mission.title,"Test mission");
  f.session.stationID=0;
  f.tick(5);f.tick(3000);
  const op=f.s.pveJob;
  assert.equal(op.phase,"routeMission");
  assert.throws(()=>f.pve.action(f.session,f.s,op.id,"authorizeRoute",{nonce:op.nonce,systems:[10,11,12,20]}),/jump limit/);
  assert.equal(f.pve.action(f.session,f.s,op.id,"authorizeRoute",{nonce:op.nonce,systems:[10,20]}).authorized,true);
  f.scene.systemID=20;f.tick(1000);
  assert.equal(op.phase,"warpMission");
  assert.deepEqual(f.actions.at(-1),["warp",5]);
  f.arrive();
  f.npc(91,{dungeonSiteInstanceID:701});
  f.npc(92,{gridKey:"another"});
  f.npc(93,{nativeNpc:false});
  f.npc(94);
  f.tick(1000);f.tick(1000);
  assert.deepEqual(f.actions.filter(a=>Array.isArray(a)&&["lock","fire"].includes(a[0])),[["lock",94],["fire",94]]);
  assert.equal(f.pve.action(f.session,f.s,op.id,"authorizeOrbit",{nonce:op.nonce}).authorized,true);
  assert.equal(f.pve.allowNavigation(f.session,"orbit",{targetID:94,range:5000}),true);
  f.scene.dynamicEntities.clear();
  f.tick(1000);
  assert.equal(f.s.enabled,true,"Empty grid alone must not complete a mission");
  f.setRecord({...f.progress,runtimeStatus:"accepted",objectiveCompleted:true});
  f.tick(2000);
  assert.equal(f.s.pveJob,null);assert.equal(f.s.enabled,false);
  assert.match(f.s.pveStatus,/objective complete/);
});

function finishPocket(f) {
  f.session.stationID=0;f.scene.systemID=20;
  f.tick();f.arrive();f.tick(2000);
  f.setRecord({...f.progress,objectiveCompleted:true});
  f.tick(2000);
  assert.equal(f.s.pveJob?.phase,"returning");
  return f.s.pveJob;
}

test("the return uses the route cap, waits for drones, grants only the issuing station, and docks for manual turn-in", () => {
  const f=fixture("dock"),op=finishPocket(f);
  const action=(kind,payload={})=>f.pve.action(f.session,f.s,op.id,kind,{nonce:op.nonce,...payload});
  assert.equal(op.home.stationID,50);
  f.scene.dynamicEntities.set(119,{kind:"drone",ownerID:1,controllerID:400});f.scene.droneEntityIDs.add(119);
  assert.equal(action("authorizeRoute",{systems:[20,10]}).authorized,false);
  f.scene.droneEntityIDs.clear();f.scene.dynamicEntities.clear();
  assert.throws(()=>action("authorizeRoute",{systems:[20,19,18,10]}),/jump limit/);
  assert.equal(action("authorizeRoute",{systems:[20,10]}).authorized,true);
  assert.deepEqual(f.actions.at(-1),["authorizeRoute",10]);
  f.scene.systemID=10;
  f.scene.staticEntitiesByID.set(50,{itemID:50,kind:"station"});
  const warpArgs={targetID:50,warpType:"item",minRange:0,fleet:false};
  assert.equal(action("authorizeWarp").authorized,true);
  assert.equal(f.pve.allowNavigation(f.session,"warp",{...warpArgs,targetID:51}),false);
  assert.equal(f.pve.allowNavigation(f.session,"warp",warpArgs),true);
  assert.equal(f.pve.allowNavigation(f.session,"warp",warpArgs),false);
  assert.equal(action("authorizeDock").authorized,true);
  assert.equal(f.pve.allowNavigation(f.session,"dock",{targetID:50}),true);
  f.session.stationID=50;f.tick();
  assert.match(f.s.pveStatus,/Docked at the issuing agent/);
  assert.equal(f.s.pveJob,null);
  assert.ok(!f.actions.some(a=>a[0]==="turnIn"));
});

test("auto turn-in runs once after docking and leaves the fleet-share choice to the pilot", async () => {
  for (const fleetPrompt of [false,true]) {
    const f=fixture("turnIn"),op=finishPocket(f);
    if(fleetPrompt)f.deps.records.getFleetSharePrompt=()=>({});
    f.scene.systemID=10;f.session.stationID=50;
    f.tick();f.tick();
    assert.equal(op.phase,"turningIn");
    await new Promise(setImmediate);
    assert.equal(f.s.enabled,false);
    assert.equal(f.actions.filter(a=>a[0]==="turnIn").length,fleetPrompt?0:1);
    assert.match(f.s.pveStatus,fleetPrompt?/manually/:/turned in/);
  }
});

test("target and gate scans share the native bubble without iterating the system maps", () => {
  const f=fixture();
  const mission=createPVEMissions({native:f.deps});
  const selected=mission.select(f.session,f.s);
  f.npc(90);f.npc(91,{gridKey:"elsewhere"});
  const own=[f.scene.getEntityByID(90)];
  f.scene.getEntitiesInGridBubble=grid=>{assert.equal(grid,"a");return own;};
  f.scene.dynamicEntities.values=()=>{throw Error("No full-scene scan");};
  f.scene.staticEntitiesByID.values=f.scene.dynamicEntities.values;
  assert.deepEqual(mission.targets(selected,f.scene,f.ship).map(e=>e.itemID),[90]);
});

test("gates are used only if unique, forward and native-unlocked", () => {
  const f=fixture();
  f.tick();f.session.stationID=0;f.scene.systemID=20;f.tick(1000);f.tick(3000);f.arrive();f.tick(1000);
  f.track.instance.gateStatesByKey.one={ state:"locked",destinationRoomKey:"room:2" };
  const gate={itemID:95,gridKey:"a",dungeonMaterializedGate:true,dungeonSiteInstanceID:700,dungeonGateKey:"one",
    dungeonGateSourceRoomKey:"room:1",dungeonGateDestinationRoomKey:"room:2",position:{x:3500,y:0,z:0}};
  f.scene.staticEntitiesByID.set(95,gate);
  f.tick(7000);
  assert.match(f.s.pveStatus,/unlocked/);
  f.track.instance.gateStatesByKey.one.state="unlocked";
  f.tick(1000);
  assert.deepEqual(f.actions.at(-1),["follow",95]);
  f.ship.position.x=3450;
  f.tick(1000);
  assert.deepEqual(f.actions.at(-1),["gate",95]);
  f.track.roomKey="room:2";f.tick(1000);
  assert.ok(f.s.pveJob.visitedRooms.has("room:2"));
});

test("mission settings round-trip and enforce jump and boolean types", () => {
  const current=featurePreferences({job:"pve"});
  const next=featureRequest({job:"pve",pveMode:"mission",pveMissionUseGates:false,pveMissionMaxJumps:0},current);
  assert.equal(next.pveMode,"mission");assert.equal(next.pveMissionMaxJumps,0);assert.equal(next.pveMissionUseGates,false);
  assert.equal(next.pveMissionReturnMode,"dock");
  assert.equal(featureRequest({pveMissionReturnMode:"turnIn"},current).pveMissionReturnMode,"turnIn");
  assert.throws(()=>featureRequest({pveMissionReturnMode:"other"},current),/Invalid/);
  const legacy = featurePreferences({pveMode:"mission",pveMissionAgent:"Old agent",pveMissionAutoAccept:true});
  assert.equal(legacy.pveMode,"mission");assert.ok(!Object.hasOwn(legacy,"pveMissionAutoAccept"));
  assert.throws(()=>featureRequest({pveMissionMaxJumps:51},current),/Invalid/);
  assert.throws(()=>featureRequest({pveMissionUseGates:1},current),/Invalid/);
});

function chainFixture(limit=1) {
  const f=fixture("turnIn",limit);
  f.records[6]={...f.progress,agentID:6,missionSequence:13,dungeonInstanceID:701};
  f.deps.records.completeMission=async(pilot,agent,opts)=>{
    f.actions.push(["turnIn",pilot,agent.agentID,opts.share]);
    f.records[agent.agentID]={...f.records[agent.agentID],runtimeStatus:"completed"};return {success:true};
  };
  return f;
}
function dockForTurnIn(f) {
  const op=finishPocket(f);f.session.stationID=50;f.scene.systemID=10;f.tick();return op;
}
const settle=()=>new Promise(setImmediate);
test("Phase 3 chain uses a fresh nonce, same job, exact next accepted mission and consumes budget",async()=>{
  const f=chainFixture(),op=dockForTurnIn(f),old=op.nonce;
  f.tick();await settle();const next=f.s.pveJob;
  assert.ok(next);assert.notEqual(next,op);assert.equal(next.id,op.id);assert.notEqual(next.nonce,old);
  assert.equal(next.mission.agentID,6);assert.equal(next.phase,"undocking");assert.equal(next.chainRemaining,0);
  assert.equal(next.home,undefined);assert.equal(next.route,undefined);assert.equal(f.s.pveInterrupted,true);
  assert.equal(f.pve.action(f.session,f.s,next.id,"authorizeUndock",{nonce:old}).authorized,false);
  assert.equal(f.pve.action(f.session,f.s,next.id,"authorizeUndock",{nonce:next.nonce}).authorized,true);
  assert.equal(f.actions.filter(a=>a[0]==="turnIn").length,1);
});
test("Phase 3 opt-in and durable confirmation: no chain after unconfirmed turn-in",async()=>{
  const f=chainFixture();f.deps.records.completeMission=async()=>({success:true});dockForTurnIn(f);await settle();
  assert.equal(f.s.pveJob,null);assert.equal(f.s.enabled,false);assert.match(f.s.pveStatus,/No unique next accepted mission/);
  const disabled=chainFixture(0);dockForTurnIn(disabled);await settle();assert.equal(disabled.s.pveJob,null);
});
test("Phase 3 cancellation during native promise cannot start another mission",async()=>{
  const f=chainFixture();let resolve;f.deps.records.completeMission=()=>new Promise(r=>{resolve=r;});
  dockForTurnIn(f);assert.equal(f.s.pveJob.phase,"turningIn");
  f.pve.stop(f.session,f.s,null,null);f.s.enabled=false;f.records[5].runtimeStatus="completed";resolve({success:true});await settle();
  assert.equal(f.s.pveJob,null);assert.equal(f.s.enabled,false);
});
test("Phase 3 native turn-in timeout stops without duplicate attempt or late resume",async()=>{
  const f=chainFixture();let resolve,calls=0;f.deps.records.completeMission=()=>{calls++;return new Promise(r=>{resolve=r;});};
  dockForTurnIn(f);f.tick(30_000);f.pve.heartbeat(f.session,f.s,f.s.pveJob.id);f.tick(30_000);
  assert.equal(f.s.pveJob,null);assert.match(f.s.pveStatus,/turn-in timed out/);assert.equal(calls,1);
  resolve({success:true});await settle();assert.equal(f.s.pveJob,null);
});
test("Phase 3 chain departure has a five minute deadline",async()=>{
  const f=chainFixture();dockForTurnIn(f);await settle();assert.ok(f.s.pveJob.chained);
  for(let i=0;i<10;i++){f.pve.heartbeat(f.session,f.s,f.s.pveJob.id);f.tick(30_000);}
  assert.equal(f.s.pveJob,null);assert.match(f.s.pveStatus,/departure timed out/);
});
test("Phase 3 next mission must be unique, at the same station, supported and not expired",()=>{
  const f=chainFixture(),mission=createPVEMissions({native:f.deps});const prior=mission.select(f.session,f.s,"5:12:700");
  f.records[5].runtimeStatus="completed";assert.equal(mission.nextAccepted(f.session,f.s,prior).agentID,6);
  const agentLookup=f.deps.agents.getAgentByID;f.deps.agents.getAgentByID=id=>({...agentLookup(id),stationID:51});
  assert.equal(mission.nextAccepted(f.session,f.s,prior),null);f.deps.agents.getAgentByID=agentLookup;
  f.records[6].expiresAtFileTime="9".repeat(100);assert.equal(mission.nextAccepted(f.session,f.s,prior),null);
  delete f.records[6].expiresAtFileTime;f.records[6].cargo={typeID:1};assert.equal(mission.nextAccepted(f.session,f.s,prior),null);delete f.records[6].cargo;
  f.records[5]={...f.progress,missionSequence:99,dungeonInstanceID:999,runtimeStatus:"accepted"};assert.equal(mission.nextAccepted(f.session,f.s,prior),null);
});
test("Phase 3 chain limit defaults off, validates, persists in job profiles and matches manifest",()=>{
  const {captureProfile,switchProfile}=require("../lib/jobProfiles");const old=featurePreferences({job:"pve"});assert.equal(old.pveMissionChainLimit,0);
  for(const invalid of [-1,11,1.5,"2",true])assert.throws(()=>featureRequest({pveMissionChainLimit:invalid},old),/Invalid mission chain limit/);
  const next=featureRequest({pveMissionChainLimit:3},old);const saved=captureProfile(next);assert.equal(switchProfile({job:"pve"},{...old,job:"mining",jobProfiles:{pve:saved}}).pveMissionChainLimit,3);
  assert.equal(require("../evejs-launcher.mod.json").settings.fields.find(f=>f.id==="pveMissionChainLimit").default,0);
});

test("Phase 3 chained undock rechecks boarded combat ship",async()=>{
  const f=chainFixture();dockForTurnIn(f);await settle();const next=f.s.pveJob;f.ship.groupID=29;
  assert.equal(f.pve.action(f.session,f.s,next.id,"authorizeUndock",{nonce:next.nonce}).authorized,false);
});
