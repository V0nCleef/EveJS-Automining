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
// Only author-tested, byte-exact mining sources. Keep the legacy patch
// baselines separate. All newer entries use the native player bridge.
const { profiles } = require("../evejs-launcher.mod.json").compatibility.preload;
const key = "server/src/services/mining/miningRuntime.js";
if (!Array.isArray(profiles) || !profiles.length || profiles.length > 64 ||
    profiles.some(p => Object.keys(p).length !== 1 || typeof p[key] !== "string" ||
      !/^[a-f0-9]{64}$/.test(p[key]))) throw new Error("Invalid mining source profiles");
const NATIVE_FIXED_HASHES = Object.freeze(profiles.map(p => p[key]).filter(
  digest => !STOCK_HASHES.includes(digest) && !PATCHED_HASHES.includes(digest)));
const SUPPORTED_HASHES = Object.freeze([...new Set([...STOCK_HASHES, ...PATCHED_HASHES, ...NATIVE_FIXED_HASHES])]);
function hash(source) { return createHash("sha256").update(source).digest("hex"); }
function supportsMiningSource(source) { return SUPPORTED_HASHES.includes(hash(source)); }

// Apply only miningRuntime.js hunks from the bundled core patch. The other
// core file contains explanatory comment changes, not executable changes.
// Validate every old/context line and the final source hash; never write back
// to EveJS, silently accept an unknown baseline, or apply the fix twice.
function prepareMiningSource(source) {
  const sourceHash = hash(source);
  if (PATCHED_HASHES.includes(sourceHash) || NATIVE_FIXED_HASHES.includes(sourceHash)) return source;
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
