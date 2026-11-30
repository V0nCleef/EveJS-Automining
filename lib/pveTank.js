"use strict";
const path=require('node:path');
const {shipHealth}=require('./defense');
const REPAIRS=new Map([['shieldboosting','shield'],['fueledshieldboosting','shield'],['armorrepair','armor'],['fueledarmorrepair','armor'],['structurerepair','structure']]);
function classify(records,group,defaultEffect){
 for(const effect of records||[]){const name=String(effect?.name||'');const kind=name.toLowerCase()==='powerbooster'?'capacitor':REPAIRS.get(name.toLowerCase());if(kind&&Number(effect.effectCategoryID)===1)return {kind,name};
  if(['adaptivearmorhardener','modifyshieldresonance','modifyarmorresonance'].includes(name.toLowerCase())&&Number(effect.effectCategoryID)===1)return {kind:'hardener',name};}
 // Restrict the default native activation to the actual active hardener groups,
 // never passive resistance amplifiers, remote reps, bastion or other effects.
 const name=String(defaultEffect?.name||'');
 if(/^(shield hardener|armor hardener|armor resistance shift hardener)$/i.test(String(group||''))&&Number(defaultEffect?.effectCategoryID)===1&&name)return {kind:'hardener',name};
 return null;
}
function createPVETank(root,native=null){
 let api=native;const states=new WeakMap(),typeCache=new Map();
 function deps(){if(api)return api;if(!root)return null;const load=p=>require(path.join(root,'server/src',p));const fit=load('services/fitting/liveFittingState.js'),dogma=load('space/runtime/entityDogmaView.js'),effects=load('space/runtime/moduleActivationEffectRecord.js'),types=load('services/inventory/itemTypeRegistry.js');return api={fitted:dogma.getEntityRuntimeFittedItems,online:fit.isModuleOnline,classify:id=>classify(fit.getTypeEffectRecords(id),types.resolveItemByTypeID(id)?.groupName,effects.resolveDefaultActivationEffect(id))};}
 function requestStop(session,r,id,e,now=Date.now()){
  if(r.scene.getShipEntityForSession(session)!==r.ship||r.ship.activeModuleEffects?.get(id)!==e||r.stopping.has(id)||e.deactivateAtMs)return true;
  if(now<(r.stopRetry.get(id)??-Infinity))return false;
  r.stopRetry.set(id,now+5000);
  try{const result=r.scene.deactivateGenericModule(session,id,{deferUntilCycle:true});if(result?.success||e.deactivateAtMs||r.ship.activeModuleEffects?.get(id)!==e){r.stopping.add(id);return true;}}catch{}
  return false;
 }
 function stop(session,s,now=Date.now()){
  const r=states.get(s);if(!r)return true;r.cleanup=true;
  for(const [id,e] of r.owned){try{if(requestStop(session,r,id,e,now))r.owned.delete(id);}catch{}}
  if(r.owned.size)return false;states.delete(s);return true;
 }
 function retryCleanup(session,s,now){if(states.get(s)?.cleanup)stop(session,s,now);}
 function manualStop(s,id){const r=states.get(s);if(!r||!r.modules.some(m=>m.item.itemID===id))return false;r.owned.delete(id);r.stopping.delete(id);return true;}
 function tick(session,s,scene,ship,now,hostiles){
  if(!s.pveAutoTank||!s.enabled||!ship||!scene||ship.destroyed||ship.exploding||ship.cloaked||ship.isCloaked||ship.pendingWarp||ship.mode==='WARP'){stop(session,s,now);return;}
  let r=states.get(s);if(r&&(r.cleanup||r.ship!==ship||r.scene!==scene)){if(!stop(session,s,now))return;r=null;}
  if(!r){r={ship,scene,next:0,modules:[],owned:new Map(),stopping:new Set(),stopRetry:new Map(),retry:new Map(),nextFit:0,lastHostileAt:-Infinity};states.set(s,r);}
  if(now<r.next)return;r.next=now+1000;
  const d=deps();if(!d)return;
  if(now>=r.nextFit){r.nextFit=now+5000;const modules=[];for(const item of d.fitted(ship)||[]){if(!d.online(item))continue;const type=Number(item.typeID);let meta=typeCache.get(type);if(meta===undefined){meta=d.classify(type)||null;if(typeCache.size>=512)typeCache.delete(typeCache.keys().next().value);typeCache.set(type,meta);}if(meta)modules.push({item,...meta});}r.modules=modules;const ids=new Set(modules.map(m=>m.item.itemID));for(const id of r.retry.keys())if(!ids.has(id))r.retry.delete(id);for(const [id,e] of r.owned)if(!ids.has(id))requestStop(session,r,id,e,now);}
  for(const [id,e] of r.owned)if(ship.activeModuleEffects?.get(id)!==e){r.owned.delete(id);r.stopping.delete(id);r.stopRetry.delete(id);}
  if(hostiles)r.lastHostileAt=now;
  const threat=hostiles||now-r.lastHostileAt<20000;
  const health=shipHealth(ship),structureDamage=Number(ship.conditionState?.damage??0);
  health.structure=Number(ship.structureHP)>0&&Number.isFinite(structureDamage)?Math.max(0,Math.min(100,(1-structureDamage)*100)):null;
  const ratio=Number(ship.capacitorChargeRatio??1),cap=Number(ship.capacitorCapacity)>0&&Number.isFinite(ratio)?ratio*100:0;
  const reserve=s.pveCapReserve??25, threshold=s.pveRepairThreshold??80;
  let attempts=0,boosting=r.modules.some(m=>m.kind==='capacitor'&&ship.activeModuleEffects?.has(m.item.itemID));
  for(const m of r.modules){const id=m.item.itemID,active=ship.activeModuleEffects?.get(id),owned=r.owned.get(id)===active&&!!active;
   if(s.manualModuleStops?.get(id)===ship.itemID)continue;
   const booster=m.kind==='capacitor';
   if(booster&&!s.pveCapBooster){if(owned)requestStop(session,r,id,active,now);continue;}
   const healthy=m.kind==='hardener'?false:health[m.kind];
   const needed=booster?threat&&cap<=reserve:m.kind==='hardener'?threat:healthy!==null&&healthy<=threshold;
   const finished=m.kind==='hardener'?!threat:healthy===null||healthy>=Math.min(100,threshold+10);
   if(owned){if(!booster&&(finished||cap<=reserve))requestStop(session,r,id,active,now);continue;}
   if(active||!needed||(!booster&&cap<Math.min(100,reserve+5))||now<(r.retry.get(id)||0)||attempts>=4)continue;
   // Refresh capacitor after each native activation; native checks cost, charges,
   // cycle timing, online status and ship ownership independently.
   if(!booster&&Number(ship.capacitorChargeRatio??1)*100<Math.min(100,reserve+5))continue;
   if(booster&&(boosting||Number(ship.capacitorChargeRatio??1)*100>reserve))continue;
   if(!d.online(m.item))continue;
   attempts++;r.retry.set(id,now+5000);
   const result=scene.activateGenericModule(session,m.item,m.name,{repeat:booster?0:1});
   if(result?.success){if(booster)boosting=true;const effect=ship.activeModuleEffects?.get(id);if(effect)r.owned.set(id,effect);}
  }
 }
 return {tick,stop,retryCleanup,manualStop,view:s=>{const r=states.get(s);return {detected:r?.modules.length||0,managed:r?.owned.size||0};}};
}
module.exports={createPVETank,classify};
