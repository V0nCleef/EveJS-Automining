"use strict";

const distance = (a,b) => Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
const finite = p => p && [p.x,p.y,p.z].every(Number.isFinite);

// Process rocks in priority order. A successful augmenting path can move
// an earlier rock to another compatible laser, but never drops it.
function allocate(rows, compare, occupied = new Set()) {
  const edges = new Map(), assigned = new Map();
  for (const row of rows) for (const rock of row.targets) {
    if (occupied.has(rock.id)) continue;
    if (!edges.has(rock.id)) edges.set(rock.id,{rock,choices:[]});
    edges.get(rock.id).choices.push(row);
  }
  function place({rock,choices}, visited) {
    const take = row => { assigned.set(row,rock); return true; };
    for (const row of choices) if (!assigned.has(row) && row.current === rock.id) return take(row);
    for (const row of choices) if (!assigned.has(row) && !row.current) return take(row);
    for (const row of choices) if (!assigned.has(row)) return take(row);
    for (const row of choices) {
      if (visited.has(row)) continue;
      visited.add(row);
      if (place(edges.get(assigned.get(row).id),visited)) return take(row);
    }
    return false;
  }
  const selected = [];
  for (const edge of [...edges.values()].sort((a,b)=>compare(a.rock,b.rock))) {
    if (place(edge,new Set())) selected.push(edge.rock);
    if (assigned.size === rows.length) break;
  }
  // Match retained rocks first so a new IV displaces just the lowest
  // priority cycle, rather than shifting every laser along by one.
  if (rows.some(row=>row.current)) {
    assigned.clear();
    const retained=new Set(rows.map(row=>row.current));
    for (const rock of [...selected].sort((a,b)=>Number(retained.has(b.id))-Number(retained.has(a.id))))
      place(edges.get(rock.id),new Set());
  }
  return {assigned,selected};
}

// Nearest common firing region in three dimensions. Project onto the
// individual range balls, keeping a braking margin where geometry permits.
// A bounded iteration that misses an intersection never authorizes a move.
function overlap(start, balls) {
  for (const margin of [0.05,0]) {
    const point = {...start};
    for (let pass=0;pass<24;pass++) {
      for (const {center,radius,range} of balls) {
        const d=distance(point,center), r=radius-margin*range;
        if (d<=r) continue;
        for (const axis of ["x","y","z"]) point[axis]+=(center[axis]-point[axis])*(1-r/d);
      }
      if (balls.every(b=>distance(point,b.center)<=b.radius-Math.min(1,margin*b.range))) return point;
    }
  }
  return null;
}

function bestPosition(ship, rows, priority, present, previous) {
  const start=ship.position;
  if (!finite(start) || !rows.length) return null;
  const byID=new Map();
  for (const row of rows) {
    const range=row.snapshot.maxRangeMeters;
    if (!Number.isFinite(range) || range<=0) return null;
    for (const rock of row.targets) {
      const center=rock.entity?.position;
      if (!finite(center)) return null;
      const radius=range+Math.max(0,Number(ship.radius)||0)+Math.max(0,Number(rock.entity.radius)||0);
      if (!byID.has(rock.id)) byID.set(rock.id,{rock,balls:[]});
      byID.get(rock.id).balls.push({row,range,center,radius});
    }
  }
  if (!byID.size) return null;
  const sorted=[...byID.values()].sort((a,b)=>priority(a.rock,b.rock));
  const compareTier=priority.compareTier || (()=>0);
  const capacity=set=>set.filter(row=>row.targets.length).length;
  function score(a,b) {
    if (a.usable!==b.usable) return b.usable-a.usable;
    if (a.selected.length!==b.selected.length) return b.selected.length-a.selected.length;
    for (let i=0;i<a.selected.length;i++) {
      const cmp=compareTier(a.selected[i],b.selected[i]);
      if (cmp) return cmp;
    }
    return 0;
  }
  const ideal={...allocate(rows,priority),usable:capacity(rows)};
  let best={point:null,usable:capacity(present),selected:allocate(present,priority).selected,travel:0};
  if (score(ideal,best)===0) return best;
  function consider(point) {
    if (!finite(point)) return;
    const reachable=new Map(rows.map(row=>[row,[]]));
    for (const entry of sorted) for (const b of entry.balls)
      if (distance(point,b.center)<=b.radius) reachable.get(b.row).push(entry.rock);
    const set=rows.map(row=>({targets:reachable.get(row)}));
    const option={point,usable:capacity(set),selected:allocate(set,priority).selected,travel:distance(start,point)};
    const cmp=score(option,best);
    if (cmp<0 || (cmp===0 && option.travel+25<best.travel)) best=option;
  }
  if (previous) consider(previous);
  if (score(ideal,best)===0) return best;
  const balls=[...ideal.assigned].map(([row,rock])=>byID.get(rock.id).balls.find(b=>b.row===row));
  // Spare lasers with shorter reach must also get inside their range
  // when there are fewer rocks than modules.
  for (const row of rows) if (!ideal.assigned.has(row) && row.targets.length) {
    const first=row.targets.reduce((a,b)=>priority(a,b)<=0?a:b);
    balls.push(byID.get(first.id).balls.find(b=>b.row===row));
  }
  consider(overlap(start,balls));
  // Volume is a tie-breaker at the firing position. Compare a near
  // selection as well so a bigger rock alone cannot cause a long detour.
  const near=allocate(rows,(a,b)=>compareTier(a,b) || a.distance-b.distance || priority(a,b));
  if (near.assigned.size===ideal.usable) {
    const close=[...near.assigned].map(([row,rock])=>byID.get(rock.id).balls.find(b=>b.row===row));
    consider(overlap(start,close));
  }
  if (score(ideal,best)===0) return best;
  // Disconnected clusters or mixed fits. Try both priority and nearby
  // anchors and add each compatible rock only if the intersection survives.
  const nearby=[...sorted].sort((a,b)=>a.rock.distance-b.rock.distance);
  for (const seed of new Set([...sorted.slice(0,12),...nearby.slice(0,6)])) {
    const group=[], taken=new Set();
    let point=null;
    for (const entry of [seed,...sorted]) {
      if (entry===seed && group.length) continue;
      for (const b of entry.balls) {
        if (taken.has(b.row) || group.some(a=>distance(a.center,b.center)>a.radius+b.radius)) continue;
        const next=overlap(start,[...group,b]);
        if (!next) continue;
        group.push(b); taken.add(b.row); point=next;
        break;
      }
      if (group.length===rows.length) break;
    }
    consider(point);
    if (score(ideal,best)===0) break;
  }
  return best;
}

module.exports={allocate,bestPosition,distance,finite};
