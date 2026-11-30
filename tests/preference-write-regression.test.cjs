"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createPreferences } = require("../lib/preferences");
const { createController } = require("../lib/controller");
const { createTransport } = require("../lib/transport");
const { installNavigation } = require("../lib/departure");

function fixture(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "automining-preference-writes-"));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  return path.join(directory, "autoMining.players.json");
}

test("ordinary movement and repeated default saves do not publish a file", t => {
  const filename = fixture(t);
  const preferences = createPreferences(filename);
  const pilot = { characterID: 42 };
  const state = preferences.get(42);
  let writes = 0;
  const transport = createTransport({ save(session, value) {
    writes++;
    preferences.save(session.characterID, value);
  } });
  class Navigation {
    Handle_CmdGotoDirection() { return true; }
  }
  installNavigation(Navigation, {
    cancelHaul: session => transport.cancel(session, state),
  }, { cancel() {} });
  for (let i = 0; i < 96; i++) {
    assert.equal(new Navigation().Handle_CmdGotoDirection([], pilot), true);
    preferences.save(pilot.characterID, state);
  }
  preferences.flush();
  assert.equal(writes, 0);
  assert.equal(fs.existsSync(filename), false);
});

test("one-minute compaction removes defaults but preserves legacy settings, archives and unknown fields", t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const filename = fixture(t);
  const original = { schemaVersion: 1, metadata: { imported: true }, characters: {
    1: { enabled: false, ores: [], order: "nearest" },
    2: { enabled: false, surveySeconds: 60 },
    3: { enabled: false, futureField: true },
    4: { enabled: true, ores: ["scordite"], profileStamp: "selected", jobProfiles: { pve: { pveBeltID: 500 } } },
    5: { enabled: false, transportInterrupted: true },
  } };
  fs.writeFileSync(filename, JSON.stringify(original, null, 2));
  const before = fs.readFileSync(filename);
  const preferences = createPreferences(filename);
  preferences.save(1, preferences.get(1));
  preferences.save(4, preferences.get(4));
  preferences.save(5, preferences.get(5));
  t.mock.timers.tick(59_999);
  assert.deepEqual(fs.readFileSync(filename), before);
  t.mock.timers.tick(1);
  const next = JSON.parse(fs.readFileSync(filename));
  assert.deepEqual(next.characters, { 3: original.characters[3], 4: original.characters[4], 5: original.characters[5] });
  assert.deepEqual(next.metadata, original.metadata);
  const reopened = createPreferences(filename);
  assert.equal(reopened.get(4).jobProfiles.pve.pveBeltID, 500);
  assert.equal(reopened.get(5).transportInterrupted, true);
});

test("profile application publishes once and unchanged settings keep the same bytes", t => {
  const filename = fixture(t);
  const preferences = createPreferences(filename);
  const realWrite = fs.writeFileSync;
  let writes = 0;
  t.mock.method(fs, "writeFileSync", (target, ...args) => {
    if (String(target).startsWith(filename + ".")) writes++;
    return realWrite(target, ...args);
  });
  const controller = createController(() => null, () => null, assert.fail, preferences);
  const session = { characterID: 42 };
  const raw = JSON.stringify({ apply: true, ores: "veldspar", order: "furthest", lock: true, survey: true, approach: true });
  assert.equal(controller.applyProfile(session, raw), true);
  assert.equal(writes, 1);
  assert.equal(controller.applyProfile(session, raw), false);
  preferences.save(42, preferences.get(42));
  assert.equal(writes, 1);
});

test("transport interruption clears on disk once; write failures keep existing preferences retryable", t => {
  const filename = fixture(t);
  const preferences = createPreferences(filename);
  const id = 42;
  preferences.save(id, { ...preferences.get(id), enabled: true, transportInterrupted: true });
  const state = preferences.get(id);
  const rename = fs.renameSync;
  let fail = true, writes = 0;
  t.mock.method(fs, "renameSync", (source, target) => {
    if (target === filename) {
      writes++;
      if (fail) throw Error("sharing violation");
    }
    return rename(source, target);
  });
  const transport = createTransport({ save(session, value) {
    try { preferences.save(session.characterID, value); return ""; }
    catch { return "Saving failed."; }
  } });
  transport.cancel({ characterID: id }, state);
  assert.equal(state.transportInterrupted, true);
  assert.equal(createPreferences(filename).get(id).transportInterrupted, true);
  assert.equal(fs.readdirSync(path.dirname(filename)).length, 1);
  fail = false;
  transport.cancel({ characterID: id }, state);
  transport.cancel({ characterID: id }, state);
  assert.equal(writes, 2);
  assert.equal(createPreferences(filename).get(id).transportInterrupted, false);
});
