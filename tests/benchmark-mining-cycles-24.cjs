'use strict';
// Usage: node --expose-gc tests/benchmark-mining-cycles-24.cjs /path/to/extracted/.23
const path = require('node:path');
const assert = require('node:assert/strict');
const baseline = process.argv[2];
if (!baseline) throw Error('Supply the extracted .23 mod root');
const roots = {baseline:path.resolve(baseline), updated:path.resolve(__dirname,'..')};
const pilots = 20, ticks = 1800, cycleSeconds = 60, moduleCount = 3;
function run(root) {
  const {createController} = require(path.join(root,'lib/controller.js'));
  const sessions = new Map(), ships = new Map();
  const modules = Array.from({length:moduleCount},(_,i)=>({item:{itemID:i+1},effect:{name:'miningLaser'},snapshot:{maxRangeMeters:1000}}));
  const rocks = Array.from({length:100},(_,i)=>({id:100+i,name:'Veldspar',distance:10+i}));
  const counts = {activationRequests:0,lockRequests:0,completedCycles:0,discoveries:0,moduleSnapshots:0,deactivationRequests:0};
  for(let i=1;i<=pilots;i++){
    const s={characterID:i}; sessions.set(i,s);ships.set(s,{kind:'ship',itemID:1000+i,activeModuleEffects:new Map(),lockedTargets:new Map(),pendingTargetLocks:new Map()});
  }
  const scene={sessions,getShipEntityForSession:s=>ships.get(s),getTargets:s=>[...ships.get(s).lockedTargets.keys()],
    addTarget(s,id){counts.lockRequests++;ships.get(s).lockedTargets.set(id,{});return {success:true,data:{pending:false}};},
    activateGenericModule(s,item,e,opts){counts.activationRequests++;ships.get(s).activeModuleEffects.set(item.itemID,{targetID:opts.targetID,repeat:opts.repeat});return {success:true};},
    deactivateGenericModule(s,id){counts.deactivationRequests++;ships.get(s).activeModuleEffects.delete(id);return {success:true};},
    removeTarget(s,id){ships.get(s).lockedTargets.delete(id);},cancelAddTarget(){}};
  const api={modules(){counts.moduleSnapshots++;return modules;},candidates(){counts.discoveries++;return rocks;},target:(_,__,id)=>rocks[id-100],compatible:()=>true,hasRoom:()=>true};
  const c=createController(()=>api,()=>({getSceneForSession:()=>scene}),e=>{throw Error(e);});
  global.gc?.();const cpu=process.cpuUsage(),heap=process.memoryUsage().heapUsed;
  for(const s of sessions.values())c.command(s,{action:'on'});
  for(let t=0;t<=ticks;t++){
    if(t>0&&t%cycleSeconds===0)for(const ship of ships.values())for(const [id,effect] of ship.activeModuleEffects){
      counts.completedCycles++;if(effect.repeat===0)ship.activeModuleEffects.delete(id);
    }
    c.tick(scene,1000+t*1000);
  }
  const used=process.cpuUsage(cpu);
  assert.equal(counts.completedCycles,pilots*moduleCount*ticks/cycleSeconds);
  assert.equal(counts.deactivationRequests,0);
  global.gc?.();return {...counts,cpuMs:(used.user+used.system)/1000,retainedHeapDeltaBytes:process.memoryUsage().heapUsed-heap};
}
const data={baseline:[],updated:[]};for(let i=0;i<5;i++)for(const key of i%2?['updated','baseline']:['baseline','updated'])data[key].push(run(roots[key]));
const median=xs=>xs.sort((a,b)=>a-b)[Math.floor(xs.length/2)];
console.log(JSON.stringify({node:process.version,pilots,simulatedSeconds:ticks,cycleSeconds,moduleCount,runs:5,notes:'Synthetic native repeat adapter, not live EVEJS. CPU measures controller and simulated engine overhead; heap deltas are noisy.',...Object.fromEntries(Object.entries(data).map(([k,v])=>[k,Object.fromEntries(Object.keys(v[0]).map(field=>[field,median(v.map(r=>r[field]))]))]))},null,2));
