"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { createController } = require("../lib/controller");
const { installHUD } = require("../lib/hud");
const { createDroneLaunch } = require("../lib/droneLaunch");
const { createRatDefense } = require("../lib/ratDefense");

function fixture({ enabled = false, ready = true, rats = false, store = null } = {}) {
  const messages = [], errors = [], groupRequests = [], recalls = [], attacks = [];
  const ship = { itemID: 10, kind: "ship", mode: "STOP" };
  const session = { characterID: 42, shipID: 10,
    sendNotification(name, type, args) {
      if (name === "OnAutoMiningLaunchDrones") messages.push(JSON.parse(args[0]));
      if (name === "OnAutoMiningRatGroups") groupRequests.push(JSON.parse(args[0]));
    } };
  const entities = new Map(rats ? [[90, { itemID: 90, kind: "ship", nativeNpc: true,
    operatorKind: "asteroidBeltRat" }]] : []);
  const scene = { getShipEntityForSession: () => ship, sessions: new Map([[42, session]]),
    dynamicEntities: entities, getEntityByID: id => entities.get(id), getGridBubbleIDForEntity: () => 23 };
  const api = { surveyGrid: () => "belt", surveyResource: () => 99, miningSite: () => true,
    modules: () => [], candidates: () => [] };
  const preferences = store || { get: () => ({ enabled, launchDrones: false }), save() {} };
  const getSpace = () => ({ getSceneForSession: () => scene });
  const ratDefense = rats ? createRatDefense("unused", { getAPI: () => api,
    drones: createDroneLaunch({ getAPI: () => api, getSpace, pendingDeparture: () => false }),
    native: { isDroneEntity: entity => entity?.kind === "drone", DRONE_COMMAND_RETURN_BAY: "RETURN_BAY",
      DRONE_COMMAND_ENGAGE: "ENGAGE", commandEngage(_, ids, target) {
        attacks.push([ids,target]);
        for (const id of ids) Object.assign(entities.get(id), {droneCommand:"ENGAGE",targetID:target});
        return { type: "dict", entries: [] };
      },
      commandReturnBay(_, ids) {
        recalls.push(ids);
        for (const id of ids) entities.get(id).droneCommand="RETURN_BAY";
        return { type: "dict", entries: [] };
      } } }) : null;
  const controller = createController(() => api, () => ({ getSceneForSession: () => scene }),
    error => errors.push(error), preferences, null, null, null, null, { ratDefense });
  class MiningScanService {}
  installHUD(MiningScanService, controller, () => []);
  const service = new MiningScanService();
  const rpc = (method, ...args) => {
    const response = JSON.parse(service["Handle_" + method](args, session));
    assert.equal(response.success, true, JSON.stringify(response));
    return response;
  };
  if (ready) rpc("AutoMiningDronesReady");
  const save = key => {
    const snap = rpc("AutoMiningGetState", false);
    return rpc("AutoMiningSetSettings", Buffer.from(JSON.stringify({ revision: snap.revision,
      settings: { ...snap.settings, launchDrones: true, droneGroupKey: key,
        ...(rats ? { ratDefenseEnabled: true, ratMiningGroupKey: key,
          ratFighterGroupKey: '["Fighters","native-id"]' } : {}) } })));
  };
  return { rpc, save, messages, controller, scene, ship, session, errors, groupRequests, entities, recalls, attacks, api };
}

const fighters = '["Defense","456"]';
function configure(f, overrides={}) {
  const snap=f.rpc("AutoMiningGetState", false);
  return f.rpc("AutoMiningSetSettings",Buffer.from(JSON.stringify({profileJob:"mining",revision:snap.revision,
    settings:{...snap.settings,launchDrones:false,droneGroupKey:"",mineDrones:false,ratDefenseEnabled:true,
      ratFighterGroupKey:fighters,ratMiningGroupKey:"",...overrides}})));
}
const tick=(f,ms)=>f.controller.tick(f.scene,ms);
const respond=(f,extra={})=>f.rpc("AutoMiningRatGroups",JSON.stringify({
  ...f.groupRequests.at(-1),miningIDs:[],fighterIDs:[21],...extra}));
const drone=(id,ownerID=42,controllerID=10)=>({itemID:id,kind:"drone",ownerID,controllerID,droneCommand:"IDLE"});

function installPilotRecall(f) {
  const {installManualDroneRecall}=require("../lib/manualModules");
  const runtime={isDroneEntity:e=>e.kind==="drone",DRONE_COMMAND_RETURN_BAY:"RETURN_BAY",
    normalizeDroneIDList:x=>x.items};
  class Entity {
    Handle_CmdReturnBay([raw],session) {
      assert.equal(session,f.session);
      for (const id of raw.items) if (f.entities.has(id)) f.entities.get(id).droneCommand="RETURN_BAY";
      return this.result;
    }
    Handle_CmdReturnHome() {return {type:"dict",entries:[]};}
  }
  assert(installManualDroneRecall(Entity,f.controller,()=>runtime));
  const instance=new Entity();
  return (ids,entries=[])=>{
    instance.result={type:"dict",entries};
    assert.equal(instance.Handle_CmdReturnBay([{type:"list",items:ids}],f.session),instance.result);
  };
}

test("manual bay recall cancels old grants and holds rat response across a redirect, station, gate and same belt",()=>{
  const f=fixture({rats:true}),recall=installPilotRecall(f);
  let grid=10,resource=100,now=1000;
  f.scene.systemID=300; f.api.surveyGrid=()=>grid; f.api.surveyResource=()=>resource;
  f.entities.set(100,{itemID:100,beltID:500});
  configure(f); f.rpc("AutoMiningControl","on"); tick(f,now); respond(f); tick(f,now+=1000);
  const first=f.messages.shift();
  assert.equal(first.kind,"ratFighters");
  f.entities.set(21,drone(21)); recall([21,22],[[22,"failed"]]); f.entities.delete(21);
  const held=()=>{
    assert.match(f.rpc("AutoMiningGetState",false).ratStatus,/Drones recalled/);
    assert.deepEqual(f.messages,[]); assert.equal(f.groupRequests.length,1);
  };
  held(); assert.throws(()=>f.controller.droneClaim(f.session,first.id),/no longer/);
  f.ship.pendingWarp={};tick(f,now+=1000);f.ship.pendingWarp=null;
  tick(f,now+=1000); tick(f,now+=60000);held();
  const fly=(where,ore,block)=>{
    f.ship.mode="WARP"; tick(f,now+=1000);
    f.ship.mode="STOP";grid=where;resource=ore;
    f.scene.staticEntities=block?[{kind:block}]:[];tick(f,now+=1000);
  };
  fly(11,101,"station");held(); fly(12,101,"stargate");held(); fly(13,null);held();
  fly(10,101); held();
  f.entities.set(102,{itemID:102,beltID:500});fly(15,102);held();
  f.entities.set(103,{itemID:103,beltID:501});fly(16,103);
  assert.equal(f.groupRequests.length,2);
  respond(f);tick(f,now+=1000);
  assert.equal(f.messages.length,1);assert.equal(f.messages[0].kind,"ratFighters");
  assert.equal(f.controller.droneClaim(f.session,f.messages[0].id).groupKey,fighters);
  assert.deepEqual(f.errors,[]);
});

test("HUD Apply leaves a manual hold in place, Start / Resume rechecks the same belt and releases it once",()=>{
  const f=fixture({rats:true}),recall=installPilotRecall(f);
  f.scene.systemID=300;
  configure(f); f.rpc("AutoMiningControl","on"); tick(f,1000); respond(f); tick(f,2000);
  const old=f.messages.shift();
  f.entities.set(21,drone(21));recall([21]);f.entities.delete(21);
  configure(f);tick(f,45000);
  assert.match(f.rpc("AutoMiningGetState",false).ratStatus,/Drones recalled/);
  assert.equal(f.messages.length,0); assert.equal(f.groupRequests.length,1);
  f.rpc("AutoMiningControl","on");tick(f,46000);
  assert.equal(f.groupRequests.length,2);
  respond(f);tick(f,47000);tick(f,48000);
  assert.deepEqual(f.messages.map(x=>x.kind),["ratFighters"]);
  assert.throws(()=>f.controller.droneClaim(f.session,old.id),/no longer/);
  assert.equal(f.controller.droneClaim(f.session,f.messages[0].id).groupKey,fighters);
  assert.deepEqual(f.errors,[]);
});

test("Start / Resume releases a manual hold but cannot authorize drones during travel",()=>{
  const f=fixture(),recall=installPilotRecall(f);
  f.scene.systemID=300; f.save(fighters);f.rpc("AutoMiningControl","on");tick(f,1000);
  f.messages.length=0;f.entities.set(21,drone(21));recall([21]);f.entities.delete(21);
  f.ship.pendingWarp={};tick(f,2000);f.rpc("AutoMiningControl","on");tick(f,3000);
  f.ship.mode="WARP";f.ship.pendingWarp=null;tick(f,4000);assert.equal(f.messages.length,0);
  f.ship.mode="STOP";tick(f,6000);tick(f,7000);
  assert.deepEqual(f.messages.map(x=>x.kind),["arrival"]);
  assert.deepEqual(f.errors,[]);
});

test("rejected, foreign and disconnected recalls cannot pause another pilot",()=>{
  const f=fixture({rats:true}),recall=installPilotRecall(f);
  configure(f); f.rpc("AutoMiningControl","on");tick(f,1000);
  f.entities.set(21,drone(21)); f.entities.set(22,drone(22,99));f.entities.set(23,drone(23,42,99));
  recall([21],[[21,"rejected"]]);recall([22,23,24]);
  f.session._characterControlDisconnected=true;recall([21]);f.session._characterControlDisconnected=false;
  assert.doesNotMatch(f.rpc("AutoMiningGetState",false).ratStatus,/Drones recalled/);
  assert.deepEqual(f.errors,[]);
});

test("Mining with only combat drones saves, launches on rats, engages split drones, recalls and rearms",()=>{
  const f=fixture({rats:true}),rat=f.entities.get(90);
  f.entities.delete(90);
  f.entities.set(80,{...rat,itemID:80,operatorKind:"ambientTraffic",bounty:4000});
  const prefs=configure(f).settings;
  assert.equal(prefs.ratMiningGroupKey,"");assert.equal(prefs.ratFighterGroupKey,fighters);
  assert.equal(prefs.launchDrones,false);assert.equal(prefs.mineDrones,false);
  f.rpc("AutoMiningControl","on");tick(f,1000);
  assert.deepEqual([f.groupRequests,f.messages],[[],[]]);
  f.entities.set(90,rat);tick(f,2000);
  assert.equal(f.groupRequests[0].miningKey,"");assert.equal(f.groupRequests[0].fighterKey,fighters);
  assert.throws(()=>respond(f,{miningIDs:[33]}),/Invalid drone group membership/);
  respond(f);assert.throws(()=>respond(f),/expired/);
  tick(f,3000);assert.equal(f.messages.length,1);
  const grant=f.messages[0];assert.equal(grant.kind,"ratFighters");
  assert.equal(f.rpc("AutoMiningDroneClaim",grant.id).groupKey,fighters);
  for(const d of [drone(21),drone(22),drone(23,43),drone(24,42,11),drone(25)])f.entities.set(d.itemID,d);
  f.rpc("AutoMiningDroneResult",grant.id,"2 drones visible",[21,22,23,24]);
  tick(f,4000);tick(f,5000);
  assert.deepEqual(f.attacks,[[[21,22],90]]);
  f.entities.delete(90);tick(f,6000);tick(f,10000);assert.deepEqual(f.recalls,[]);
  tick(f,11000);tick(f,12000);assert.deepEqual(f.recalls,[[21,22]]);
  f.entities.delete(21);f.entities.delete(22);tick(f,13000);tick(f,16000);
  assert.equal(f.rpc("AutoMiningGetState",false).ratStatus,"No rats on this mining grid.");
  assert.equal(f.messages.length,1);
  f.entities.set(90,rat);tick(f,17000);respond(f,{fighterIDs:[22]});tick(f,18000);
  assert.deepEqual(f.messages.map(x=>x.kind),["ratFighters","ratFighters"]);
  assert.deepEqual(f.errors,[]);
});

test("Mining still protects group choices and ignores stale or revoked requests",()=>{
  const f=fixture({rats:true});
  for(const change of [{ratFighterGroupKey:""},{ratMiningGroupKey:fighters},{mineDrones:true},
    {ratMiningGroupKey:"junk"},{ratFighterGroupKey:"junk"},{launchDrones:true}])
    assert.throws(()=>configure(f,change),/group/i);
  configure(f,{ratDefenseEnabled:false,ratFighterGroupKey:""});
  f.rpc("AutoMiningControl","on");tick(f,1000);assert.equal(f.groupRequests.length,0);
  configure(f);tick(f,2000);
  assert.throws(()=>respond(f,{characterID:41}),/expired/);
  assert.throws(()=>respond(f,{shipID:11}),/expired/);
  respond(f);tick(f,3000);
  const id=f.messages[0].id;configure(f,{ratDefenseEnabled:false});
  assert.throws(()=>f.rpc("AutoMiningDroneClaim",id),/no longer authorized/);
  tick(f,4000);assert.equal(f.messages.length,1);
});

test("fighter-only encounters reject late grants during warp or once the threat clears",()=>{
  for(const reason of ["warp","clear"]){
    const f=fixture({rats:true});configure(f);f.rpc("AutoMiningControl","on");tick(f,1000);
    respond(f);tick(f,2000);const id=f.messages[0].id;
    if(reason==="warp")f.ship.pendingWarp=true;else f.entities.delete(90);
    assert.throws(()=>f.rpc("AutoMiningDroneClaim",id),/no longer authorized|situation changed/);
    tick(f,3000);tick(f,8000);
    assert.equal(f.messages.length,1);assert.deepEqual(f.attacks,[]);
  }
});

test("a claimed fighter launch that reports after the rat dies is still recovered",()=>{
  const f=fixture({rats:true});configure(f);f.rpc("AutoMiningControl","on");
  tick(f,1000);respond(f);tick(f,2000);
  const id=f.messages[0].id;f.rpc("AutoMiningDroneClaim",id);
  f.entities.delete(90);tick(f,3000);tick(f,8000);
  assert.deepEqual(f.recalls,[]);
  f.entities.set(26,drone(26));f.rpc("AutoMiningDroneResult",id,"1 visible",[26]);
  tick(f,9000);assert.deepEqual(f.recalls,[[26]]);
  f.entities.delete(26);tick(f,10000);
  assert.equal(f.messages.length,1);assert.deepEqual(f.attacks,[]);
  assert.equal(f.rpc("AutoMiningGetState",false).ratStatus,"No rats on this mining grid.");
});

test("fighters selected for ordinary arrival stay out after combat, even without miners",()=>{
  const f=fixture({rats:true});configure(f,{launchDrones:true,droneGroupKey:fighters});
  f.rpc("AutoMiningControl","on");tick(f,1000);respond(f);tick(f,2000);
  f.rpc("AutoMiningDroneClaim",f.messages[0].id);f.entities.set(21,drone(21));
  f.rpc("AutoMiningDroneResult",f.messages[0].id,"1 visible",[21]);tick(f,3000);
  f.entities.delete(90);tick(f,4000);tick(f,9000);
  assert.deepEqual(f.recalls,[]);assert.equal(f.messages.length,1);
  assert.match(f.rpc("AutoMiningGetState",false).ratStatus,/stays out/);
});

test("fighter-only selection survives a new preference store without affecting another pilot",()=>{
  const fs=require("node:fs"), path=require("node:path"), {createPreferences}=require("../lib/preferences");
  const root=fs.mkdtempSync(path.join(require("node:os").tmpdir(),"am-fighters-")),file=path.join(root,"prefs.json");
  try{
    configure(fixture({rats:true,store:createPreferences(file)}));
    const reopened=createPreferences(file);
    const f=fixture({rats:true,store:reopened});
    const prefs=f.rpc("AutoMiningGetState",false).settings;
    assert.equal(prefs.ratDefenseEnabled,true);assert.equal(prefs.ratFighterGroupKey,fighters);
    assert.equal(prefs.ratMiningGroupKey,"");assert.equal(reopened.get(43).ratDefenseEnabled,false);
    assert.equal(reopened.get(43).ratFighterGroupKey,"");
  }finally{fs.unlinkSync(file);fs.rmdirSync(root);}
});

for (const enabled of [false, true]) {
  test(`HUD save then Start / Resume arms launch at the current belt (previous enabled=${enabled})`, () => {
    const f = fixture({ enabled });
    f.save('["Miners","native-id"]');
    const response = f.rpc("AutoMiningControl", Buffer.from("on"));
    assert.equal(response.enabled, true);
    f.controller.tick(f.scene, 1000);
    assert.equal(f.messages.length, 1);
    assert.equal(f.rpc("AutoMiningDroneClaim", f.messages[0].id).groupKey, '["Miners","native-id"]');
    assert.deepEqual(f.errors, []);
  });
}

test("Start / Resume retries a failed earlier launch here without requiring travel", () => {
  const f = fixture();
  f.save('["Miners","previous-id"]');
  f.rpc("AutoMiningControl", "on");
  f.controller.tick(f.scene, 1000);
  f.rpc("AutoMiningDroneResult", f.messages[0].id, "Selected drone group is unavailable.", []);
  f.save('["Miners","recreated-native-id"]');
  f.rpc("AutoMiningControl", "on");
  f.controller.tick(f.scene, 2000);
  assert.equal(f.messages.length, 2);
  assert.notEqual(f.messages[0].id, f.messages[1].id);
  assert.equal(f.messages[1].groupKey, '["Miners","recreated-native-id"]');
  assert.equal(f.rpc("AutoMiningDroneClaim", f.messages[1].id).groupKey, f.messages[1].groupKey);
  assert.deepEqual(f.errors, []);
});

test("Start / Resume remains armed until client readiness and landing, then sends once", () => {
  const f = fixture({ ready: false });
  f.save('["Miners","native-id"]');
  f.rpc("AutoMiningControl", "on");
  f.controller.tick(f.scene, 1000);
  assert.equal(f.messages.length, 0);
  f.ship.pendingWarp = true;
  f.rpc("AutoMiningDronesReady");
  f.controller.tick(f.scene, 2000);
  assert.equal(f.messages.length, 0);
  f.ship.pendingWarp = false;
  f.ship.mode = "WARP";
  f.controller.tick(f.scene, 3000);
  assert.equal(f.messages.length, 0);
  f.ship.mode = "STOP";
  f.controller.tick(f.scene, 4000);
  assert.equal(f.messages.length, 1);
  assert.deepEqual(f.errors, []);
});

test("Start / Resume at a live rat prioritizes fighters, then restores miners after the encounter", () => {
  const f = fixture({ enabled: true, rats: true });
  const minerKey = '["Miners","native-id"]';
  f.save(minerKey);
  f.rpc("AutoMiningControl", "on");
  f.controller.tick(f.scene, 1000);
  assert.equal(f.messages.length, 0, "arrival miners must not bypass enabled rat response");
  assert.equal(f.groupRequests.length, 1);
  f.rpc("AutoMiningRatGroups", JSON.stringify({ ...f.groupRequests[0], miningIDs: [11], fighterIDs: [21] }));
  f.controller.tick(f.scene, 2000);
  assert.equal(f.messages.length, 1);
  assert.equal(f.messages[0].kind, "ratFighters");
  f.rpc("AutoMiningDroneClaim", f.messages[0].id);
  f.entities.set(21, { itemID: 21, kind: "drone", ownerID: 42, controllerID: 10, droneCommand: "ENGAGE", targetID: 90 });
  f.rpc("AutoMiningDroneResult", f.messages[0].id, "1 drone visible", [21]);
  f.entities.delete(90);
  f.controller.tick(f.scene, 3000);
  f.controller.tick(f.scene, 8000);
  assert.deepEqual(f.recalls, [[21]]);
  f.entities.delete(21);
  f.controller.tick(f.scene, 9000);
  assert.equal(f.messages.length, 2);
  assert.equal(f.messages[1].kind, "ratMiners");
  assert.equal(f.messages[1].groupKey, minerKey);
  assert.deepEqual(f.errors, []);
});
