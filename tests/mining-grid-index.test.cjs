"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const vm=require("node:vm");
const source=require("../lib/bridge");

test("indexed asteroid discovery skips unrelated grids and keeps native resource checks",()=>{
  const calls=[];
  let initializations=0;
  const context={
    module:{exports:{}},
    isMineableStaticEntity:entity=>entity.kind==="asteroid",
    canEntitiesInteractLocally:(_ship,rock)=>!rock.inaccessible,
    ensureSceneMiningState(){initializations++;},
    getMineableState(_scene,id){calls.push(id);return {yieldTypeID:1230,remainingQuantity:id===2?0:10};},
    resolveItemByTypeID:()=>({name:"Veldspar"}),
    getMiningCommandSurfaceDistance:()=>42,
  };
  vm.runInNewContext(source,context);
  const bridge=context.module.exports.__autoMiningBridge;
  const asteroid=(itemID,props={})=>({itemID,kind:"asteroid",grid:1,...props});
  const rocks=[asteroid(1),asteroid(2),asteroid(3,{inaccessible:true}),asteroid(4,{airMiningTargetable:false})];
  const ship={grid:1};
  const scene={
    get staticEntities(){throw Error("Native path must not scan the system");},
    getGridBubbleIDForEntity:entity=>entity.grid,
    getEntitiesInGridBubble:grid=>{assert.equal(grid,1);return [...rocks,{kind:"ship"}];},
  };
  assert.equal(bridge.miningSite(scene,ship),true);
  assert.equal(bridge.surveyResource(scene,{grid:0},null),null);
  assert.equal(bridge.candidates(scene,{grid:0}).length,0);
  const empty=Object.create(scene, {
    getEntitiesInGridBubble: { value: () => [asteroid(9,{inaccessible:true})] },
  });
  assert.equal(bridge.surveyResource(empty,ship,null),null);
  assert.equal(bridge.candidates(empty,ship).length,0);
  assert.equal(initializations,0);
  assert.equal(bridge.surveyResource(scene,ship,null),1);
  assert.deepEqual(Array.from(bridge.candidates(scene,ship),rock=>rock.id),[1]);
  assert.equal(initializations,2);
  assert.deepEqual(calls,[1,1,2]);
});
