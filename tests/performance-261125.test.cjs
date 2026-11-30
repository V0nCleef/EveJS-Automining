'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),vm=require('node:vm');
const {readSaveOptions,createSaveTimer}=require('../lib/persistence');
const {createPreferences}=require('../lib/preferences');
const {createController}=require('../lib/controller');
const {createFleetGroups}=require('../lib/fleetGroups');
function fixture(t){const root=fs.mkdtempSync(path.join(os.tmpdir(),'am-261125-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));return root;}
test('old five-second settings are clamped; no idle timer or early no-op flush',t=>{
  const root=fixture(t);fs.mkdirSync(path.join(root,'config'));fs.writeFileSync(path.join(root,'config/automining-server.json'),JSON.stringify({saveIntervalSeconds:5}));
  t.mock.method(console,'warn',()=>{});const options=readSaveOptions(root);assert.equal(options.saveIntervalMs,60000);assert.equal(options.batchPreferenceEdits,true);assert.equal(options.travel.reserve,25);
  t.mock.timers.enable({apis:['setTimeout']});const filename=path.join(root,'prefs.json');
  const prefs=createPreferences(filename,{saveIntervalMs:5000,batchPreferenceEdits:false});
  const state={...prefs.get(9),ores:['Veldspar']};prefs.save(9,state,{deferred:true});
  for(let i=0;i<10000;i++)prefs.save(9,state);
  t.mock.timers.tick(59999);assert.equal(fs.existsSync(filename),false);
  t.mock.timers.tick(1);assert.deepEqual(createPreferences(filename).get(9).ores,['Veldspar']);
  let calls=0;const timer=createSaveTimer(1,()=>calls++,'test');timer.schedule();t.mock.timers.tick(59999);assert.equal(calls,0);t.mock.timers.tick(1);assert.equal(calls,1);t.mock.timers.tick(600000);assert.equal(calls,1);
});
test('failed state initialization retries at most every five seconds and does not flood logs',()=>{
  let calls=0,logs=0;const ctl=createController(()=>null,()=>null,()=>logs++,{get(){calls++;throw Error('fixture failure');}});
  const session={characterID:42},scene={sessions:new Map([[42,session]])};
  for(let now=0;now<60000;now+=100)ctl.tick(scene,now);
  assert.equal(calls,12);assert.equal(logs,1);ctl.tick(scene,60000);assert.equal(calls,13);assert.equal(logs,2);
});
test('unready pilot avoids repeated native identity reads and joins roster once ready',t=>{
  const root=fixture(t);let reads=0;const session={characterID:1,characterName:'Pilot'},s={hudReady:false};
  const f=createFleetGroups({root,filename:path.join(root,'fleet.json'),getSession:()=>session,native:{fleets:{getFleetForCharacter:()=>null},characters:{peekCharacterRecord(){reads++;return {characterName:'Pilot'};}}}});
  for(let i=0;i<10000;i++)f.tick(session,s,null,null,i*100);
  assert.equal(reads,0);assert.equal(f.view(session,s).roster.length,0);
  s.hudReady=true;f.tick(session,s,null,null,1000000);assert.equal(reads,1);assert.equal(f.view(session,s).roster[0].name,'Pilot');f.flush();
});
test('actual Mining SP 1.0.5 contribution is accepted only on reviewed source and compiles',()=>{
  const root=process.env.AUTOMINING_NATIVE_ROOT;assert.ok(root,'set AUTOMINING_NATIVE_ROOT');const compat=require('../lib/miningCompatibility'),bridge=require('../lib/bridge');
  const original=fs.readFileSync(path.join(root,'server/src/services/mining/miningRuntime.js'),'utf8').replace(/\r\n/g,'\n');
  const hook=fs.readFileSync(path.join(__dirname,'fixtures/miningSpLaserHook-1.0.5.txt'),'utf8');
  const anchor='      eventDateMs: cycleBoundaryMs,\n    });\n',end='    // Advance the "Mine N units of Ore" AIR daily goal by the units mined this\n';
  assert.equal(original.split(anchor+end).length,2);const combined=original.replace(anchor+end,anchor+hook+end);
  for(const source of [combined,combined.replace(/\n/g,'\r\n')]){
    assert.equal(compat.prepareMiningSource(source),source);new vm.Script(source+'\n'+bridge);assert.equal(compat.supportsMiningSource(source+'\n// drift'),false);
  }
});
