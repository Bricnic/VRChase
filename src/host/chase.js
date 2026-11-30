import { advancePosition } from '../shared/movement.js';
import { createNavigation } from './navigation.js';
import { createRound } from './round.js';
import { createTreasure } from './treasure.js';

const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export function createChase(level, tuning, layout, players, resetPlayer) {
  const { tickHz } = tuning;
  const round = createRound({ durationTicks: Math.round(layout.durationSeconds * tickHz) });
  const treasure = createTreasure(layout.treasure, layout.exit);
  const navigation = createNavigation(level, { radius: layout.bruteRadius });
  const sight = createNavigation(level, { radius: 0 });
  const bruteTuning = { walkSpeed: layout.bruteSpeed, playerRadius: layout.bruteRadius };
  const contactTicks = Math.max(1, Math.ceil(layout.catchSeconds * tickHz));
  const respawning = new Map();
  const protectedUntil = new Map();
  const contact = new Map();
  const actions = new Map();
  let revision = 0;
  let brute = null;
  let memory = null;

  function start() {
    if (!round.start(players.size)) return false;
    treasure.reset();
    respawning.clear();
    protectedUntil.clear();
    contact.clear();
    actions.clear();
    brute = null;
    memory = null;
    for (const player of players.values()) resetPlayer(player);
    revision++;
    return true;
  }

  function release() {
    const point = layout.release;
    if (round.snapshot().phase !== 'live' || brute || !navigation.isWalkable(point)) return false;
    if ([...players.values()].some(player => distance(player.position, point) < 1.8)) return false;
    brute = { ...point, yaw: Math.PI, mode: 'searching' };
    revision++;
    return true;
  }

  function queueAction(id, action) {
    if (round.snapshot().phase !== 'live' || respawning.has(id) || !players.has(id)) return false;
    actions.set(id, action);
    return true;
  }

  function remove(id) {
    const player = players.get(id);
    if (player && treasure.drop(id, player.position)) revision++;
    respawning.delete(id);
    protectedUntil.delete(id);
    contact.delete(id);
    actions.delete(id);
  }

  function returnHunters(tick) {
    for (const [id, deadline] of respawning) {
      if (tick < deadline) continue;
      respawning.delete(id);
      const player = players.get(id);
      if (!player) continue;
      resetPlayer(player);
      protectedUntil.set(id, tick + Math.ceil(layout.graceSeconds * tickHz));
      revision++;
    }
  }

  function applyActions() {
    // Use stable player order for simultaneous attempts at the single piece of treasure.
    for (const [id, { position }] of players) {
      const action = actions.get(id);
      if (action === 'interact' && treasure.snapshot().mode === 'ground' && treasure.pickUp(id, position)) revision++;
      if (action === 'drop-treasure' && treasure.drop(id, position)) revision++;
    }
    actions.clear();
  }

  function navigableTarget(point) {
    if (navigation.isWalkable(point)) return point;
    // Hunters can stand in spaces the wider brute cannot occupy.
    let nearest = null;
    let nearestRange = Infinity;
    for (let angle = 0; angle < 8; angle++) {
      const offset = angle * Math.PI / 4;
      const candidate = {
        x: point.x + Math.cos(offset) * layout.bruteRadius,
        z: point.z + Math.sin(offset) * layout.bruteRadius,
      };
      const range = distance(brute, candidate);
      if (range < nearestRange && navigation.isWalkable(candidate) && sight.canSee(candidate, point)) {
        nearest = candidate;
        nearestRange = range;
      }
    }
    return nearest;
  }

  function moveBrute(tick) {
    let closest = null;
    let sightDistance = layout.sightRange;
    for (const [id, player] of players) {
      if (respawning.has(id)) continue;
      const range = distance(brute, player.position);
      if (range <= sightDistance && sight.canSee(brute, player.position)) {
        closest = player.position;
        sightDistance = range;
      }
    }
    if (closest) memory = { point: { ...closest }, expires: tick + Math.ceil(layout.memorySeconds * tickHz) };
    if (memory && tick > memory.expires) memory = null;
    const target = closest ?? memory?.point ?? layout.treasure;
    const goal = navigableTarget(target);
    const destination = goal && navigation.nextWaypoint(brute, goal);
    brute.mode = closest ? 'hunting' : 'searching';
    if (!destination) return;
    const range = distance(brute, destination);
    if (range < 1e-8) return;
    const yaw = Math.atan2(brute.x - destination.x, brute.z - destination.z);
    const seconds = Math.min(1 / tickHz, range / layout.bruteSpeed);
    Object.assign(brute, advancePosition(brute, { strafe: 0, forward: 1, yaw }, level, bruteTuning, seconds));
  }

  function catchHunters(tick) {
    for (const [id, { position }] of players) {
      if (respawning.has(id) || (protectedUntil.get(id) ?? 0) > tick ||
          distance(brute, position) > layout.catchRadius || !sight.canSee(brute, position)) {
        contact.delete(id);
        continue;
      }
      const duration = (contact.get(id) ?? 0) + 1;
      if (duration < contactTicks) {
        contact.set(id, duration);
        continue;
      }
      contact.delete(id);
      if (!round.recordCatch()) continue;
      treasure.drop(id, position);
      respawning.set(id, tick + Math.ceil(layout.respawnSeconds * tickHz));
      revision++;
    }
  }

  function step(tick) {
    // Finish pending respawns even if another hunter just ended the round.
    returnHunters(tick);
    if (round.snapshot().phase !== 'live') return;
    applyActions();
    if (brute) {
      moveBrute(tick);
      catchHunters(tick);
    }
    for (const [id, { position }] of players) {
      if (!respawning.has(id) && treasure.bank(id, position)) {
        round.recordBank();
        revision++;
        return;
      }
    }
    round.step();
    if (round.snapshot().phase === 'results') revision++;
  }

  function snapshot() {
    const treasureState = { ...treasure.snapshot() };
    const carrier = players.get(treasureState.carrierId);
    if (carrier) {
      treasureState.x = carrier.position.x;
      treasureState.z = carrier.position.z;
    }
    return {
      round: round.snapshot(),
      treasure: treasureState,
      brute: brute ? { ...brute } : null,
      exit: { ...layout.exit },
      treasureAnchor: { ...layout.treasure },
      respawning: [...respawning.keys()],
      tickHz,
      revision,
    };
  }

  return { start, release, queueAction, remove, step, snapshot, canMove: id => !respawning.has(id),
    isLive: () => round.snapshot().phase === 'live' };
}
