"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { randomUUID } = require("node:crypto");

const DEFAULT_SAVE_SECONDS = 60;
const MIN_SAVE_SECONDS = 60;
const MAX_SAVE_SECONDS = 600;

function readSaveOptions(root) {
  const filename = path.join(root, "config", "automining-server.json");
  let settings = {};
  try {
    settings = JSON.parse(fs.readFileSync(filename, "utf8").replace(/^\uFEFF/, ""));
    if (!settings || typeof settings !== "object" || Array.isArray(settings)) {
      throw Error("Expected a settings object");
    }
  } catch (error) {
    if (error.code !== "ENOENT") console.warn(`[AutoMining] Using default save settings: ${error.message}`);
    settings = {};
  }
  const seconds = settings.saveIntervalSeconds;
  const valid = Number.isInteger(seconds) && seconds >= MIN_SAVE_SECONDS && seconds <= MAX_SAVE_SECONDS;
  if (seconds !== undefined && !valid) {
    console.warn("[AutoMining] Invalid save interval in automining-server.json; using 60 seconds.");
  }
  return {
    saveIntervalMs: (valid ? seconds : DEFAULT_SAVE_SECONDS) * 1000,
    batchPreferenceEdits: settings.batchPreferenceEdits !== false,
    travel: normalizeTravelOptions(settings),
  };
}

function normalizeTravelOptions(settings = {}) {
  const int = (v, min, max, fallback) => Number.isInteger(v) && v >= min && v <= max ? v : fallback;
  const reserve = int(settings.propulsionReserve, 0, 50, 25);
  return { reserve, resume: Math.max(reserve + 5, int(settings.propulsionResume, 5, 100, 45)),
    margin: int(settings.propulsionRestartMargin, 100, 2000, 500),
    recovery: settings.propulsionRecovery !== false,
    stuckRecovery: settings.stuckRecovery !== false,
    beltRevisitMs: int(settings.beltRevisitSeconds, 30, 3600, 180) * 1000,
    miningRetryMaxMs: int(settings.miningRetryMaxSeconds, 5, 30, 30) * 1000,
    respectManualMiningStop: settings.respectManualMiningStop !== false };
}

function createSaveTimer(intervalMs = DEFAULT_SAVE_SECONDS * 1000, flush, label) {
  intervalMs = Number.isFinite(intervalMs) ? Math.min(MAX_SAVE_SECONDS * 1000, Math.max(MIN_SAVE_SECONDS * 1000, intervalMs)) : DEFAULT_SAVE_SECONDS * 1000;
  let timer = null;
  function schedule() {
    if (timer !== null) return;
    timer = setTimeout(() => {
      timer = null;
      try { flush(); }
      catch (error) {
        console.error(`[AutoMining] ${label} save failed: ${error.message}`);
        schedule();
      }
    }, intervalMs);
    timer.unref?.();
  }
  function cancel() {
    clearTimeout(timer);
    timer = null;
  }
  return { schedule, cancel };
}

function writeSnapshot(filename, contents) {
  const temporary = `${filename}.${process.pid}.${randomUUID()}.tmp`;
  fs.mkdirSync(path.dirname(filename), { recursive: true });
  try {
    fs.writeFileSync(temporary, JSON.stringify(contents) + "\n", { encoding: "utf8", flag: "wx" });
    fs.renameSync(temporary, filename);
  } catch (error) {
    try { fs.rmSync(temporary, { force: true }); } catch { /* Preserve the write error. */ }
    throw error;
  }
}

module.exports = { normalizeTravelOptions, readSaveOptions, createSaveTimer, writeSnapshot };
