"use strict";

const ORDERS = Object.freeze(["nearest", "furthest", "largest", "smallest"]);
function remainingVolume(rock) {
  const volume = Number(rock.state?.remainingQuantity) * Number(rock.state?.unitVolume);
  return Number.isFinite(volume) && volume >= 0 ? volume : 0;
}
function compareTargets(order) {
  return (a, b) => {
    const priority = order === "largest" ? remainingVolume(b) - remainingVolume(a)
      : order === "smallest" ? remainingVolume(a) - remainingVolume(b)
      : order === "furthest" ? b.distance - a.distance : a.distance - b.distance;
    return priority || a.distance - b.distance || a.id - b.id;
  };
}

// Maximise separate rocks across mixed ranges/crystals. Only displace an earlier
// choice when needed to give an otherwise-sharing module its own eligible rock.
function planDistinct(rows, occupied) {
  // Focus deliberately allows several lasers to use the same lock.
  if (rows.some(row => row.focusLaser)) {
    return new Map(rows.map(row => [row.item.itemID, row.targets.find(r => r.id === row.focusLaser) || row.targets[0]]));
  }
  if (rows.length && rows.every(row => row.plannedRock && !occupied.has(row.plannedRock.id)))
    return new Map(rows.map(row => [row.item.itemID,row.plannedRock]));
  const owners = new Map();
  const chosen = new Map();
  function assign(row, visited) {
    // Iterate in-place; a fresh filtered array at every recursion allocates
    // O(modules * candidate-rocks) on a mining replan.
    for (const rock of row.targets) {
      if (occupied.has(rock.id)) continue;
      if (!owners.has(rock.id)) {
        owners.set(rock.id, row);
        chosen.set(row.item.itemID, rock);
        return true;
      }
    }
    for (const rock of row.targets) {
      if (occupied.has(rock.id) || visited.has(rock.id)) continue;
      visited.add(rock.id);
      const previous = owners.get(rock.id);
      if (assign(previous, visited)) {
        owners.set(rock.id, row);
        chosen.set(row.item.itemID, rock);
        return true;
      }
    }
    return false;
  }
  for (const row of rows) assign(row, new Set());
  return chosen;
}
function* orderedCandidates(targets, preferred, occupied) {
  if (preferred) yield preferred;
  for (const target of targets) if (target !== preferred && !occupied.has(target.id)) yield target;
  for (const target of targets) if (target !== preferred && occupied.has(target.id)) yield target;
}

module.exports = { planDistinct, orderedCandidates, ORDERS, remainingVolume, compareTargets };
