'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {tier,select}=require('../lib/pveAnomalies');
const {createTargetLocker}=require('../lib/pveTargetLocks');
const {classify,createPVETank}=require('../lib/pveTank');
const {featurePreferences,featureRequest}=require('../lib/featureSettings');
function site(id,label,x){return {itemID:id,dungeonSiteInstanceID:id+100,signalTrackerSiteLabel:label,signalTrackerUniverseSeededSite:true,signalTrackerAnomalySite:true,signalTrackerSiteFamily:'combat',position:{x,y:0,z:0},grid:`site${id}`};}
test('native labels: lower priority independent of distance; strict no-high and minor filters never accept unknown or high sites',()=>{
 const markers=[site(1,'Guristas Haven',10),site(2,'Guristas Forsaken Hub',20),site(3,'Guristas Rally Point',200),site(4,'Forsaken Sanctum',5),site(5,'Teeming Drone Horde',6),site(6,'Unrecognized event',1)];
 const scene={systemID:30000001,staticEntitiesByID:new Map(markers.map(e=>[e.itemID,e])),getLivePublicGridClusterKeyForEntity:e=>e.grid}, ship={position:{x:0,y:0,z:0},grid:'origin'};
 const pick=(policy,visited=new Set(),required=null)=>select(scene,ship,visited,(sys,id)=>`${sys}/${id}`,required,policy);
 assert.equal(pick('noHigh').siteID,3);assert.equal(pick('noHigh',new Set([103])).siteID,2);assert.equal(pick('noHigh',new Set([102,103])),null);
 assert.equal(pick('minor',new Set([103])),null);assert.equal(pick('lower',new Set([102,103])).siteID,4);assert.equal(pick('nearest').siteID,6);assert.equal(pick('noHigh',new Set(),101),null);
 assert.equal(tier('Drone Assembly'),1);assert.equal(tier('Drone Patrol'),2);assert.equal(tier('Drone Horde'),3);
});
test('combat preferences default and validate, rejecting unsafe inputs',()=>{const current=featurePreferences({});assert.equal(current.pveAnomalyPolicy,'noHigh');assert.equal(current.pveLockCount,4);assert.equal(current.pveAutoTank,false);
 const next=featureRequest({pveAnomalyPolicy:'minor',pveLockCount:6,pveAutoTank:true,pveRepairThreshold:65,pveCapReserve:30},current);assert.equal(next.pveLockCount,6);assert.equal(next.pveRepairThreshold,65);
 for(const p of [{pveAnomalyPolicy:'all'},{pveLockCount:11},{pveLockCount:0},{pveAutoTank:'yes'},{pveRepairThreshold:100},{pveCapReserve:-1}])assert.throws(()=>featureRequest(p,current),/Invalid/);});
function lockFixture(limit=4){const ship={lockedTargets:new Map(),pendingTargetLocks:new Map()},s={pveLocks:new Set()},requests=[];
 const scene={getEntityTargetingStats:()=>({effectiveMaxLockedTargets:limit,maxTargetRange:10}),isTargetLockRangeValid:(a,b)=>b.range<10,addTarget:(session,id)=>{requests.push(id);ship.pendingTargetLocks.set(id,{});return {success:true};}};
 return {ship,s,requests,scene,locker:createTargetLocker(),rows:Array.from({length:20},(_,i)=>({itemID:i+1,range:i===0?100:5}))};}
test('multi-lock honors native skills, existing manual locks, pending locks and range',()=>{const f=lockFixture(4);f.ship.lockedTargets.set(100,{});f.ship.pendingTargetLocks.set(101,{});const pool=f.locker.fill({},f.s,f.scene,f.ship,f.rows,8,1000);assert.deepEqual([...pool],[2,3]);assert.deepEqual(f.requests,[2,3]);assert.equal(f.s.pveLocks.has(100),false);assert.deepEqual([...f.locker.fill({},f.s,f.scene,f.ship,f.rows,8,2000)],[2,3]);assert.equal(f.requests.length,2);});
test('multi-lock four-request batch, manual capacity, failed requests back off for five seconds and jammed ship stops',()=>{const f=lockFixture(10);assert.equal(f.locker.fill({},f.s,f.scene,f.ship,f.rows,10,1000).size,4);assert.equal(f.locker.fill({},f.s,f.scene,f.ship,f.rows,10,2000).size,8);assert.equal(f.locker.fill({},f.s,f.scene,f.ship,f.rows,10,3000).size,10);assert.equal(f.requests.length,10);
 const g=lockFixture(10);g.scene.addTarget=(ss,id)=>{g.requests.push(id);return {success:false};};g.locker.fill({},g.s,g.scene,g.ship,g.rows.slice(0,5),10,1000);g.locker.fill({},g.s,g.scene,g.ship,g.rows.slice(0,5),10,2000);assert.equal(g.requests.length,4);g.locker.fill({},g.s,g.scene,g.ship,g.rows.slice(0,5),10,6000);assert.equal(g.requests.length,8);g.scene.getEntityTargetingStats=()=>({effectiveMaxLockedTargets:10,targetLockSuppressed:true});g.locker.fill({},g.s,g.scene,g.ship,g.rows,10,12000);assert.equal(g.requests.length,8);});
const effect=name=>({name,effectCategoryID:1});
test('native effect and hardener groups classify local and ancillary repairs, not passive or remote modules',()=>{
 for(const [name,kind] of [['shieldBoosting','shield'],['fueledShieldBoosting','shield'],['armorRepair','armor'],['fueledArmorRepair','armor'],['structureRepair','structure'],['adaptiveArmorHardener','hardener']])assert.deepEqual(classify([effect(name)],''),{name,kind});
 assert.deepEqual(classify([],'Shield Hardener',effect('modifyShieldResonance')),{kind:'hardener',name:'modifyShieldResonance'});
 assert.equal(classify([],'Armor Hardener',{name:'passive',effectCategoryID:0}),null);assert.equal(classify([],'Shield Resistance Amplifier',effect('online')),null);assert.equal(classify([{name:'remoteArmorRepair',effectCategoryID:2}],'Remote Armor Repairer'),null);
});
function tankFixture(){const items=[{itemID:1,typeID:1,online:true},{itemID:2,typeID:2,online:true},{itemID:3,typeID:3,online:true},{itemID:4,typeID:4,online:false}],calls=[];
 const ship={itemID:900,shieldCapacity:100,armorHP:100,structureHP:100,capacitorCapacity:100,capacitorChargeRatio:1,conditionState:{shieldCharge:.5,armorDamage:0,damage:0},activeModuleEffects:new Map()};
 const s={enabled:true,pveAutoTank:true,pveRepairThreshold:80,pveCapReserve:25,manualModuleStops:new Map()};
 const scene={getShipEntityForSession:()=>ship,activateGenericModule:(session,item,name,options)=>{calls.push(['activate',item.itemID,name,options]);ship.activeModuleEffects.set(item.itemID,{name});return {success:true};},deactivateGenericModule:(session,id,options)=>{calls.push(['stop',id,options]);ship.activeModuleEffects.delete(id);return {success:true};}};
 const tank=createPVETank(null,{fitted:()=>items,online:m=>m.online,classify:id=>({kind:['hardener','shield','armor','shield'][id-1],name:['hardener','shieldBoosting','armorRepair','shieldBoosting'][id-1]})});
 const tick=(now,hostiles=true)=>tank.tick({},s,scene,ship,now,hostiles);return {items,calls,ship,s,scene,tank,tick};}
test('tank activates fitted online modules only, stops repaired layer with hysteresis and honors capacitor and manual state',()=>{const f=tankFixture();f.tick(1000);assert.deepEqual(f.calls.map(c=>c.slice(0,3)),[['activate',1,'hardener'],['activate',2,'shieldBoosting']]);assert.equal(f.calls[0][3].repeat,1);f.tick(2000);assert.equal(f.calls.length,2);
 f.ship.conditionState.shieldCharge=.85;f.tick(3000);assert.equal(f.calls.length,2);f.ship.conditionState.shieldCharge=.92;f.tick(4000);assert.equal(f.calls.at(-1)[1],2);assert.equal(f.calls.at(-1)[0],'stop');
 f.ship.conditionState.armorDamage=.4;f.tick(5000);assert.equal(f.calls.at(-1)[1],3);f.ship.capacitorChargeRatio=.2;f.tick(6000);assert.equal(f.ship.activeModuleEffects.size,0);
 f.ship.capacitorChargeRatio=1;f.ship.conditionState.shieldCharge=.3;f.tick(11000);assert.equal(f.ship.activeModuleEffects.has(2),true);assert.equal(f.tank.manualStop(f.s,2),true);f.s.manualModuleStops.set(2,f.ship.itemID);f.ship.activeModuleEffects.delete(2);f.tick(20000);assert.equal(f.ship.activeModuleEffects.has(2),false);});
test('tank respects preexisting manual effects and disables only owned effects on quiet/stop; 24h accelerated idle stays quiet',()=>{const f=tankFixture();const manual={manual:true};f.ship.activeModuleEffects.set(2,manual);f.tick(1000);assert.equal(f.ship.activeModuleEffects.get(2),manual);f.tick(20000,false);assert.equal(f.ship.activeModuleEffects.has(1),true);f.tick(22000,false);assert.equal(f.ship.activeModuleEffects.has(1),false);f.tank.stop({},f.s);assert.equal(f.ship.activeModuleEffects.get(2),manual);f.s.pveAutoTank=false;const n=f.calls.length;for(let i=0;i<86400;i++)f.tick(23000+i*1000,false);assert.equal(f.calls.length,n);});
