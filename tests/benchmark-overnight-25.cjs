'use strict';
// node --expose-gc tests/benchmark-overnight-25.cjs /path/to/extracted/.24
const path=require('node:path'),assert=require('node:assert/strict');
if(!process.argv[2])throw Error('Supply the extracted .24 root');
const roots={baseline:path.resolve(process.argv[2]),updated:path.resolve(__dirname,'..')};
function run(root,{pilots,seconds,rejectUntil=0}){
 const {createController}=require(path.join(root,'lib/controller.js'));
 const sessions=new Map(),ships=new Map();
 const modules=[1,2,3].map(id=>({item:{itemID:id},effect:{name:'miningLaser'},snapshot:{maxRangeMeters:1000}}));
 const rocks=Array.from({length:100},(_,i)=>({id:100+i,name:'Veldspar',distance:10+i}));
 const counts={activationRequests:0,rejectedActivations:0,lockRequests:0,completedCycles:0,healthyCycles:0,discoveries:0,moduleSnapshots:0,deactivationRequests:0};let t=0;
 for(let i=1;i<=pilots;i++){const s={characterID:i};sessions.set(i,s);ships.set(s,{kind:'ship',itemID:1000+i,activeModuleEffects:new Map(),lockedTargets:new Map(),pendingTargetLocks:new Map()});}
 const scene={sessions,getShipEntityForSession:s=>ships.get(s),getTargets:s=>[...ships.get(s).lockedTargets.keys()],
  addTarget(s,id){counts.lockRequests++;ships.get(s).lockedTargets.set(id,{});return {success:true,data:{pending:false}};},
  activateGenericModule(s,item,e,opts){counts.activationRequests++;assert.equal(opts.repeat,1);if(item.itemID===1&&t<rejectUntil){counts.rejectedActivations++;return {success:false};}ships.get(s).activeModuleEffects.set(item.itemID,{targetID:opts.targetID,repeat:opts.repeat});return {success:true};},
  deactivateGenericModule(s,id){counts.deactivationRequests++;ships.get(s).activeModuleEffects.delete(id);return {success:true};},removeTarget(s,id){ships.get(s).lockedTargets.delete(id);},cancelAddTarget(){}};
 const api={modules(){counts.moduleSnapshots++;return modules;},candidates(){counts.discoveries++;return rocks;},target:(_,__,id)=>rocks[id-100],compatible:()=>true,hasRoom:()=>true};
 const c=createController(()=>api,()=>({getSceneForSession:()=>scene}),e=>{throw Error(e);});
 global.gc?.();const heap=process.memoryUsage().heapUsed,cpu=process.cpuUsage();
 for(const s of sessions.values())c.command(s,{action:'on'});
 for(t=0;t<=seconds;t++){
  if(t>0&&t%60===0)for(const ship of ships.values())for(const [id] of ship.activeModuleEffects){counts.completedCycles++;if(id!==1)counts.healthyCycles++;}
  c.tick(scene,1000+t*1000);
 }
 const used=process.cpuUsage(cpu);global.gc?.();
 assert.equal(counts.healthyCycles,pilots*2*Math.floor(seconds/60));assert.equal(counts.deactivationRequests,0);
 for(const ship of ships.values())assert.equal(ship.activeModuleEffects.size,3);
 if(!rejectUntil)assert.equal(counts.completedCycles,pilots*3*Math.floor(seconds/60));
 return {...counts,cpuMs:(used.user+used.system)/1000,retainedHeapDeltaBytes:process.memoryUsage().heapUsed-heap};
}
const median=xs=>xs.sort((a,b)=>a-b)[Math.floor(xs.length/2)];
const output={node:process.version,notes:'Synthetic scene/native-cycle adapter; not live EVEJS, no real inventory rewards or disk activity. Heap deltas noisy; simulated seconds are not elapsed wall-clock time.'};
for(const [name,opts,runs] of [['healthy',{pilots:20,seconds:1800},5],['rejected',{pilots:20,seconds:1800,rejectUntil:900},5],['overnight',{pilots:5,seconds:86400},1]]){
 const data={baseline:[],updated:[]};for(let i=0;i<runs;i++)for(const key of i%2?['updated','baseline']:['baseline','updated'])data[key].push(run(roots[key],opts));
 output[name]={...opts,runs,...Object.fromEntries(Object.entries(data).map(([k,v])=>[k,Object.fromEntries(Object.keys(v[0]).map(field=>[field,median(v.map(r=>r[field]))]))]))};
}
assert(output.rejected.updated.rejectedActivations < output.rejected.baseline.rejectedActivations);
console.log(JSON.stringify(output,null,2));
