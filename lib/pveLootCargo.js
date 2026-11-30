"use strict";
const qty=r=>Number(r?.singleton)>0?1:Math.max(0,Number(r?.quantity??r?.stacksize)||0);
const dock=s=>Number(s?.stationID||s?.stationid||0);
// Track only fresh cargo IDs with confirmed disappearance from the source.
// Merged stacks are deliberately not claimed: they may contain personal stock.
function createLootCargo({clock=Date.now,read,readHangar,move,capacity,type}){
 const runs=new WeakMap();let nextTransfer=0;
 function reset(s){runs.delete(s);}
 function state(s,ship){let r=runs.get(s);if(!r||r.shipID!==ship.itemID){r={shipID:ship.itemID,rows:new Map(),stacks:0,units:0,baseValue:0,priced:0};runs.set(s,r);}return r;}
 function bounded(rows){return Array.isArray(rows)&&rows.length<=4096?rows:null;}
 function before(session,s,ship){if(!s.pveAutoUnload&&!s.pveLoot)return null;try{const rows=bounded(read(session,ship.itemID));return rows&&new Set(rows.map(x=>Number(x.itemID)));}catch{return null;}}
 function after(session,s,ship,beforeIDs,source,remaining){if(!beforeIDs)return;try{
  const rows=bounded(read(session,ship.itemID));if(!rows)return;
  const gone=new Map(),left=new Set(remaining.map(x=>Number(x.itemID)));for(const item of source)if(!left.has(Number(item.itemID)))gone.set(Number(item.typeID),(gone.get(Number(item.typeID))||0)+qty(item));
  const r=state(s,ship);
  for(const row of rows){const id=Number(row.itemID),tid=Number(row.typeID),n=qty(row),available=gone.get(tid)||0;if(beforeIDs.has(id)||r.rows.has(id)||!Number.isSafeInteger(id)||id<=0||!Number.isSafeInteger(n)||n<=0||n>available)continue;
   gone.set(tid,available-n);r.stacks++;r.units+=n;const meta=type(tid);const price=Number(meta?.basePrice);if(Number.isFinite(price)&&price>0){r.baseValue+=price*n;r.priced+=n;}
   // Only automatically move new, exact, non-charge, non-container loot rows.
   // Unknown categories fail closed; ammo, drones, ships, containers and fuel
   // are deliberately left for manual handling.
   if([7,16,20,34,35].includes(Number(meta?.categoryID))&&r.rows.size<256)r.rows.set(id,{id,tid,n});
  }
 }catch{}}
 function due(session,s,ship){if(!s.pveAutoUnload||!runs.get(s)?.rows.size)return false;try{const c=capacity(session,ship.itemID);return Number.isFinite(c?.used)&&Number.isFinite(c?.capacity)&&c.capacity>0&&c.used/c.capacity*100>=(s.pveUnloadThreshold??80);}catch{return false;}}
 function unload(session,s,shipID,stationID){const r=runs.get(s);if(!r||r.shipID!==shipID||dock(session)!==stationID)return 'error';if(clock()<nextTransfer)return 'waiting';
  try{const cargo=bounded(read(session,shipID)),hangar=bounded(readHangar(session,stationID));if(!cargo||!hangar)return 'error';const byID=new Map(cargo.map(x=>[Number(x.itemID),x]));
   for(const [id,entry] of r.rows){const item=byID.get(id);if(!item||Number(item.typeID)!==entry.tid||qty(item)!==entry.n){r.rows.delete(id);continue;}
    const before=hangar.filter(x=>Number(x.typeID)===entry.tid).reduce((n,x)=>n+qty(x),0);nextTransfer=clock()+1000;
    move(session,shipID,stationID,id,entry.n);
    const afterCargo=bounded(read(session,shipID)),afterHangar=bounded(readHangar(session,stationID));
    if(!afterCargo||!afterHangar||afterCargo.some(x=>Number(x.itemID)===id)||afterHangar.filter(x=>Number(x.typeID)===entry.tid).reduce((n,x)=>n+qty(x),0)-before!==entry.n)return 'error';
    r.rows.delete(id);return r.rows.size?'waiting':'done';
   }
   return 'done';
  }catch{return 'error';}
 }
 function view(s){const r=runs.get(s);return r?{stacks:r.stacks,units:r.units,baseValue:r.baseValue,pricedUnits:r.priced,unloadable:r.rows.size}:null;}
 return {reset,before,after,due,unload,view};
}
module.exports={createLootCargo};
