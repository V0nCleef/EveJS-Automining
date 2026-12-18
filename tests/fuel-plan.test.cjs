"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createHaulDestinations } = require("../lib/haulDestinations");
function fixture() {
  const rows = [{ itemID: 1, typeID: 16272, quantity: 100, ownerID: 42, locationID: 600, flagID: 4 }];
  const cap = { 133: {capacity: 50,used:10}, 5: {capacity:100,used:20} };
  class Broker {
    _canQueryCorporationHangarFlag(session, flagID) { return session.query === flagID; }
    Handle_GetInventoryFromId() { return this._makeBoundSubstruct({inventoryID:10,kind:"shipInventory"}); }
    Handle_GetCapacity([flag]) { return {args:{entries:Object.entries(cap[flag])}}; }
  }
  const modules = {
    "worldData.js": {ensureLoaded:()=>({stationsById:new Map([[600,{stationID:600,solarSystemID:30}]]),solarSystemsById:new Map()})},
    "itemStore.js": {listContainerItems:(owner,id,flag)=>rows.filter(row=>row.ownerID===owner&&row.locationID===id&&(flag==null||row.flagID===flag))},
    "corporationRuntimeState.js": {getCorporationOffices:()=>[{officeID:777,stationID:600}],getCorporationDivisionNames:()=>({1:"Resources"})},
    "invBrokerService.js": Broker,
    "itemTypeRegistry.js": {resolveItemByTypeID:()=>({volume:1})},
    "cargoContainerRuntime.js": {isCargoContainerType:()=>false}, "structureState.js": {}
  };
  const d=createHaulDestinations("", file=>modules[file.split(/[\\/]/).at(-1)]);
  const session={characterID:42};
  const fuel={stationID:600,storageKey:"personal",typeID:16272,targetUnits:80,reserveUnits:10,perCycle:5,useCargo:false};
  return {d,session,fuel,cap,rows,modules};
}
test("fuel storage RPC reads only visible direct Heavy Water and checks Take separately, without mutation", () => {
  const {createController}=require("../lib/controller"),{installHUD}=require("../lib/hud");
  const {d,session,rows,modules}=fixture();
  Object.assign(session,{corporationID:99,query:115,shipid:10,sendNotification(){}});
  const rights=modules["industryAccess.js"]={
    canTakeFromOwnerLocation:(s,o,id,f)=>o===s.characterID&&id===600&&f===4,
    canViewOwnerLocation:(s,o,id,f)=>o===99&&id===600&&f===115,
    canTakeFromCorporationHangarDivision:(s,o,id,f)=>o===99&&id===600&&f===s.take
  };
  class Service {}
  const c=createController(()=>({}),()=>({getSceneForSession:()=>null}),e=>{throw Error(e);},null,null,d);
  installHUD(Service,c,{},d);
  const rpc=(...args)=>JSON.parse(new Service().Handle_AutoMiningStorages(args,session));
  const key="corp:777:115", water={ownerID:99,locationID:777,flagID:115,typeID:16272,quantity:3400,singleton:0};
  rows.push(water,{...water,quantity:2},{...water,flagID:116},{...water,ownerID:42},
    {...water,locationID:778},{...water,typeID:34});
  const before=JSON.stringify(rows);
  assert.deepEqual(rpc(600,"personal").fuel,{stationID:600,key:"personal",quantity:100,access:"allowed"});
  const selected=rpc(600,Buffer.from(key));
  assert.deepEqual(selected.fuel,{stationID:600,key,quantity:3402,access:"denied"});
  assert.equal(selected.settings,undefined);
  session.take=115;
  assert.equal(rpc(600,key).fuel.access,"allowed");
  assert.equal(rpc(600,"corp:777:116").fuel.quantity,null);
  session.query=116;
  assert.equal(rpc(600,key).fuel.access,"unavailable");
  assert.equal(rpc(600,"corp:777:116").fuel.quantity,null);
  session.query=115; delete rights.canTakeFromCorporationHangarDivision;
  assert.deepEqual(rpc(600,key).fuel,{stationID:600,key,quantity:3402,access:"unknown"});
  delete modules["industryAccess.js"];
  assert.equal(rpc(600,key).fuel.quantity,null);
  assert.equal(JSON.stringify(rows),before);
  rows.length=0; assert.equal(rpc(600,"personal").fuel.quantity,0);
  assert.equal(rpc(600,"x".repeat(101)).success,false);
  assert.equal(rpc(600,"personal",42).success,false);
  modules["itemStore.js"].listContainerItems=()=>{throw Error("Read failed");};
  assert.equal(rpc(600,"personal").success,false);
  session._characterControlDisconnected=true;assert.match(rpc(600,key).message,/character session/);
});
test("fuel plan bounds preferred fuel bay transfer and allows useful partial refill",()=>{
  const f=fixture();const p=f.d.fuelPlan(f.session,10,f.fuel);assert.equal(p.requiredUnits,40);assert.deepEqual(p.transfers,[{itemID:1,sourceLocationID:600,quantity:40,flagID:133}]);
});
test("cargo fallback requires opt-in, counts existing cargo fuel toward target",()=>{
  const f=fixture();f.fuel.useCargo=true;f.rows.push({itemID:2,typeID:16272,quantity:10,ownerID:42,locationID:10,flagID:5});
  const p=f.d.fuelPlan(f.session,10,f.fuel);assert.equal(p.before,10);assert.equal(p.requiredUnits,80);assert.deepEqual(p.transfers.map(x=>[x.flagID,x.quantity]),[[133,40],[5,30]]);
});
test("empty source or insufficient capacity above reserve cannot authorize departure",()=>{
  const f=fixture();f.rows.length=0;assert.throws(()=>f.d.fuelPlan(f.session,10,f.fuel),/ship capacity/);
  f.rows.push({itemID:1,typeID:16272,quantity:100,ownerID:42,locationID:600,flagID:4});f.cap[133].used=45;
  assert.throws(()=>f.d.fuelPlan(f.session,10,f.fuel),/ship capacity/);
});

test("target equal to reserve cannot cause a zero-transfer return-and-restock loop",()=>{
  const f=fixture();f.fuel.targetUnits=f.fuel.reserveUnits;
  assert.throws(()=>f.d.fuelPlan(f.session,10,f.fuel),/target must exceed/);
});
