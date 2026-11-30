"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { publicGrid } = require("./grid");

const agentIDOf = (agent) => Number(agent?.agentID);
const characterID = (session) => Number(session.characterID || session.charid);
const dockedAt = (session) => Number(session.stationID || session.stationid || session.structureID || session.structureid || 0);
const positive = (value) => Number.isSafeInteger(Number(value)) && Number(value) > 0;
const status = (record) => String(record?.runtimeStatus || "").toLowerCase();
const gateName = (gate) => String(gate.itemName || "Acceleration Gate");
const SITE_DWELL_MS = 7_000;
const WARP_RETRY_MS = 10_000;

function supportedCombat(record) {
  return record?.objectiveMode === "dungeon" && positive(record.dungeonID) &&
    positive(record.missionSystemID) && positive(record.missionSequence) &&
    ["kill", "killmission", "encounter", "combat", "security"].includes(String(record.missionKind).toLowerCase()) &&
    !record.cargo && !record.placeholder && !record.importantMission;
}

function createPVEMissions({ root, clock = Date.now, native, grid = publicGrid } = {}) {
  let runtime;
  function deps() {
    if (native) return native;
    if (runtime) return runtime;
    const version = JSON.parse(fs.readFileSync(path.join(root, "config/version.json"), "utf8")).evejsVersion;
    if (!["261115.2", "261125.3", "261126.2"].includes(version)) throw Error("Agent combat missions require a reviewed EveJS release (261115.2, 261125.3 or 261126.2).");
    const load = (file) => require(path.join(root, "server/src", file));
    const agents = load("services/agent/agentAuthority.js");
    const records = load("services/agent/agentMissionRuntime.js");
    const missionState = load("services/agent/missionRuntimeState.js");
    const authority = load("services/agent/missionAuthority.js");
    const dungeonAuthority = load("services/dungeon/dungeonAuthority.js");
    const tracking = load("services/dungeon/dungeonTrackingRuntime.js");
    const visibility = load("space/destiny/identity/interactionScope.js");
    const AgentMgr = load("services/agent/agentMgrService.js");
    const Keeper = load("services/dungeon/keeperService.js");
    const warp = AgentMgr.prototype._warpToMissionLocation;
    const materialize = AgentMgr.prototype._materializeMissionSiteForWarp;
    if (typeof warp !== "function" || typeof materialize !== "function") {
      throw Error("The native agent mission warp adapter is unavailable.");
    }
    runtime = {
      agents, records, authority, tracking, visibility,
      listRecords: (pilot) => missionState.getCharacterStateSnapshot(pilot)?.missionsByAgentID || {},
      entryRoomKey: (id) => dungeonAuthority.getTemplateByIDReadOnly(id)?.entryRoomKey,
      warp(session, id) {
        return warp.call({
          _resolveBoundAgentID: () => id,
          _materializeMissionSiteForWarp: materialize,
        }, ["dungeon", 0, 0, false, 0], session);
      },
      activateGate: (session, id) => new Keeper().Handle_ActivateAccelerationGate([id], session),
    };
    return runtime;
  }

  function expired(record) {
    const expires = String(record.expiresAtFileTime || "0");
    // FILETIME is an unsigned 64-bit integer. Malformed deadlines are not safe to automate.
    if (!/^[0-9]{1,20}$/.test(expires) || BigInt(expires) > 18446744073709551615n) return true;
    return BigInt(expires) > 0n &&
      BigInt(expires) <= 116444736000000000n + BigInt(Math.trunc(clock())) * 10000n;
  }

  function complete(session, record) {
    return record.objectiveCompleted === true ||
      deps().records.evaluateMissionProgress(characterID(session), record)?.objectiveCompleted === true;
  }

  function list(session) {
    const { agents, authority, listRecords } = deps();
    const missions = [];
    let unsupported = false, completed = false;
    for (const record of Object.values(listRecords(characterID(session)))) {
      if (status(record) !== "accepted" || expired(record)) continue;
      const agent = agents.getAgentByID(Number(record.agentID));
      if (!agent || agent.isInSpace || !positive(agent.stationID) || !authority.isOrdinarySecurityAgent(agent) ||
          !supportedCombat(record) || !positive(record.dungeonInstanceID)) {
        unsupported = true;
        continue;
      }
      if (complete(session, record)) { completed = true; continue; }
      const agentID = agentIDOf(agent);
      const sequence = Number(record.missionSequence), instanceID = Number(record.dungeonInstanceID);
      missions.push({ key: `${agentID}:${sequence}:${instanceID}`, agentID, sequence, instanceID,
        title: String(record.missionTitle || "Combat mission").slice(0, 140),
        agentName: String(agent.ownerName || agent.name || agentID).slice(0, 100),
        systemID: Number(record.missionSystemID), stationID: Number(agent.stationID),
        agentSystemID: Number(agent.solarSystemID) });
    }
    missions.sort((a, b) => a.title.localeCompare(b.title) || a.agentID - b.agentID);
    const message = missions.length > 1 ? "Choose an accepted combat mission." : missions.length ? "" :
      completed ? "Combat objective already complete. Turn it in at the agent." :
      unsupported ? "The journal has no supported accepted combat mission. Check its objectives." :
      "Accept a combat mission from a Security agent first.";
    return { missions, message };
  }

  function select(session, s, key) {
    const view = list(session);
    const mission = key ? view.missions.find(row => row.key === key) : view.missions.length === 1 ? view.missions[0] : null;
    if (!mission) throw Error(key ? "That mission is no longer available. Refresh the journal and choose again." : view.message);
    return { ...mission, maxJumps: Number(s.pveMissionMaxJumps),
      returnMode: s.pveMissionReturnMode || "dock" };
  }

  function current(session, mission) {
    const raw = deps().records.getMissionRecord(characterID(session), mission.agentID);
    if (status(raw) !== "accepted" || Number(raw.agentID) !== mission.agentID || !supportedCombat(raw) || Number(raw.missionSequence) !== mission.sequence ||
        Number(raw.dungeonInstanceID) !== mission.instanceID ||
        Number(raw.missionSystemID) !== mission.systemID) {
      throw Error("The accepted mission changed. Start Agent combat mission again.");
    }
    if (expired(raw)) throw Error("The mission expired.");
    return raw;
  }

  function assertScope(ship, mission) {
    if (!ship) return;
    const scope = deps().visibility.resolveEntityInteractionScope(ship);
    if (!scope?.valid || scope.hasAirScope || scope.hasAbyssalScope ||
        (scope.hasDungeonScope && Number(scope.dungeonInstanceID) !== mission.instanceID)) {
      throw Error("The ship is outside the selected mission's authorized space.");
    }
  }

  function context(session, scene, ship, mission) {
    if (!scene || !ship) return null;
    assertScope(ship, mission);
    if (Number(scene.systemID) !== mission.systemID) return null;
    const { tracking, entryRoomKey } = deps();
    const tracked = tracking.resolveCurrentDungeonForSession(scene, session);
    if (!tracked) return null;
    if (Number(tracked.instance?.instanceID) !== mission.instanceID ||
        Number(tracked.instance?.ownership?.characterID || characterID(session)) !== characterID(session)) {
      throw Error("The ship is in a different mission site.");
    }
    // Agent bookmark warps can track the generic entry room even when all
    // of the template's gates use authored room IDs.
    const room = tracked.roomKey || "room:entry";
    const entry = room === "room:entry" && entryRoomKey?.(tracked.instance.templateID);
    return entry && entry !== room ? { ...tracked, roomKey: entry } : tracked;
  }

  function hostile(mission, scene, ship, entity, shipGrid) {
    if (!ship || !entity?.dungeonEncounterKey || Number(entity.dungeonSiteInstanceID) !== mission.instanceID ||
        entity.itemID === ship.itemID || entity.destroyed || entity.exploding ||
        entity.mode === "WARP" || entity.pendingWarp || entity.cloaked || entity.isCloaked) return false;
    const isNPC = entity.kind === "ship" && entity.nativeNpc === true &&
      entity.isFriendly !== true && entity.airNpeFriendly !== true;
    const isStructure = entity.dungeonMaterializedKillableStructure === true &&
      entity.runtimeKind === "missionCombatStructure";
    if (!isNPC && !isStructure) return false;
    shipGrid ??= grid(scene, ship);
    return Boolean(shipGrid && grid(scene, entity) === shipGrid &&
      deps().visibility.canEntitiesInteractLocally(ship, entity));
  }

  function* entities(scene) {
    yield* scene.dynamicEntities?.values() || [];
    for (const entity of scene.staticEntitiesByID?.values() || scene.staticEntities || []) {
      if (!scene.dynamicEntities?.has(entity.itemID)) yield entity;
    }
  }

  function nearby(scene, ship) {
    const gridID = grid(scene, ship);
    return { gridID, entities: !gridID ? [] : typeof scene.getEntitiesInGridBubble === "function"
      ? scene.getEntitiesInGridBubble(gridID) : { [Symbol.iterator]: () => entities(scene) } };
  }

  function targets(mission, scene, ship, local = nearby(scene, ship)) {
    const hostiles = [];
    for (const entity of local.entities) {
      if (hostile(mission, scene, ship, entity, local.gridID)) hostiles.push(entity);
    }
    return hostiles;
  }

  function approachGate(session, s, op, context, scene, ship, activeDrones, local = nearby(scene, ship)) {
    if (!s.pveMissionUseGates) return "Rooms clear. Automatic acceleration gates are off.";
    if (clock() - op.missionQuietSince < SITE_DWELL_MS) return "Waiting for the next mission wave.";
    const currentRoom = context.roomKey || "room:entry";
    const shipGrid = local.gridID;
    let candidate;
    for (const gate of local.entities) {
      if (!gate.dungeonMaterializedGate || Number(gate.dungeonSiteInstanceID) !== op.mission.instanceID ||
          !shipGrid || grid(scene, gate) !== shipGrid) continue;
      const route = context.instance.gateStatesByKey?.[gate.dungeonGateKey];
      const dest = gate.dungeonGateDestinationRoomKey || route?.destinationRoomKey;
      const source = gate.dungeonGateSourceRoomKey || "room:entry";
      if (!route || !dest || dest === source || dest === currentRoom || op.visitedRooms.has(dest) ||
          (source !== currentRoom && currentRoom !== "room:entry")) continue;
      if (candidate) return "Several acceleration gates lead onward. Choose one manually.";
      candidate = gate;
    }
    if (!candidate) return "No hostiles or forward gate. Check the mission objective.";
    const gate = candidate;
    const gateState = context.instance.gateStatesByKey[gate.dungeonGateKey];
    if (op.shipRestrictedGateID === gate.itemID) return `Your current ship cannot use ${gateName(gate)}.`;
    if (gateState.state === "locked" || gate.dungeonGateRequiredItems?.length ||
        positive(gate.dungeonGateRequiredItemTypeID) || Number(gate.dungeonGateKeyLock) > 0) {
      return `${gateName(gate)} needs to be unlocked or used manually.`;
    }
    if (activeDrones) return "Waiting for drones to return before using the acceleration gate.";
    if (clock() - (op.lastGateAttempt ?? -Infinity) < WARP_RETRY_MS) return "Waiting for the acceleration gate.";
    const vector = ship.position, point = gate.position;
    if (!vector || !point) return "Gate position unavailable.";
    const range = Math.hypot(vector.x - point.x, vector.y - point.y, vector.z - point.z) -
      (Number(ship.radius) || 0) - (Number(gate.radius) || 0);
    if (!Number.isFinite(range)) return "Gate position unavailable.";
    if (range > Math.max(250, (Number(gate.gateActivationRange) || 2500) - 250)) {
      if (op.followGateID !== gate.itemID || ship.mode !== "FOLLOW" || Number(ship.targetEntityID) !== gate.itemID) {
        if (!scene.followBall(session, gate.itemID, 0)) return "Cannot approach the acceleration gate.";
        op.followGateID = gate.itemID;
      }
      return `Approaching ${gateName(gate)}.`;
    }
    op.lastGateAttempt = clock();
    try {
      deps().activateGate(session, gate.itemID);
      op.visitedRooms.add(gate.dungeonGateSourceRoomKey || currentRoom);
      op.followGateID = null;
      return `Activating ${gateName(gate)}.`;
    } catch (error) {
      const userError = error?.machoErrorResponse?.payload?.header?.[1]?.[0];
      if (userError === "DunShipCannotWarp" || userError === "DunBlacklistCannotWarp") {
        op.shipRestrictedGateID = gate.itemID;
        return `Your current ship cannot use ${gateName(gate)}.`;
      }
      return `${gateName(gate)} was refused. Check ship restrictions and gate requirements.`;
    }
  }

  function stopGateFollow(session, op, scene, ship) {
    if (op?.followGateID && ship?.mode === "FOLLOW" && Number(ship.targetEntityID) === op.followGateID) {
      scene?.stop?.(session);
    }
    if (op) op.followGateID = null;
  }

  async function turnIn(session, mission) {
    if (dockedAt(session) !== mission.stationID) return false;
    const { agents, records } = deps();
    const agent = agents.getAgentByID(mission.agentID);
    if (!agent || Number(agent.stationID) !== mission.stationID) return false;
    if (!complete(session, current(session, mission))) return false;
    const action = records.AGENT_DIALOGUE_BUTTON_COMPLETE;
    const pilot = characterID(session);
    const turnIn = records.getMissionTurnIn(pilot, mission.agentID, action);
    if (turnIn?.kind !== "complete" || Number(turnIn.agentID) !== mission.agentID ||
        Number(turnIn.missionSequence) !== mission.sequence || records.getFleetSharePrompt(pilot, mission.agentID, action)) return false;
    return (await records.completeMission(pilot, agent, { share: false }))?.success === true;
  }

  // Read-only selection; never requests, accepts, declines or changes a journal entry.
  function nextAccepted(session, s, previous) {
    const raw = deps().records.getMissionRecord(characterID(session), previous.agentID);
    // A success response alone is insufficient if the old accepted record remains.
    if (status(raw) === "accepted" && Number(raw.missionSequence) === previous.sequence) return null;
    const candidates = list(session).missions.filter(row => row.stationID === previous.stationID &&
      row.agentSystemID === previous.agentSystemID && row.key !== previous.key);
    // Require an unambiguous candidate. Never auto-select among multiple missions.
    return candidates.length === 1 ? select(session, s, candidates[0].key) : null;
  }

  return {
    list, select, nextAccepted, current, assertScope, context, nearby, hostile, targets, approachGate, stopGateFollow, complete, turnIn,
    warp(session, mission) {
      current(session, mission);
      return deps().warp(session, mission.agentID);
    },
  };
}

module.exports = { createPVEMissions, supportedCombat };
