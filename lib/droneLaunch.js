"use strict";
const { randomUUID } = require("node:crypto");
const REDIRECT_GRACE_MS = 10_000;

function validGroupKey(key) {
  if (key === "") return true;
  if (typeof key !== "string" || key.length > 1024) return false;
  try {
    const id = JSON.parse(key);
    return Array.isArray(id) && id.length === 2 && id.every(x => typeof x === "string" && x.length > 0 && x.length <= 256);
  } catch { return false; }
}

function landing(session, ship) {
  const handoff = session._space?.pilotWarpVisibilityHandoff;
  return handoff?.landingPending === true && String(handoff.shipID) === String(ship.itemID);
}
// Native WARP starts at alignment. A negative effect stamp means the pilot
// can still cancel. Older runtimes use pendingWarp for that phase instead.
function inTransit(session, ship) {
  return landing(session, ship) || ship.mode === "WARP" &&
    (ship.effectStamp === undefined || Number(ship.effectStamp) >= 0);
}
// Native warp orders wait for the next movement tick. An ordinary approach,
// stop or speed change may also be queued, but is not a departure.
function warpTravel(session, scene, ship) {
  if (!ship) return false;
  return !!(ship.pendingWarp || ship.mode === "WARP" || ship.fleetWarpFormationQueuedWarp ||
    scene?.hasQueuedWarpOrder?.(ship) || scene?.isEntityJoiningSessionFleetWarp?.(session, ship) ||
    landing(session, ship));
}

// Group membership belongs to the native client. The server authorizes one
// launch request per arrival; it never guesses drone types from group names.
function createDroneLaunch({ getAPI, getSpace, pendingDeparture, clock = Date.now, elapsed = () => performance.now() }) {
  function location(scene, ship, grid, resource) {
    const rock = resource && scene.getEntityByID?.(resource);
    const instance = ship.dungeonCurrentInstanceID || rock?.dungeonSiteInstanceID;
    // A public bubble can be rebuilt after all pilots leave. Prefer the
    // persistent belt or mission room over a changed bubble number.
    const site = instance ? "room:" + instance + ":" + (ship.dungeonCurrentRoomKey || "") :
      rock?.beltID ? "belt:" + rock.beltID : null;
    return { system: scene.systemID, grid, site, resource };
  }
  function manualRecall(s, scene, ship) {
    cancelPending(s);
    s.droneArrival = false;
    // Latch before looking up the field. Missing data must never allow launch.
    const hold = s.manualDroneHold = { shipID: ship.itemID, origin: null, inWarp: false };
    const api = getAPI();
    hold.origin = location(scene, ship, api?.surveyGrid?.(scene, ship), api?.surveyResource?.(scene, ship, null));
  }
  function checkManualHold(session, s, scene, ship, travel) {
    const hold = s.manualDroneHold;
    if (ship.itemID !== hold.shipID) { s.manualDroneHold = null; return; }
    if (travel) {
      hold.inWarp = inTransit(session, ship);
      hold.arrival = null;
      return;
    }
    if (hold.inWarp) {
      hold.inWarp = false;
      hold.arrival = { check: 0, expires: elapsed() + 15000 };
    }
    const a = hold.arrival, origin = hold.origin;
    if (!a || !origin || elapsed() < a.check) return;
    if (elapsed() >= a.expires || session.stationID || session.stationid || session.structureID || session.structureid ||
        ship.pendingDock || ship.dockingTargetID) { hold.arrival = null; return; }
    // Allow time for the landing grid to populate. Drifting onto a different
    // grid without another warp can never release a manual recall.
    a.check = elapsed() + 1000;
    const api = getAPI(), grid = api?.surveyGrid?.(scene, ship);
    if (!grid) return;
    if (a.grid && a.grid !== grid) { hold.arrival = null; return; }
    a.grid = grid;
    if (api.miningSite?.(scene, ship) !== true) return;
    const resource = api.surveyResource?.(scene, ship, null);
    if (!resource) return;
    const here = location(scene, ship, grid, resource);
    if (!here.system || !origin.system) return;
    if (here.system === origin.system && (!origin.grid || here.grid === origin.grid ||
        here.site && here.site === origin.site || resource === origin.resource)) return;
    if (scene.staticEntities?.some(e => (e.kind === "station" || e.kind === "stargate" || e.kind === "structure") &&
        api.surveyGrid(scene, e) === grid)) return;
    s.manualDroneHold = null;
    s.nextPVEDroneRequest = 0;
    arm(s);
  }
  // Only AutoMining grants use this latch. Never hold a second warp, a recall
  // or a manual launch. The scene clock can jump while the pilot redirects.
  function redirecting(s, ship) {
    const hold = s.droneRedirect;
    return !!hold && hold.shipID === ship?.itemID && (hold.until === null || elapsed() < hold.until);
  }
  function observeTravel(session, s, scene, ship) {
    if (!ship) return false;
    const travel = warpTravel(session, scene, ship);
    if (s.manualDroneHold) checkManualHold(session, s, scene, ship, travel);
    if (s.droneRedirect && s.droneRedirect.shipID !== ship.itemID) s.droneRedirect = null;
    if (travel) {
      // Only a real transit or landing resolves an alignment as successful.
      if (inTransit(session, ship)) s.droneRedirect = null;
      else if (!s.droneRedirect || s.droneRedirect.until !== null) s.droneRedirect = { shipID: ship.itemID, until: null };
    } else if (s.droneRedirect?.until === null) {
      s.droneRedirect.until = elapsed() + REDIRECT_GRACE_MS;
    } else if (s.droneRedirect && !redirecting(s, ship)) s.droneRedirect = null;
    if (!travel && !s.droneRedirect && !s.manualDroneHold) return false;
    cancelPending(s);
    return true;
  }
  function safe(session, s, scene, ship, kind = "arrival") {
    return s.enabled && (kind === "pve" ? s.job === "pve" && s.pveDronesEnabled : kind === "arrival" ? s.launchDrones : s.ratDefenseEnabled) && s.droneClientReady &&
      !s.haul && !pendingDeparture(session) && ship?.kind === "ship" &&
      !session.stationID && !session.stationid && !observeTravel(session, s, scene, ship) &&
      !ship.pendingDock && !ship.dockingTargetID && !ship.cloaked && !ship.isCloaked;
  }
  function invalidate(s) { s.droneLaunchGrant = null; }
  function cancelPending(s) {
    const g = s.droneLaunchGrant;
    if (!g) return;
    // Let a cancelled trip request a fresh grant without replaying an old one.
    if (!g.claimed) {
      if (g.kind === "arrival") { s.droneArrival = true; s.nextDroneCheck = 0; }
      if (g.kind === "ratFighters") { s.ratFighterRequested = false; s.nextRatLaunch = 0; }
      if (g.kind === "ratMiners") { s.ratRestoreRequested = false; s.nextRatRestore = 0; }
      if (g.kind === "pve") s.nextPVEDroneRequest = 0;
    }
    invalidate(s);
  }
  function arm(s) { invalidate(s); s.droneArrival = true; s.nextDroneCheck = 0; }
  function inspect(session, s, scene, ship) {
    if (s.droneLaunchGrant || s.droneRedirect || s.manualDroneHold || s.enabled && (s.launchDrones || s.ratDefenseEnabled || s.pveDronesEnabled))
      observeTravel(session, s, scene, ship);
    if (s.droneLaunchGrant && pendingDeparture(session)) cancelPending(s);
    const grant = s.droneLaunchGrant;
    if (grant && (clock() > grant.expires || grant.scene !== scene || grant.shipID !== ship?.itemID || !safe(session, s, scene, ship, grant.kind))) invalidate(s);
    // A queued order can be refused. Do not treat that as a new arrival.
    const warping = !!(ship?.pendingWarp || ship?.mode === "WARP");
    if (s.enabled && warping && !s.droneWasWarping) arm(s);
    s.droneWasWarping = warping;
  }
  function arrival(session, s, scene, ship, now) {
    if (!s.droneArrival) return;
    if (!s.launchDrones) { s.droneArrival = false; return; }
    if (!safe(session, s, scene, ship) || now < (s.nextDroneCheck || 0)) return;
    s.nextDroneCheck = now + 5000;
    const api = getAPI(), grid = api?.surveyGrid?.(scene, ship);
    if (!grid || !api.surveyResource(scene, ship, null) || api.miningSite?.(scene, ship) === false) return;
    if (requestGroup(session, s, scene, ship, s.droneGroupKey, "arrival")) s.droneArrival = false;
  }
  function requestGroup(session, s, scene, ship, groupKey, kind = "ratFighters") {
    if (!validGroupKey(groupKey) || !groupKey || !safe(session, s, scene, ship, kind)) return false;
    const api = getAPI(), grid = api?.surveyGrid?.(scene, ship);
    if (!grid || api.miningSite?.(scene, ship) === false || kind === "arrival" && !api.surveyResource(scene, ship, null)) return false;
    const grant = { id: randomUUID(), scene, grid, shipID: ship.itemID, characterID: s.characterID,
      groupKey, kind, expires: clock() + 30000, claimed: false };
    s.droneLaunchGrant = grant;
    s.droneStatus = "Requesting launch of the selected drone group.";
    try {
      session.sendNotification("OnAutoMiningLaunchDrones", "clientID", [JSON.stringify({ id: grant.id,
        shipID: grant.shipID, characterID: grant.characterID, groupKey: grant.groupKey, kind })]);
    } catch {
      invalidate(s);
      s.droneStatus = "Drone launch request could not be delivered. Use Start / Resume to try again.";
      return false;
    }
    return true;
  }
  function claim(session, s, id) {
    const g = s.droneLaunchGrant, scene = getSpace().getSceneForSession(session), ship = scene?.getShipEntityForSession(session);
    if (g && g.id === id && (observeTravel(session, s, scene, ship) || pendingDeparture(session))) {
      cancelPending(s);
      throw Error("Drone launch is no longer authorized.");
    }
    if (!g || g.id !== id || g.claimed || clock() > g.expires || g.characterID !== s.characterID ||
        g.shipID !== ship?.itemID || g.scene !== scene ||
        (g.kind === "pve" ? g.groupKey !== s.pveDroneGroupKey : g.kind === "ratFighters" ? g.groupKey !== s.ratFighterGroupKey :
          g.kind === "ratMiners" ? g.groupKey !== s.ratMiningGroupKey : g.groupKey !== s.droneGroupKey) ||
        !safe(session, s, scene, ship, g.kind) || getAPI()?.surveyGrid(scene, ship) !== g.grid ||
        getAPI()?.miningSite?.(scene, ship) === false) throw Error("Drone launch is no longer authorized.");
    g.claimed = true;
    s.droneStatus = "Drone launch authorized; awaiting the native client.";
    return { groupKey: g.groupKey };
  }
  function result(s, id, message) {
    if (s.droneLaunchGrant?.id !== id) return null;
    const grant = s.droneLaunchGrant;
    s.droneStatus = message || "Drone launch finished.";
    invalidate(s);
    return grant;
  }
  return { arm, inspect, arrival, requestGroup, claim, result, invalidate, cancelPending, observeTravel, redirecting, manualRecall };
}
module.exports = { createDroneLaunch, validGroupKey, warpTravel };
