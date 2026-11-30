'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {createPVEMissions,supportedCombat}=require('../lib/pveMissions');
const root=process.env.AUTOMINING_NATIVE_ROOT;
const source=fs.readFileSync(path.join(root,'server/src/services/agent/agentMissionRuntime.js'),'utf8');
const variant=source.includes('const STORYLINE_COURIER_BY_LEVEL');
const section=source.slice(source.indexOf('const STORYLINE_TRADE_MISSION_IDS'),source.indexOf('function finalizeMissionCompletion('));
function storyline({invalidCargo=false,invalidImplants=false,existingReward=false}={}) {
  const trade={missionID:15553,missionKind:'trade',isStoryline:true,courierMission:{objectiveTypeID:123,objectiveQuantity:10}};
  const courier={missionID:2919,missionKind:'courier',isGenericStoryline:true,courierMission:{objectiveTypeID:16044,objectiveQuantity:invalidCargo?6:5},missionRewards:existingReward?{reward:{rewardTypeID:555,rewardQuantity:2}}:{}};
  const c={getMissionByID:id=>id===15553?trade:id===2919?courier:null,
    normalizeMissionRewardItem:r=>r?.rewardTypeID&&r?.rewardQuantity?r:null,
    resolveItemByTypeID:()=>({published:!invalidImplants,groupID:745}),
    randomSource:{createRng:seed=>{assert.match(seed,/^storyline-implant-v1:42:9:1:/);return ()=>0.4;}},
    storylineAgentSelector:{findNearestStorylineAgent:()=>({agentID:7})},getAgentRecord:()=>({agentID:7,stationID:50}),
    markStorylineMilestoneIssued:()=>({recorded:true}),buildStorylineMissionTypeLabel:()=> 'Storyline',
    buildMissionRecord:(_s,_c,agent,_unused,_zero,mission)=>({...agent,...mission,missionSequence:15,runtimeStatus:'offered'})};
  vm.runInNewContext(section+'\nthis.issue=issueStorylineOffer;',c);
  function issue(milestoneNumber=1,reachedMilestone=true){const state={nextMissionSequence:15};const ch={characterID:42,missionsByAgentID:{},storylineProgress:{pendingOffersByAgentID:{}}};const id=c.issue(state,ch,{reachedMilestone,missionLevel:1,milestoneNumber,factionID:9,counter:{lastSolarSystemID:20}});return id===null?null:ch.missionsByAgentID[id];}
  return {issue,courier};
}
test('native mission source compiles and retains AutoMining-facing exports',()=>{
  new vm.Script(source,{filename:'agentMissionRuntime.js'});
  const exports=source.slice(source.indexOf('module.exports = {'));
  for(const name of ['completeMission','getMissionTurnIn','getFleetSharePrompt','evaluateMissionProgress','getMissionRecord','AGENT_DIALOGUE_BUTTON_COMPLETE'])assert.match(exports,new RegExp('\\b'+name+'\\b'));
});
test('reviewed native storyline offer selection preserves ordinary trade fallback and existing reward',()=>{
  const f=storyline(),odd=f.issue();assert.equal(f.issue(1,false),null);
  assert.equal(f.issue(2).missionKind,'trade');
  if(variant){assert.equal(odd.missionKind,'courier');assert.equal(odd.missionRewards.reward.rewardTypeID,13285);assert.equal(odd.missionRewards.reward.rewardQuantity,1);assert.equal(f.courier.missionRewards.reward,undefined);assert.equal(storyline({existingReward:true}).issue().missionRewards.reward.rewardTypeID,555);assert.equal(storyline({invalidCargo:true}).issue().missionKind,'trade');assert.equal(storyline({invalidImplants:true}).issue().missionKind,'trade');}else assert.equal(odd.missionKind,'trade');
});
function adapter(){
  const ordinary={agentID:5,missionSequence:12,dungeonInstanceID:700,dungeonID:42,missionSystemID:20,objectiveMode:'dungeon',missionKind:'kill',runtimeStatus:'accepted'};
  const records={5:ordinary,7:{...storyline().issue(),runtimeStatus:'accepted'}};let settlements=0;
  const session={characterID:42,stationID:50};const settings={pveMissionMaxJumps:2};
  const mod=createPVEMissions({native:{agents:{getAgentByID:id=>({agentID:id,stationID:50,solarSystemID:20})},authority:{isOrdinarySecurityAgent:()=>true},listRecords:()=>records,records:{getMissionRecord:(_p,a)=>records[a],evaluateMissionProgress:(_p,r)=>r,AGENT_DIALOGUE_BUTTON_COMPLETE:22,getMissionTurnIn:()=>({kind:'complete',agentID:5,missionSequence:12}),getFleetSharePrompt:()=>null,completeMission:async()=>{settlements++;return {success:true};}}}});
  return {ordinary,records,session,settings,mod,settlements:()=>settlements};
}
test('accepted native storyline offers do not compete with ordinary combat selection or chaining',()=>{
  const f=adapter(),selected=f.mod.select(f.session,f.settings);assert.equal(selected.agentID,5);
  for(const kind of ['courier','trade','kill'])assert.equal(supportedCombat({...f.ordinary,missionKind:kind,importantMission:true}),false);
  delete f.records[5];assert.equal(f.mod.nextAccepted(f.session,f.settings,selected),null);assert.equal(f.mod.list(f.session).missions.length,0);
});
test('storyline replacement cannot be turned in using the old combat selection',async()=>{
  const f=adapter(),selected=f.mod.select(f.session,f.settings);
  f.records[5]={...f.ordinary,importantMission:true,objectiveCompleted:true};
  await assert.rejects(f.mod.turnIn(f.session,selected),/accepted mission changed/);assert.equal(f.settlements(),0);
  f.records[5]={...f.ordinary,objectiveCompleted:true};assert.equal(await f.mod.turnIn(f.session,selected),true);assert.equal(f.settlements(),1);
});
