'use strict';
// Run: node --expose-gc tests/benchmark-approach-23.cjs /path/to/extracted/.22
const path=require('node:path'),assert=require('node:assert/strict');
const original=process.argv[2];if(!original)throw Error('Supply the extracted .22 root');
const roots={baseline:path.resolve(original),updated:path.resolve(__dirname,'..')};
const rocks=Array.from({length:5000},(_,i)=>({id:i+1,name:'Ore',distance:1000+((i*7919)%5000)*5}));
const modules=Array.from({length:3},(_,i)=>({item:{itemID:i+1},snapshot:{maxRangeMeters:1000}}));
function measure(root,focused){
 const {updateApproach}=require(path.join(root,'lib/assistance.js'));
 let checks=0,follow=0;const ship={mode:'STOP',activeModuleEffects:new Map()};
 const scene={followBall(_,id,range){follow++;ship.mode='FOLLOW';ship.targetEntityID=id;ship.followRange=range;return true;}};
 const api={compatible(_,__,m,r,now,ignore){checks++;return ignore;}};
 const state={approach:true,order:'nearest',focusTarget:focused?4000:null};
 const args={api,scene,session:{},ship,state,modules,rocks,now:0,save(){}};
 global.gc?.();const start=process.cpuUsage(),heapStart=process.memoryUsage().heapUsed;let peak=heapStart;
 for(let i=0;i<300;i++){if(!focused)state.focusTarget=null;updateApproach(args);assert.equal(state.focusTarget,focused?4000:1);if(i%10===0)peak=Math.max(peak,process.memoryUsage().heapUsed);}
 const cpu=process.cpuUsage(start);return {cpuMs:(cpu.user+cpu.system)/1000,compatibilityChecks:checks,followOrders:follow,sampledHeapGrowthBytes:peak-heapStart};
}
const median=xs=>xs.sort((a,b)=>a-b)[Math.floor(xs.length/2)];const result={node:process.version,workload:'300 approach plans, 5000 asteroids, 3 mining modules; synthetic adapter; heap growth sampled, not retained RAM',runs:5};
for(const focused of [true,false]){const rows={baseline:[],updated:[]};for(let i=0;i<5;i++)for(const name of (i%2?['updated','baseline']:['baseline','updated']))rows[name].push(measure(roots[name],focused));result[focused?'focused':'replanning']=Object.fromEntries(Object.entries(rows).map(([name,s])=>[name,Object.fromEntries(Object.keys(s[0]).map(key=>[key,median(s.map(r=>r[key]))]))]));}
console.log(JSON.stringify(result,null,2));
