"use strict";
// Fixed, read-only artwork delivery. Images never enter the login expression or
// normal state polling, and neither RPC arguments nor the manifest choose paths.
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { clientText } = require("./hud");
const JOBS = ["mining", "hauling", "boosting", "pve"];
const CHUNK_BYTES = 128 * 1024;
const MAX_BYTES = 4 * 1024 * 1024;
const hash = body => crypto.createHash("sha256").update(body).digest("hex");

function createJobArtwork(modRoot, orbit = false) {
  const lyra = orbit === "lyra";
  const names = lyra ? ["Amarr","Caldari","Gallente","Minmatar","Neutral"].flatMap(style =>
    ["awake","reactions"].map(pose => style + "-" + pose)) : orbit ? ["amarr","caldari","gallente","minmatar","opal"].flatMap(group =>
    ["awake","sleep","wake","zz","sky"].filter(pose => pose !== "sky" || group !== "opal").map(pose => group + "-" + pose))
    .concat(JOBS.map(job => "space-" + job)) : JOBS;
  const folder = path.join(modRoot, lyra ? "assets/lyra" : orbit ? "assets/orbit" : "assets/jobs");
  let manifest;
  const bodies = new Map();
  function entries() {
    if (manifest) return manifest;
    const file = fs.readFileSync(path.join(folder, "manifest.json"));
    if (file.length > 8192) throw Error("Invalid job artwork manifest.");
    const raw = JSON.parse(file.toString("utf8")), checked = {};
    if (Object.keys(raw).sort().join() !== names.slice().sort().join()) throw Error("Invalid job artwork manifest.");
    for (const job of names) {
      const row = raw[job];
      if (!row || !/^[a-f0-9]{64}$/.test(row.sha256) ||
          !Number.isInteger(row.bytes) || row.bytes < 24 || row.bytes > (lyra ? 65536 : MAX_BYTES))
        throw Error("Invalid job artwork manifest.");
      checked[job] = { sha256: row.sha256, bytes: row.bytes };
    }
    manifest = checked;
    return manifest;
  }
  return function read(args, session) {
    try {
      const characterID = Number(session?.characterID || session?.charid);
      if (!Number.isSafeInteger(characterID) || characterID <= 0) throw Error("Character required.");
      const rows = entries();
      if (!args?.length) return JSON.stringify({ success: true, artwork: rows });
      const job = clientText(args[0], lyra ? 20 : 16), expected = clientText(args[1], 64), offset = args[2];
      if (!names.includes(job) || expected !== rows[job].sha256 ||
          !Number.isInteger(offset) || offset < 0 || offset >= rows[job].bytes || offset % CHUNK_BYTES)
        throw Error("Invalid job artwork request.");
      if (!bodies.has(job)) {
        const filename = path.join(folder, job + ".png");
        if (fs.statSync(filename).size !== rows[job].bytes) throw Error("Job artwork changed.");
        const body = fs.readFileSync(filename);
        if (body.length !== rows[job].bytes || hash(body) !== expected ||
            !body.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex")) ||
            body.toString("ascii", 12, 16) !== "IHDR" ||
            (lyra && (body.readUInt32BE(16) !== 192 || body.readUInt32BE(20) !== 192)) ||
            !body.readUInt32BE(16) || body.readUInt32BE(16) > 2048 ||
            !body.readUInt32BE(20) || body.readUInt32BE(20) > 2048)
          throw Error("Invalid job artwork.");
        bodies.set(job, body);
      }
      const body = bodies.get(job);
      return JSON.stringify({ success: true, job, sha256: expected, offset, bytes: body.length,
        chunk: body.subarray(offset, offset + CHUNK_BYTES).toString("base64") });
    } catch {
      // Keep the existing native card image when custom artwork is unavailable.
      return JSON.stringify({ success: false });
    }
  };
}

function installJobArtwork(Service, modRoot) {
  require("./clientSource").installLanguages(Service,modRoot);
  Service.prototype.Handle_AutoMiningLyraListen = require("./lyraEvents").listen;
  Service.prototype.Handle_AutoMiningJobArtwork = createJobArtwork(modRoot);
  Service.prototype.Handle_AutoMiningOrbitArtwork = createJobArtwork(modRoot, true);
  Service.prototype.Handle_AutoMiningLyraArtwork = createJobArtwork(modRoot, "lyra");
}
module.exports = { createJobArtwork, installJobArtwork, CHUNK_BYTES, MAX_BYTES };
