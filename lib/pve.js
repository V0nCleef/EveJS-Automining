"use strict";
const { publicGrid } = require("./grid");
const path=require("node:path"),{randomUUID}=require("node:crypto");
const {retreatReason}=require("./defense");
const recovery=require("./pveRecovery");
const {createPVELoot}=require("./pveLoot");
const anomalies=require("./pveAnomalies");
const {createPVETank}=require("./pveTank");
const {createPVEProfit}=require("./pveProfit");
const {createTargetLocker}=require("./pveTargetLocks");
const {createPVEMissions}=require("./pveMissions");
const idOf=s=>Number(s.characterID||s.charid||0),shipOf=s=>Number(s.shipID||s.shipid||0);
const dockOf=s=>Number(s.stationID||s.stationid||s.structureID||s.structureid||0);
const moving=ship=>!ship||ship.pendingWarp||ship.mode==="WARP"||ship.pendingDock||ship.dockingTargetID||ship.cloaked||ship.isCloaked;
const distance=(a,b)=>a&&b&&[a.x,a.y,a.z,b.x,b.y,b.z].every(Number.isFinite)?Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z):Infinity;
const LABELS={warpAnomaly:"Warping to combat anomaly.",waitAnomaly:"Waiting for a new combat anomaly.",undocking:"PVE undocking.",routeBelt:"Travelling to the selected belt.",warpBelt:"Warping to the selected belt.",routeMission:"Travelling to the mission system.",warpMission:"Warping to the mission site.",engaging:"Engaging hostile rats.",returning:"Returning to the issuing agent.",turningIn:"Turning in the mission at the agent."};
const ROUTE_PHASES=new Set(["routeBelt","routeMission","returning"]);
const directFamilies=new Set(["laserTurret","hybridTurret","projectileTurret","precursorTurret","missileLauncher"]);
const shot=s=>Object.values(s?.rawShotDamage||{}).reduce((n,v)=>n+Math.max(0,Number(v)||0),0);

function createPVE({root,getAPI,getSpace,getSession,getState,getFleet,save=()=>"",clock=Date.now,native=null,missionNative=null,drones=null,onBegin=null,deployment=null,getDockedShip=()=>null,canUndock=()=>true,supplyState=()=>null,serviceDocked=()=>null,logError=console.error}) {
  let runtime,beltIndex;
  const loot=createPVELoot(root,native?.loot,clock);
  const tank=createPVETank(root,native?.tank);
  const locker=createTargetLocker();
  let walletProjection;
  const profit=createPVEProfit({clock,balance:session=>{
    if(native)return native.balance?.(session)??null;
    if(!root)return null;
    walletProjection||=require(path.join(root,"server/src/services/account/walletAuthorityProjection.js"));
    return walletProjection.getCharacterBalanceProjection(idOf(session))?.balance??null;
  }});
  const missions = createPVEMissions({ root, clock, native: missionNative });
  const siteReservations=anomalies.createReservations(clock);
  const claims=new WeakMap(),fields=new WeakMap(),grants=new Map(),issuedOrbits=new WeakMap();
  function deps() {
    if(native)return native;if(runtime)return runtime;
    const load=p=>require(path.join(root,"server/src",p));
    const dogma=load("space/runtime/entityDogmaView.js"),fit=load("services/fitting/liveFittingState.js"),group=load("services/moduleGrouping/moduleGroupingRuntime.js");
    const weapon=load("space/runtime/weaponSnapshot.js"),bank=load("space/runtime/groupedWeaponBank.js"),scope=load("space/destiny/identity/interactionScope.js");
    const world=load("space/worldData.js"),damage=load("space/combat/damage.js"),drone=load("services/drone/droneRuntime.js"),auto=load("space/runtime/autoTargetingMissiles.js"),types=load("services/inventory/itemTypeRegistry.js");
    runtime={belts:()=>world.ensureLoaded().asteroidBelts,belt:id=>world.ensureLoaded().asteroidBeltsById.get(Number(id)),
      anomalyTarget:(systemID,instanceID)=>load("services/exploration/signatures/targetIdRuntime.js").encodeTargetID("scene-anomaly",systemID,instanceID),
      validateAnomalyTarget:(session,target,scene)=>{const resolved=load("services/exploration/signatures/signatureRuntime.js").resolveSiteByTargetID(target.systemID,target.targetID,{scene,loadScene:false,characterID:idOf(session)});const instance=load("services/dungeon/dungeonRuntime.js").getInstanceReadOnly(target.instanceID);return resolved?.provider?.providerID==="sceneAnomalySite"&&resolved.siteKind==="anomaly"&&Number(resolved.siteID)===target.siteID&&Number(resolved.instanceID)===target.instanceID&&instance&&instance.ownership?.visibilityScope==="public";},
      anomalyCompleted:target=>{const instance=load("services/dungeon/dungeonRuntime.js").getInstanceReadOnly(target.instanceID);return instance?.ownership?.visibilityScope==="public"&&instance.lifecycleState==="completed";},
      system:id=>world.ensureLoaded().solarSystemsById.get(Number(id)),scope:e=>scope.resolveEntityInteractionScope(e),local:scope.canEntitiesInteractLocally,
      health:damage.getEntityMaxHealthLayers,currentHealth:damage.getEntityCurrentHealthLayers,type:id=>types.resolveItemByTypeID(id),drone,
      weapons:ship=>{
        const result=[],seen=new Set();
        for(const item of dogma.getEntityRuntimeFittedItems(ship)) {
          if(!fit.isModuleOnline(item))continue;
          const master=group.getMasterModuleID(ship.itemID,item.itemID)||item.itemID;
          if(Number(master)!==Number(item.itemID)||seen.has(master))continue;seen.add(master);
          const charge=dogma.getEntityRuntimeLoadedCharge(ship,item);
          if(auto.isAutoTargetingMissileCharge(charge))continue;
          const snapshot=weapon.buildWeaponSnapshotForEntity(ship,item,charge);
          if(!snapshot||!directFamilies.has(snapshot.family)||snapshot.isDefenderMissile||!(shot(snapshot)>0))continue;
          const context=bank.resolveGroupedWeaponBankContext(ship,null,item,{family:snapshot.family});
          result.push({item,snapshot:bank.buildBankedWeaponSnapshot(snapshot,context)});
        }
        return result;
      }};
    return runtime;
  }
  function live(session) {const scene=getSpace().getSceneForSession(session);return {scene,ship:scene?.getShipEntityForSession(session)};}
  function publicSpace(session,scene,ship) {
    if(session.spaceInstanceID||session._space?.instanceID||scene?.instanceID)return false;
    const scope=ship&&deps().scope(ship);return !scope||scope.valid&&!scope.scoped;
  }
  function belt(id) {
    const b=deps().belt(Number(id));if(!b)throw Error("Select an existing asteroid belt.");
    const systemID=Number(b.solarSystemID||b.systemID),system=deps().system(systemID);
    return {beltID:Number(b.itemID||b.beltID),name:String(b.itemName||b.name||b.beltName||b.itemID),systemID,
      systemName:String(system?.solarSystemName||system?.name||systemID)};
  }
  function searchBelts(session,query) {
    if(typeof query!=="string"||query.length<2||query.length>200)throw Error("Enter at least two characters of the belt or system name.");
    const term=query.trim().toLowerCase();if(term.length<2)throw Error("Enter at least two characters of the belt or system name.");
    if(/^\d+$/.test(term)){try{return [belt(Number(term))];}catch{
      if(!deps().system(Number(term)))return [];
      if(!beltIndex)beltIndex=deps().belts().map(b=>belt(b.itemID||b.beltID));
      return beltIndex.filter(b=>b.systemID===Number(term)).slice(0,40);
    }}
    if(!beltIndex)beltIndex=deps().belts().map(b=>belt(b.itemID||b.beltID));
    return beltIndex.filter(b=>(b.name+" "+b.systemName).toLowerCase().includes(term)||term.startsWith(b.systemName.toLowerCase()+" - ")).slice(0,40);
  }
  function catalogBelts(session,offset=0,limit=500) {
    if(!Number.isSafeInteger(offset)||offset<0||offset>100000||!Number.isSafeInteger(limit)||limit<1||limit>500)throw Error("Invalid belt catalog page.");
    if(!beltIndex)beltIndex=deps().belts().map(b=>belt(b.itemID||b.beltID));
    return {belts:beltIndex.slice(offset,offset+limit),more:offset+limit<beltIndex.length};
  }
  const grid = publicGrid;
  function hostile(scene,ship,e) {
    // Native belt-rat provenance proves hostility. A bounty or ship-like name
    // alone does not: those can also belong to neutral NPCs or player ships.
    const nativeGroup=String(deps().type?.(e?.typeID)?.groupName||"");
    const pirateGroup=/^Asteroid (Angel Cartel|Blood Raiders|Guristas|Sansha.s Nation|Serpentis) /i.test(nativeGroup);
    return e?.kind==="ship"&&e.nativeNpc===true&&(e.operatorKind==="asteroidBeltRat"||pirateGroup)&&e.itemID!==ship.itemID&&
      !e.destroyed&&!e.exploding&&!moving(e)&&publicSpace({},scene,e)&&deps().local(ship,e)&&grid(scene,e)===grid(scene,ship);
  }
  function anomalyHostile(scene,ship,op,e,key=grid(scene,ship)){
    return !!(key!=null&&e?.kind==="ship"&&e.nativeNpc===true&&e.isFriendly!==true&&e.airNpeFriendly!==true&&e.itemID!==ship.itemID&&!e.destroyed&&!e.exploding&&!moving(e)&&Number(e.dungeonSiteInstanceID)===op.anomaly.instanceID&&e.dungeonEncounterKey&&grid(scene,e)===key&&deps().local(ship,e));
  }
  function anomalyTargets(scene,ship,op,local){const rows=[];for(const e of local.entities)if(anomalyHostile(scene,ship,op,e,local.gridID))rows.push(e);return rows;}
  function rats(scene,ship) {
    const key=grid(scene,ship);if(!key)return [];
    let cache=fields.get(scene);if(!cache){cache=new Map();fields.set(scene,cache);}
    const source=scene.dynamicEntities,old=cache.get(key);
    let entry=old;
    if(!old||old.source!==source||old.size!==source?.size||clock()-old.at>=1000) {
      entry={source,size:source?.size,at:clock(),ids:[...(source?.values()||[])].filter(e=>hostile(scene,ship,e)).map(e=>e.itemID)};
      cache.set(key,entry);if(cache.size>32)for(const [g,c] of cache)if(clock()-c.at>5000)cache.delete(g);if(cache.size>64)cache.delete(cache.keys().next().value);
    }
    return entry.ids.map(id=>scene.getEntityByID(id)).filter(e=>hostile(scene,ship,e));
  }
  function strength(e) {return Object.values(deps().health(e)||{}).reduce((n,v)=>n+Math.max(0,Number(v)||0),0);}
  function shipClass(e) {
    const name=String(deps().type?.(e.typeID)?.groupName||"").toLowerCase();
    for(const [word,rank] of [["titan",10],["supercarrier",9],["carrier",8],["dreadnought",7],["battleship",6],["battlecruiser",5],["cruiser",4],["destroyer",3],["frigate",2]])if(name.includes(word))return rank;
    return 0;
  }
  function ranked(rows,priority,ship,ewar=false) {
    if (rows.length < 2) return rows;
    const direction=priority==="weakest"?1:-1;
    const currentHealth=deps().currentHealth;
    const scores=rows.map(entity=>{
      const maximum=strength(entity);
      const remaining=currentHealth ? Object.values(currentHealth(entity)||{}).reduce((n,v)=>n+Math.max(0,Number(v)||0),0) : maximum;
      return {entity,ewar:ewar?recovery.ewarPriority(deps().type?.(entity.typeID)):0,rank:shipClass(entity),maximum,remaining,range:distance(ship.position,entity.position)};
    });
    scores.sort((a,b)=>b.ewar-a.ewar||direction*(a.rank&&b.rank?a.rank-b.rank:a.maximum-b.maximum)||
      direction*(a.remaining-b.remaining)||a.range-b.range||Number(a.entity.itemID)-Number(b.entity.itemID));
    return scores.map(row=>row.entity);
  }
  function claimSet(scene,session,ship) {
    let gridClaims=claims.get(scene);if(!gridClaims){gridClaims=new Map();claims.set(scene,gridClaims);}
    const key=grid(scene,ship);let gridSet=gridClaims.get(key);if(!gridSet){
      if(gridClaims.size>=128){for(const [g,bucket] of gridClaims){for(const [owner,entry] of bucket)if(clock()-entry.at>60000)bucket.delete(owner);if(!bucket.size)gridClaims.delete(g);}if(gridClaims.size>=128)gridClaims.delete(gridClaims.keys().next().value);}
      gridSet=new Map();gridClaims.set(key,gridSet);
    }
    const fleet=getFleet?.(idOf(session)),owner=fleet||session;let set=gridSet.get(owner);
    if(!set){if(gridSet.size>=256){for(const [key,value] of gridSet)if(clock()-value.at>60000)gridSet.delete(key);if(gridSet.size>=256)gridSet.delete(gridSet.keys().next().value);}set={units:new Map(),focus:0,at:clock()};gridSet.set(owner,set);}set.at=clock();
    for(const [unit,c] of set.units) {
      const client=getSession(c.characterID),state=client&&getState(client),view=client&&live(client);
      if(clock()-c.at>10000||!state?.enabled||state.job!=="pve"||view?.scene!==scene||grid(scene,view.ship)!==key||getFleet?.(c.characterID)!==fleet)set.units.delete(unit);
    }
    return set;
  }
  function weapons(ship) {
    return deps().weapons(ship).filter(w=>directFamilies.has(w.snapshot?.family)&&shot(w.snapshot)>0&&Number.isFinite(Number(w.snapshot.durationMs))&&Number(w.snapshot.durationMs)>0)
      .map(w=>{const range=Number(w.snapshot.family==="missileLauncher"?w.snapshot.approxRange:w.snapshot.optimalRange);return {...w,dps:shot(w.snapshot)*1000/Number(w.snapshot.durationMs),range:Number.isFinite(range)&&range>0?range*(w.snapshot.family==="missileLauncher"?0.8:1):0};})
      .filter(w=>Number.isFinite(w.dps)&&w.dps>0)
      .sort((a,b)=>b.dps-a.dps||a.item.itemID-b.item.itemID);
  }
  function orbitRange(s,ship,kind){
    const override=Number(s.pveOrbitOverride);
    if(Number.isFinite(override)&&override>0)return override;
    return kind==="escort"?2500:weapons(ship)[0]?.range||0;
  }
  function setOrbit(session,s,targetID,range,kind){const op=s.pveJob;if(op.targetID!==targetID||op.orbitRange!==range||op.orbitKind!==kind){op.targetID=targetID;op.orbitRange=range;op.orbitKind=kind;op.nonce=randomUUID();op.version++;op.grant=null;grants.delete(idOf(session));notify(session,jobView(op));}}
  function jobView(op) {if(op?.deployment)return {...deployment.publicJob(op),orbitKind:op.orbitKind||null};return op?{id:op.id,nonce:op.nonce,version:op.version,shipID:op.shipID,phase:op.phase,belt:op.belt,anomaly:op.anomaly,anomalyCompleted:op.visited?.size,mission:op.mission,home:op.home,route:op.route||null,status:op.logistics&&op.phase==="returning"?(op.logistics.recovery?"Returning to selected station for combat recovery.":"Returning to selected station to unload loot."):LABELS[op.phase],targetID:op.targetID||null,orbitRange:op.orbitRange||0,orbitKind:op.orbitKind||null,grant:op.grant||null}:null;}
  function view(session,s) {
    if(Number(s.pveBeltID)!==s.pveBelt?.beltID) {try{s.pveBelt=Number(s.pveBeltID)?belt(s.pveBeltID):null;}catch{s.pveBelt=null;}}
    return {status:s.pveStatus||"PVE is off.",belt:s.pveBelt||null,fireMode:s.pveFireMode||"focus",priority:s.pvePriority||"strongest",
      orbitRange:s.pveOrbitRange||0,automaticRange:s.pveAutomaticRange||0,weaponCount:s.pveWeaponCount||0,targets:s.pveTargets||[],tank:tank.view(s),profit:profit.view(s),lootStats:loot.cargo.view(s),locks:s.pveLocks?.size||0,job:jobView(s.pveJob),deployment:["mission","anomaly"].includes(s.pveMode) ? null : deployment?.view(session,s)||null,authorized:false};
  }
  function notify(session,data) {try{session.sendNotification("OnAutoMiningPVE","clientID",[JSON.stringify(data)]);}catch{}}
  function phase(session,s,op,value) {
    op.phase=value;op.changed=clock();op.nonce=randomUUID();op.version++;op.grant=null;grants.delete(idOf(session));
    s.pveTravel=value==="engaging"?null:op;s.pveStatus=LABELS[value];notify(session,jobView(op));
  }
  function quiet(session,s,scene,ship,preserveOrbit=false) {
    const owned=s.pveOwned||new Map();
    if(scene&&ship?.itemID===s.pveShipID)for(const [id,effect] of owned)if(ship.activeModuleEffects?.get(id)===effect)
      try{scene.deactivateGenericModule(session,id,{deferUntilCycle:true});}catch{}
    if(scene&&ship?.itemID===s.pveShipID)for(const id of s.pveLocks||[]) {
      try{if(ship.pendingTargetLocks?.has(id))scene.cancelAddTarget?.(session,id);
      else if(ship.lockedTargets?.has(id))scene.removeTarget?.(session,id);}catch{}
    }
    const nativeDrone=deps().drone,ids=[...(s.pveManagedDroneIDs||[])].filter(id=>{
      const e=scene?.getEntityByID(id);return nativeDrone?.isDroneEntity(e)&&Number(e.ownerID)===idOf(session)&&Number(e.controllerID)===ship?.itemID;
    });
    if(ids.length)try{nativeDrone.commandReturnBay(session,ids);}catch{}
    s.pveManagedDroneIDs=new Set();s.pveDroneReplacementNeeded=false;s.pveDroneReplacementAttempts=0;s.pvePreviousDroneCount=0;s.pveOwned=new Map();s.pveLocks=new Set();s.pveStopRequested=new Set();
    // Combat cleanup must not forget the movement a paused escort still
    // needs to stop. Retire it only after the authorized Stop or job cleanup.
    if(!preserveOrbit)s.pveOwnedOrbit=null;
    s.pveTargets=[];s.pveWeaponRetry?.clear();grants.delete(idOf(session));
  }
  function releaseSite(session,op){if(op?.reservationScene){siteReservations.release(op.reservationScene,op.reservationInstance,idOf(session),op.id);op.reservationScene=null;op.reservationInstance=null;}}
  function selectSite(session,s,scene,ship,visited,required=null,op=null){
    const occupied=s.pveAvoidOccupied===true?anomalies.occupancy(scene,ship):null;
    const excluded=anomalies.nameFilter(s);
    return anomalies.select(scene,ship,visited,deps().anomalyTarget,required,s.pveAnomalyPolicy,e=>
      excluded(e)||!!occupied?.(e)||s.pveReserveAnomaly===true&&siteReservations.blocked(scene,Number(e.dungeonSiteInstanceID),idOf(session),op?.id));
  }
  function reserveSite(session,s,scene,op){
    if(op.reservationScene&&(op.reservationScene!==scene||op.reservationInstance!==op.anomaly.instanceID))releaseSite(session,op);
    if(siteReservations.claim(scene,op.anomaly.instanceID,idOf(session),op.id)){op.reservationScene=scene;op.reservationInstance=op.anomaly.instanceID;}
    else if(s.pveReserveAnomaly===true)throw Error("Anomaly reserved by another pilot or reservation limit reached.");
  }
  function siteAvailable(session,s,scene,ship,op){
    const marker=scene.getEntityByID(op.anomaly.siteID);
    return anomalies.eligible(marker)&&Number(marker.dungeonSiteInstanceID)===op.anomaly.instanceID&&!anomalies.nameFilter(s)(marker)&&
      !(s.pveAvoidOccupied===true&&anomalies.occupancy(scene,ship)(marker))&&
      !(s.pveReserveAnomaly===true&&siteReservations.blocked(scene,op.anomaly.instanceID,idOf(session),op.id));
  }
  function nextSite(session,s,op,scene,ship,target){
    op.anomaly=target;op.anomalyGrid=null;op.quietSince=null;op.nativeWaitSince=null;op.nativeCheckAt=null;op.nativeConfirmed=false;op.recallSince=null;op.warpAttempts=0;op.lastWarpAttempt=null;op.waitUntil=null;op.nextSiteScan=null;
    reserveSite(session,s,scene,op);phase(session,s,op,"warpAnomaly");
  }
  function waitOrStop(session,s,op,scene,ship){
    releaseSite(session,op);
    const budget=anomalies.waitBudget(s);
    if(budget){op.waitUntil=clock()+budget;op.nextSiteScan=clock()+anomalies.RESCAN_MS;op.nextSafetyCheck=clock();op.targetID=null;op.orbitRange=0;op.orbitKind=null;phase(session,s,op,"waitAnomaly");return;}
    stop(session,s,scene,ship);s.enabled=false;s.pveStatus="No remaining combat anomalies matching the filter. Change filter or start again when sites respawn.";save(session,s);
  }
  function stop(session,s,scene,ship) {
    profit.stop(session,s);tank.stop(session,s,clock());locker.stop(s);
    loot.stop(session,s);s.pveLootManual=false;
    issuedOrbits.delete(session);
    s.pveMissionStart = null;
    deployment?.cancelRequests(session);
    if(!s.pveJob&&!s.pveOwned?.size&&!s.pveLocks?.size&&!s.pveManagedDroneIDs?.size){deployment?.cleanup(session,s);return;}
    const op=s.pveJob;releaseSite(session,op);if(op)notify(session,{cancel:op.id});
    if (op?.mission) missions.stopGateFollow(session, op, scene, ship);
    quiet(session,s,scene,ship);
    if(op?.deployment)deployment.cancel(session,s);
    s.pveJob=null;s.pveTravel=null;s.pveInterrupted=false;s.pveQuiet=false;
    s.pveTargets=[];s.pveStatus="PVE stopped.";grants.delete(idOf(session));save(session,s);
  }
  function fail(session,s,scene,ship) {stop(session,s,scene,ship);s.enabled=false;s.pveStatus="PVE paused; use Start / Resume to retry.";save(session,s);}
  function valid(session,s,op) {
    if(op?.deployment)return deployment.validate(session,s,op);
    if(!op||!s.enabled||s.job!=="pve"||!s.pveClientReady||session.socket?.destroyed||getSession(idOf(session))!==session||shipOf(session)!==op.shipID||(op.anomaly ? s.pveMode!=="anomaly" : op.mission ? s.pveMode!=="mission" : Number(s.pveBeltID)!==op.belt.beltID)||s.haul)throw Error("PVE job no longer belongs to this pilot.");
    if(clock()-op.heartbeat>45000||!op.anomaly&&clock()-op.started>7200000&&op.phase!=="engaging")throw Error("PVE client or trip timed out.");
    const {scene,ship}=live(session);
    if(op.anomaly&&op.logistics){
      const docked=dockOf(session);if(clock()-op.logistics.started>300000)throw Error("Loot station trip timed out.");
      if(docked){if(docked!==op.home.stationID)throw Error("Docked at a different station.");return {scene,ship};}
      if(!scene||!ship||Number(scene.systemID)!==op.home.systemID||!anomalies.instanceFree(session,scene))throw Error("Loot station trip left the original system.");
      const scope=deps().scope(ship);if(!scope?.valid||scope.hasAirScope||scope.hasAbyssalScope||(scope.hasDungeonScope&&Number(scope.dungeonInstanceID)!==op.anomaly.instanceID))throw Error("Outside supported loot station trip scope.");
      if(retreatReason(s,ship))throw Error("PVE job no longer belongs to this pilot.");return {scene,ship};
    }
    if(op.anomaly){
      if(!scene||!ship||dockOf(session)||Number(scene.systemID)!==op.anomaly.systemID||!anomalies.nullsec(deps().system(scene.systemID),scene.systemID)||!anomalies.instanceFree(session,scene))throw Error("Anomaly runner requires the original nullsec system in space.");
      const scope=deps().scope(ship);if(!scope?.valid||scope.hasAirScope||scope.hasAbyssalScope||(scope.hasDungeonScope&&Number(scope.dungeonInstanceID)!==op.anomaly.instanceID&&op.phase!=="warpAnomaly"))throw Error("Outside selected anomaly scope.");
    } else if (op.mission) {
      if (session.spaceInstanceID || session._space?.instanceID || scene?.instanceID) {
        throw Error("This scene is outside the supported mission space.");
      }
      missions.assertScope(ship, op.mission);
    } else if (!publicSpace(session,scene,ship)) throw Error("Instanced or gated PVE is not supported.");
    if(ship&&retreatReason(s,ship))throw Error("PVE job no longer belongs to this pilot.");
    return {scene,ship};
  }
  function atBelt(scene,ship,op) {const entity=scene?.getEntityByID(op.belt.beltID);return entity&&grid(scene,ship)&&grid(scene,ship)===grid(scene,entity);}
  function missionDrones(scene, ship, session) {
    if (!scene || !ship) return false;
    const indexed = scene.droneEntityIDs instanceof Set;
    const rows = indexed ? scene.droneEntityIDs : scene.dynamicEntities?.values() || [];
    const drone = deps().drone;
    for (const row of rows) {
      const entity = indexed ? scene.getEntityByID(row) : row;
      if (drone?.isDroneEntity(entity) && Number(entity.ownerID) === idOf(session) &&
          Number(entity.controllerID) === Number(ship.itemID)) return true;
    }
    return false;
  }
  function beginMissionReturn(session,s,op,scene,ship) {
    loot.stop(session,s);
    if (op.mission.returnMode === "stay" || !(op.mission.stationID > 0 && op.mission.agentSystemID > 0)) {
      finishMission(session,s,scene,ship);return;
    }
    missions.stopGateFollow(session,op,scene,ship);
    quiet(session,s,scene,ship);
    op.home={stationID:op.mission.stationID,systemID:op.mission.agentSystemID};
    op.targetID=null;op.orbitRange=0;op.route=null;op.gatePermit=null;
    op.returnProgressAt=op.started=clock();
    phase(session,s,op,"returning");
  }
  function observeMissionReturn(session,s,op,scene,ship) {
    if (op.phase === "turningIn") {
      if (clock()-op.changed>=60_000) finishMission(session,s,scene,ship,"Mission turn-in timed out. Check the journal manually.");
      return;
    }
    if (op.phase !== "returning") return;
    const docked=dockOf(session);
    if (docked === op.home.stationID) {
      if (op.mission.returnMode !== "turnIn") {
        finishMission(session,s,scene,ship,"Docked at the issuing agent. Turn in the completed mission.");return;
      }
      phase(session,s,op,"turningIn");
      const finish=(message)=>{if(s.pveJob===op)finishMission(session,s,scene,ship,message);};
      missions.turnIn(session,op.mission).then(success=>{
        if(s.pveJob!==op) return;
        if(!success) return finish("Docked at the issuing agent. Turn in the mission manually.");
        if(!(op.chainRemaining>0)) return finish("Mission turned in to the agent.");
        // The async native operation may have finished after cancellation or session change.
        valid(session,s,op);
        if(clock()-op.changed>=60_000 || dockOf(session)!==op.mission.stationID || s.pveMissionReturnMode!=="turnIn" ||
          !Number.isSafeInteger(s.pveMissionChainLimit) || s.pveMissionChainLimit<=0) return finish("Mission turned in to the agent.");
        const next=missions.nextAccepted(session,s,op.mission);
        if(!next || next.returnMode!=="turnIn") return finish("Mission turned in to the agent. No unique next accepted mission at this station.");
        // Keep the client job identity but rotate its nonce, and discard all old route,
        // target, gate and warp state. No new native mission mutation is performed here.
        const chained={id:op.id,nonce:op.nonce,version:op.version,shipID:op.shipID,mission:next,
          started:clock(),heartbeat:op.heartbeat,visitedRooms:new Set(),chainRemaining:op.chainRemaining-1,chained:true};
        s.pveInterrupted=true;
        if(save(session,s)) return finish("Mission turned in to the agent. Could not save next mission safety state.");
        s.pveJob=chained;s.pveOwned=new Map();s.pveLocks=new Set();issuedOrbits.delete(session);
        phase(session,s,chained,"undocking");
      }).catch(error=>{reportFailure(session,s,"mission turn-in",error?.message);finish("Docked at the issuing agent. Check mission status manually.");});
      return;
    }
    if(docked)throw Error("Docked at another station. Return to the issuing agent to turn in the mission.");
    if (scene && op.returnSystemID!==scene.systemID) {
      op.returnSystemID=scene.systemID;op.returnProgressAt=clock();
    }
    if(clock()-op.returnProgressAt>300_000)throw Error("The return trip made no progress. Return to the agent manually.");
    s.pveStatus=missionDrones(scene,ship,session) ? "Recall your drones to return to the agent." : LABELS.returning;
  }
  function observeMission(session,s,op,scene,ship) {
    if (op.home) return observeMissionReturn(session,s,op,scene,ship);
    if (op.chained && op.phase==="undocking" && dockOf(session) && clock()-op.started>=300_000) return finishMission(session,s,scene,ship,"Mission chain departure timed out. Check ammunition and ship readiness.");
    const readAt=clock();
    if (readAt - (op.lastMissionRead ?? -Infinity) >= 2_000) {
      const record = missions.current(session, op.mission);
      op.objectiveComplete = record.objectiveCompleted === true ||
        (op.phase === "engaging" && missions.complete(session, record));
      op.lastMissionRead = readAt;
    }
    if (op.objectiveComplete && (!s.pveLoot || op.phase!=="engaging" || moving(ship))) return beginMissionReturn(session,s,op,scene,ship);
    if (dockOf(session) && op.phase !== "undocking") throw Error("The ship docked during the mission.");
    if (moving(ship)) return;
    let tracked = missions.context(session, scene, ship, op.mission);
    if (op.phase === "undocking" && !dockOf(session)) {
      op.undockedAt ??= clock();
      if (clock() - op.undockedAt >= 3_000) phase(session,s,op,"routeMission");
    }
    if (op.phase === "routeMission" && Number(scene?.systemID) === op.mission.systemID) {
      phase(session,s,op,tracked ? "engaging" : "warpMission");
    }
    if (op.phase === "warpMission" && tracked) phase(session,s,op,"engaging");
    if (op.phase === "warpMission" && !tracked && Number(scene?.systemID) === op.mission.systemID &&
        clock() - (op.warpIssuedAt ?? -Infinity) >= 10_000) {
      if (missionDrones(scene, ship, session)) {
        s.pveStatus = "Recall your drones before warping to the mission.";
        return;
      }
      if ((op.warpAttempts || 0) >= 2) throw Error("The mission site could not be reached.");
      op.warpAttempts = (op.warpAttempts || 0) + 1;
      op.warpIssuedAt = clock();
      const result = missions.warp(session, op.mission);
      if (result?.errorMsg === "WARP_DISTANCE_TOO_CLOSE") {
        // A bookmark call can materialize a site around a ship parked there
        // before a server restart. Recheck the native pocket in that case.
        tracked = missions.context(session, scene, ship, op.mission);
        if (tracked) phase(session,s,op,"engaging");
      }
      if (!result?.success && !tracked) throw Error(`Mission warp refused: ${result?.errorMsg || "bookmark unavailable"}.`);
    }
    if (op.objectiveComplete && !tracked) return beginMissionReturn(session,s,op,scene,ship);
    if (op.phase === "engaging" && !tracked) throw Error("The ship left the mission pocket.");
    if (tracked) {
      const room = tracked.roomKey || "room:entry";
      if (room !== op.roomKey) {
        op.visitedRooms.add(room);
        op.roomKey = room;
        op.missionQuietSince = null;
        op.followGateID = null;
      }
    }
    return tracked;
  }
  function beginLootReturn(session,s,op,scene,ship){
    if(!loot.cargo.due(session,s,ship))return false;
    const stationID=Number(s.stationID),station=scene.getEntityByID(stationID);
    if(!Number.isSafeInteger(stationID)||stationID<=0||station?.kind!=="station")throw Error("Select a loot unloading NPC station in the current system.");
    loot.stop(session,s);quiet(session,s,scene,ship);tank.stop(session,s,clock());
    op.home={stationID,systemID:Number(scene.systemID)};op.logistics={started:clock(),next:0,attempts:0,lastAttempt:-Infinity};op.targetID=null;op.orbitRange=0;op.quietSince=null;phase(session,s,op,"returning");return true;
  }
  function beginSupplyReturn(session,s,op,scene,ship,reason){
    if(!publicAnomalyRetreat(session,s,scene,ship))return false;
    // A final dock-only trip is safer than disabling automation in an active hostile grid.
    const final=(op.recoveryTrips||0)>=recovery.MAX_RECOVERY_TRIPS||op.recoveredSite===op.anomaly.instanceID;
    const stationID=Number(s.stationID),station=scene.getEntityByID(stationID);
    if(!Number.isSafeInteger(stationID)||stationID<=0||station?.kind!=="station")throw Error("Select a same-system NPC station for combat recovery.");
    loot.stop(session,s);quiet(session,s,scene,ship);tank.stop(session,s,clock());
    op.recoveryTrips=(op.recoveryTrips||0)+1;op.recoveredSite=op.anomaly.instanceID;op.supplyWatch=null;
    op.home={stationID,systemID:Number(scene.systemID)};
    op.logistics={started:clock(),next:0,attempts:0,lastAttempt:-Infinity,recovery:reason,final};
    op.targetID=null;op.orbitRange=0;op.quietSince=null;phase(session,s,op,"returning");
    s.pveStatus=reason==="capacitor"?"Combat recovery: low capacitor; returning to station.":"Combat recovery: supplies unavailable; returning to station.";
    return true;
  }
  function recoveryReady(session,s,op,ship,stock){
    return op.logistics?.recovery==="supplies"&&!op.logistics.final&&s.pveSupplyRetreat===true&&s.pveRecoveryResume===true&&
      Number(s.stationID)===op.home.stationID&&(stock??supplyState(session,s,ship))?.restocked===true&&canUndock(session,s,ship)===true;
  }
  function observeLootReturn(session,s,op,scene,ship,work){
    const docked=dockOf(session),r=op.logistics;
    if(op.phase==="returning"&&docked===op.home.stationID){
      if(!work||clock()<r.next)return;r.next=clock()+1000;
      if(r.recovery){
        r.dockedAt??=clock();r.next=clock()+recovery.SAMPLE_MS;
        const pause=message=>{s.enabled=false;stop(session,s,scene,ship);s.pveStatus=message;save(session,s);};
        const manual="Combat recovery: docked safely; manual Start / Resume required.";
        if(r.final)return pause("Combat recovery limit reached; ship remains docked for manual intervention.");
        if(r.recovery!=="supplies"||!s.pveSupplyRetreat||Number(s.stationID)!==op.home.stationID||s.pveAmmoRestock===false||!Object.values(s.pveAmmoTargets||{}).some(n=>Number(n)>0))return pause(manual);
        if(clock()-r.dockedAt>=recovery.DOCK_WAIT_MS)return pause("Combat recovery: restock timed out; ship remains docked.");
        try{
          let stock=supplyState(session,s,ship);
          if(stock?.fault)return pause("Combat recovery: restock failed; ship remains docked.");
          if(!stock?.restocked){serviceDocked(session,s,scene,ship);stock=supplyState(session,s,ship);}
          if(stock?.fault)return pause("Combat recovery: restock failed; ship remains docked.");
          if(stock?.restocked&&!s.pveRecoveryResume)return pause("Combat recovery: ammunition restocked; ship remains docked.");
          if(clock()-r.dockedAt>=10000&&recoveryReady(session,s,op,ship,stock))phase(session,s,op,"undocking");
          else s.pveStatus="Combat recovery: waiting for confirmed ammunition restock.";
        }catch(error){reportFailure(session,s,"recovery",error?.message);pause("Combat recovery: station service failed; ship remains docked.");}
        return;
      }
      const result=loot.cargo.unload(session,s,op.shipID,docked);
      if(result==="error")throw Error("Loot transfer could not be confirmed. Ship will stay docked.");
      if(result==="done")phase(session,s,op,"undocking");
      else s.pveStatus="Docked; unloading confirmed loot.";return;
    }
    if(r.recovery&&op.phase==="undocking"&&docked===op.home.stationID&&!recoveryReady(session,s,op,ship)){
      phase(session,s,op,"returning");return;
    }
    if(op.phase==="undocking"&&!docked&&ship&&!moving(ship)){
      r.undockedAt??=clock();if(clock()-r.undockedAt<3000)return;
      const target=r.recovery?op.anomaly:selectSite(session,s,scene,ship,op.visited,null,op);
      if(r.recovery&&(!siteAvailable(session,s,scene,ship,op)||!deps().validateAnomalyTarget?.(session,target,scene)))throw Error("Original recovery anomaly is no longer verified; manual Start / Resume required.");
      op.home=null;op.logistics=null;
      if(!target){waitOrStop(session,s,op,scene,ship);return;}
      nextSite(session,s,op,scene,ship,target);
    }
  }
  function observe(session,s,op,work=false) {
    const {scene,ship}=valid(session,s,op);
    if(op.anomaly){
      if(op.phase==="waitAnomaly"){
        if(clock()>=op.waitUntil||!anomalies.waitBudget(s)){
          stop(session,s,scene,ship);s.enabled=false;s.pveStatus="Anomaly wait limit reached; manual Start / Resume required.";save(session,s);return;
        }
        if(!work||moving(ship))return;
        // A lightweight local-grid safety check is separate from the full
        // site rescan. Never automatically engage an unexpected new wave.
        if(clock()>=op.nextSafetyCheck){op.nextSafetyCheck=clock()+2000;
          const local=missions.nearby(scene,ship);
          if(anomalyTargets(scene,ship,op,local).length)throw Error("Hostiles returned during anomaly wait; manual Start / Resume required.");
        }
        if(clock()<op.nextSiteScan)return;
        op.nextSiteScan=clock()+anomalies.RESCAN_MS;
        if(missionDrones(scene,ship,session))return;
        const target=selectSite(session,s,scene,ship,op.visited,null,op);
        if(target)nextSite(session,s,op,scene,ship,target);
        return;
      }
      if(op.logistics){if(!op.logistics.recovery||dockOf(session))return observeLootReturn(session,s,op,scene,ship,work);reserveSite(session,s,scene,op);return observeLootReturn(session,s,op,scene,ship,work);}
      reserveSite(session,s,scene,op);
      if(op.phase==="warpAnomaly"){
        if(clock()-op.changed>=anomalies.WARP_TIMEOUT_MS)throw Error("Anomaly warp timed out.");
        const marker=scene.getEntityByID(op.anomaly.siteID),key=grid(scene,ship),scope=deps().scope(ship);
        if(!moving(ship)&&key!=null&&((op.warpAttempts>0&&marker&&grid(scene,marker)===key)||(scope.hasDungeonScope&&Number(scope.dungeonInstanceID)===op.anomaly.instanceID))){if((s.pveAvoidOccupied===true||s.pveReserveAnomaly===true)&&!siteAvailable(session,s,scene,ship,op))throw Error("Anomaly became occupied or unavailable during warp.");op.anomalyGrid=key;phase(session,s,op,"engaging");}
      }else if(op.phase==="engaging"&&(!grid(scene,ship)||grid(scene,ship)!==op.anomalyGrid))throw Error("Ship left the selected anomaly grid.");
      return;
    }
    if (op.mission) return observeMission(session,s,op,scene,ship);
    if(op.phase==="undocking"&&!dockOf(session)&&!moving(ship)) {
      if(op.undockedAt==null)op.undockedAt=clock();if(clock()-op.undockedAt>=3000)phase(session,s,op,"routeBelt");
    }
    if(op.phase==="routeBelt"&&!dockOf(session)&&scene?.systemID===op.belt.systemID&&!moving(ship))phase(session,s,op,atBelt(scene,ship,op)?"engaging":"warpBelt");
    if(op.phase==="warpBelt"&&!moving(ship)&&atBelt(scene,ship,op))phase(session,s,op,"engaging");
    if(op.phase==="engaging"&&(!ship||dockOf(session)||!atBelt(scene,ship,op)))throw Error("PVE job no longer belongs to this pilot.");
    if(op.phase==="engaging"&&s.pveInterrupted) {s.pveInterrupted=false;if(save(session,s))throw Error("Could not save PVE completion.");}
  }
  function begin(session,s,scene,ship) {
    if(s.pveMode==="anomaly"){
      if(!scene||!ship||dockOf(session))throw Error("Undock before starting the anomaly runner.");
      const system=deps().system(scene.systemID),security=anomalies.securityValue(system);
      const systemName=String(system?.solarSystemName||system?.name||scene.systemID).slice(0,80);
      if(security===null)throw Error(`Unknown security for system ${systemName} (${scene.systemID}).`);
      if(!anomalies.nullsec(system,scene.systemID))throw Error(`${systemName} is not supported nullsec (security ${security}).`);
      if(!anomalies.instanceFree(session,scene))throw Error("Anomaly runner requires an ordinary solar-system scene.");
      const scope=deps().scope(ship);
      if(!scope?.valid||scope.hasAirScope||scope.hasAbyssalScope||(scope.scoped&&!scope.hasDungeonScope))throw Error("Private or invalid combat space is not supported.");
      const currentInstance=scope.hasDungeonScope?Number(scope.dungeonInstanceID):null;
      if(!weapons(ship).length&&!(s.pveDronesEnabled&&s.pveDroneGroupKey))throw Error("Fit weapons or select a combat drone group.");
      const visited=new Set(),target=selectSite(session,s,scene,ship,visited,currentInstance);
      if(currentInstance!==null&&!target){const present=anomalies.select(scene,ship,visited,deps().anomalyTarget,currentInstance,"nearest");if(present&&deps().validateAnomalyTarget?.(session,present,scene))throw Error("Current anomaly is excluded by the selected difficulty filter.");}
      // A pilot who starts inside an existing public site may continue that
      // exact site only; never accept an arbitrary private dungeon scope.
      if(currentInstance!==null&&(!target||!deps().validateAnomalyTarget?.(session,target,scene)))throw Error("Current dungeon is not a verified public combat anomaly.");
      if(!target)throw Error("No eligible combat anomalies matching the filter in this system.");
      const onGrid=currentInstance!==null&&grid(scene,ship)!=null&&grid(scene,scene.getEntityByID(target.siteID))===grid(scene,ship);
      const op={id:randomUUID(),nonce:randomUUID(),version:1,shipID:ship.itemID,anomaly:target,visited,phase:onGrid?"engaging":"warpAnomaly",anomalyGrid:onGrid?grid(scene,ship):null,started:clock(),changed:clock(),heartbeat:clock()};
      s.pveInterrupted=true;if(save(session,s)){s.pveInterrupted=false;throw Error("Could not save anomaly safety state.");}
      s.pveJob=op;reserveSite(session,s,scene,op);s.pveTravel=onGrid?null:op;s.pveShipID=ship.itemID;s.pveOwned=new Map();s.pveLocks=new Set();s.pveStatus=LABELS[op.phase];loot.cargo.reset(s);profit.start(session,s);notify(session,jobView(op));return;
    }
    if (s.pveMode === "mission") {
      const start = s.pveMissionStart;
      if (!start || start.shipID !== ship.itemID || start.shipID !== shipOf(session)) {
        throw Error("Board the intended combat ship and press Start again.");
      }
      const { mission } = start;
      const record = missions.current(session, mission);
      if (missions.complete(session, record)) { finishMission(session,s,scene,ship);return; }
      if (dockOf(session) && canUndock(session,s,ship) !== true) return;
      if (!weapons(ship).length && !(s.pveDronesEnabled && s.pveDroneGroupKey)) {
        throw Error("Fit usable offensive weapons or select a combat drone group before starting a mission.");
      }
      const op = {id:randomUUID(),nonce:randomUUID(),version:1,shipID:ship.itemID,mission,
        phase:dockOf(session) ? "undocking" : "routeMission",
        started:clock(),changed:clock(),heartbeat:clock(),visitedRooms:new Set(),
        chainRemaining:mission.returnMode==="turnIn"&&Number.isSafeInteger(s.pveMissionChainLimit)&&s.pveMissionChainLimit>=0&&s.pveMissionChainLimit<=10?s.pveMissionChainLimit:0};
      s.pveInterrupted = true;
      if (save(session,s)) {s.pveInterrupted=false;throw Error("Could not save mission PVE safety state.");}
      s.pveMissionStart=null;
      s.pveJob=op;s.pveTravel=op;s.pveShipID=ship.itemID;s.pveOwned=new Map();s.pveLocks=new Set();
      s.pveStatus=LABELS[op.phase];onBegin?.(session,s);notify(session,jobView(op));
      return;
    }
    const target=belt(s.pveBeltID),op={id:randomUUID(),nonce:randomUUID(),version:1,shipID:ship.itemID,belt:target,
      phase:dockOf(session)?"undocking":scene?.systemID===target.systemID?atBelt(scene,ship,{belt:target})?"engaging":"warpBelt":"routeBelt",started:clock(),changed:clock(),heartbeat:clock()};
    s.pveInterrupted=true;if(save(session,s)){s.pveInterrupted=false;throw Error("Could not save PVE safety state.");}
    s.pveJob=op;s.pveTravel=op.phase==="engaging"?null:op;s.pveBelt=target;s.pveShipID=ship.itemID;s.pveOwned=new Map();s.pveLocks=new Set();
    s.pveStatus=LABELS[op.phase];if(s.pveTravel)onBegin?.(session,s);notify(session,jobView(op));
  }
  function controlledDrones(session,s,scene,ship,rows,claims) {
    if(!s.pveDronesEnabled||!s.pveDroneGroupKey)return;
    const n=deps().drone,selected=[...(s.pveManagedDroneIDs||[])].map(id=>scene.getEntityByID(id)).filter(e=>n?.isDroneEntity(e)&&Number(e.ownerID)===idOf(session)&&Number(e.controllerID)===ship.itemID);
    // Remove dead IDs; replace losses only from the selected native group.
    const tracked=s.pveManagedDroneIDs||new Set(),lost=tracked.size>selected.length;
    if(selected.length>(s.pvePreviousDroneCount||0)){s.pveDroneReplacementAttempts=0;s.pveDroneReplacementNeeded=false;}
    s.pvePreviousDroneCount=selected.length;
    if(lost){s.pveManagedDroneIDs=new Set(selected.map(e=>e.itemID));s.pveDroneReplacementNeeded=true;s.pveDroneReplacementAttempts=0;}
    if(!selected.length||s.pveReplaceDrones&&s.pveDroneReplacementNeeded){
      if(clock()>=(s.nextPVEDroneRequest||0)&&!s.droneLaunchGrant&&(s.pveDroneReplacementAttempts||0)<3){s.nextPVEDroneRequest=clock()+15000;s.pveDroneReplacementAttempts=(s.pveDroneReplacementAttempts||0)+1;drones?.requestGroup(session,s,scene,ship,s.pveDroneGroupKey,"pve");}
      if(!selected.length)return;
    }
    for(const e of selected) {
      const target=choose(rows,s,claims,idOf(session)+":drone:"+e.itemID);
      if(target&&e.droneCommand!==n.DRONE_COMMAND_RETURN_BAY&&(e.droneCommand!==n.DRONE_COMMAND_ENGAGE||Number(e.targetID)!==target.itemID))
        n.commandEngage(session,[e.itemID],target.itemID);
    }
  }
  function choose(rows,s,set,key) {
    if(!rows.length)return null;
    let target;
    if(s.pveFireMode!=="spread") {
      target=rows.find(e=>e.itemID===set.focus)||rows[0];
      if(s.pveEwarPriority&&recovery.ewarPriority(deps().type?.(rows[0].typeID))>recovery.ewarPriority(deps().type?.(target.typeID)))target=rows[0];
      set.focus=target.itemID;
    } else {
      const counts=new Map();for(const [unit,c] of set.units)if(unit!==key)counts.set(c.targetID,(counts.get(c.targetID)||0)+1);
      const prior=set.units.get(key),lowest=Math.min(...rows.map(e=>counts.get(e.itemID)||0));
      target=rows.find(e=>e.itemID===prior?.targetID&&(counts.get(e.itemID)||0)===lowest)||rows.find(e=>(counts.get(e.itemID)||0)===lowest);
    }
    set.units.set(key,{characterID:s.characterID||Number(key.split(":")[0]),targetID:target.itemID,at:clock()});return target;
  }
  function discardLocks(session,s,scene,ship,chosen) {
    if (!s.pveLocks.size) return;
    const firingTargets=new Set();
    for(const effect of s.pveOwned.values())firingTargets.add(Number(effect.targetID));
    for(const id of s.pveLocks)if(!chosen.has(id)&&!firingTargets.has(id)) {
      if(ship.pendingTargetLocks?.has(id))scene.cancelAddTarget?.(session,id);else if(ship.lockedTargets?.has(id))scene.removeTarget?.(session,id);s.pveLocks.delete(id);
    }
  }
  function finishMission(session,s,scene,ship,message="Combat objective complete. Return to the agent to turn in the mission.") {
    s.enabled=false;
    stop(session,s,scene,ship);
    s.pveStatus=message;
  }
  function tick(session,s,scene,ship,now) {
    if(!s.enabled||s.job!=="pve"){tank.stop(session,s,clock());return;}
    const missionMode=s.pveMode==="mission";
    const anomalyMode=s.pveMode==="anomaly";
    const deployed=s.pveMode&&!missionMode&&!anomalyMode&&s.pveMode!=="belt";
    if(!deployed&&!missionMode&&!anomalyMode&&!Number(s.pveBeltID)){s.pveStatus="Choose an asteroid belt for PVE.";return;}
    if(!s.pveClientReady){s.pveStatus="PVE needs the updated client companion.";return;}
    try {
      let missionContext;
      if(deployed){
        const ready=deployment.tick(session,s,scene,ship,now);
        if(!ready||moving(ship)){tank.stop(session,s,clock());loot.stop(session,s);if(!s.pveQuiet){quiet(session,s,scene,ship,s.pveJob?.mode==="escort"&&s.pveJob.paused&&!moving(ship));s.pveQuiet=true;}return;}
      }else{
        if(!s.pveJob){if(!ship)return;begin(session,s,scene,ship);if(!s.pveJob)return;}
        missionContext=observe(session,s,s.pveJob,true);
        if(s.pveJob?.phase!=="engaging"||moving(ship)){tank.stop(session,s,clock());loot.stop(session,s);return;}
      }
      s.pveQuiet=false;s.pveOwned||=new Map();s.pveLocks||=new Set();
      if(clock()<(s.nextPVETick||0))return;s.nextPVETick=clock()+1000;
      const op=s.pveJob;
      const mission=op?.mission;
      const waveWait=anomalies.waveWait(s);
      if(anomalyMode)profit.sample(session,s);
      if (mission && !missionContext) return;
      const local=mission||anomalyMode ? missions.nearby(scene,ship) : null;
      const found=mission ? missions.targets(mission,scene,ship,local) : anomalyMode ? anomalyTargets(scene,ship,op,local) : rats(scene,ship);
      tank.tick(session,s,scene,ship,clock(),found.length>0);
      if(anomalyMode){anomalies.quietReady(op,found.length>0,clock(),waveWait);if(found.length){op.recallSince=null;op.nativeWaitSince=null;op.nativeCheckAt=null;op.nativeConfirmed=false;}}
      if(anomalyMode){
        const reason=recovery.sustainedReason(op,s,ship,clock(),found.length>0,()=>supplyState(session,s,ship));
        if(reason&&beginSupplyReturn(session,s,op,scene,ship,reason))return;
      }
      const units=(mission||anomalyMode)&&!found.length ? [] : weapons(ship),rows=ranked(found,s.pvePriority,ship,s.pveEwarPriority),set=claimSet(scene,session,ship);
      if (rows.length) { loot.stop(session,s); s.pveLootManual=false; }
      if (mission && rows.length) {
        op.missionQuietSince=null;
        missions.stopGateFollow(session,op,scene,ship);
      }
      if(mission&&op.objectiveComplete&&rows.length){beginMissionReturn(session,s,op,scene,ship);return;}
      if(deployed&&deployment.combatClear(session,s,scene,ship,rows.length>0)){loot.stop(session,s);quiet(session,s,scene,ship);s.pveQuiet=true;return;}
      const unitKeys=new Set(units.map(u=>idOf(session)+":"+u.item.itemID));
      for(const [id,effect] of s.pveOwned)if(ship.activeModuleEffects?.get(id)!==effect){s.pveOwned.delete(id);s.pveStopRequested?.delete(effect);}
      for(const id of s.pveLocks)if(!ship.pendingTargetLocks?.has(id)&&!ship.lockedTargets?.has(id))s.pveLocks.delete(id);
      for(const key of set.units.keys())if(key.startsWith(idOf(session)+":")&&!key.includes(":drone:")&&!unitKeys.has(key))set.units.delete(key);
      if(!mission&&!anomalyMode||found.length){s.pveWeaponCount=units.length;s.pveAutomaticRange=units[0]?.range||0;}
      s.pveOrbitRange=Number(s.pveOrbitOverride)>0?Number(s.pveOrbitOverride):s.pveAutomaticRange;
      s.pveTargets=[];
      if(!rows.length){
        s.pveStopRequested||=new Set();
        for(const [id,effect] of s.pveOwned)if(ship.activeModuleEffects?.get(id)===effect&&!s.pveStopRequested.has(effect)){scene.deactivateGenericModule(session,id,{deferUntilCycle:true});s.pveStopRequested.add(effect);}
        discardLocks(session,s,scene,ship,new Set());
        for(const key of set.units.keys())if(key.startsWith(idOf(session)+":"))set.units.delete(key);
        if(s.pveLoot && !s.pveLootManual && (!anomalyMode||clock()-op.quietSince>=waveWait)){
          setOrbit(session,s,null,0,null);
          const looting=loot.tick(session,s,scene,ship,clock(),{mission:mission?.instanceID||op.anomaly?.instanceID||null,entities:local?.entities});
          if(looting){s.pveStatus=looting;return;}
        } else loot.stop(session,s);
        if(anomalyMode){
          setOrbit(session,s,null,0,null);
          if(!anomalies.quietReady(op,false,clock(),waveWait)){s.pveStatus=`Waiting for anomaly wave (${Math.ceil((waveWait-(clock()-op.quietSince))/1000)}s).`;return;}
          if(s.pveRequireNativeCompletion===true&&!op.nativeConfirmed){
            op.nativeWaitSince??=clock();
            if(clock()-op.nativeWaitSince>=anomalies.NATIVE_WAIT_MS)throw Error("Native anomaly completion not confirmed; manual Start / Resume required.");
            if(op.nativeCheckAt==null||clock()>=op.nativeCheckAt){op.nativeCheckAt=clock()+5000;op.nativeConfirmed=deps().anomalyCompleted?.(op.anomaly)===true;}
            if(!op.nativeConfirmed){s.pveStatus="Waiting for native anomaly completion.";return;}
          }
          if(s.pveManagedDroneIDs?.size)quiet(session,s,scene,ship,true);
          if(missionDrones(scene,ship,session)){op.recallSince??=clock();if(clock()-op.recallSince>=60000)throw Error("Drone recall timed out.");s.pveStatus="Recall drones before next anomaly.";return;}
          op.visited.add(op.anomaly.instanceID);profit.completed(session,s);releaseSite(session,op);
          if(beginLootReturn(session,s,op,scene,ship))return;
          if(op.visited.size>=anomalies.MAX_VISITED)throw Error("Anomaly visit limit reached; restart to continue.");
          const target=selectSite(session,s,scene,ship,op.visited,null,op);
          if(!target){waitOrStop(session,s,op,scene,ship);return;}
          nextSite(session,s,op,scene,ship,target);return;
        }
        if (mission) {
          if(op.objectiveComplete){beginMissionReturn(session,s,op,scene,ship);return;}
          setOrbit(session,s,null,0,null);
          op.missionQuietSince ??= clock();
          if (s.pveManagedDroneIDs?.size) quiet(session,s,scene,ship,true);
          s.pveStatus=missions.approachGate(session,s,op,missionContext,scene,ship,missionDrones(scene,ship,session),local);
          return;
        }
        const anchor=deployment?.idleAnchor(session,s);
        if(anchor){s.pveOrbitRange=orbitRange(s,ship,"escort");setOrbit(session,s,anchor.itemID,s.pveOrbitRange,"escort");s.pveStatus="Escorting the selected pilot.";}
        else{setOrbit(session,s,null,0,null);s.pveStatus="No hostile rats on this belt grid.";}return;
      }
      if(!units.length&&!s.pveDronesEnabled){s.pveStatus="No usable offensive weapons are fitted.";return;}
      let orbitTarget=null,waiting=false,fired=false;
      const lockCount=s.pveLockCount||1;
      // Native lock checks are authoritative; maintain a ranked pre-lock pool only when requested.
      const prelocks=Number.isInteger(s.pveLockCount)?locker.fill(session,s,scene,ship,rows,lockCount,clock()):null;
      const available=prelocks?.size?rows.filter(e=>prelocks.has(e.itemID)):rows;
      for(const unit of units) {
        const id=unit.item.itemID,key=idOf(session)+":"+id;
        if(s.manualModuleStops?.get(id)===ship.itemID)continue;
        const active=ship.activeModuleEffects?.get(id);
        // Do not interrupt a valid repeating native cycle on a ranking change.
        const retained=active&&s.pveOwned.get(id)===active&&rows.find(e=>e.itemID===Number(active.targetID));
        const target=retained||choose(available,s,set,key);
        if(!target)continue;
        if(retained){set.units.set(key,{characterID:idOf(session),targetID:target.itemID,at:clock()});if(s.pveFireMode!=="spread")set.focus=target.itemID;}
        if(!orbitTarget)orbitTarget=target;
        if(!s.pveTargets.some(t=>t.itemID===target.itemID))s.pveTargets.push({itemID:target.itemID,name:String(target.itemName||target.typeName||target.itemID)});
        if(active){if(s.pveOwned.get(unit.item.itemID)===active){
          if(Number(active.targetID)!==target.itemID){s.pveStopRequested||=new Set();if(!s.pveStopRequested.has(active)){scene.deactivateGenericModule(session,unit.item.itemID,{deferUntilCycle:true});s.pveStopRequested.add(active);}}
          else fired=true;
        }continue;}
        if(!ship.lockedTargets?.has(target.itemID)) {
          if(!ship.pendingTargetLocks?.has(target.itemID)&&!prelocks) locker.request(session,s,scene,ship,target,clock());
          waiting=true;continue;
        }
        s.pveWeaponRetry||=new Map();
        if(clock()<(s.pveWeaponRetry.get(id)||0))continue;
        if(s.pveWeaponRetry.size>=128&&!s.pveWeaponRetry.has(id))s.pveWeaponRetry.delete(s.pveWeaponRetry.keys().next().value);
        const result=scene.activateGenericModule(session,unit.item,unit.snapshot.activationEffectName,{targetID:target.itemID,repeat:1});
        if(result?.success){s.pveWeaponRetry.delete(id);const effect=ship.activeModuleEffects?.get(id);if(effect)s.pveOwned.set(id,effect);fired=true;}else s.pveWeaponRetry.set(id,clock()+3000);
      }
      controlledDrones(session,s,scene,ship,rows,set);
      const chosen=new Set(s.pveTargets.map(t=>t.itemID));
      if(prelocks)for(const id of prelocks)chosen.add(id);
      discardLocks(session,s,scene,ship,chosen);
      if(orbitTarget&&s.pveOrbitRange>0)setOrbit(session,s,orbitTarget.itemID,s.pveOrbitRange,"hostile");
      else if(s.pveJob.orbitKind==="escort")setOrbit(session,s,null,0,null);
      s.pveStatus=fired?"Engaging hostile rats.":waiting?"Waiting for native target locks.":"Waiting for native weapon range or ammunition.";
    } catch(error) {
      reportFailure(session,s,"server",error?.message||"Unknown PVE error.");
      fail(session,s,scene,ship);
      if (anomalyMode) s.pveStatus = `Anomaly paused: ${String(error?.message||"unknown error").slice(0,180)}`;
      if (missionMode) s.pveStatus = `Mission paused: ${String(error?.message || "unknown error").slice(0, 180)}`;
    }
  }
  function reportFailure(session,s,source,reason) {
    const text=String(reason||"Unknown PVE error.").replace(/[\r\n\x00-\x1f\x7f]/g," ").slice(0,240);
    try{logError(`[AutoMining] PVE paused source=${source} characterID=${idOf(session)} shipID=${shipOf(session)} phase=${s.pveJob?.phase||"none"} reason=${text}`);}catch{}
  }
  function ready(session,s) {
    s.pveClientReady=true;s.pveReadyAt=clock();
    const op=s.pveJob;
    if(op&&s.enabled&&s.job==="pve"&&getSession(idOf(session))===session&&!session.socket?.destroyed&&shipOf(session)===op.shipID&&(!op.deployment||op.session===session))op.heartbeat=clock();
    return true;
  }
  function heartbeat(session,s,id){const op=s.pveJob;if(!op||op.id!==id)throw Error("PVE job is no longer active.");valid(session,s,op);op.heartbeat=clock();return true;}
  function action(session,s,id,action,payload={}) {
    const op=s.pveJob;if(!op||op.id!==id)throw Error("PVE job is no longer active.");
    if(!payload||typeof payload!=="object"||Array.isArray(payload)||JSON.stringify(payload).length>16384)throw Error("Invalid PVE action payload.");
    const {scene,ship}=valid(session,s,op);
    // Phase/target updates can race the client's next request. Deny the stale
    // action and return the current token; it must not cancel a valid job.
    // Ownership and session checks above still reject a genuinely stale job.
    if(action!=="poll"&&action!=="cancel"&&payload.nonce!==op.nonce)return view(session,s);
    op.heartbeat=clock();op.grant=null;
    if(action==="cancel"){
      if(typeof payload.reason==="string")reportFailure(session,s,"client",payload.reason);
      stop(session,s,scene,ship);s.enabled=false;
      s.pveStatus=op.mission&&op.home ? "Combat objective complete. Return to the issuing agent to turn in the mission." : "PVE cancelled by client.";
      save(session,s);return view(session,s);
    }
    if(op.deployment&&!["authorizeOrbit","authorizeStopOrbit","orbited","orbitStopped"].includes(action)){
      const before=op.phase,result=deployment.action(session,s,op,action,payload);
      if(before==="engaging"&&op.phase!=="engaging"){quiet(session,s,scene,ship,op.mode==="escort"&&op.paused&&!moving(ship));s.pveQuiet=true;}
      return {...view(session,s),...result};
    }
    if(op.deployment)deployment.tick(session,s,scene,ship,clock());
    else if(!op.mission||op.phase!=="engaging"||action!=="poll")observe(session,s,op,action==="poll"&&!!op.logistics?.recovery&&dockOf(session)===op.home?.stationID);
    if (s.pveJob!==op) return view(session,s);
    if(action!=="poll"&&payload.nonce!==op.nonce)return view(session,s);
    let authorized=false;
    if(!op.deployment&&action==="authorizeUndock"){
      authorized=!!dockOf(session)&&op.phase==="undocking"&&canUndock(session,s,ship)===true&&(!op.logistics?.recovery||recoveryReady(session,s,op,ship));
      if(authorized&&op.chained){
        const boarded=getDockedShip(session,scene);
        authorized=Boolean(boarded?.itemID===op.shipID&&Number(boarded.groupID)!==29&&
          (weapons(boarded).length||s.pveDronesEnabled&&s.pveDroneGroupKey));
      }
      op.grant=authorized?"authorizeUndock":null;
    }
    else if(!op.deployment&&["authorizeRoute","authorizeGate"].includes(action)&&ROUTE_PHASES.has(op.phase)){
      if (op.mission && action==="authorizeRoute" &&
          (!Array.isArray(payload.systems) || payload.systems.length > op.mission.maxJumps + 1)) {
        throw Error("The route exceeds the mission's configured jump limit.");
      }
      const destination=op.phase==="returning" ? op.home.systemID : op.mission?.systemID || op.belt.systemID;
      authorized=!(op.home&&missionDrones(scene,ship,session))&&deployment?.routeAction(session,s,op,action,payload,destination)===true;
      if(authorized){op.nonce=randomUUID();op.version++;op.grant=action;}
    }else if(op.home&&["authorizeWarp","authorizeDock"].includes(action)){
      if(op.phase==="returning"&&!moving(ship)&&!dockOf(session)&&scene?.systemID===op.home.systemID&&
        (!op.logistics||(op.logistics.attempts<30&&clock()-op.logistics.lastAttempt>=5000))&&
        !missionDrones(scene,ship,session)&&scene.getEntityByID(op.home.stationID)?.kind==="station"){
        op.nonce=randomUUID();op.version++;op.grant=action;
        grants.set(idOf(session),{id:op.id,kind:action==="authorizeDock"?"dock":"warp",targetID:op.home.stationID,expires:clock()+2000});
        authorized=true;
      }
    }else if(action==="authorizeWarp") {
      if(op.anomaly&&op.phase==="warpAnomaly"&&!moving(ship)&&!missionDrones(scene,ship,session)&&(op.warpAttempts||0)<2&&(op.lastWarpAttempt==null||clock()-op.lastWarpAttempt>=15000)){
        if(siteAvailable(session,s,scene,ship,op)){op.nonce=randomUUID();op.version++;op.grant="warp";grants.set(idOf(session),{id:op.id,kind:"warp",targetID:op.anomaly.targetID,expires:clock()+2000});authorized=true;}
      }else if(!op.mission&&!op.anomaly&&op.phase==="warpBelt"&&!moving(ship)&&scene?.systemID===op.belt.systemID) {
        const target=scene.getEntityByID(op.belt.beltID);
        if(target&&distance(ship.position,target.position)>=150000) {
          op.nonce=randomUUID();op.version++;op.grant="warp";grants.set(idOf(session),{id:op.id,kind:"warp",targetID:op.belt.beltID,range:0,expires:clock()+2000});authorized=true;
        }
      }
    } else if(action==="authorizeOrbit") {
      const target=scene?.getEntityByID(op.targetID),anchor=op.orbitKind==="escort"?deployment?.idleAnchor(session,s):null;
      const allowed=op.orbitKind==="escort"?anchor&&target===anchor.ship&&target.itemID===anchor.itemID:op.mission ? missions.context(session,scene,ship,op.mission) && missions.hostile(op.mission,scene,ship,target) : op.anomaly ? anomalyHostile(scene,ship,op,target) : hostile(scene,ship,target);
      if(op.phase==="engaging"&&!moving(ship)&&op.orbitRange>0&&op.orbitRange===orbitRange(s,ship,op.orbitKind)&&allowed) {
        op.nonce=randomUUID();op.version++;op.grant="orbit";const grant={id:op.id,shipID:ship.itemID,kind:"orbit",orbitKind:op.orbitKind||"hostile",anchorSession:anchor?.session,anchorShip:anchor?.ship,targetID:op.targetID,range:op.orbitRange,expires:clock()+2000};grants.set(idOf(session),grant);issuedOrbits.set(session,grant);authorized=true;
      }
    } else if(action==="authorizeStopOrbit") {
      const owned=s.pveOwnedOrbit;
      if((op.phase==="engaging"||op.phase==="waitAnomaly"||op.deployment&&op.mode==="escort"&&op.paused)&&!op.targetID&&!moving(ship)&&owned&&ship.mode==="ORBIT"&&Number(ship.targetEntityID)===owned.targetID&&Number(ship.orbitDistance)===owned.range) {
        op.nonce=randomUUID();op.version++;op.grant="stop";grants.set(idOf(session),{id:op.id,kind:"stop",owned,expires:clock()+2000});authorized=true;
      }
    } else if(action==="warped"||action==="orbited"||action==="orbitStopped"||op.home&&action==="docked") {
      // Acknowledgments never infer arrival or native movement success.
    } else if(action!=="poll")throw Error("Unknown PVE action.");
    return {...view(session,s),authorized};
  }
  function allowNavigation(session,kind,args) {
    const s=getState(session),op=s.pveJob;
    if(op?.deployment&&deployment.allowNavigation(session,kind,args))return true;
    if(!op?.deployment&&ROUTE_PHASES.has(op?.phase)&&kind==="warp"&&args.warpType==="item"&&Number(args.minRange||0)>=0&&Number(args.minRange||0)<=15000&&args.fleet!==true){
      try{const {scene,ship}=valid(session,s,op);if(!(op.home&&missionDrones(scene,ship,session))&&deployment?.routeNavigation(session,op,"Handle_CmdFollowBall",[Number(args.targetID),0]))return true;}catch{}
    }
    const grant=grants.get(idOf(session));if(!grant||op?.id!==grant.id||clock()>grant.expires)return false;
    let current;try{current=valid(session,s,op);}catch{grants.delete(idOf(session));return false;}
    if(op.home&&(op.phase!=="returning"||dockOf(session)||current.scene?.systemID!==op.home.systemID||moving(current.ship)||
      current.scene.getEntityByID(op.home.stationID)?.kind!=="station"||missionDrones(current.scene,current.ship,session)))return false;
    if(grant.kind==="stop"&&(moving(current.ship)||s.pveOwnedOrbit!==grant.owned||current.ship.mode!=="ORBIT"||
      Number(current.ship.targetEntityID)!==grant.owned.targetID||Number(current.ship.orbitDistance)!==grant.owned.range)) {
      grants.delete(idOf(session));return false;
    }
    if(grant.kind==="orbit"){
      if(moving(current.ship)){grants.delete(idOf(session));return false;}
      const anchor=grant.orbitKind==="escort"?deployment?.idleAnchor(session,s):null;
      if(op.targetID!==grant.targetID||(op.orbitKind||"hostile")!==grant.orbitKind||grant.range!==orbitRange(s,current.ship,grant.orbitKind)||
        (grant.orbitKind==="escort"?anchor?.session!==grant.anchorSession||anchor?.ship!==grant.anchorShip||anchor?.itemID!==grant.targetID:op.mission ? !(missions.context(session,current.scene,current.ship,op.mission) &&
          missions.hostile(op.mission,current.scene,current.ship,current.scene?.getEntityByID(grant.targetID))) :
          !(op.anomaly ? anomalyHostile(current.scene,current.ship,op,current.scene?.getEntityByID(grant.targetID)) : hostile(current.scene,current.ship,current.scene?.getEntityByID(grant.targetID))))){grants.delete(idOf(session));return false;}
    }
    if(op.anomaly&&!op.logistics&&kind==="warp"&&grant.kind==="warp"){
      const match=op.phase==="warpAnomaly"&&!moving(current.ship)&&siteAvailable(session,s,current.scene,current.ship,op)&&args.warpType==="scan"&&String(args.scanTargetID??args.targetID)===grant.targetID&&Number(args.minRange||0)===0&&args.fleet!==true&&!missionDrones(current.scene,current.ship,session);
      if(match&&(!deps().validateAnomalyTarget||deps().validateAnomalyTarget(session,op.anomaly,current.scene))){grants.delete(idOf(session));op.grant=null;op.warpAttempts=(op.warpAttempts||0)+1;op.lastWarpAttempt=clock();return true;}return false;
    }
    const matches=grant.kind===kind&&(kind==="stop"?!op.targetID:Number(args.targetID)===grant.targetID&&(kind==="warp"?args.warpType==="item"&&Number(args.minRange||0)===0&&args.fleet!==true:kind==="dock"||Number(args.range)===grant.range));
    if(matches){if(op.logistics&&(kind==="warp"||kind==="dock")){op.logistics.attempts++;op.logistics.lastAttempt=clock();}grants.delete(idOf(session));op.grant=null;if(kind==="orbit"){s.pveOwnedOrbit={targetID:grant.targetID,range:grant.range};issuedOrbits.delete(session);}if(kind==="stop")s.pveOwnedOrbit=null;return true;}return false;
  }
  function orbitNavigation(session,args){
    const s=getState(session),op=s.pveJob,issued=issuedOrbits.get(session);
    const retryable=issued&&clock()<=issued.expires+3000;
    if(issued&&!retryable)issuedOrbits.delete(session);
    const exact=retryable&&issued.id===op?.id&&issued.shipID===shipOf(session)&&Number(args.targetID)===issued.targetID&&Number(args.range)===issued.range;
    const allowed=allowNavigation(session,"orbit",args);if(allowed)return {allowed:true,skipped:false};
    if(!exact)return {allowed:false,skipped:false};issuedOrbits.delete(session);
    try{valid(session,s,op);if(getSession(idOf(session))!==session)return {allowed:false,skipped:false};}
    catch{return {allowed:false,skipped:false};}
    return {allowed:false,skipped:true};
  }
  function autopilotNavigation(session,method,args){const s=getState(session),op=s.pveJob;let liveState;try{liveState=valid(session,s,op);}catch{return false;}
    return op.deployment?deployment.autopilotNavigation(session,method,args):ROUTE_PHASES.has(op.phase)&&
      !(op.home&&missionDrones(liveState.scene,liveState.ship,session))&&deployment?.routeNavigation(session,op,method,args)===true;
  }
  function prepareMissionStart(session, s, ship, key) {
    if (!ship?.itemID || ship.itemID !== shipOf(session) || Number(ship.groupID) === 29) {
      throw Error("Board your combat ship before starting the mission.");
    }
    return {shipID: ship.itemID, mission: missions.select(session, s, key)};
  }
  function publicAnomalyRetreat(session,s,scene,ship){
    const op=s.pveJob;
    if(!op?.anomaly||op.phase!=="engaging"||!scene||!ship||ship.itemID!==op.shipID||Number(scene.systemID)!==op.anomaly.systemID||!anomalies.instanceFree(session,scene))return false;
    try{const scope=deps().scope(ship);return !!(scope?.valid&&!scope.hasAirScope&&!scope.hasAbyssalScope&&(!scope.hasDungeonScope||Number(scope.dungeonInstanceID)===op.anomaly.instanceID)&&deps().validateAnomalyTarget?.(session,op.anomaly,scene));}catch{return false;}
  }
  return {publicAnomalyRetreat,retryTankCleanup:(session,s)=>tank.retryCleanup(session,s,clock()),manualTankStop:(s,id)=>tank.manualStop(s,id)||s.pveOwned?.delete(id),manualLootNavigation(session,s){if(s.pveLoot){s.pveLootManual=true;loot.stop(session,s,{manual:true});}},tick,stop,view,searchBelts,catalogBelts,ready,heartbeat,action,allowNavigation,orbitNavigation,autopilotNavigation,belt,
    missionList:missions.list,prepareMissionStart};
}
module.exports={createPVE};
