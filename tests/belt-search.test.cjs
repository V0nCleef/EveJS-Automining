"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { createBeltSearch } = require("../lib/beltSearch");
const { orderedCandidates } = require("../lib/targets");

function fixture(guard, warpResult = () => ({ success: true })) {
  const point = x => ({x,y:0,z:0});
  const ships = {itemID:100,position:point(0),grid:1};
  const belts = [1,2,3].map(itemID=>({itemID,kind:"asteroidBelt",grid:itemID,position:point((itemID-1)*1e6)}));
  const session = {}, warps=[];
  const scene={systemID:300,getEntityByID:id=>belts.find(belt=>belt.itemID===id),getShipEntityForSession:()=>ships,
    getGridBubbleIDForEntity:entity=>entity.grid};
  const space={getSceneForSession:()=>scene,warpToEntity(_session,id){warps.push(id);return warpResult(id);}};
  const state={enabled:true,job:"mining",miningBeltSearch:true,miningBeltDelay:5};
  const scope={valid:true,scoped:false};
  const native={scope:()=>scope,world:{ensureLoaded:()=>({asteroidBeltsBySystem:new Map([[300,belts]])})}};
  const search=createBeltSearch({native,getSpace:()=>space,getGuard:()=>guard});
  const start=Date.now();
  return {ships,scope,state,warps,empty:(offset,filterCurrent=()=>true)=>search.empty(session,state,scene,ships,start+offset,"ore",filterCurrent)};
}

test("a miner waits for depletion to persist, visits the nearest unvisited belts, and cools down",()=>{
  const f=fixture();
  assert.match(f.empty(0),/Checking for matching ore/);
  assert.match(f.empty(5000),/Warping/);
  assert.match(f.empty(6000),/Travelling/);
  f.ships.grid=2;f.ships.position.x=1e6;
  f.empty(10000);f.empty(15000);
  f.ships.grid=3;f.ships.position.x=2e6;
  f.empty(20000);
  assert.match(f.empty(25000),/Waiting before searching again/);
  assert.deepEqual(f.warps,[2,3]);
});

test("a full hold or private pocket prevents automatic departure",()=>{
  const f=fixture();f.state.holdStatus={full:true};
  assert.equal(f.empty(0),null);
  f.state.holdStatus=null;f.scope.scoped=true;
  assert.equal(f.empty(5000),null);
  assert.deepEqual(f.warps,[]);
});

test("a changed filter during drone recall cancels the old warp",async()=>{
  let resume;
  const guard={run(_session,proceed){return new Promise(resolve=>{resume=()=>resolve(proceed());});}};
  const f=fixture(guard);f.empty(0);
  let same=true;
  f.empty(5000,()=>same);same=false;resume();
  await new Promise(setImmediate);
  assert.deepEqual(f.warps,[]);
});

test("a full hold or newly discovered ore during drone recall cancels the queued warp", async () => {
  for (const cancel of [
    state => { state.holdStatus = { full: true }; },
    state => { state.beltScout.emptySince = null; },
  ]) {
    let depart;
    const f = fixture({ run(_session, proceed) { return new Promise(resolve => { depart = () => resolve(proceed()); }); } });
    f.empty(0);
    f.empty(5000);
    cancel(f.state);
    depart();
    await new Promise(setImmediate);
    assert.deepEqual(f.warps, []);
  }
});

test("a refused warp only backs off briefly and does not mark the belt visited", () => {
  const f = fixture(undefined, () => ({ success: false }));
  f.empty(0);
  f.empty(5000);
  f.empty(6000);
  assert.match(f.empty(19000), /Waiting before searching again/);
  f.empty(20000);
  assert.deepEqual(f.warps, [2, 3, 2]);
});

test("lazy fallback preserves preferred, unused and shared order",()=>{
  const rocks=[{id:5},{id:2},{id:7},{id:4}];
  assert.deepEqual([...orderedCandidates(rocks,rocks[2],new Set([5,7]))].map(rock=>rock.id),[7,2,4,5]);
});
