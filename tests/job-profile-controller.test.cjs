"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),os=require("node:os"),path=require("node:path");
const {createController}=require("../lib/controller"),{createPreferences}=require("../lib/preferences");
test("Boosting unload opts in separately, validates and persists without clobbering Mining or Hauling",t=>{
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),"am-boost-draft-"));t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
  const filename=path.join(directory,"players.json"),id=42,session={characterID:id,shipid:100,stationid:600,sendNotification(){}};
  const prefs=createPreferences(filename);
  prefs.save(id,{...prefs.get(id),job:"mining",stationID:600,storageKey:"personal",oreMode:"unload",haulThreshold:78,
    jobProfiles:{hauling:{transportStationID:777,transportStorageKey:"personal"}}});
  const factory=()=>createController(()=>({modules:()=>[]}),()=>({getSceneForSession:()=>null}),e=>{throw Error(e);},createPreferences(filename),null,
    {station:id=>({stationID:id}),storage:(_,id,key)=>({key})});
  const c=factory(),before=c.snapshot(session),preview=c.jobProfile(session,"boosting");
  assert.equal(preview.settings.boostUnload,false);
  const save=p=>c.applySettings(session,JSON.stringify({settings:{...preview.settings,boostUnload:true,haulThreshold:92,...p},
    revision:before.revision,profileJob:"boosting"}));
  assert.throws(()=>save({stationID:0}),/station/);
  save({stationID:600,storageKey:"personal"});
  const cold=factory(),active=cold.snapshot(session).settings;
  assert.equal(active.boostUnload,true);assert.equal(active.haulThreshold,92);
  const mining=cold.jobProfile(session,"mining").settings;
  assert.equal(mining.oreMode,"unload");assert.equal(mining.haulThreshold,78);
  assert.equal(mining.stationID,600);
  assert.equal(cold.jobProfile(session,"hauling").settings.transportStationID,777);
});
test("first explicit Hauling draft retains a destination equal to the old hidden value across cold restart",t=>{
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),"am-hauling-draft-"));t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
  const filename=path.join(directory,"players.json"),id=42,session={characterID:id,shipid:100,stationid:600,sendNotification(){}};
  const prefs=createPreferences(filename);prefs.save(id,{...prefs.get(id),job:"mining",transportStationID:600});
  const factory=preferences=>createController(()=>({modules:()=>[]}),()=>({getSceneForSession:()=>null}),e=>{throw Error(e);},preferences);
  const c=factory(prefs),before=c.snapshot(session),preview=c.jobProfile(session,"hauling");
  assert.equal(preview.settings.transportStationID,0);
  const settings={...preview.settings,transportStationID:600};
  c.applySettings(session,JSON.stringify({settings,revision:before.revision,profileJob:"hauling"}));
  assert.equal(c.snapshot(session).settings.transportStationID,600);
  const restarted=factory(createPreferences(filename)).snapshot(session);
  assert.equal(restarted.settings.job,"hauling");assert.equal(restarted.settings.transportStationID,600);
  assert.equal(restarted.enabled,false);
});

test("explicit job drafts reject a mismatched job marker and stale revision without changing saved settings",t=>{
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),"am-draft-guards-"));t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
  const filename=path.join(directory,"players.json"),prefs=createPreferences(filename),session={characterID:42,shipid:100,sendNotification(){}};
  prefs.save(42,{...prefs.get(42),job:"mining"});
  const c=createController(()=>({modules:()=>[]}),()=>({getSceneForSession:()=>null}),e=>{throw Error(e);},prefs);
  const preview=c.jobProfile(session,"hauling"),before=fs.readFileSync(filename,"utf8");
  for(const marker of ["mining","unknown",true,null])
    assert.throws(()=>c.applySettings(session,JSON.stringify({settings:preview.settings,revision:preview.revision,profileJob:marker})),/Invalid AutoMining job draft/);
  assert.throws(()=>c.applySettings(session,JSON.stringify({settings:preview.settings,revision:"stale",profileJob:"hauling"})),/Settings changed elsewhere/);
  assert.equal(fs.readFileSync(filename,"utf8"),before);assert.equal(c.snapshot(session).settings.job,"mining");
});
test("readonly job preview and saved PVE roundtrip isolate all drone settings without altering shared safety",t=>{
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),"am-job-profiles-"));t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
  const filename=path.join(directory,"players.json"),prefs=createPreferences(filename),id=42;
  const mining={enabled:true,job:"mining",ores:["veldspar"],order:"nearest",approach:false,lock:true,survey:false,surveySeconds:60,compress:false,haulThreshold:95,haulEnabled:false,
    launchDrones:true,droneGroupKey:'["named","miners"]',mineDrones:true,mineDroneOrder:"largest",mineDroneMode:"focus",
    ratDefenseEnabled:true,ratMiningGroupKey:'["named","miners"]',ratFighterGroupKey:'["named","fighters"]',recallDrones:false,
    stationID:600,storageKey:"personal",defenseEnabled:true,defenseShieldEnabled:true,defenseShieldThreshold:80,defenseArmorEnabled:false,defenseArmorThreshold:80,
    fleetEnabled:true,fleetMode:"manual",fleetGroupID:"saved"};prefs.save(id,mining);
  const session={characterID:id,shipid:100,stationid:600,sendNotification(){}},calls=[];
  const factory=preferences=>createController(()=>({modules:()=>[]}),()=>({getSceneForSession:()=>null}),e=>{throw Error(e);},preferences,null,
    {station:stationID=>({stationID,systemID:300}),storage:()=>({key:"personal"})},null,null,
    {pveAmmo:{tick(){calls.push("mutation");},view(s,settings,ship){calls.push(["view",settings.job,ship.itemID]);return {items:[{typeID:123,target:0}],ready:false};}}});
  const c=factory(prefs),before=fs.readFileSync(filename,"utf8"),initial=c.snapshot(session),preview=c.jobProfile(session,"pve");
  assert.equal(preview.settings.launchDrones,false);assert.equal(preview.settings.droneGroupKey,"");assert.equal(preview.settings.ratDefenseEnabled,false);
  assert.equal(preview.settings.pveDronesEnabled,false);assert.equal(preview.settings.pveDroneGroupKey,"");assert.equal(preview.settings.recallDrones,true);
  assert(preview.fields.includes("recallDrones"));assert.deepEqual(preview.pveAmmo.items,[{typeID:123,target:0}]);assert.equal(calls.includes("mutation"),false);
  assert.equal(fs.readFileSync(filename,"utf8"),before);assert.equal(c.snapshot(session).settings.job,"mining");assert.equal(c.snapshot(session).enabled,true);
  assert.equal(preview.settings.stationID,600);assert.equal(preview.settings.defenseEnabled,true);assert.equal(preview.settings.fleetGroupID,"saved");
  c.applySettings(session,JSON.stringify({revision:initial.revision,settings:preview.settings}));
  const pveSnapshot=c.snapshot(session);assert.equal(pveSnapshot.settings.job,"pve");assert.equal(pveSnapshot.settings.launchDrones,false);
  const reread=factory(createPreferences(filename)),miningPreview=reread.jobProfile(session,"mining");
  assert.equal(miningPreview.settings.launchDrones,true);assert.equal(miningPreview.settings.droneGroupKey,mining.droneGroupKey);assert.equal(miningPreview.settings.mineDrones,true);
  assert.equal(miningPreview.settings.ratMiningGroupKey,mining.ratMiningGroupKey);assert.equal(miningPreview.settings.ratFighterGroupKey,mining.ratFighterGroupKey);assert.equal(miningPreview.settings.recallDrones,false);
  reread.applySettings(session,JSON.stringify({revision:miningPreview.revision,settings:miningPreview.settings}));
  const restored=reread.snapshot(session);assert.equal(restored.settings.job,"mining");assert.equal(restored.settings.mineDroneOrder,"largest");assert.equal(restored.settings.mineDroneMode,"focus");
  assert.equal(restored.settings.stationID,600);assert.equal(restored.settings.defenseEnabled,true);assert.equal(restored.settings.fleetGroupID,"saved");assert.equal(restored.enabled,false);
});

test("readonly archived PVE preview resolves its own belt metadata without changing the running Mining record",t=>{
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),"am-job-belt-"));t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
  const filename=path.join(directory,"players.json"),prefs=createPreferences(filename),id=42,session={characterID:id,shipid:100,stationid:600,sendNotification(){}};
  prefs.save(id,{...prefs.get(id),enabled:true,job:"mining",pveBeltID:701,jobProfiles:{pve:{pveBeltID:700}}});
  const target={beltID:700,systemID:300,name:"Archived PVE belt"},reads=[];
  const pve={view:()=>({belt:{beltID:701,name:"Current hidden belt"},job:null,status:"PVE stopped."}),
    belt:id=>{reads.push(id);if(id===700)return target;throw Error("missing");},tick:()=>{throw Error("Preview must not tick");}};
  const c=createController(()=>({modules:()=>[]}),()=>({getSceneForSession:()=>null}),e=>{throw Error(e);},prefs,null,null,null,null,{pve});
  const before=fs.readFileSync(filename,"utf8"),preview=c.jobProfile(session,"pve");
  assert.equal(preview.settings.pveBeltID,700);assert.deepEqual(preview.pve.belt,target);assert.deepEqual(reads,[700]);
  assert.equal(preview.pve.status,"PVE stopped.");assert.equal(c.snapshot(session).enabled,true);assert.equal(c.snapshot(session).settings.job,"mining");
  assert.equal(c.snapshot(session).pve.belt.beltID,701);assert.equal(fs.readFileSync(filename,"utf8"),before);
});
