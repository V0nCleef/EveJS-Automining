"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { createCatalog } = require("../lib/catalog");

test("graded family picker keeps an exact base option with or without a native zero grade", () => {
  const rows=["Plagioclase","Plagioclase IV-Grade","Dark Ochre","Dark Ochre II-Grade",
    "Scordite","Scordite 0-Grade","Scordite III-Grade","Blue Ice","Blue Ice II-Grade",
    "Orphan II-Grade","Solo","Compressed Solo III-Grade"].map((name,i)=>({
    typeID:i+1,name,volume:0.1,kind:name.startsWith("Blue")?"ice":"ore"}));
  const catalog=createCatalog("fixture",()=>({TABLE:{},readStaticRows:()=>rows,
    isCompressedType:()=>false,classifyMiningMaterialType:t=>t}));
  const bases=catalog().filter(t=>t.name.endsWith(" 0-Grade"));
  assert.deepEqual(bases.map(t=>[t.name,t.typeID]),[["Blue Ice 0-Grade",8],["Dark Ochre 0-Grade",3],["Plagioclase 0-Grade",1],["Scordite 0-Grade",6]]);
  const {matchesOre}=require("../lib/commands");
  assert(matchesOre("Dark Ochre",["dark ochre 0-grade"]));
  assert(matchesOre("Scordite",["scordite 0-grade"]));
  assert(matchesOre("Scordite 0-Grade",["scordite 0-grade"]));
  assert(!matchesOre("Dense Scordite",["scordite 0-grade"]));
  assert(!matchesOre("Plagioclase III-Grade",["plagioclase 0-grade"]));
});

test("ore picker excludes all compressed products, including batch records missing native mappings", () => {
  const rows = [
    {typeID:1,name:"Veldspar",volume:0.1}, {typeID:2,name:"Dense Veldspar",volume:0.1},
    {typeID:3,name:"Compressed Veldspar"}, {typeID:4,name:"Batch Compressed Arkonor III-Grade"},
    {typeID:5,name:"Batch Compressed Bistot"}, {typeID:6,name:"Ancient Compressed Blue Ice"},
    {typeID:7,name:"batch COMPRESSED Scordite"}, {typeID:8,name:"Unlabelled inventory product"},
    {typeID:9,name:"Gas inventory product",groupID:4168}, {typeID:10,name:"Scordite",published:false},
    {typeID:11,name:"Blue Ice",kind:"ice",volume:1000}, {typeID:12,name:"Fullerite-C50",kind:"gas",volume:null},
  ];
  let reads=0;
  const dependencies = {
    "referenceData.js": {TABLE:{ITEM_TYPES:"itemTypes"},readStaticRows:()=>{reads++;return rows;}},
    "miningInventory.js": {classifyMiningMaterialType:type=>({kind:type.kind||"ore"})},
    "miningStaticData.js": {isCompressedType:id=>id===8},
  };
  const catalog=createCatalog("fixture",file=>dependencies[path.basename(file)]);
  assert.deepEqual(catalog().map(row=>row.name),["Blue Ice","Dense Veldspar","Fullerite-C50","Veldspar"]);
  assert.deepEqual(catalog().map(({typeID,volume})=>({typeID,volume})),[
    {typeID:11,volume:1000},{typeID:2,volume:0.1},{typeID:12,volume:null},{typeID:1,volume:0.1}]);
  assert.equal(catalog(),catalog());assert.equal(reads,1);
});
