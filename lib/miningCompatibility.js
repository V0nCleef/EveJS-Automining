"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");
// Runtime support follows reviewed source identity, never the server release
// number. Manifest versions describe tested releases; identical future source
// uses the same verified bridge, while unknown source changes remain blocked.
// Keep the legacy export for consumers that identify the original baseline.
const SUPPORTED_HASH = "425b56f81bf398d79f67437f08f05b7746eca2f982e9a7c0ebc5b98a1307a8c0";
const PATCHED_HASH = "9b8381b117b10126ec13f48b724e25d91f86c9cff2ddca9f80c1bb8aa1c713a3";
const STOCK_HASHES = Object.freeze([SUPPORTED_HASH, "4f32fb95e02227fac4fe24926858837b7366d6c9b193043865c6580f1cf97e64", "4459f8bf26e1c9852ece7d0789acbc2d6cc229feace739acce9305f661297da5"]);
const PATCHED_HASHES = Object.freeze([PATCHED_HASH, "4f06f4e62398174a4da19310fd3188940f479a70381af3e26300b326775bcd95", "9b8381b117b10126ec13f48b724e25d91f86c9cff2ddca9f80c1bb8aa1c713a3"]);
// Reviewed 0.12.9 beta: native ore/gas short-cycling is already fixed. Its
// removed crystal helper is supplied by the mod bridge, not a core patch.
const NATIVE_FIXED_HASHES = Object.freeze([
  "90d5d2d44508c580ab49b65f1eed41b40035439181c2551f9e7caddba4952fd6",
  "5144a44918d889e6be77f1aa61d14d2a25fdb1875d24050b650556c25ab637f5",
  // Reviewed 261018.1: preserve native AIR settlement, crystal durability and
  // season hooks. Only append our bridge; the legacy patch must never run.
  "11304872db23651713cf82c8389fb2058aa55f151a34ef5b0963668a12830d8f",
  "f427034b191b346d2eb8fd168199d1bf04f83e15fbf1d40e23230249423f1ca1",
  // Reviewed 261028.1: player grants/AIR settlement, crystal durability and
  // ledger commits remain native. NPC cargo now has durable receipts and the
  // storage snapshot uses shipResourceStateCache with fresh hold occupancy.
  // The bridge reads those native helpers; never apply the legacy core patch.
  "5af2edf63b185e9c101dc29043690390deec1fd7e9644aa147b0bb1a252a7c33",
  "c0dd13c0eade2acabf7261b99795b5ea0afbe481ae79da93ffa790f59cc89201",
  // Reviewed 261108.1: retain native player cargo receipts and mission mining
  // settlement, including duplicate replay and committed depletion metadata.
  // Append the bridge only; never apply the legacy short-cycle patch.
  "848023bf79d91806fb98f4cc1366482a99257edcacce19cedad62d9a6e16a496",
  "0a4a64ee74d915099dc268acd4ff0cf6eeb5de4e11011797ac04fd0372aa93b5",
  // 261125.3 / 261126.2: native mining settlement and carried drone delivery remain authoritative.
  "4def0084fe68b0eed725a0199e6072a9a8890b39e8a2da981a1af73326cc98ce",
  "579c29901ccf2e3ca8ecfda147a625e6b6706fc3e44f2eb2f17a37ebdb7b6004",
]);
const SUPPORTED_HASHES = Object.freeze([...new Set([...STOCK_HASHES, ...PATCHED_HASHES, ...NATIVE_FIXED_HASHES])]);
function hash(source) { return createHash("sha256").update(source).digest("hex"); }
// Mining SP Rewards 1.0.0 adds a single, separately owned source-integrated
// laser award hook. Accept that overlay only when its exact bytes match the
// reviewed release and removing it restores a reviewed native mining runtime.
// This does not grant permission to alter any other mining implementation.
const MINING_SP_LASER_OVERLAY_HASHES = Object.freeze({
  lf: "3d1353cb383876a1296f30852a37407712a049fe95b0ebbbf58043d9cf4ddb1f",
  crlf: "d824da5b866a95baf685b20411ae89723767282dc13b0b9f1d984ad6c4dfee97",
});
function hasReviewedMiningSpOverlay(source) {
  const original = Buffer.isBuffer(source) ? source.toString("utf8") : source;
  if (typeof original !== "string") return false;
  const eol = original.includes("\r\n") ? "\r\n" : "\n";
  const anchor = [
    "      eventDateMs: cycleBoundaryMs,",
    "    });",
    "",
  ].join(eol);
  const next = [
    '    // Advance the "Mine N units of Ore" AIR daily goal by the units mined this',
    "",
  ].join(eol);
  // Only one exact inserted span in the reviewed native laser-ledger seam.
  const at = original.indexOf(anchor);
  if (at < 0 || original.indexOf(anchor, at + anchor.length) >= 0) return false;
  const start = at + anchor.length;
  const end = original.indexOf(next, start);
  if (end < start || original.indexOf(next, end + next.length) >= 0) return false;
  const overlay = original.slice(start, end);
  const expected = eol === "\r\n" ? MINING_SP_LASER_OVERLAY_HASHES.crlf : MINING_SP_LASER_OVERLAY_HASHES.lf;
  if (hash(overlay) !== expected) return false;
  const restored = original.slice(0, start) + original.slice(end);
  // The 1.0.5/1.0.6 laser contribution is byte-identical to the reviewed 1.0.0 hook.
  // Only accept it on a reviewed native core, never legacy patched cores.
  return NATIVE_FIXED_HASHES.includes(hash(restored));
}
function supportsMiningSource(source) {
  return SUPPORTED_HASHES.includes(hash(source)) || hasReviewedMiningSpOverlay(source);
}

// Apply only miningRuntime.js hunks from the bundled core patch. The other
// core file contains explanatory comment changes, not executable changes.
// Validate every old/context line and the final source hash; never write back
// to EveJS, silently accept an unknown baseline, or apply the fix twice.
function prepareMiningSource(source) {
  const sourceHash = hash(source);
  if (PATCHED_HASHES.includes(sourceHash) || NATIVE_FIXED_HASHES.includes(sourceHash) || hasReviewedMiningSpOverlay(source)) return source;
  if (!STOCK_HASHES.includes(sourceHash)) throw new Error("Unsupported mining runtime baseline");
  const original = Buffer.isBuffer(source) ? source.toString("utf8") : source;
  const newline = original.includes("\r\n") ? "\r\n" : "\n";
  const lines = original.replace(/\r\n/g, "\n").split("\n");
  const patch = fs.readFileSync(path.join(__dirname, "../patches/mining-short-cycle.patch"), "utf8").replace(/\r\n/g, "\n");
  const section = patch.split("--- a/server/src/services/mining/miningRuntime.js\n")[1];
  if (!section) throw new Error("Missing bundled mining patch section");
  const patchLines = section.split("\n--- a/")[0].split("\n");
  const result = [];
  let cursor = 0;
  let hunks = 0;
  for (let index = 0; index < patchLines.length; index++) {
    const match = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(patchLines[index]);
    if (!match) continue;
    const start = Number(match[1]) - 1;
    if (start < cursor) throw new Error("Overlapping bundled patch hunks");
    result.push(...lines.slice(cursor, start));
    cursor = start;
    let removed = 0;
    let added = 0;
    for (++index; index < patchLines.length && !patchLines[index].startsWith("@@ "); index++) {
      const line = patchLines[index];
      if (line === "") continue;
      const prefix = line[0];
      const body = line.slice(1);
      if (prefix === " " || prefix === "-") {
        if (lines[cursor] !== body) throw new Error("Bundled mining patch context mismatch");
        cursor++;
        removed++;
      }
      if (prefix === " " || prefix === "+") { result.push(body); added++; }
      if (![" ", "-", "+"].includes(prefix)) throw new Error("Unsupported bundled patch line");
    }
    index--;
    if (removed !== Number(match[2] ?? 1) || added !== Number(match[4] ?? 1)) {
      throw new Error("Bundled mining patch hunk length mismatch");
    }
    hunks++;
  }
  result.push(...lines.slice(cursor));
  const prepared = result.join(newline);
  if (hunks === 0 || !PATCHED_HASHES.includes(hash(prepared))) throw new Error("Bundled mining patch output hash mismatch");
  return prepared;
}
module.exports = { SUPPORTED_HASH, SUPPORTED_HASHES, supportsMiningSource, prepareMiningSource };
