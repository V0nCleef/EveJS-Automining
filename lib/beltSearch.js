"use strict";

const path = require("node:path");
const { publicGrid } = require("./grid");
const REVISIT_MS = 180_000;
const FAILED_DEPARTURE_RETRY_MS = 15_000;
const WARP_TIMEOUT_MS = 60_000;
const MIN_WARP_METERS = 150_000;
const rangeTo = (ship,entity) => entity?.position && ship.position ?
  Math.hypot(entity.position.x-ship.position.x,entity.position.y-ship.position.y,entity.position.z-ship.position.z) : Infinity;

function createBeltSearch({ root, getSpace, getGuard, native, revisitMs = REVISIT_MS }) {
  let runtime;
  function deps() {
    if (native) return native;
    return runtime ||= {
      world: require(path.join(root, "server/src/space/worldData")),
      scope: require(path.join(root, "server/src/space/destiny/identity/interactionScope")).resolveEntityInteractionScope,
    };
  }

  function empty(session, s, scene, ship, now, filterKey, filterStillCurrent) {
    if (!s.enabled || !s.miningBeltSearch || s.job !== "mining" || s.haul || s.holdStatus?.full ||
        scene.instanceID || session.spaceInstanceID || ship.dungeonCurrentInstanceID > 0 ||
        ship.pendingWarp || ship.mode === "WARP" || ship.pendingDock || ship.dockingTargetID || ship.cloaked || ship.isCloaked ||
        (s.beltManualUntil || 0) > now) return null;
    const local = deps().scope(ship);
    if (!local?.valid || local.scoped) return null;

    let search = s.beltScout;
    if (!search || search.scene !== scene || search.shipID !== ship.itemID || search.filterKey !== filterKey) {
      search = s.beltScout = { scene, shipID: ship.itemID, filterKey, visited: new Map() };
    }
    const grid = publicGrid(scene, ship);
    if (!grid) return null;
    if (search.pending) return "Waiting to depart for the next asteroid belt.";
    if (search.destination) {
      const destination=scene.getEntityByID(search.destination);
      if (publicGrid(scene,destination) === grid || rangeTo(ship,destination)<MIN_WARP_METERS) {
        search.visited.set(search.destination, now + revisitMs);
        search.destination = null;
        search.emptySince = now;
      } else if (now >= search.arrivalDeadline) {
        search.visited.set(search.destination, now + FAILED_DEPARTURE_RETRY_MS);
        search.destination = null;
        search.emptySince = now;
      } else return "Travelling to the next asteroid belt.";
    }
    if (search.grid !== grid || search.emptySince == null) {
      search.grid = grid;
      search.emptySince = now;
    }
    if (now - search.emptySince < s.miningBeltDelay * 1000) return "Checking for matching ore before moving to another belt.";
    if (now < (search.nextTry || 0)) return "Nearby belts checked. Waiting before searching again.";

    const belts = deps().world.ensureLoaded().asteroidBeltsBySystem.get(scene.systemID) || [];
    search.nextTry = now + revisitMs;
    let target, best = Infinity;
    for (const belt of belts) {
      const id = Number(belt.itemID);
      const entity = scene.getEntityByID(id);
      if (!entity?.position || entity.kind !== "asteroidBelt") continue;
      const range = rangeTo(ship,entity);
      if (publicGrid(scene, entity) === grid || range < MIN_WARP_METERS) {
        search.visited.set(id, now + revisitMs);
        continue;
      }
      const retryAt = search.visited.get(id);
      if (retryAt > now) { search.nextTry = Math.min(search.nextTry, retryAt); continue; }
      if (range >= MIN_WARP_METERS && (range < best || (range === best && id < target))) { target = id; best = range; }
    }
    if (!target) return belts.length ? "Nearby belts checked. Waiting before searching again." : "This system has no asteroid belts to search.";
    search.nextTry = 0;
    search.pending = true;
    const emptySince = search.emptySince;
    const proceed = () => {
      const space = getSpace();
      if (s.beltScout !== search || search.emptySince !== emptySince || !s.enabled || !s.miningBeltSearch || s.job !== "mining" || s.haul ||
          s.holdStatus?.full || !filterStillCurrent() || session.socket?.destroyed ||
          space.getSceneForSession(session) !== scene || scene.getShipEntityForSession(session) !== ship || publicGrid(scene, ship) !== grid ||
          ship.pendingWarp || ship.mode === "WARP" || ship.pendingDock || ship.dockingTargetID || ship.cloaked || ship.isCloaked) return;
      const result = space.warpToEntity(session, target, { minimumRange: 0, stopDistance: 0 });
      if (result?.success) {
        search.destination = target;
        search.arrivalDeadline = Math.max(now, Date.now()) + WARP_TIMEOUT_MS;
      }
    };
    const done = () => {
      if (!search.destination && search.emptySince === emptySince) {
        search.visited.set(target, Math.max(now, Date.now()) + FAILED_DEPARTURE_RETRY_MS);
      }
      search.pending = false;
    };
    try {
      const guard = getGuard();
      const result = guard ? guard.run(session, proceed) : proceed();
      if (result?.then) result.then(done, done); else done();
    } catch { done(); }
    return search.destination ? "Warping to the next asteroid belt." : "Checking departure for the next asteroid belt.";
  }

  return { empty };
}

module.exports = { createBeltSearch };
