"use strict";
const { test }=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const root=path.join(__dirname,"..");
const manifest=JSON.parse(fs.readFileSync(path.join(root,"evejs-launcher.mod.json"),"utf8"));
const source=fs.readFileSync(path.join(root,"helper.js"),"utf8");
test("unofficial manual compatibility package cannot enroll automatic client preparation",()=>{
  assert.equal(manifest.id,"automining");
  assert.equal(manifest.version,"1.2.32-miningsp.28");
  assert.equal(Object.hasOwn(manifest,"updates"),false);
  for(const capability of ["install","verify","prepare_profile","prepare_disable","prepare_remove","recover"]) {
    assert.ok(manifest.launcherApi.capabilities.includes(capability));
  }
  assert.ok(!/result\.clientPreparation\s*=/.test(source),"must not return clientPreparation without a declared stable update source");
  assert.ok(/result\.clientScriptDelivery\s*=/.test(source),"must retain ordinary client script delivery");
});

