"use strict";
// Native repeating cycles; no additional timers or persistence. State is per session.
const path = require('node:path');
const { publicGrid } = require('./grid');
const AB = 'moduleBonusAfterburner', MWD = 'moduleBonusMicrowarpdrive';
const MODES = new Set(['auto', 'ab', 'mwd']);
const TARGETS = new Set(['asteroid', 'stargate', 'station', 'structure', 'wreck', 'container', 'ship']);
const MAX_ATTEMPTS = 6, CHECK_MS = 1000, RETRY_MS = 10000;
const ORDERS = { auto: [AB, MWD], ab: [AB], mwd: [MWD] };
function createApproachPropulsion(root, native = null, options = {}) {
  const opts = { ...require("./persistence").normalizeTravelOptions(), ...options };
  let api = native;
  const states = new WeakMap();
  function deps() {
    if (api) return api;
    const load = p => require(path.join(root, 'server/src', p));
    const fit = load('services/fitting/liveFittingState.js'), view = load('space/runtime/entityDogmaView.js'),
      prop = load('space/runtime/propulsionModule.js'), scope = load('space/destiny/identity/interactionScope.js');
    return api = { fitted: view.getEntityRuntimeFittedItems, online: fit.isModuleOnline,
      has: fit.typeHasEffectName, active: prop.isPropulsionModuleEffectState, local: scope.canEntitiesInteractLocally };
  }
  function release(session, r, now) {
    const owned = r.owned;
    if (!owned) return true;
    try {
      if (r.scene.getShipEntityForSession(session) !== r.ship ||
          r.ship.activeModuleEffects?.get(owned.id) !== owned.effect || owned.effect.deactivateAtMs) {
        r.owned = null;
        return true;
      }
      // Keep ownership if native refuses the stop; retry at a bounded rate.
      if (now < r.nextStop) return false;
      r.nextStop = now + CHECK_MS;
      const result = r.scene.deactivatePropulsionModule(session, owned.id,
        { reason: 'autominingApproach', deferUntilCycle: true });
      if (result?.success || owned.effect.deactivateAtMs || r.ship.activeModuleEffects?.get(owned.id) !== owned.effect) {
        r.owned = null;
        return true;
      }
    } catch { r.nextStop = now + CHECK_MS; }
    return false;
  }
  function stop(session, s, now) {
    const r = states.get(s);
    if (!r) return true;
    r.stopping = true;
    if (!release(session, r, now ?? r.lastNow ?? 0)) return false;
    states.delete(s);
    return true;
  }
  function manualStop(s, id) {
    const r = states.get(s);
    if (!r || r.owned?.id !== id) return false;
    r.manual = true;
    r.attempts = MAX_ATTEMPTS;
    r.owned = null;
    return true;
  }
  function tick(session, s, scene, ship, now) {
    const mode = s.autoPropulsion;
    if (!s.enabled || !scene || !MODES.has(mode) || !ship || ship.pendingWarp || ship.mode === 'WARP' ||
        ship.pendingDock || ship.cloaked || ship.isCloaked || ship.destroyed || ship.exploding) {
      stop(session, s, now); return;
    }
    const targetID = Number(ship.dockingTargetID || (ship.mode === 'FOLLOW' ? ship.targetEntityID : 0));
    if (!targetID) { stop(session, s, now); return; }
    let r = states.get(s);
    if (r && (r.stopping || r.ship !== ship || r.scene !== scene || r.targetID !== targetID || r.mode !== mode)) {
      if (!stop(session, s, now)) return;
      r = null;
    }
    if (!r) {
      r = { ship, scene, targetID, mode, next: 0, nextActivation: 0, nextStop: 0, attempts: 0,
        owned: null, arrived: false, range: null, stopping: false };
      states.set(s, r);
    }
    r.lastNow = now;
    if (r.owned && ship.activeModuleEffects?.get(r.owned.id) !== r.owned.effect) r.owned = null;
    if (r.manual) return;
    if (now < r.next) return;
    r.next = now + CHECK_MS;
    try {
      const target = scene.getEntityByID?.(targetID);
      if (!target || (!TARGETS.has(target.kind) && !target.dungeonMaterializedGate)) { release(session, r, now); return; }
      const d = deps(), grid = publicGrid(scene, ship);
      if (!d.local(ship, target) || !grid || grid !== publicGrid(scene, target)) { release(session, r, now); return; }
      const distance = scene.getEntitySurfaceDistance(ship, target);
      const range = ship.dockingTargetID ? 2500 : Math.max(0, Number(ship.followRange) || 0);
      if (!Number.isFinite(distance)) { release(session, r, now); return; }
      if (range !== r.range) { r.range = range; r.arrived = false; r.bestDistance = distance; r.progressAt = now; r.stuckRetries = 0; }
      // Only verified forward progress renews the retry budget. A stationary
      // broken module cannot create a permanent activation loop.
      if (distance < r.bestDistance - 500) { r.bestDistance = distance; if (opts.recovery) r.attempts = 0; r.progressAt = now; r.stuckRetries = 0; }
      const ratio = ship.capacitorChargeRatio;
      const cap = Number(ship.capacitorCapacity) > 0 && typeof ratio === 'number' && Number.isFinite(ratio) ? ratio * 100 : null;
      if (cap !== null && opts.reserve > 0 && cap <= opts.reserve) r.capPaused = true;
      if (r.capPaused) {
        if (cap === null || cap < opts.resume) { release(session, r, now); return; }
        r.capPaused = false;
        if (opts.recovery) r.attempts = 0;
      }
      if (distance <= range) { r.arrived = true; release(session, r, now); return; }
      // Hysteresis applies only after actual arrival, not during initial approach.
      if (r.arrived) {
        if (r.owned && !release(session, r, now)) return;
        if (distance <= range + opts.margin) return;
        r.arrived = false;
      }
      if (opts.stuckRecovery && s.job === 'mining' && target.kind === 'asteroid' &&
          s.approachTarget?.id === targetID && Math.abs(s.approachTarget.range - range) < 1 &&
          distance > range + opts.margin && now - r.progressAt >= 30000 && r.stuckRetries < 2) {
        // Reissue only our own unchanged mining navigation, never a manual order.
        r.stuckRetries++; r.progressAt = now;
        scene.followBall?.(session, targetID, range);
      }
      // Never toggle an active native effect or take ownership of manual propulsion.
      if (r.owned || now < r.nextActivation) return;
      if (r.attempts >= MAX_ATTEMPTS) { r.next = now + RETRY_MS; return; }
      for (const effect of ship.activeModuleEffects?.values() || []) if (d.active(effect)) return;
      r.nextActivation = now + RETRY_MS;
      r.attempts++;
      const modules = d.fitted(ship).filter(d.online);
      let selected;
      for (const name of ORDERS[mode]) {
        const item = modules.find(x => d.has(x.typeID, name) && s.manualModuleStops?.get(x.itemID) !== ship.itemID);
        if (item) { selected = { item, name }; break; }
      }
      if (!selected) return;
      const result = scene.activatePropulsionModule(session, selected.item, selected.name, { repeat: 1 });
      if (result?.success) {
        const effect = ship.activeModuleEffects?.get(selected.item.itemID);
        if (effect) r.owned = { id: selected.item.itemID, effect };
      }
    } catch { r.attempts = MAX_ATTEMPTS; release(session, r, now); }
  }
  return { tick, stop, manualStop };
}
module.exports = { createApproachPropulsion };
