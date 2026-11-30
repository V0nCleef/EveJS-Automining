"use strict";
// A per-job bounded retry cache. Native targeting remains the final authority.
function createTargetLocker(){
 const states=new WeakMap();
 function state(s,ship){let r=states.get(s);if(!r||r.ship!==ship){r={ship,retry:new Map()};states.set(s,r);}return r;}
 function stats(scene,ship){return scene.getEntityTargetingStats?.(ship)||null;}
 function occupied(ship){return new Set([...(ship.lockedTargets?.keys()||[]),...(ship.pendingTargetLocks?.keys()||[])]);}
 function inRange(scene,ship,target,info){return !info||typeof scene.isTargetLockRangeValid!=='function'||scene.isTargetLockRangeValid(ship,target,info);}
 function request(session,s,scene,ship,target,now,info=stats(scene,ship)){
  const id=target.itemID, r=state(s,ship);
  if(ship.lockedTargets?.has(id)||ship.pendingTargetLocks?.has(id)||info?.targetLockSuppressed||!inRange(scene,ship,target,info))return false;
  if(info&&occupied(ship).size>=info.effectiveMaxLockedTargets)return false;
  if(now<(r.retry.get(id)||0))return false;
  if(r.retry.size>=128)r.retry.delete(r.retry.keys().next().value);
  r.retry.set(id,now+5000);
  const result=scene.addTarget(session,id);
  if(result?.success){s.pveLocks.add(id);return true;}return false;
 }
 function fill(session,s,scene,ship,rows,desired,now){
  const info=stats(scene,ship), pool=new Set(), occupiedIDs=occupied(ship);
  const max=info?Math.max(0,Math.min(10,Math.floor(info.effectiveMaxLockedTargets)||0)):1;
  const limit=Math.min(max,Math.max(1,Math.floor(desired)||1));
  if(!limit||info?.targetLockSuppressed)return pool;
  // Keep already locked hostiles first, regardless of which pilot acquired them.
  for(const target of rows){if(pool.size>=limit)break;if(occupiedIDs.has(target.itemID))pool.add(target.itemID);}
  let attempts=0;
  for(const target of rows){if(pool.size>=limit||occupiedIDs.size>=max||attempts>=4)break;
   if(occupiedIDs.has(target.itemID)||!inRange(scene,ship,target,info))continue;
   // At most four actual native lock requests per existing combat tick.
   const r=state(s,ship);if(now<(r.retry.get(target.itemID)||0))continue;
   attempts++;if(request(session,s,scene,ship,target,now,info)){occupiedIDs.add(target.itemID);pool.add(target.itemID);}
  }
  return pool;
 }
 return {request,fill,stop:s=>states.delete(s)};
}
module.exports={createTargetLocker};
