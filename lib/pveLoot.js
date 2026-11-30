"use strict";
const path=require('node:path'),crypto=require('node:crypto');
const {publicGrid}=require('./grid');
const {createLootCargo}=require('./pveLootCargo');
// No independent timer, queue, save or retry loop. Only one native inventory
// batch per scheduler visit. Loot is restricted to locally accessible wrecks.
function createPVELoot(root,native=null,clock=Date.now){
 let api=native,nextTransferAt=0;const states=new WeakMap();
 function deps(){if(api)return api;const load=p=>require(path.join(root,'server/src',p));const broker=load('services/inventory/corporationOfficeInventoryObservers.js'),entitlement=load('services/_shared/spaceLootEntitlement.js'),scope=load('space/destiny/identity/interactionScope.js'),wrecks=load('space/npc/nativeNpcStore.js'),items=load('services/inventory/itemStore.js');const types=load('services/inventory/itemTypeRegistry.js');return api={cargo:(s,id)=>items.listContainerItems(Number(s.characterID||s.charid),id,5),hangar:(s,id)=>items.listContainerItems(Number(s.characterID||s.charid),id,4),type:types.resolveItemByTypeID,broker:broker.getLiveInventoryBroker,right:entitlement.sessionHasSpaceLootRight,local:scope.canEntitiesInteractLocally,contents:id=>wrecks.getNativeWreck(id)?wrecks.buildNativeWreckContents(id):items.listContainerItems(null,id,null)};}
 function bound(session,context,fn){
  const broker=deps().broker(),key='automining-logistics:'+crypto.randomUUID(),prior=session.currentBoundObjectID,had=Object.hasOwn(session,'currentBoundObjectID');
  if(!(broker?._boundContexts instanceof Map))throw Error('Native inventory broker unavailable');
  broker._boundContexts.set(key,context);
  try{session.currentBoundObjectID=key;return fn(broker);}finally{broker._boundContexts.delete(key);if(had)session.currentBoundObjectID=prior;else delete session.currentBoundObjectID;}
 }
 const cargo=createLootCargo({clock,read:(s,id)=>deps().cargo(s,id),readHangar:(s,id)=>deps().hangar(s,id),type:id=>deps().type(id),capacity:(s,id)=>bound(s,{inventoryID:id,locationID:Number(s._space?.systemID||s.solarsystemid||id),flagID:5,kind:'shipInventory',ownerID:null},b=>Object.fromEntries(b.Handle_GetCapacity([5],s,{}).args.entries)),move:(s,ship,station,id,n)=>bound(s,{inventoryID:station,locationID:station,flagID:4,kind:'stationHangar'},b=>{if(b.Handle_Add.constructor.name==='AsyncFunction')throw Error('Unexpected asynchronous transfer');return b.Handle_Add([id,ship],s,{flag:4,qty:n});})});
 function owns(r,ship){return r?.target&&r.issued&&!ship?.pendingWarp&&ship?.mode==='FOLLOW'&&Number(ship.targetEntityID)===r.target&&Number(ship.followRange)===0;}
 function stop(session,s,{manual=false,retain=false}={}){const r=states.get(s);if(!r)return;if(!manual&&owns(r,r.ship)&&r.scene.getShipEntityForSession(session)===r.ship)try{r.scene.stop(session);}catch{}r.target=0;r.issued=false;r.deadline=0;if(retain)return;states.delete(s);}
 function transfer(broker,session,ship,source,ids){
  // Use the existing native broker and a temporary server-owned cargo binding.
  // No constructor, persistent binding, client RPC, or asynchronous context.
  const key='automining-loot:'+crypto.randomUUID(),previous=session.currentBoundObjectID,had=Object.hasOwn(session,'currentBoundObjectID');
  if(!(broker._boundContexts instanceof Map)||typeof broker.Handle_MultiAdd!=='function'||broker.Handle_MultiAdd.constructor.name==='AsyncFunction')throw Error('Native inventory transfer unavailable');
  broker._boundContexts.set(key,{inventoryID:ship.itemID,locationID:Number(session._space?.systemID||session.solarsystemid||ship.itemID),flagID:5,kind:'shipInventory',ownerID:null});
  try{session.currentBoundObjectID=key;return broker.Handle_MultiAdd([ids,source],session);}
  finally{broker._boundContexts.delete(key);if(had)session.currentBoundObjectID=previous;else delete session.currentBoundObjectID;}
 }
 function tick(session,s,scene,ship,now,{mission=null,entities=null}={}){
  if(!s.pveLoot||!s.enabled||!scene||!ship||scene.getShipEntityForSession(session)!==ship||(s.job&&s.job!=='pve')||ship.pendingWarp||ship.mode==='WARP'||ship.pendingDock||ship.dockingTargetID||ship.cloaked||ship.isCloaked){stop(session,s);return null;}
  const grid=publicGrid(scene,ship);if(!grid)return null;
  let r=states.get(s);if(!r||r.scene!==scene||r.ship!==ship||r.grid!==grid||r.mission!==mission){stop(session,s);r={scene,ship,grid,mission,next:0,target:0,issued:false,started:now,seen:new Set(),work:false,batches:0};states.set(s,r);}
  if(now-r.started>=120000||r.seen.size>=32||r.batches>=32){stop(session,s,{retain:true});return null;}
  if(now<r.next)return r.target||r.work?'Approaching or collecting wreck loot.':null;
  r.next=now+5000;
  try{const d=deps(),broker=d.broker();if(!broker||typeof broker._buildPlayerSpaceLootSource!=='function'||typeof broker._getSpaceContainerScopeAccessError!=='function')return null;
   const eligible=e=>e?.kind==='wreck'&&!e.destroyed&&!e.exploding&&!e.isEmpty&&!r.seen.has(e.itemID)&&publicGrid(scene,e)===grid&&d.local(ship,e)&&(!mission||Number(e.dungeonSiteInstanceID)===Number(mission))&&(!scene.canSessionSeeDungeonScopedEntity||scene.canSessionSeeDungeonScopedEntity(session,e));
   if(r.target&&r.issued&&!owns(r,ship)){r.seen.add(r.target);r.target=0;r.issued=false;return null;}
   let target=r.target&&scene.getEntityByID(r.target);if(!eligible(target)){stop(session,s,{retain:true});target=null;}
   if(!target){let best=Infinity,checked=0;for(const e of entities||scene.getEntitiesInGridBubble?.(grid)||[]){if(++checked>4096)break;if(!eligible(e))continue;const dist=scene.getEntitySurfaceDistance(ship,e);if(!Number.isFinite(dist)||dist>100000||dist>=best)continue;const source=broker._buildPlayerSpaceLootSource(session,e.itemID);if(!source||!d.right(session,source))continue;best=dist;target=e;}}
   if(!target){r.work=false;return null;}
   r.work=true;
   const id=target.itemID,source=broker._buildPlayerSpaceLootSource(session,id);if(!source||!d.right(session,source)){r.seen.add(id);stop(session,s,{retain:true});return null;}
   const dist=scene.getEntitySurfaceDistance(ship,target);if(!Number.isFinite(dist)){r.seen.add(id);return null;}
   if(dist>2250){if(r.target!==id||!r.deadline){r.target=id;r.deadline=now+60000;r.issued=false;}if(now>=r.deadline){r.seen.add(id);stop(session,s,{retain:true});return null;}if(!r.issued){if(!scene.followBall(session,id,0)){r.seen.add(id);r.target=0;return null;}r.issued=true;}return 'Approaching wreck to collect loot.';}
   // Revalidate exact native open range, visibility, rights and cargo transfer.
   if(broker._getSpaceContainerScopeAccessError(session,id)){r.seen.add(id);stop(session,s,{retain:true});return null;}
   const contents=d.contents(id),ids=contents.slice(0,16).map(x=>Number(x.itemID)).filter(x=>Number.isSafeInteger(x)&&x>0);
   if(!ids.length){r.seen.add(id);stop(session,s,{retain:true});return null;}
   if(now<nextTransferAt)return "Waiting for the next safe loot transfer slot.";
   nextTransferAt=now+1000;
   const before=mission&&s.pveMode==='anomaly'?cargo.before(session,s,ship):null;
   const sourceRows=before?contents.filter(x=>ids.includes(Number(x.itemID))).map(x=>({...x})):null;
   r.target=id;r.batches++;try{transfer(broker,session,ship,id,ids);}catch{r.seen.add(id);r.batches=32;stop(session,s,{retain:true});return null;}
   const remaining=d.contents(id);if(before)cargo.after(session,s,ship,before,sourceRows,remaining);const remainingIDs=new Set(remaining.map(y=>Number(y.itemID)));if(!remaining.length||ids.every(x=>remainingIDs.has(x))){r.seen.add(id);stop(session,s,{retain:true});}
   return 'Collecting wreck loot.';
  }catch{if(r.target)r.seen.add(r.target);stop(session,s,{retain:true});r.next=now+10000;return null;}
 }
 return {tick,stop,cargo};
}
module.exports={createPVELoot};
