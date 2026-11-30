"use strict";
const {publicGrid}=require('./grid');
const WAVE_WAIT_MS=20000, WARP_TIMEOUT_MS=120000, MAX_VISITED=256;
const positive=n=>Number.isSafeInteger(Number(n))&&Number(n)>0;
const family=e=>String(e?.signalTrackerSiteFamily||e?.signalTrackerAnomalySiteFamily||'').toLowerCase();
function eligible(e){return e?.signalTrackerUniverseSeededSite===true&&e.signalTrackerAnomalySite===true&&e.signalTrackerStaticSite!==true&&['combat','combat_anomaly','drone','drone_anomaly'].includes(family(e))&&positive(e.itemID)&&positive(e.dungeonSiteInstanceID);}
// Native 261126.2 worldData solar-system rows use `security`, not the
// character/NPC field `securityStatus`. Never coerce missing data to zero.
function securityValue(system){
  const raw=system?.security??system?.securityStatus;
  if(typeof raw!=="number"&&(typeof raw!=="string"||!raw.trim()))return null;
  const n=Number(raw);return Number.isFinite(n)&&n>=-1&&n<=1?n:null;
}
function nullsec(system,systemID=system?.solarSystemID??system?.systemID){
  const sec=securityValue(system),id=Number(systemID),recordID=system?.solarSystemID??system?.systemID;
  return sec!==null&&sec<=0&&positive(id)&&id<31000000&&(recordID==null||Number(recordID)===id);
}
function instanceFree(session,scene){
  return (!scene?.sceneKind||scene.sceneKind==="solarSystem")&&
    [session?.spaceInstanceID,session?._space?.instanceID,scene?.instanceID].every(v=>v==null||v===0||v==="0");
}
// Difficulty is an advisory classification of the native site name, not a claim
// about the exact NPC composition. Unknown sites fail closed in restricted modes.
function tier(name){
 const n=String(name||'').toLowerCase();
 if(/\b(sanctum|haven|horde)\b/.test(n))return 3;
 if(/\b(hub|drone patrol)\b/.test(n))return 2;
 if(/\b(refuge|den|rally point|hideaway|burrow|drone (assembly|gathering|surveillance|menagerie|herd|squad))\b/.test(n))return 1;
 return null;
}
const policies=['noHigh','minor','lower','nearest','higher','highOnly'];
function select(scene,ship,visited,encode,requiredInstance=null,policy='nearest',blocked=()=>false){

  let best=null,score=Infinity,bestTier=Infinity;const here=publicGrid(scene,ship);
  function consider(e){if(!eligible(e)||visited.has(Number(e.dungeonSiteInstanceID))||(requiredInstance!==null&&Number(e.dungeonSiteInstanceID)!==requiredInstance))return;
    if(blocked(e))return;
    const p=e.position,q=ship.position;if(!p||!q||![p.x,p.y,p.z,q.x,q.y,q.z].every(Number.isFinite))return;
    const d=here!=null&&publicGrid(scene,e)===here?0:Math.hypot(p.x-q.x,p.y-q.y,p.z-q.z);
    const name=String(e.signalTrackerSiteLabel||e.itemName||e.itemID).slice(0,160), level=tier(name);
    if(policy==='noHigh'&&(level===null||level>2)||policy==='minor'&&level!==1||policy==='highOnly'&&level!==3)return;
    const rank=policy==='nearest'?0:policy==='higher'||policy==='highOnly'?4-(level??0):level??4;
    if(rank<bestTier||rank===bestTier&&d<score){bestTier=rank;score=d;best={siteID:Number(e.itemID),instanceID:Number(e.dungeonSiteInstanceID),systemID:Number(scene.systemID),name,tier:level,targetID:encode(scene.systemID,e.dungeonSiteInstanceID)};}}
  for(const e of scene.staticEntitiesByID?.values()||scene.staticEntities||[])consider(e);
  for(const e of scene.dynamicEntities?.values()||[])consider(e);
  return best;
}
function waveWait(s){const n=s?.pveWaveWaitSeconds;return Number.isInteger(n)&&n>=5&&n<=120?n*1000:WAVE_WAIT_MS;}
function quietReady(op,hasTargets,now,wait=WAVE_WAIT_MS){if(hasTargets){op.quietSince=null;return false;}op.quietSince??=now;return now-op.quietSince>=wait;}
// Read native live grid membership, not a distance estimate. Unknown or
// non-NPC ships are conservatively considered occupied; never target them.
function nameFilter(s){
  const terms=value=>typeof value==='string'&&value.length<=256?value.toLowerCase().split(',').map(t=>t.trim()).filter(Boolean):[];
  const allow=terms(s?.pveAnomalyAllowNames),deny=terms(s?.pveAnomalyDenyNames);
  return marker=>{const name=String(marker.signalTrackerSiteLabel||marker.itemName||'').toLowerCase();return deny.some(term=>name.includes(term))||allow.length>0&&!allow.some(term=>name.includes(term));};
}
function occupancy(scene,ship){
  const grids=new Set(),instances=new Set();
  for(const e of scene.dynamicEntities?.values()||[]){
    if(e?.kind!=="ship"||e.nativeNpc===true||Number(e.itemID)===Number(ship.itemID)||e.destroyed||e.exploding)continue;
    const key=publicGrid(scene,e);if(key!=null)grids.add(key);
    if(positive(e.dungeonSiteInstanceID))instances.add(Number(e.dungeonSiteInstanceID));
  }
  return marker=>instances.has(Number(marker.dungeonSiteInstanceID))||grids.has(publicGrid(scene,marker));
}
const RESERVATION_MS=90000,MAX_RESERVATIONS=1024,RESCAN_MS=15000,NATIVE_WAIT_MS=180000;
function waitBudget(s){const n=s?.pveAnomalyWaitSeconds;return Number.isInteger(n)&&n>=0&&n<=600?n*1000:0;}
function createReservations(clock){
  const scenes=new WeakMap();
  function table(scene){let m=scenes.get(scene);if(!m){m=new Map();scenes.set(scene,m);}return m;}
  function get(scene,instance){const m=table(scene),entry=m.get(instance);if(entry&&entry.expires<=clock()){m.delete(instance);return null;}return entry||null;}
  return {
    blocked(scene,instance,pilot,job){const r=get(scene,instance);return !!r&&(r.pilot!==pilot||r.job!==job);},
    claim(scene,instance,pilot,job){const m=table(scene),r=get(scene,instance);if(r&&(r.pilot!==pilot||r.job!==job))return false;
      if(!r&&m.size>=MAX_RESERVATIONS){for(const [id,entry] of m)if(entry.expires<=clock())m.delete(id);if(m.size>=MAX_RESERVATIONS)return false;}
      if(r){if(r.expires-clock()<=RESERVATION_MS-RESCAN_MS)r.expires=clock()+RESERVATION_MS;}else m.set(instance,{pilot,job,expires:clock()+RESERVATION_MS});return true;},
    release(scene,instance,pilot,job){const r=get(scene,instance);if(r&&r.pilot===pilot&&r.job===job)table(scene).delete(instance);},
  };
}
module.exports={nameFilter,occupancy,createReservations,waitBudget,RESCAN_MS,NATIVE_WAIT_MS,tier,policies,eligible,securityValue,nullsec,instanceFree,select,quietReady,waveWait,WAVE_WAIT_MS,WARP_TIMEOUT_MS,MAX_VISITED};
