'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=process.env.AUTOMINING_NATIVE_ROOT,solo=process.env.AUTOMINING_SOLO_ROOT,moon=process.env.AUTOMINING_MOON_ROOT;
const source=relative=>fs.readFileSync(path.join(root,relative),'utf8');
test('SoloProgressionBalance 0.4.11 source transforms compile including Mining SP drone contribution',{skip:!solo||!root},()=>{
 const transforms=require(path.join(solo,'lib/sourceTransforms.js'));
 for(const relative of Object.values(transforms.TARGETS)){
  let native=source(relative);
  if(relative.endsWith('droneRuntime.js')){
   const eol=native.includes('\r\n')?'\r\n':'\n';const head='  recordDroneMiningLedgerEvent(load.ledgerEvent);\n'.replace(/\n/g,eol);
   const hook=fs.readFileSync(path.join(__dirname,'fixtures/miningSpDroneHook-1.0.5.txt'),'utf8').replace(/\r\n/g,'\n').replace(/\n/g,eol);
   assert.equal(native.split(head).length,2);native=native.replace(head,head+hook);
  }
  const result=transforms.transformSource(path.join(root,relative),native);assert.equal(result.ok,true,result.reason);new vm.Script(result.source);
  if(relative.endsWith('droneRuntime.js'))assert.ok(result.source.includes('Mining SP: only after a carried ore load'));
 }
 const delivery=require(path.join(solo,'simulation/delivery.js'));const handshake=source('server/src/network/tcp/handshake.js');assert.equal(delivery.supportsRoot(root),true);const composed=delivery.extendSource(handshake);assert.ok(composed);new vm.Script(composed);
});
test('MoonOreAnomalies 0.5.11 transforms compile independently of AutoMining mining authority',{skip:!moon||!root},()=>{
 const t=require(path.join(moon,'lib/sourceTransforms.js'));const rules=JSON.parse(fs.readFileSync(path.join(moon,'data/moonOreSiteRules.json'),'utf8'));
 const planner=t.inspectUniverseRuntime(source(t.TARGET),rules.siteIDBases),site=t.inspectSiteService(source(t.SITE_SERVICE_TARGET));assert.equal(planner.ok,true,planner.reason);assert.equal(site.ok,true,site.reason);
 new vm.Script(planner.source);new vm.Script(site.source);assert.ok(require('../lib/miningCompatibility').supportsMiningSource(source('server/src/services/mining/miningRuntime.js')));
});
