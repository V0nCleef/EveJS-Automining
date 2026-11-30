"use strict";
const fs = require("node:fs");
const { isDeepStrictEqual } = require("node:util");
const { createSaveTimer, writeSnapshot } = require("./persistence");
const { surveySeconds, haulThreshold, MAX_ORE_FILTERS } = require("./settings");
const { ORDERS } = require("./targets");
const { validGroupKey } = require("./droneLaunch");
const { defenseThreshold } = require("./defense");
const { cleanProfiles } = require("./jobProfiles");
const { featurePreferences } = require("./featureSettings");
function miningAnchor(value) {
  return Number.isSafeInteger(value?.systemID) && value.systemID > 0 &&
    [value.x, value.y, value.z].every(Number.isFinite)
    ? { systemID: value.systemID, x: value.x, y: value.y, z: value.z } : null;
}
const CHECKPOINT_FIELDS = ["enabled", "haulInterrupted", "transportInterrupted", "pveInterrupted", "jettisonCan"];

function readRecord(record) {
  return {
    enabled: record?.enabled === true,
    order: ORDERS.includes(record?.order) ? record.order : "nearest",
    ...(typeof record?.profileStamp === "string" ? { profileStamp: record.profileStamp } : {}),
    approach: record?.approach === true,
    compress: record?.compress === true,
    haulEnabled: record?.haulEnabled === true,
    haulThreshold: haulThreshold(record?.haulThreshold),
    defenseEnabled: record?.defenseEnabled === true,
    defenseShieldEnabled: record?.defenseShieldEnabled !== false,
    defenseShieldThreshold: defenseThreshold(record?.defenseShieldThreshold),
    defenseArmorEnabled: record?.defenseArmorEnabled === true,
    defenseArmorThreshold: defenseThreshold(record?.defenseArmorThreshold),
    recallDrones: record?.recallDrones !== false,
    launchDrones: record?.launchDrones === true,
    droneGroupKey: validGroupKey(record?.droneGroupKey) ? record.droneGroupKey : "",
    mineDrones: record?.mineDrones === true,
    mineDroneOrder: ORDERS.includes(record?.mineDroneOrder) ? record.mineDroneOrder : "nearest",
    mineDroneMode: ["spread", "focus"].includes(record?.mineDroneMode) ? record.mineDroneMode : "spread",
    autoBoost: record?.autoBoost === true,
    inviteFleet: record?.inviteFleet === true,
    ratDefenseEnabled: record?.ratDefenseEnabled === true,
    ratMiningGroupKey: validGroupKey(record?.ratMiningGroupKey) ? record.ratMiningGroupKey : "",
    ratFighterGroupKey: validGroupKey(record?.ratFighterGroupKey) ? record.ratFighterGroupKey : "",
    stationID: Number.isSafeInteger(record?.stationID) && record.stationID > 0 ? record.stationID : 0,
    storageKey: typeof record?.storageKey === "string" && record.storageKey.length <= 100 ? record.storageKey : "personal",
    haulInterrupted: record?.haulInterrupted === true,
    miningAnchor: miningAnchor(record?.miningAnchor),
    lock: record?.lock !== false,
    survey: record?.survey === true,
    surveySeconds: surveySeconds(record?.surveySeconds),
    ores: Array.isArray(record?.ores) ? record.ores.filter(x => typeof x === "string" && x.length <= 80).slice(0, MAX_ORE_FILTERS) : [],
    ...featurePreferences(record),
    jobProfiles: cleanProfiles(record?.jobProfiles),
  };
}

function encodeRecord(value) {
  return { enabled: value.enabled === true, order: ORDERS.includes(value.order) ? value.order : "nearest", ores: [...value.ores], approach: value.approach === true, compress: value.compress === true, lock: value.lock !== false, survey: value.survey === true, surveySeconds: surveySeconds(value.surveySeconds),
    haulEnabled: value.haulEnabled === true, haulThreshold: haulThreshold(value.haulThreshold), stationID: value.stationID || 0, storageKey: value.storageKey || "personal", haulInterrupted: value.haulInterrupted === true,
    miningAnchor: miningAnchor(value.miningAnchor),
    defenseEnabled: value.defenseEnabled === true, defenseShieldEnabled: value.defenseShieldEnabled !== false,
    defenseShieldThreshold: defenseThreshold(value.defenseShieldThreshold),
    defenseArmorEnabled: value.defenseArmorEnabled === true,
    defenseArmorThreshold: defenseThreshold(value.defenseArmorThreshold),
    recallDrones: value.recallDrones !== false,
    launchDrones: value.launchDrones === true, droneGroupKey: value.droneGroupKey || "",
    mineDrones: value.mineDrones === true, mineDroneOrder: value.mineDroneOrder || "nearest", mineDroneMode: value.mineDroneMode || "spread",
    autoBoost: value.autoBoost === true, inviteFleet: value.inviteFleet === true,
    ratDefenseEnabled: value.ratDefenseEnabled === true,
    ratMiningGroupKey: value.ratMiningGroupKey || "", ratFighterGroupKey: value.ratFighterGroupKey || "",
    ...featurePreferences(value),
    jobProfiles: cleanProfiles(value.jobProfiles),
    ...(value.profileStamp ? { profileStamp: value.profileStamp } : {}) };
}

const DEFAULT_RECORD = encodeRecord(readRecord());
function redundantRecord(record) {
  return record && typeof record === "object" && !Array.isArray(record) &&
    Object.entries(record).every(([key, value]) =>
      Object.hasOwn(DEFAULT_RECORD, key) && isDeepStrictEqual(value, DEFAULT_RECORD[key]));
}

function createPreferences(filename, { saveIntervalMs, batchPreferenceEdits = false } = {}) {
  let document = { schemaVersion: 1, characters: {} };
  let readError = null;
  let compactionPending = false;
  const pending = new Set();
  const encodings = new WeakMap();

  if (fs.existsSync(filename)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(filename, "utf8"));
      if (parsed?.schemaVersion !== 1 || !parsed.characters ||
          typeof parsed.characters !== "object" || Array.isArray(parsed.characters)) {
        throw Error("Invalid AutoMining preferences");
      }
      document = parsed;
    } catch (error) {
      readError = error;
      console.error(`[AutoMining] Could not read preferences; file preserved: ${error.message}`);
    }
  }
  const records = document.characters;

  const timer = createSaveTimer(saveIntervalMs, flush, "Preference batch");

  function flush() {
    if (!compactionPending && !pending.size) return;
    writeSnapshot(filename, document);
    pending.clear();
    compactionPending = false;
    timer.cancel();
  }

  // Default-only records are equivalent to an absent record. Retain records
  // with unknown fields, older non-default values, profiles and trip markers.
  for (const [id, record] of Object.entries(records)) {
    if (/^[1-9]\d*$/.test(id) && redundantRecord(record)) {
      delete records[id];
      compactionPending = true;
    }
  }
  if (compactionPending) timer.schedule();

  return {
    flush,
    get(id) {
      return readRecord(records[id]);
    },
    save(id, value, { deferred = false } = {}) {
      if (!Number.isSafeInteger(id) || id <= 0) return;
      if (readError) throw Error(`AutoMining preferences need repair: ${readError.message}`);
      const key = String(id);
      const previous = records[key];
      const next = encodeRecord(value);
      let current = DEFAULT_RECORD;
      if (previous && typeof previous === "object") {
        current = encodings.get(previous);
        if (!current) {
          current = encodeRecord(readRecord(previous));
          encodings.set(previous, current);
        }
      }
      const checkpoint = !deferred && (!batchPreferenceEdits ||
        CHECKPOINT_FIELDS.some(field => !isDeepStrictEqual(current[field], next[field])));
      if (isDeepStrictEqual(current, next)) {
        // An unchanged save (including movement/cleanup) is not a checkpoint.
        // Keep pending routine changes buffered until the timer or a real change.
        return;
      }
      const wasPending = pending.has(key);
      const merged = { ...previous, ...next };
      if (!Object.hasOwn(next, "profileStamp")) delete merged.profileStamp;
      if (redundantRecord(merged)) delete records[key];
      else {
        records[key] = merged;
        encodings.set(merged, next);
      }
      pending.add(key);
      if (!checkpoint) { timer.schedule(); return; }
      try { flush(); }
      catch (error) {
        if (previous) records[key] = previous;
        else delete records[key];
        if (!wasPending) pending.delete(key);
        if (compactionPending || pending.size) timer.schedule();
        throw error;
      }
    },
  };
}
module.exports = { createPreferences };
