'use strict';
// Compare the original package and current code with identical synthetic input.
// CPU time is process user+system, not the live EVEJS process or SSD throughput.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const original=process.env.AUTOMINING_ORIGINAL_ROOT;
if(!original)throw Error('Set AUTOMINING_ORIGINAL_ROOT to the extracted original 1.2.32-miningsp.13');
const current=path.resolve(__dirname,'..');
function measure(root){
 const {createController}=require(path.join(root,'lib/controller.js'));
 const {createFleetGroups}=require(path.join(root,'lib/fleetGroups.js'));
 const {createPreferences}=require(path.join(root,'lib/preferences.js'));
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'am-benchmark-'));let reads=0,errors=0,init=0,writes=0;
 const session={characterID:1,characterName:'Pilot'},state={hudReady:false};
 const fleet=createFleetGroups({root:tmp,filename:path.join(tmp,'fleet.json'),getSession:()=>session,native:{fleets:{getFleetForCharacter:()=>null},characters:{peekCharacterRecord(){reads++;return {characterName:'Pilot'};}}}});
 const controller=createController(()=>null,()=>null,()=>errors++,{get(){init++;throw Error('synthetic initialization failure');}});
 const scene={sessions:new Map([[1,session]])};
 const start=process.cpuUsage();
 for(let i=0;i<10000;i++){fleet.tick(session,state,null,null,i*100);controller.tick(scene,i*100);}
 const cpu=process.cpuUsage(start);fleet.flush();
 // A deferred dirty record followed by 10,000 unchanged saves. Count actual
 // snapshot writes; do not time filesystem latency and do not touch game state.
 const filename=path.join(tmp,'prefs.json'),prefs=createPreferences(filename,{saveIntervalMs:60000,batchPreferenceEdits:false});
 const data={...prefs.get(1),ores:['Veldspar']};const write=fs.writeFileSync;
 fs.writeFileSync=function(target,...args){if(String(target).startsWith(filename+'.'))writes++;return write.call(fs,target,...args);};
 try{prefs.save(1,data,{deferred:true});for(let i=0;i<10000;i++)prefs.save(1,data);const earlyWrites=writes;prefs.flush();return {cpuMs:(cpu.user+cpu.system)/1000,identityReads:reads,initAttempts:init,errorLogs:errors,earlyWrites,totalWrites:writes};}
 finally{fs.writeFileSync=write;fs.rmSync(tmp,{recursive:true,force:true});}
}
function median(values){return values.sort((a,b)=>a-b)[Math.floor(values.length/2)];}
const samples={original:[],optimized:[]};measure(original);measure(current);
for(let i=0;i<5;i++){for(const [name,root] of (i%2?[['optimized',current],['original',original]]:[['original',original],['optimized',current]]))samples[name].push(measure(root));}
const results=Object.fromEntries(Object.entries(samples).map(([name,rows])=>[name,{...rows[0],cpuMs:median(rows.map(r=>r.cpuMs))}]));
console.log(JSON.stringify({workload:'10000 unready fleet ticks + 10000 deliberately failing controller ticks + 10000 unchanged preference saves (write counts only)',runs:5,node:process.version,...results,samples},null,2));
