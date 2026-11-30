"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const baseline=require("./fixtures/targets-1.2.32-reference.cjs");
const optimized=require("../lib/targets");

function trial(seed){
 let x=seed; const rand=()=> { x=(x*1664525+1013904223)>>>0; return x; };
 const rocks=Array.from({length:28},(_,i)=>({id:i+1,distance:i,
   state:{remainingQuantity:i+1,unitVolume:1}}));
 const rows=Array.from({length:14},(_,i)=>({item:{itemID:1000+i},
   targets:rocks.filter(()=>rand()%4!==0)}));
 const taken=new Set(rocks.filter(()=>rand()%7===0).map(r=>r.id));
 return {rows,taken};
}
function run(planner, rows, occupied){
 return [...planner(rows,occupied)].map(([id,rock])=>[id,rock.id]).sort((a,b)=>a[0]-b[0]);
}
test("optimized assignment is identical to 1.2.32 original across dense sparse and occupied grids",()=>{
 for(let seed=1;seed<=250;seed++){
   const {rows,taken}=trial(seed);
   const prior=rows.map(r=>r.targets.slice());
   assert.deepEqual(run(optimized.planDistinct,rows,taken),run(baseline.planDistinct,rows,taken),`seed ${seed}`);
   for(let i=0;i<rows.length;i++)assert.deepEqual(rows[i].targets,prior[i]);
 }
});
test("optimized planner preserves no-target and duplicate-rock edge cases",()=>{
 const a={item:{itemID:1},targets:[{id:1},{id:2}]};
 const b={item:{itemID:2},targets:[{id:1}]};
 for(const occupied of [new Set(),new Set([1]),new Set([1,2])]){
  assert.deepEqual(run(optimized.planDistinct,[a,b],occupied),run(baseline.planDistinct,[a,b],occupied));
 }
});

test("clientless sessions never call activity observer or log a per-frame exception",()=>{
  const {createController}=require("../lib/controller");
  let observed=0,errors=0;
  const controller=createController(()=>null,()=>null,()=>errors++,null,null,null,null,null,
    {activity:{observe(){observed++}}});
  const noCharacterScene={sessions:new Map([[1,{}],[2,{characterID:0}]])};
  for(let i=0;i<600;i++)controller.tick(noCharacterScene,i*100);
  assert.equal(observed,0);
  assert.equal(errors,0);
});
