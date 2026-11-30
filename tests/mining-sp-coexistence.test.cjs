"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const crypto=require("node:crypto");
const compat=require("../lib/miningCompatibility");
const nativeRoot=process.env.AUTOMINING_NATIVE_ROOT;
const digest=x=>crypto.createHash("sha256").update(x).digest("hex");
const overlay=fs.readFileSync(path.join(__dirname,"fixtures","miningSpLaserHook.txt"),"utf8");
const source=nativeRoot&&fs.readFileSync(path.join(nativeRoot,"server/src/services/mining/miningRuntime.js"),"utf8");
const eol=source?.includes("\r\n")?"\r\n":"\n";
function embed(src,extra=overlay){
  const newline=src.includes("\r\n")?"\r\n":"\n";
  const head='      eventDateMs: cycleBoundaryMs,\n    });\n'.replace(/\n/g,newline);
  const tail='    // Advance the "Mine N units of Ore" AIR daily goal by the units mined this\n'.replace(/\n/g,newline);
  const clean=src;
  const at=clean.indexOf(head+tail);
  assert.notEqual(at,-1,"baseline laser-ledger seam unavailable");
  const payload=extra.replace(/\r\n/g,"\n").replace(/\n/g,newline);
  return clean.slice(0,at)+head+payload+tail+clean.slice(at+head.length+tail.length);
}
// Fixture is intentionally the exact SP 1.0.0 laser hook, not a permissive marker.
test("approved overlay fixture has its reviewed SHA256",()=>{
 assert.equal(digest(overlay),"3d1353cb383876a1296f30852a37407712a049fe95b0ebbbf58043d9cf4ddb1f");
});
test("reviewed native release and exact Mining SP hook coexist without rewrites",{skip:!source},()=>{
  assert.equal(compat.supportsMiningSource(source),true);
  for(const newline of ["\n","\r\n"]){
    const baseline=source.replace(/\r\n/g,"\n").replace(/\n/g,newline);
    assert.equal(compat.supportsMiningSource(baseline),true);
    const combined=embed(baseline);
    assert.equal(compat.supportsMiningSource(Buffer.from(combined)),true);
    assert.equal(compat.prepareMiningSource(Buffer.from(combined)).toString("utf8"),combined);
    assert.equal(digest(Buffer.from(combined)),digest(Buffer.from(compat.prepareMiningSource(Buffer.from(combined)))));
    assert.equal(compat.supportsMiningSource(combined+"// foreign change"),false);
    assert.equal(compat.supportsMiningSource(combined.replace("unitVolume: mineableState.unitVolume", "unitVolume: 999")),false);
    assert.equal(compat.supportsMiningSource(embed(baseline,overlay.replace("quantity: transferredQuantity", "quantity: 999"))),false);
    assert.equal(compat.supportsMiningSource(embed(baseline+"// foreign change")),false);
  }
});
test("removing SP overlay returns to a supported baseline",{skip:!source},()=>{
 const combined=embed(source);
 assert.equal(compat.supportsMiningSource(combined),true);
 assert.equal(compat.supportsMiningSource(source),true);
 assert.equal(compat.prepareMiningSource(source).toString("utf8"),source);
});
