"use strict";
const { compareTargets } = require("./targets");
const { allocate, bestPosition, distance, finite } = require("./laserPlan");

function ownsApproach(ship, s) {
  const point=s.approachTarget?.point;
  if (point) return ship.mode==="GOTO" && finite(ship.targetPoint) && distance(ship.targetPoint,point)<1;
  return s.approachTarget && ship.mode === "FOLLOW" &&
    ship.targetEntityID === s.approachTarget.id &&
    Math.abs(Number(ship.followRange) - s.approachTarget.range) < 1;
}
function stopApproach(scene, session, ship, s) {
  if (ownsApproach(ship, s)) scene.stop(session);
  s.approachTarget = null;
}

function reviewLasers({state:s, settings, ship, rows, priority}) {
  const effects=ship.activeModuleEffects, manual=new Set();
  for (const [id,effect] of effects || []) if (s.owned.get(id)!==effect) manual.add(effect.targetID);
  const automatic=[], retained=new Set();
  for (const row of rows) {
    const id=row.item.itemID, effect=effects?.get(id);
    if (effect && s.owned.get(id)!==effect) continue;
    if (!settings.lock) row.targets=row.targets.filter(r=>ship.lockedTargets?.has(r.id));
    const previous=effect?.targetID || s.assignments.get(id);
    if (previous && row.targets.some(r=>r.id===previous)) {
      row.current=previous;
      retained.add(previous);
    } else if (previous) s.assignments.delete(id);
    automatic.push(row);
  }
  if (!automatic.length) return;
  const tier=priority.compareTier || (()=>0);
  // Preserve a running cycle over a change in volume or distance alone.
  const focus=s.laserMode==="focus";
  const compare=(a,b)=>tier(a,b) || ((!focus || retained.size===1) &&
    Number(retained.has(b.id))-Number(retained.has(a.id))) || priority(a,b);
  const {assigned}=focus ? {assigned:new Map()} : allocate(automatic,compare,manual);
  const first=rocks=>rocks.reduce((a,b)=>!a || compare(b,a)<0 ? b : a,null);
  const primary=focus && first(automatic.flatMap(row=>row.targets));
  const mixed=automatic.some(row=>row.targets.length!==automatic[0].targets.length ||
    row.targets.some((r,i)=>r.id!==automatic[0].targets[i].id));
  const plans=new Map();
  for (const row of automatic) {
    const id=row.item.itemID;
    const desired=focus ? row.targets.find(r=>r.id===primary?.id) || first(row.targets)
      : assigned.get(row) || first(row.targets);
    if (!desired) continue;
    if (focus) row.focusLaser=desired.id;
    else if (mixed) row.plannedRock=assigned.get(row);
    const previous=s.laserPlans?.get(id);
    if (!effects?.has(id)) {
      // On the first tick after a stop, let the controller release the
      // retired lock instead of immediately filling it with a fallback.
      if (previous?.retiring && s.locks.has(previous.retiring) && previous.retiring!==desired.id &&
          !ship.lockedTargets?.has(desired.id)) row.targets=[desired];
      plans.set(id,{wanted:desired.id});
      continue;
    }
    if (!row.current || row.current===desired.id) continue;
    // In a saturated targeting rack, a failed new lock falls back to an
    // existing lock. Do not repeatedly interrupt that usable fallback.
    const locks=ship.lockedTargets, pending=ship.pendingTargetLocks;
    if (previous?.wanted===desired.id && (previous.count===undefined ||
        (previous.count===locks?.size && previous.fallback===row.current)) &&
        !locks?.has(desired.id) && !pending?.has(desired.id)) {
      plans.set(id,{wanted:desired.id,fallback:row.current,count:locks?.size});
      continue;
    }
    // Synchronous stops can make this row idle again in the very same tick.
    row.targets=[desired];
    plans.set(id,{retiring:row.current});
    s.assignments.delete(id);
  }
  s.laserPlans=plans;
}

function updateApproach(options) {
  const waiting=planApproach(options);
  if (!waiting) reviewLasers(options);
  return waiting;
}

function positionLasers({api, scene, session, ship, state:s, settings, modules, rocks, rows, now, priority}) {
  if (s.laserMode==="focus" || modules.length<2 || typeof scene.gotoPoint!=="function" || !finite(ship.position)) return null;
  if (!s.approachTarget && ship.mode && ship.mode!=="STOP") return false;
  const eligible=rock=>settings.lock || ship.lockedTargets?.has(rock.id);
  const candidates=modules.map(m=>({...m,targets:rocks.filter(r=>eligible(r) && api.compatible(scene,ship,m,r,now,true))}));
  const current=rows.map(m=>({targets:m.targets.filter(eligible)}));
  const previous=s.approachTarget?.point;
  const plan=bestPosition(ship,candidates,priority,current,previous);
  if (!plan) return null;
  s.focusTarget=null;
  if (!plan.point) {
    stopApproach(scene,session,ship,s);
    return false;
  }
  if (!previous || distance(previous,plan.point)>1) {
    if (!scene.gotoPoint(session,plan.point)) {
      s.approachStatus="Waiting: ship cannot approach right now.";
      return false;
    }
    s.approachTarget={point:plan.point,id:plan.selected[0].id};
  }
  s.approachStatus="Approaching "+plan.selected[0].name+".";
  // Keep using currently reachable rocks while travelling.
  return false;
}

function planApproach(options) {
  const { api, scene, session, ship, state: s, settings = s, modules, rocks, now, save, priority, manualSteering } = options;
  if (s.approachTarget?.point && ship.mode==="STOP" && finite(ship.position) &&
      distance(ship.position,s.approachTarget.point)<100) s.approachTarget=null;
  if (s.approachTarget && !ownsApproach(ship, s)) {
    // A player's new movement command takes priority over the automation.
    s.approachTarget = null;
    if (manualSteering) manualSteering();
    else s.approach = false;
    s.focusTarget = null;
    s.replan = true;
    if (!manualSteering) save(session, s);
    s.approachStatus = "Auto-approach OFF after manual steering.";
    return true;
  }
  s.approachStatus = "";
  if (!settings.approach) {
    stopApproach(scene, session, ship, s);
    s.focusTarget = null;
    return false;
  }
  const positioned=positionLasers(options);
  if (positioned!==null) return positioned;
  if (s.approachTarget?.point) stopApproach(scene,session,ship,s);
  if (!s.approachTarget && (ship.mode==="ORBIT" || ship.mode==="FOLLOW" ||
      (ship.mode==="GOTO" && finite(ship.targetPoint)))) return false;
  const eligible = rocks.filter(r=>settings.lock || ship.lockedTargets?.has(r.id)).map(rock => ({
    rock,
    modules: modules.filter(m => api.compatible(scene, ship, m, rock, now, true)),
  })).filter(x => x.modules.length);
  eligible.sort((a, b) => (priority || compareTargets(settings.order))(a.rock, b.rock));
  // Keep the primary asteroid until depleted/ineligible, rather than changing
  // course as distance or volume changes. Discovery includes the local belt.
  const retained=eligible.find(x=>x.rock.id===s.focusTarget);
  const next=retained && !priority?.compareTier?.(eligible[0].rock,retained.rock) ? retained : eligible[0];
  s.focusTarget = next?.rock.id || null;
  if (!next) { stopApproach(scene, session, ship, s); return false; }
  if (next.modules.every(m => api.compatible(scene, ship, m, next.rock, now))) {
    stopApproach(scene, session, ship, s);
    return false;
  }
  // Repeating lasers may never finish on their own. Keep the current
  // cycles while closing on a superior grade, then switch once in range.
  // Close enough for every compatible fitted miner, with a small range margin.
  const range = Math.max(0, Math.min(...next.modules.map(m => m.snapshot.maxRangeMeters)) * 0.9);
  if (!s.approachTarget || s.approachTarget.id !== next.rock.id || Math.abs(s.approachTarget.range - range) >= 1) {
    if (scene.followBall(session, next.rock.id, range)) s.approachTarget = { id: next.rock.id, range };
    else { s.approachStatus = "Waiting: ship cannot approach right now."; return true; }
  }
  s.approachStatus = `Approaching ${next.rock.name}.`;
  return true;
}

function updateSurvey({ api, scene, session, ship, state: s, settings = s, now }) {
  if (s.lastLaserMode!==s.laserMode) {
    if (s.lastLaserMode) { s.replan=true; s.nextSearch=0; s.focusTarget=null; }
    s.laserPlans=null;
    s.lastLaserMode=s.laserMode;
  }
  // Passive filter review is independent of the optional scanner. A still
  // valid repeating assignment can hide a higher grade that entered range.
  // Share one review per pilot, leave empty-field backoff and travel alone.
  if (settings.ores.length && now >= (s.nextOreReview || 0) && !s.approachTarget) {
    if (s.assignments.size && !s.replan) s.replan = true;
    s.nextOreReview = now + 5000;
  }
  if (!settings.survey) return;
  const grid = api.surveyGrid(scene, ship);
  if (grid !== s.surveyGrid) {
    s.surveyGrid = grid;
    s.surveyResourceID = null;
    s.nextSurveyCheck = 0;
    s.nextSurvey = 0;
  }
  if (now >= (s.nextSurveyCheck || 0) || (s.surveyResourceID && now >= s.nextSurvey)) {
    s.surveyResourceID = grid ? api.surveyResource(scene, ship, s.surveyResourceID) : null;
    s.nextSurveyCheck = now + 5000;
  }
  if (!s.surveyResourceID) {
    s.surveyStatus = "Survey waiting: no ore, ice or gas in this local grid.";
    s.nextSurvey = 0;
    return;
  }
  // Arrival starts a fresh schedule, while preserving the native scan-rate
  // limit if sites change quickly or the user repeatedly toggles the feature.
  if (now < Math.max(s.nextSurvey, (s.lastSurveyRequestAt ?? -6000) + 6000)) return;
  if (!s.surveyClientReady) {
    s.surveyStatus = "Survey needs the AutoMining client companion. Relaunch the client through the Launcher after installing it.";
    s.nextSurvey = now + 5000;
    return;
  }
  session.sendNotification("OnAutoMiningSurvey", "clientID", []);
  s.lastSurveyRequestAt = now;
  s.nextSurvey = now + settings.surveySeconds * 1000;
  s.surveyStatus = "Survey requested; waiting for the client.";
}
module.exports = { stopApproach, updateApproach, updateSurvey };
