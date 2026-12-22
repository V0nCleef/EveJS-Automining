"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
test('Lyra recall waits for confirmed bay inventory',async()=>{
  const f=fixture(),seen=require('./support/lyra.cjs')(f.session);
  const trip=f.run();seen();f.bay(1);await f.step();assert.equal(await trip,123);seen('drone/recall');
});

const { createDeparture, createTransportArrival, installNavigation } = require("../lib/departure");
const { createController } = require("../lib/controller");

function fixture() {
  let now = 0;
  const session = { characterID: 42, shipID: 10, socket: { destroyed: false } };
  const ship = { itemID: 10, mode: "STOP" }, drones = new Map(), items = new Map(), sleepers = [], events = [];
  const scene = { dynamicEntities: drones, droneEntityIDs: new Set(), getEntityByID: id => drones.get(id),
    getShipEntityForSession: () => ship, stop: () => events.push("stop") };
  const options = { enabled: true, hauling: false, stationID: 600 };
  const controller = { departureOptions: () => options, departureStarted: () => events.push("started"),
    departureProgress: (_, text) => events.push(text), departureEnded: (_, text, paused) => events.push({ text, paused }),
    cancelHaul: () => events.push("cancelHaul") };
  const runtime = { isDroneEntity: d => d?.kind === "drone", DRONE_COMMAND_RETURN_BAY: "RETURN_BAY",
    commandReturnBay(_, ids) { events.push(["recall", ...ids]); for (const id of ids) drones.get(id).droneCommand = "RETURN_BAY"; return { type: "dict", entries: [] }; } };
  const guard = createDeparture({ getSpace: () => ({ getSceneForSession: () => scene }), getDrones: () => runtime,
    getItem: id => items.get(id), bayFlag: () => 87, controller, userError: text => { throw Error(text); },
    clock: () => now, timeout: 3000, sleep: () => new Promise(resolve => sleepers.push(resolve)) });
  const f = { guard, session, scene, ship, drones, items, events, controller, options, runtime,
    add(id, extra = {}) { drones.set(id, { itemID: id, kind: "drone", controllerID: 10, ownerID: 42, droneCommand: "MINE", ...extra }); scene.droneEntityIDs.add(id); },
    bay(id) { drones.delete(id); scene.droneEntityIDs.delete(id); items.set(id, { itemID: id, ownerID: 42, locationID: 10, flagID: 87, quantity: 1 }); },
    async step(ms = 500) { now += ms; sleepers.splice(0).forEach(fn => fn()); await Promise.resolve(); await Promise.resolve(); },
    run(proceed = () => { events.push("travel"); return 123; }) { return guard.run(session, proceed); } };
  f.add(1); return f;
}

test("industrial core blocks travel even with recall disabled and no drones", async () => {
  const f = fixture(); f.drones.clear(); f.scene.droneEntityIDs.clear(); f.options.enabled = false;
  let ready = false; f.controller.prepareDeparture = () => ready;
  const pending = f.run();
  assert.equal(f.guard.pending(f.session), true);
  assert.equal(f.events.includes("travel"), false);
  ready = true; await f.step();
  assert.equal(await pending, 123);
  assert.equal(f.events.includes("travel"), true);
});

test("replaced core-wait departure can never execute its old destination", async () => {
  const f = fixture(); f.drones.clear(); f.scene.droneEntityIDs.clear();
  let ready = false; f.controller.prepareDeparture = () => ready;
  const old = f.run(() => f.events.push("old destination"));
  const failed = assert.rejects(old, /replaced/);
  const newer = f.run(() => f.events.push("new destination"));
  ready = true; await f.step(); await failed; await newer;
  assert.equal(f.events.includes("old destination"), false);
  assert.equal(f.events.includes("new destination"), true);
});

test("armor retreat orders recall but issues warp immediately", () => {
  const f = fixture(); f.options.retreatLayer = "armor"; f.options.haulID = "emergency";
  f.ship.shieldCapacity = 100; f.ship.armorHP = 100;
  f.ship.conditionState = { shieldCharge: 0.4, armorDamage: 0.75 };
  assert.equal(f.run(), 123);
  assert.equal(f.events.some(event => Array.isArray(event) && event[0] === "recall" && event[1] === 1), true);
  assert.equal(f.events.includes("travel"), true);
  assert.equal(f.events.includes("stop"), false);
});

test("shield retreat waits for drones, then leaves at shield loss even with drones outside", async () => {
  const f = fixture(); f.options.retreatLayer = "shield"; f.options.haulID = "emergency";
  f.ship.shieldCapacity = 100; f.ship.armorHP = 100;
  f.ship.conditionState = { shieldCharge: 0.25, armorDamage: 0 };
  const pending = f.run();
  assert.equal(f.events.includes("travel"), false);
  assert.equal(f.events.includes("stop"), false);
  f.ship.conditionState.shieldCharge = 0;
  await f.step(250); await pending;
  assert.equal(f.events.includes("travel"), true);
  assert.equal(f.drones.has(1), true);
});

test("shield retreat leaves on first armor damage or recall timeout", async () => {
  for (const cause of ["armor", "timeout"]) {
    const f = fixture(); f.options.retreatLayer = "shield"; f.options.haulID = "emergency";
    f.ship.shieldCapacity = 100; f.ship.armorHP = 100;
    f.ship.conditionState = { shieldCharge: 0.25, armorDamage: 0 };
    const pending = f.run();
    if (cause === "armor") f.ship.conditionState.armorDamage = 0.01;
    await f.step(cause === "timeout" ? 3000 : 250); await pending;
    assert.equal(f.events.includes("travel"), true, cause);
  }
});

test("recall waits for inventory-confirmed bay arrival; existing returns and other pilots stay untouched", async () => {
  const f = fixture(); f.add(2, { droneCommand: "RETURN_BAY" }); f.add(3, { ownerID: 99 });
  const pending = f.run(); assert.deepEqual(f.events.find(Array.isArray), ["recall", 1]);
  assert.ok(!f.events.includes("travel")); f.bay(1); await f.step(); assert.ok(!f.events.includes("travel"));
  f.bay(2); await f.step(); assert.equal(await pending, 123); assert.equal(f.guard.pending(f.session), false);
  assert.equal(f.events.filter(Array.isArray).length, 1); assert.equal(f.drones.get(3).droneCommand, "MINE");
});

test("disappearance or wrong inventory flag never counts as return to bay", async () => {
  for (const kind of ["missing", "cargo"]) {
    const f = fixture(), result = f.run(); const rejected = assert.rejects(result, /cannot be confirmed/);
    f.bay(1); if (kind === "missing") f.items.delete(1); else f.items.get(1).flagID = 5;
    await f.step(); await rejected; assert.ok(!f.events.includes("travel"));
  }
});

test("native recovered singleton rows resume the saved warp exactly once", async () => {
  const f = fixture(); f.add(2);
  const pending = f.run();
  f.bay(1); Object.assign(f.items.get(1), { quantity: -1, stacksize: 1, singleton: 1 });
  await f.step(); assert.ok(!f.events.includes("travel"));
  f.bay(2); Object.assign(f.items.get(2), { quantity: -1, stacksize: 1, singleton: 1 });
  await f.step(); assert.equal(await pending, 123);
  await f.step(); assert.equal(f.events.filter(e => e === "travel").length, 1);
});

test("Stop, disconnect, ship change, timeout, and new drone orders cancel delayed travel", async () => {
  for (const kind of ["stop", "disconnect", "ship", "timeout", "order", "haul"]) {
    const f = fixture(); if (kind === "haul") f.options.haulID = "A";
    const result = f.run(), rejected = assert.rejects(result, /cancelled|timed out|another order/i);
    if (kind === "stop") f.guard.cancel(f.session);
    if (kind === "disconnect") f.session.socket.destroyed = true;
    if (kind === "ship") f.session.shipID = 11;
    if (kind === "order") f.drones.get(1).droneCommand = "MINE";
    if (kind === "haul") f.options.haulID = undefined;
    await f.step(kind === "timeout" ? 4000 : 500); await rejected;
    assert.ok(!f.events.includes("travel")); assert.equal(f.guard.pending(f.session), false);
  }
});

test("replacement retains only latest command, and character change cannot pause the new character", async () => {
  const f = fixture(), old = f.run(() => assert.fail("Stale travel"));
  const rejected = assert.rejects(old, /replaced/);
  const current = f.run(() => "new destination"); f.bay(1); await f.step();
  await rejected; assert.equal(await current, "new destination");
  const g = fixture(), changed = g.run(), rejectedChange = assert.rejects(changed, /change/);
  g.session.characterID = 43; await g.step(); await rejectedChange;
  assert.equal(g.events.filter(e => e?.paused === true).length, 0);
});

test("newly launched drones join the same wait; recall refusal fails closed", async () => {
  const f = fixture(), result = f.run(); f.add(2); f.bay(1); await f.step();
  assert.ok(!f.events.includes("travel")); assert.deepEqual(f.events.filter(Array.isArray).at(-1), ["recall", 2]);
  f.bay(2); await f.step(); assert.equal(await result, 123);
  const g = fixture(); g.runtime.commandReturnBay = () => ({ type: "dict", entries: [[1, "denied"]] });
  await assert.rejects(g.run(), /refused/); assert.ok(!g.events.includes("travel"));
});

test("no-drone and disabled paths preserve synchronous native return/error behavior", () => {
  const f = fixture(); f.options.enabled = false;
  assert.equal(f.run(() => 456), 456); assert.ok(!f.events.includes("started"));
  f.options.enabled = true; f.bay(1);
  const error = Error("Native docking refusal"); assert.throws(() => f.run(() => { throw error; }), e => e === error);
});

test("navigation wrappers preserve arguments, receiver, native docking result and native errors", async () => {
  const f = fixture(); const kwargs = { minRange: 5000 }, context = { callID: 1 };
  class Service {
    Handle_CmdDock(...args) { assert.equal(this, service); assert.deepEqual(args, [[600, 10], f.session, kwargs, context]); return 123456789n; }
    Handle_CmdWarpToStuff() { throw nativeError; }
    Handle_CmdStop() { return "stopped"; }
  }
  const service = new Service(), nativeError = Error("native warp refusal");
  installNavigation(Service, f.controller, f.guard);
  const dock = service.Handle_CmdDock([600, 10], f.session, kwargs, context);
  f.bay(1); await f.step(); assert.equal(await dock, 123456789n);
  assert.throws(() => service.Handle_CmdWarpToStuff([], f.session), e => e === nativeError);
  f.add(2); const warp = service.Handle_CmdWarpToStuff([], f.session), rejected = assert.rejects(warp, /manual navigation/);
  assert.equal(service.Handle_CmdStop([], f.session), "stopped"); await f.step(); await rejected;
  const failed = service.Handle_CmdWarpToStuff([], f.session);
  const nativeRejected = assert.rejects(failed, e => e === nativeError);
  f.bay(2); await f.step(); await nativeRejected;
});

test("autopilot warp also waits for server-confirmed drone return", async () => {
  const f = fixture();
  class Service { Handle_CmdWarpToStuffAutopilot() { f.events.push("autopilot"); return "warping"; } }
  installNavigation(Service, f.controller, f.guard);
  const pending = new Service().Handle_CmdWarpToStuffAutopilot(["bookmark", 900], f.session);
  assert.ok(!f.events.includes("autopilot"));
  f.bay(1); await f.step();
  assert.equal(await pending, "warping");
  assert.equal(f.events.filter(x => x === "autopilot").length, 1);
});

test("industrial refusal cleanup runs after native results and preserves errors", async () => {
  const f = fixture(); f.options.enabled = false;
  f.controller.departureRefused = () => f.events.push("inspect native result");
  class Service {
    Handle_CmdWarpToStuff() { f.events.push("native warp"); throw Error("scrambled"); }
    Handle_CmdDock() { f.events.push("native dock"); return Promise.reject(Error("access denied")); }
  }
  installNavigation(Service, f.controller, f.guard);
  assert.throws(() => new Service().Handle_CmdWarpToStuff([], f.session), /scrambled/);
  assert.deepEqual(f.events.slice(-2), ["native warp", "inspect native result"]);
  await assert.rejects(new Service().Handle_CmdDock([], f.session), /access denied/);
  assert.deepEqual(f.events.slice(-2), ["native dock", "inspect native result"]);
});

test("fleet warp waits for follower recall before issuing the commander command", async () => {
  const leader = { characterID: 1 }, member = { characterID: 2 };
  const calls = [];
  let release;
  const guard = { fleetFollowers: () => [member], run(session, proceed) {
    calls.push(session.characterID);
    return session === member ? new Promise(resolve => { release = () => resolve(proceed()); }) : proceed();
  }, cancel() {} };
  const controller = { departureOptions: () => ({ hauling: false }), cancelHaul() {} };
  class Service { Handle_CmdWarpToStuff() { calls.push("warp"); return "warped"; } }
  installNavigation(Service, controller, guard);
  const pending = new Service().Handle_CmdWarpToStuff(["station", 600], leader,
    { type: "dict", entries: [["fleet", true], ["minRange", 0]] });
  assert.deepEqual(calls, [2]);
  release();
  assert.equal(await pending, "warped");
  assert.deepEqual(calls, [2, 1, "warp"]);
});

test("fleet commander cannot pull a member away with drones still outside", async () => {
  const f = fixture(), leader = { characterID: 7, shipID: 10, socket: { destroyed: false } };
  f.guard.fleetFollowers = () => [f.session];
  class Service { Handle_CmdWarpToStuff() { f.events.push("fleet warp"); return "warped"; } }
  installNavigation(Service, f.controller, f.guard);
  const pending = new Service().Handle_CmdWarpToStuff(["station", 600], leader, { fleet: true, minRange: 0 });
  assert.deepEqual(f.events.find(Array.isArray), ["recall", 1]);
  assert.ok(!f.events.includes("fleet warp"));
  f.bay(1); await f.step();
  assert.equal(await pending, "warped");
  assert.equal(f.events.filter(event => event === "fleet warp").length, 1);
});

test("refused follower preparation never starts the commander fleet warp", async () => {
  const leader = { characterID: 1 }, member = { characterID: 2 };
  let nativeCalls = 0;
  const refusal = { error: "recall refused" };
  const guard = { fleetFollowers: () => [member], cancel() {},
    run: (session, proceed) => session === member ? Promise.resolve(refusal) : proceed() };
  const controller = { departureOptions: () => ({ hauling: false }), cancelHaul() {} };
  class Service { Handle_CmdWarpToStuff() { nativeCalls++; return "warped"; } }
  installNavigation(Service, controller, guard);
  assert.equal(await new Service().Handle_CmdWarpToStuff(["station", 600], leader, { fleet: true }), refusal);
  assert.equal(nativeCalls, 0);
});

test("controller exposes independent recall setting and suspends planning until departure finishes", () => {
  const ship = { itemID: 10, kind: "ship" }, session = { characterID: 42, shipID: 10 };
  const scene = { sessions: new Map([[42, session]]), getShipEntityForSession: () => ship };
  let pending = false, cancelled = 0;
  const controller = createController(() => ({ modules: () => [] }), () => ({ getSceneForSession: () => scene }));
  controller.setDepartureGuard({ pending: () => pending, cancel: () => { cancelled++; pending = false; } });
  controller.command(session, { action: "on" }); pending = true;
  controller.departureProgress(session, "Returning drones"); controller.tick(scene, 1000);
  assert.equal(controller.snapshot(session).status, "Returning drones");
  controller.command(session, { action: "off" }); assert.equal(cancelled, 1);
  assert.equal(controller.snapshot(session).settings.recallDrones, true);
  const snapshot = controller.snapshot(session);
  controller.applySettings(session, JSON.stringify({ revision: snapshot.revision, settings: { ...snapshot.settings, recallDrones: false } }));
  assert.equal(controller.departureOptions(session).enabled, false);
  controller.command(session, { action: "on" }); ship.dockingTargetID = 600;
  controller.tick(scene, 2000);
  assert.match(controller.snapshot(session).status, /Paused during travel/);
});

test("scoped pickup planner preserves ordinary native calls errors and receiver and consumes only once",()=>{
 const session={},other={},calls=[],nativeError=Error("native warp rejected");
 const prototype={warpToPoint(...args){assert.equal(this,scene);calls.push(args);if(args[1].reject)throw nativeError;return 42;}};
 const scene=Object.create(prototype),scope=createTransportArrival({transportWarpPoint(s,p,actual,point,options){
   assert.equal(s,session);assert.equal(actual,scene);assert.equal(p,"permit");return {point:{x:7},options:{...options,stopDistance:0}};
 }});scope.attach(prototype);scope.attach(prototype);
 const ordinary={x:1};assert.equal(scene.warpToPoint(session,ordinary,{stopDistance:1000}),42);assert.equal(calls.at(-1)[1],ordinary);
 scope.run(session,"permit",()=>{
   scene.warpToPoint(other,ordinary,{stopDistance:1000});assert.equal(calls.at(-1)[1],ordinary);
   scene.warpToPoint(session,ordinary,{targetEntityID:9,stopDistance:1000});assert.deepEqual(calls.at(-1)[1],{x:7});assert.equal(calls.at(-1)[2].stopDistance,0);
   assert.throws(()=>scene.warpToPoint(session,ordinary,{}),/changed/);
 });
 assert.throws(()=>scene.warpToPoint(session,{reject:true},{}),e=>e===nativeError);
});

test("pickup scope revokes authorization after return or error including inherited deferred callbacks",async()=>{
 const session={},calls=[],prototype={warpToPoint(s,point){calls.push(point);return point;}};
 const scene=Object.create(prototype),scope=createTransportArrival({transportWarpPoint:()=>({point:{changed:true},options:{}})});scope.attach(prototype);
 let deferred;
 scope.run(session,{},()=>{deferred=Promise.resolve().then(()=>scene.warpToPoint(session,{ordinary:true}));});
 await deferred;assert.deepEqual(calls,[{ordinary:true}]);
 assert.throws(()=>scope.run(session,{},()=>{throw Error("native rejection");}),/native rejection/);
 assert.deepEqual(scene.warpToPoint(session,{ordinary:true}),{ordinary:true});
});

test("nested pickup scopes keep permits isolated and restore the outer invocation",()=>{
 const session={},calls=[],prototype={warpToPoint(s,point){calls.push(point);}};
 const scene=Object.create(prototype),scope=createTransportArrival({transportWarpPoint:(s,p)=>({point:{permit:p},options:{}})});scope.attach(prototype);
 scope.run(session,"outer",()=>{
   scope.run(session,"inner",()=>scene.warpToPoint(session,{},{}));
   scene.warpToPoint(session,{},{});
 });assert.deepEqual(calls,[{permit:"inner"},{permit:"outer"}]);
});

test("accepted manual navigation marks the mining origin; refused commands and scheduled movement do not", async () => {
  const session = {}, recorded = [];
  let scheduled = false;
  const controller = { departureOptions: () => ({}), cancelHaul() {},
    manualMiningNavigation: pilot => recorded.push(pilot),
    transportNavigation: () => scheduled };
  class Service {
    Handle_CmdGotoPoint() { return true; }
    Handle_CmdStop() { return Promise.resolve(true); }
    Handle_CmdSteerDirection() { return true; }
    Handle_CmdSetSpeedFraction() { return false; }
    Handle_CmdGotoDirection() { throw Error("movement refused"); }
    Handle_CmdFollowBall() { return true; }
  }
  installNavigation(Service, controller, { cancel() {} });
  const service = new Service();
  assert.equal(service.Handle_CmdGotoPoint([], session), true);
  await service.Handle_CmdStop([], session);
  assert.equal(service.Handle_CmdSteerDirection([], session), true);
  service.Handle_CmdSetSpeedFraction([], session);
  assert.throws(() => service.Handle_CmdGotoDirection([], session), /movement refused/);
  scheduled = true; service.Handle_CmdFollowBall([90, 500], session);
  assert.deepEqual(recorded, [session, session, session]);
});

function groupWarpFixture(blockedPilot, outcome="ok") {
  const boss={characterID:1,shipID:101,socket:{}},member={characterID:2,shipID:102,socket:{}};
  const vessels=new Map([boss,member].map(p=>[p,{itemID:p.shipID,kind:"ship",mode:"GOTO"}]));
  const pilots=[boss,member],calls=[],messages=[],errors=[],queued=new Set(),sleepers=[];
  const scene={getShipEntityForSession:p=>vessels.get(p),dynamicEntities:new Map(),sessions:new Map([[1,boss],[2,member]]),
    getGridBubbleIDForEntity:()=>42,hasQueuedWarpOrder:ship=>queued.has(ship)};
  const getSpace=()=>({getSceneForSession:()=>scene});
  const api={surveyGrid:()=>"belt",surveyResource:()=>99,miningSite:()=>true,modules:()=>[],candidates:()=>[]};
  const mining='["Miners","miner"]',fighters='["Fighters","defense"]';
  const controller=createController(()=>api,getSpace,e=>errors.push(e),{get:()=>({launchDrones:true,droneGroupKey:mining}),save(){}});
  for(const p of pilots) {
    p.sendNotification=(event,kind,payload)=>{
      if(event==="OnAutoMiningLaunchDrones")messages.push({pilot:p,...JSON.parse(payload[0])});
    };
    controller.dronesReady(p);controller.command(p,{action:"on"});
  }
  let blocked=blockedPilot,settle;
  const guard=createDeparture({controller,getSpace,getDrones:()=>({isDroneEntity:()=>false}),
    userError:reason=>{throw Error(reason);},sleep:()=>new Promise(resolve=>sleepers.push(resolve))});
  guard.fleetFollowers=()=>[member];
  controller.prepareDeparture=p=>p.characterID!==blocked;
  controller.setDepartureGuard(guard);
  class Service {
    Handle_CmdWarpToStuff(){
      calls.push("native");
      if(outcome==="throw")throw Error("refused");
      if(outcome==="defer")return new Promise(resolve=>{settle=resolve;});
      for(const ship of vessels.values())queued.add(ship);
      return "warping";
    }
    Handle_CmdStop(){calls.push("manual stop");return "stopped";}
  }
  installNavigation(Service,controller,guard);
  const service=new Service();
  return {boss,member,pilots,vessels,scene,getSpace,api,controller,guard,calls,messages,errors,queued,mining,fighters,
    start:()=>service.Handle_CmdWarpToStuff(["station",600],boss,{fleet:true}),
    stop:p=>service.Handle_CmdStop([],p),
    async resume(){blocked=null;for(const done of sleepers.splice(0))done();await Promise.resolve();},
    finish:()=>settle("native return")};
}

test("fleet warp protects both pilots during industrial wait, delayed native result and cancellation",async()=>{
  for(const blocked of [1,2])for(const outcome of ["ok","throw","cancel","defer"]) {
    const f=groupWarpFixture(blocked,outcome);
    f.controller.tick(f.scene,1000);
    assert.equal(f.messages.length,2);
    const trip=f.start();
    await Promise.resolve();await Promise.resolve();
    assert.deepEqual(f.calls,[]);
    for(const p of f.pilots)assert.equal(f.guard.pending(p),true);
    if(outcome==="cancel") {
      const other=f.pilots[blocked===1?1:0];
      assert.equal(f.stop(f.pilots[blocked-1]),"stopped");
      await f.resume();
      await assert.rejects(trip,/manual navigation/);
      assert.deepEqual(f.calls,["manual stop"]);
      assert.equal(f.guard.pending(other),false);
    }else{
      await f.resume();
      if(outcome==="throw")await assert.rejects(trip,/refused/);
      else if(outcome==="defer"){
        await new Promise(resolve=>setImmediate(resolve));
        for(const p of f.pilots)assert.equal(f.guard.pending(p),true);
        f.finish();assert.equal(await trip,"native return");
      }else assert.equal(await trip,"warping");
      assert.deepEqual(f.calls,["native"]);
    }
    for(const p of f.pilots)assert.equal(f.guard.pending(p),false);
    f.queued.clear();
    // Even if no scene tick occurred while waiting, old authorizations are dead.
    for(const m of f.messages)assert.throws(()=>f.controller.droneClaim(m.pilot,m.id),/no longer/);
    assert.deepEqual(f.errors,[]);
  }
});

test("a rat arriving while the other ship prepares cannot trigger fighter launches on either pilot",async()=>{
  const {createRatDefense}=require("../lib/ratDefense"),{createDroneLaunch}=require("../lib/droneLaunch");
  for(const blocked of [1,2]) {
    const f=groupWarpFixture(blocked);
    const drones=createDroneLaunch({getAPI:()=>f.api,getSpace:f.getSpace,pendingDeparture:p=>f.guard.pending(p)});
    const defense=createRatDefense("unused",{drones,native:{isDroneEntity:()=>false},getAPI:()=>f.api});
    const states=f.pilots.map(p=>({characterID:p.characterID,shipID:p.shipID,job:"mining",enabled:true,
      ratDefenseEnabled:true,droneClientReady:true,ratFighterGroupKey:f.fighters,ratMiningGroupKey:f.mining}));
    const trip=f.start();
    await Promise.resolve();await Promise.resolve();
    f.scene.dynamicEntities.set(90,{itemID:90,kind:"ship",nativeNpc:true,operatorKind:"asteroidBeltRat"});
    function wave(time) {
      f.pilots.forEach((p,i)=>{
        const ship=f.vessels.get(p),s=states[i];
        defense.tick(p,s,f.scene,ship,time);
        if(s.ratGroupNonce)defense.setGroups(p,s,{nonce:s.ratGroupNonce,characterID:p.characterID,shipID:p.shipID,
          miningKey:f.mining,fighterKey:f.fighters,miningIDs:[1011],fighterIDs:[1022]});
        defense.tick(p,s,f.scene,ship,time+1);
      });
    }
    wave(1000);assert.deepEqual(f.messages,[]);
    await f.resume();assert.equal(await trip,"warping");
    wave(18000);assert.deepEqual(f.messages,[]);
    f.queued.clear();
    for(const ship of f.vessels.values())ship.pendingWarp={};
    wave(34000);assert.deepEqual(f.messages,[]);
    for(const ship of f.vessels.values()){ship.pendingWarp=null;ship.mode="WARP";}
    wave(50000);assert.deepEqual(f.messages,[]);
    for(const ship of f.vessels.values())ship.mode="STOP";
    f.api.miningSite=()=>false;
    wave(66000);assert.deepEqual(f.messages,[]);
    f.api.miningSite=()=>true;
    wave(82000);
    assert.deepEqual(f.messages.map(m=>[m.characterID,m.kind]),[[1,"ratFighters"],[2,"ratFighters"]]);
    for(const m of f.messages)assert.equal(drones.claim(m.pilot,states[m.characterID-1],m.id).groupKey,f.fighters);
  }
});

test("fleet warp cancelled between ticks protects the redirecting pilot while the other lands",async()=>{
  for(const cancelled of [0,1]) {
    const f=groupWarpFixture(null),p=f.pilots[cancelled],other=f.pilots[1-cancelled];
    f.controller.tick(f.scene,1000);
    assert.equal(f.messages.length,2);
    const old=f.messages.find(m=>m.pilot===p);
    assert.equal(await f.start(),"warping");
    f.stop(p); f.queued.clear();
    f.vessels.get(other).mode="WARP";
    assert.throws(()=>f.controller.droneClaim(p,old.id),/no longer/);
    f.controller.tick(f.scene,2000);
    f.vessels.get(other).mode="STOP";
    f.controller.tick(f.scene,4000);
    assert.deepEqual(f.messages.slice(2).map(m=>m.characterID),[other.characterID]);
    assert.equal(f.guard.pending(p),false);
    assert.deepEqual(f.errors,[]);
  }
});

test("overlapping fleet preparations release only their own pilot and ship holds",()=>{
  const f=groupWarpFixture(null),other={characterID:3,shipID:103};
  const first=f.guard.holdFleet(f.pilots);
  const second=f.guard.holdFleet([f.member,other]);
  first();first();
  assert.equal(f.guard.pending(f.boss),false);
  assert.equal(f.guard.pending(f.member),true);
  assert.equal(f.guard.pending(other),true);
  f.member.shipID=202;other.characterID=99;
  assert.equal(f.guard.pending(f.member),false);
  assert.equal(f.guard.pending(other),false);
  second();
});
