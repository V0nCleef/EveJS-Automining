'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createReservations,waitBudget}=require('../lib/pveAnomalies');
const {featurePreferences,featureRequest}=require('../lib/featureSettings');
const {captureProfile,switchProfile}=require('../lib/jobProfiles');
test('Phase 2 settings round trip, invalid inputs rejected, default unchanged',()=>{
 const old=featurePreferences({job:'pve'});const flags=['pveAvoidOccupied','pveReserveAnomaly','pveRequireNativeCompletion'];const manifest=require('../evejs-launcher.mod.json');
 for(const key of flags){assert.equal(old[key],false);assert.throws(()=>featureRequest({[key]:1},old),/Invalid/);assert.equal(manifest.settings.fields.find(x=>x.id===key).default,false);}
 assert.equal(old.pveAnomalyWaitSeconds,0);for(const bad of [-1,601,1.5,'30'])assert.throws(()=>featureRequest({pveAnomalyWaitSeconds:bad},old),/Invalid/);
 const update={...Object.fromEntries(flags.map(k=>[k,true])),pveAnomalyWaitSeconds:60,pveAnomalyPolicy:'highOnly'};
 const saved=captureProfile(featureRequest(update,old));const resumed=switchProfile({job:'pve'},{...old,job:'mining',jobProfiles:{pve:saved}});for(const [key,value] of Object.entries(update))assert.equal(resumed[key],value);
 assert.equal(waitBudget(update),60000);assert.equal(waitBudget({pveAnomalyWaitSeconds:Infinity}),0);
});
test('Phase 2 reservation expiry, scene isolation, ownership and bounded capacity',()=>{
 let now=0;const r=createReservations(()=>now),a={},b={};assert.equal(r.claim(a,1,1,'a'),true);assert.equal(r.claim(a,1,2,'b'),false);assert.equal(r.claim(b,1,2,'b'),true);r.release(a,1,2,'b');assert.equal(r.blocked(a,1,2,'b'),true);now=90000;assert.equal(r.claim(a,1,2,'b'),true);
 for(let i=2;i<=1024;i++)assert.equal(r.claim(a,i,2,'b'),true);assert.equal(r.claim(a,1025,2,'b'),false);now+=90000;assert.equal(r.claim(a,1025,2,'b'),true);
});
test('Phase 2 name filters accept bounded strings and literal matching only',()=>{
 const {nameFilter}=require('../lib/pveAnomalies');const p=featurePreferences({});assert.throws(()=>featureRequest({pveAnomalyAllowNames:'x'.repeat(257)},p),/Invalid/);assert.throws(()=>featureRequest({pveAnomalyDenyNames:1},p),/Invalid/);
 assert.equal(nameFilter({pveAnomalyAllowNames:'['})({signalTrackerSiteLabel:'Haven'}),true);assert.equal(nameFilter({pveAnomalyAllowNames:'Guristas',pveAnomalyDenyNames:'haven'})({signalTrackerSiteLabel:'Guristas Haven'}),true);assert.equal(nameFilter({pveAnomalyAllowNames:'GURISTAS'})({signalTrackerSiteLabel:'Guristas Rally Point'}),false);
});
