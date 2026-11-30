'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {createApproachPropulsion}=require('../lib/approachPropulsion');
const {createPVELoot}=require('../lib/pveLoot');
const {featurePreferences,featureRequest}=require('../lib/featureSettings');
function fixture(){
 const session={characterID:1,shipID:10,currentBoundObjectID:'original',_space:{systemID:300001,shipID:10}};
 const ship={kind:'ship',itemID:10,mode:'FOLLOW',targetEntityID:20,followRange:0,activeModuleEffects:new Map()};
 const target={kind:'asteroid',itemID:20};let dist=12000,starts=[],stops=0,follows=0,scans=0,reads=0,transfers=0,allow=true,refuse=false;
 const scene={getShipEntityForSession:()=>ship,getEntityByID:id=>id===20?target:undefined,getGridBubbleIDForEntity:()=>1,getEntitySurfaceDistance:()=>dist,getEntitiesInGridBubble:()=>{scans++;return [target]},followBall:(_,id,range)=>{follows++;ship.mode='FOLLOW';ship.targetEntityID=id;ship.followRange=range;return true},stop:()=>{stops++;ship.mode='STOP';},activatePropulsionModule:(_,item,name,opts)=>{starts.push({item,name,opts});ship.activeModuleEffects.set(item.itemID,{effectName:name});return {success:true}},deactivatePropulsionModule:(_,id)=>{stops++;ship.activeModuleEffects.delete(id);return {success:true}}};
 const prop=createApproachPropulsion(null,{fitted:()=>{reads++;return [{itemID:1,typeID:101},{itemID:2,typeID:102}]},online:()=>true,has:(id,name)=>id===101?name==='moduleBonusAfterburner':name==='moduleBonusMicrowarpdrive',active:e=>/^moduleBonus/.test(e.effectName),local:()=>true});
 let contents=[{itemID:99}];const broker={_boundContexts:new Map([['original',{inventoryID:5}]]),_buildPlayerSpaceLootSource:()=>({ownerID:1}),_getSpaceContainerScopeAccessError:()=>null,Handle_MultiAdd(args,s){transfers++;assert.notEqual(s.currentBoundObjectID,'original');assert.deepEqual(this._boundContexts.get(s.currentBoundObjectID),{inventoryID:10,locationID:300001,flagID:5,kind:'shipInventory',ownerID:null});assert.equal(args[1],20);if(refuse)throw Error('Cargo full');contents=contents.filter(x=>!args[0].includes(x.itemID));}};
 const loot=createPVELoot(null,{broker:()=>broker,right:()=>allow,local:()=>true,contents:()=>contents});
 return {session,ship,target,scene,prop,loot,broker,starts,get stops(){return stops},get follows(){return follows},get scans(){return scans},get reads(){return reads},get transfers(){return transfers},setDist(v){dist=v},deny(){allow=false},refuse(){refuse=true},fill(n){contents=Array.from({length:n},(_,i)=>({itemID:99+i}))}};
}
test('options are opt-in, validate modes, and round-trip',()=>{const base=featurePreferences();assert.equal(base.autoPropulsion,'off');assert.equal(base.pveLoot,false);assert.equal(featureRequest({autoPropulsion:'mwd',pveLoot:true},base).autoPropulsion,'mwd');assert.throws(()=>featureRequest({autoPropulsion:'bad'},base));assert.throws(()=>featureRequest({pveLoot:1},base));});
test('all four jobs prefer AB automatically; explicit MWD and native repeating cycles',()=>{for(const job of ['mining','boosting','hauling','pve']){const f=fixture(),s={enabled:true,job,autoPropulsion:'auto'};f.prop.tick(f.session,s,f.scene,f.ship,0);assert.equal(f.starts.length,1);assert.equal(f.starts[0].name,'moduleBonusAfterburner');assert.equal(f.starts[0].opts.repeat,1);}const f=fixture();f.prop.tick(f.session,{enabled:true,autoPropulsion:'mwd'},f.scene,f.ship,0);assert.equal(f.starts[0].name,'moduleBonusMicrowarpdrive');});
test('propulsion never duplicates active manual modules; near range stops owned modules only',()=>{const f=fixture(),s={enabled:true,autoPropulsion:'auto'};f.ship.activeModuleEffects.set(8,{effectName:'moduleBonusAfterburner'});f.prop.tick(f.session,s,f.scene,f.ship,0);assert.equal(f.starts.length,0);f.ship.activeModuleEffects.clear();f.prop.tick(f.session,s,f.scene,f.ship,1000);assert.equal(f.starts.length,1);f.ship.followRange=1000;f.setDist(1000);f.prop.tick(f.session,s,f.scene,f.ship,2000);assert.equal(f.stops,1);for(let n=0;n<10000;n++)f.prop.tick(f.session,s,f.scene,f.ship,3000+n*100);assert.equal(f.starts.length,1);});
test('propulsion attempt cap over simulated 24 hours; manual stop suppresses reactivation',()=>{const f=fixture(),s={enabled:true,autoPropulsion:'auto'};for(let now=0;now<86400000;now+=100){f.ship.activeModuleEffects.clear();f.prop.tick(f.session,s,f.scene,f.ship,now);}assert.equal(f.starts.length,6);assert.equal(f.reads,6);const g=fixture(),t={enabled:true,autoPropulsion:'auto'};g.prop.tick(g.session,t,g.scene,g.ship,0);assert.equal(g.prop.manualStop(t,1),true);g.ship.activeModuleEffects.clear();g.prop.tick(g.session,t,g.scene,g.ship,20000);assert.equal(g.starts.length,1);});
test('loot follows once, waits for native range, transfers and restores original binding',()=>{const f=fixture(),s={enabled:true,pveLoot:true};f.target.kind='wreck';assert.match(f.loot.tick(f.session,s,f.scene,f.ship,0),/Approaching/);assert.equal(f.follows,1);for(let now=100;now<5000;now+=100)f.loot.tick(f.session,s,f.scene,f.ship,now);assert.equal(f.follows,1);f.setDist(2000);assert.match(f.loot.tick(f.session,s,f.scene,f.ship,5000),/Collecting/);assert.equal(f.transfers,1);assert.equal(f.session.currentBoundObjectID,'original');assert.equal(f.broker._boundContexts.size,1);f.loot.tick(f.session,s,f.scene,f.ship,10000);assert.equal(f.transfers,1);});
test('no theft, no out-of-mission looting, no transfer during warp',()=>{for(const mode of ['rights','mission','warp']){const f=fixture(),s={enabled:true,pveLoot:true};f.target.kind='wreck';f.setDist(1000);if(mode==='rights')f.deny();if(mode==='warp')f.ship.pendingWarp=true;f.loot.tick(f.session,s,f.scene,f.ship,0,mode==='mission'?{mission:123}:{});assert.equal(f.transfers,0);assert.equal(f.follows,0);}});
test('cargo refusal restores binding and avoids a retry storm',()=>{const f=fixture(),s={enabled:true,pveLoot:true};f.target.kind='wreck';f.setDist(1000);f.refuse();for(let now=0;now<86400000;now+=1000)f.loot.tick(f.session,s,f.scene,f.ship,now);assert.equal(f.transfers,1);assert.equal(f.broker._boundContexts.size,1);assert.equal(f.session.currentBoundObjectID,'original');});
test('unreachable wreck is abandoned after one approach and bounded scan time',()=>{const f=fixture(),s={enabled:true,pveLoot:true};f.target.kind='wreck';for(let now=0;now<86400000;now+=1000)f.loot.tick(f.session,s,f.scene,f.ship,now);assert.equal(f.follows,1);assert.equal(f.transfers,0);assert.ok(f.scans<=24);});
test('large wreck contents are collected in bounded 16-item batches',()=>{const f=fixture(),s={enabled:true,pveLoot:true};f.target.kind='wreck';f.setDist(1000);f.fill(40);for(let now=0;now<20000;now+=1000)f.loot.tick(f.session,s,f.scene,f.ship,now);assert.equal(f.transfers,3);assert.equal(f.broker._boundContexts.size,1);});
test('long mining approach remains active through native repeat cycles until exact follow range',()=>{
 const f=fixture(),s={enabled:true,job:'mining',autoPropulsion:'ab'};f.ship.followRange=9000;f.setDist(60000);
 f.prop.tick(f.session,s,f.scene,f.ship,0);const effect=f.ship.activeModuleEffects.get(1);
 // Simulate native cycle boundaries: repeating activation retains the effect.
 for(let now=1000;now<=180000;now+=1000){if(now%10000===0&&f.starts[0].opts.repeat!==1)f.ship.activeModuleEffects.delete(1);f.setDist(60000-now/4);f.prop.tick(f.session,s,f.scene,f.ship,now);assert.equal(f.ship.activeModuleEffects.get(1),effect);}
 f.setDist(9001);f.prop.tick(f.session,s,f.scene,f.ship,181000);assert.equal(f.stops,0);assert.equal(f.starts.length,1);assert.equal(f.reads,1);
 f.setDist(9000);f.prop.tick(f.session,s,f.scene,f.ship,182000);assert.equal(f.stops,1);
 f.setDist(9200);for(let now=183000;now<=210000;now+=1000)f.prop.tick(f.session,s,f.scene,f.ship,now);assert.equal(f.starts.length,1);
 f.setDist(9600);f.prop.tick(f.session,s,f.scene,f.ship,211000);assert.equal(f.starts.length,2);
});
test('short approaches boost below old 4000m threshold and stop exactly at range',()=>{
 const f=fixture(),s={enabled:true,autoPropulsion:'ab'};f.ship.followRange=2500;f.setDist(3000);f.prop.tick(f.session,s,f.scene,f.ship,0);assert.equal(f.starts.length,1);
 f.setDist(2501);f.prop.tick(f.session,s,f.scene,f.ship,1000);assert.equal(f.stops,0);
 f.setDist(2500);f.prop.tick(f.session,s,f.scene,f.ship,2000);assert.equal(f.stops,1);
});
test('native deferred stop is requested once, and does not touch manual propulsion',()=>{
 const f=fixture(),s={enabled:true,autoPropulsion:'ab'};f.ship.followRange=5000;let calls=0;
 f.scene.deactivatePropulsionModule=(_,id,opts)=>{calls++;assert.equal(opts.deferUntilCycle,true);f.ship.activeModuleEffects.get(id).deactivateAtMs=10000;return {success:true};};
 f.prop.tick(f.session,s,f.scene,f.ship,0);f.setDist(5000);for(let now=1000;now<10000;now+=1000)f.prop.tick(f.session,s,f.scene,f.ship,now);assert.equal(calls,1);
 f.prop.stop(f.session,s,10000);assert.equal(calls,1);
});
test('warp, docking, stop, disabled mode, target disappearance and scope change end owned repeat',()=>{
 for(const cancel of [f=>{f.ship.pendingWarp=true},f=>{f.ship.pendingDock=true},f=>{f.ship.mode='STOP'},(f,s)=>{s.enabled=false},(f,s)=>{s.autoPropulsion='off'},f=>{f.scene.getEntityByID=()=>null},f=>{f.scene.getGridBubbleIDForEntity=e=>e===f.ship?1:2}]){
  const f=fixture(),s={enabled:true,autoPropulsion:'ab'};f.prop.tick(f.session,s,f.scene,f.ship,0);cancel(f,s);f.prop.tick(f.session,s,f.scene,f.ship,1000);assert.equal(f.stops,1);assert.equal(f.starts.length,1);
 }
});
test('native refusal to stop retries without activating another effect',()=>{
 const f=fixture(),s={enabled:true,autoPropulsion:'ab'};let calls=0;const original=f.scene.deactivatePropulsionModule;
 f.scene.deactivatePropulsionModule=(...args)=>{if(++calls===1)return {success:false};return original(...args);};
 f.prop.tick(f.session,s,f.scene,f.ship,0);s.enabled=false;f.prop.tick(f.session,s,f.scene,f.ship,1000);f.prop.tick(f.session,s,f.scene,f.ship,1100);assert.equal(calls,1);f.prop.tick(f.session,s,f.scene,f.ship,2000);assert.equal(calls,2);assert.equal(f.stops,1);
});
test('capacitor reserve pauses owned propulsion and resumes only above hysteresis threshold',()=>{
 const f=fixture(),s={enabled:true,job:'mining',autoPropulsion:'ab'};f.ship.capacitorCapacity=100;f.ship.capacitorChargeRatio=.8;
 f.prop.tick(f.session,s,f.scene,f.ship,0);assert.equal(f.starts.length,1);
 f.ship.capacitorChargeRatio=.25;f.prop.tick(f.session,s,f.scene,f.ship,1000);assert.equal(f.stops,1);
 f.ship.capacitorChargeRatio=.40;f.prop.tick(f.session,s,f.scene,f.ship,20000);assert.equal(f.starts.length,1);
 f.ship.capacitorChargeRatio=.45;f.prop.tick(f.session,s,f.scene,f.ship,21000);assert.equal(f.starts.length,2);
});
test('progress renews retry budget but manual stop remains authoritative',()=>{
 const f=fixture(),s={enabled:true,autoPropulsion:'ab'};for(let i=0;i<8;i++){f.ship.activeModuleEffects.clear();f.setDist(30000-i*1000);f.prop.tick(f.session,s,f.scene,f.ship,i*10000);}
 assert.equal(f.starts.length,8);f.prop.manualStop(s,1);f.ship.activeModuleEffects.clear();f.setDist(10000);f.prop.tick(f.session,s,f.scene,f.ship,90000);assert.equal(f.starts.length,8);
});
test('stalled navigation only retries owned mining follow twice',()=>{
 const f=fixture(),s={enabled:true,job:'mining',autoPropulsion:'ab',approachTarget:{id:20,range:0}};
 for(let now=0;now<180000;now+=1000)f.prop.tick(f.session,s,f.scene,f.ship,now);assert.equal(f.follows,2);assert.equal(f.starts.length,1);
});
