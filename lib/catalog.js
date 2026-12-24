"use strict";
const path = require("node:path");
function createCatalog(root, load = require) {
  let cached;
  return () => {
    if (cached) return cached;
    const dir = path.join(root, "server/src/services");
    const { TABLE, readStaticRows } = load(path.join(dir, "_shared/referenceData.js"));
    const { classifyMiningMaterialType } = load(path.join(dir, "mining/miningInventory.js"));
    const { isCompressedType } = load(path.join(dir, "mining/miningStaticData.js"));
    const names = new Map();
    for (const type of readStaticRows(TABLE.ITEM_TYPES)) {
      if (type.published === false || isCompressedType(type.typeID)) continue;
      const material = classifyMiningMaterialType(type);
      const name = String(type.name || "").trim();
      // Legacy Batch Compressed and some newer SDE products have no reverse
      // compression mapping. Match the word anywhere, not just the prefix.
      if (material && name && !/\bcompressed\b/i.test(name) && Number(type.groupID) !== 4168)
        names.set(name.toLowerCase(), { name, kind: material.kind, typeID: Number(type.typeID),
          volume: type.volume != null && Number.isFinite(Number(type.volume)) && Number(type.volume) >= 0 ? Number(type.volume) : null });
    }
    // The picker uses the family key for the group and "0-Grade" for
    // base only. Some families ship only a plain base and numbered grades.
    // Supply the missing selector with the real base's icon and volume.
    for (const [key, row] of names) {
      const family = key.match(/^(.+) (?:i|ii|iii|iv)-grade$/)?.[1];
      if (!family || !["ore", "ice"].includes(row.kind) || names.has(family + " 0-grade")) continue;
      const base = names.get(family);
      if (base?.kind === row.kind) names.set(family + " 0-grade", { ...base, name: base.name + " 0-Grade" });
    }
    cached = [...names.values()].sort((a,b) => a.name.localeCompare(b.name));
    return cached;
  };
}
module.exports = { createCatalog };
