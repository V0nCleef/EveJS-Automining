"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createPreferences } = require("../lib/preferences");
const { createStatistics } = require("../lib/statistics");

test("automatic anchors and statistics share a one-minute write window", t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "automining-buffer-test-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const prefsFile = path.join(root, "preferences.json");
  const statsFile = path.join(root, "statistics.json");
  const prefs = createPreferences(prefsFile);
  const stats = createStatistics(statsFile, { clock: () => 1 });
  for (let i = 1; i <= 5; i++) {
    prefs.save(2, { ores: [], enabled: true, miningAnchor: { systemID: 9, x: i, y: 0, z: 0 } }, { deferred: true });
    stats.ingest({ characterID: 2, entryID: i, eventDateMs: i, quantity: 2, typeID: 1230 });
  }
  t.mock.timers.tick(59_999);
  assert.equal(fs.existsSync(prefsFile), false);
  assert.equal(fs.existsSync(statsFile), false);
  assert.equal(prefs.get(2).miningAnchor.x, 5);
  t.mock.timers.tick(1);
  assert.equal(createPreferences(prefsFile).get(2).miningAnchor.x, 5);
  assert.equal(JSON.parse(fs.readFileSync(statsFile)).characters[2].total.units, 10);
  prefs.save(2, { ores: [], enabled: true, haulInterrupted: true });
  assert.equal(createPreferences(prefsFile).get(2).haulInterrupted, true);
});
const { createFleetGroups } = require("../lib/fleetGroups");
const { readSaveOptions } = require("../lib/persistence");

test("configured interval batches all three stores from their first dirty update", t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "automining-configured-buffer-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const configPath = path.join(root, "config", "automining-server.json");
  fs.mkdirSync(path.dirname(configPath));
  fs.writeFileSync(configPath, "\uFEFF" + JSON.stringify({saveIntervalSeconds: 123, batchPreferenceEdits: true}));
  const options = readSaveOptions(root);
  assert.equal(options.saveIntervalMs, 123_000);
  assert.equal(options.batchPreferenceEdits, true);
  assert.equal(options.travel.reserve, 25);
  const prefsFile = path.join(root, "preferences.json");
  const statsFile = path.join(root, "statistics.json");
  const fleetFile = path.join(root, "fleet.json");
  const prefs = createPreferences(prefsFile, options);
  const stats = createStatistics(statsFile, {...options, clock: () => 1});
  const pilot = {characterID: 2, characterName: "First"};
  const state = {hudReady: true, fleetEnabled: false};
  const fleet = createFleetGroups({
    root, filename: fleetFile, saveIntervalMs: options.saveIntervalMs, getSession: () => pilot,
    native: {fleets: {getFleetForCharacter: () => null}},
  });
  function update(n) {
    prefs.save(2, {...prefs.get(2), ores: [`ore-${n}`]});
    stats.ingest({characterID: 2, entryID: n, eventDateMs: n, quantity: 2, typeID: 1230});
    pilot.characterName = `Pilot ${n}`;
    fleet.tick(pilot, state, null, null, n);
  }
  update(1);
  t.mock.timers.tick(122_999);
  update(2);
  for (const file of [prefsFile, statsFile, fleetFile]) assert.equal(fs.existsSync(file), false);
  assert.deepEqual(prefs.get(2).ores, ["ore-2"]);
  t.mock.timers.tick(1);
  assert.deepEqual(createPreferences(prefsFile).get(2).ores, ["ore-2"]);
  assert.equal(JSON.parse(fs.readFileSync(statsFile)).characters[2].total.units, 4);
  assert.equal(JSON.parse(fs.readFileSync(fleetFile)).roster[0].name, "Pilot 2");

  const write = fs.writeFileSync;
  let writes = 0;
  t.mock.method(fs, "writeFileSync", (...args) => { writes++; return write(...args); });
  t.mock.timers.tick(246_000);
  assert.equal(writes, 0);
  prefs.save(2, {...prefs.get(2), enabled: true});
  prefs.save(2, {...prefs.get(2), haulInterrupted: true});
  prefs.save(2, {...prefs.get(2), enabled: false});
  assert.equal(writes, 3);
  assert.equal(createPreferences(prefsFile).get(2).haulInterrupted, true);
  assert.equal(createPreferences(prefsFile).get(2).enabled, false);
});

test("fleet roster save retries and preserves a newer preset revision", t => {
  t.mock.timers.enable({apis: ["setTimeout"]});
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "automining-roster-buffer-"));
  t.after(() => fs.rmSync(root, {recursive: true, force: true}));
  const filename = path.join(root, "fleet.json");
  const pilot = {characterID: 12, characterName: "New pilot"};
  const state = {hudReady: true};
  const fleet = createFleetGroups({root, filename, saveIntervalMs: 60_000, getSession: () => pilot,
    native: {fleets: {getFleetForCharacter: () => null}}});
  fleet.tick(pilot, state, null, null, 1);
  fs.writeFileSync(filename, JSON.stringify({
    schemaVersion: 1, revision: 1, presets: [{id: "saved", name: "Earlier preset", characterIDs: [12]}], roster: [],
  }));
  const rename = fs.renameSync;
  let blocked = true;
  t.mock.method(fs, "renameSync", (from, to) => {
    if (blocked && to === filename) throw Error("sharing violation");
    return rename(from, to);
  });
  t.mock.method(console, "error", () => {});
  t.mock.timers.tick(60_000);
  assert.deepEqual(fs.readdirSync(root), ["fleet.json"]);
  assert.deepEqual(JSON.parse(fs.readFileSync(filename)).roster, []);
  blocked = false;
  t.mock.timers.tick(60_000);
  const saved = JSON.parse(fs.readFileSync(filename));
  assert.equal(saved.revision, 1);
  assert.equal(saved.presets[0].name, "Earlier preset");
  assert.deepEqual(saved.roster, [{characterID: 12, name: "New pilot"}]);

  fleet.action(pilot, state, "savePreset", {revision: 1, id: "saved", name: "Earlier preset", characterIDs: [12]});
  assert.deepEqual(JSON.parse(fs.readFileSync(filename)), saved);
});
