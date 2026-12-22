"use strict";
const marker = Symbol.for("evejs.automining.manualModuleStops.v1");

// Observe only a successful player Dogma deactivation. AutoMining's own
// timers/travel/fuel stops call the scene directly and never pass this hook.
function installManualModuleStops(Service, controller, logError = console.error) {
  const proto = Service?.prototype, original = proto?.Handle_Deactivate;
  if (typeof original !== "function") return false;
  if (original[marker] === controller) return true;
  const wrapped = function(args, session) {
    const result = original.apply(this, arguments);
    if (result === 1) {
      try { controller.manualModuleStop(session, Number(args?.[0])); }
      catch (error) { logError(`[AutoMining] Manual module stop observation failed: ${error.message}`); }
    }
    return result;
  };
  wrapped[marker] = controller;
  proto.Handle_Deactivate = wrapped;
  return true;
}

// Only the player's entity service call goes through this handler. Rat swaps,
// hauling and travel recalls call the drone runtime directly.
const recallMarker = Symbol.for("evejs.automining.manualRecall.v1");
function installManualDroneRecall(Service, controller, getDrones, logError = console.error) {
  const proto = Service?.prototype, original = proto?.Handle_CmdReturnBay;
  if (typeof original !== "function") return false;
  if (original[recallMarker] === controller) return true;
  const wrapped = function(args, session) {
    const result = original.apply(this, arguments);
    if (result?.type === "dict" && Array.isArray(result.entries)) {
      try {
        const runtime = getDrones();
        const rejected = new Set(result.entries.map(entry => Number(entry[0])));
        const ids = runtime.normalizeDroneIDList(args?.[0]).filter(id => !rejected.has(id));
        if (ids.length) controller.manualDroneRecall(session, ids, runtime);
      } catch (error) { logError("[AutoMining] Manual drone recall observation failed: " + error.message); }
    }
    return result;
  };
  wrapped[recallMarker] = controller;
  proto.Handle_CmdReturnBay = wrapped;
  return true;
}

module.exports = { installManualModuleStops, installManualDroneRecall };
