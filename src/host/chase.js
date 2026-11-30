import { advancePosition } from '../shared/movement.js';
import { createNavigation } from './navigation.js';
import { createRound } from './round.js';
import { createTreasure } from './treasure.js';
import { createColdSystem } from './cold.js';
import { createTrapSystem } from './traps.js';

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
  const collapsed = new Set();
  const trapEvents = [];
  let revision = 0;
  let tick = 0;
  let setupUntil = null;
  let brute = null;
  let memory = null;
  let alert = null;
  const cold = layout.cold && createColdSystem(layout.cold, { tickHz });
  const traps = layout.trapZones && createTrapSystem(layout.trapZones, { tickHz, isClear: clearTrapPoint });

  function activePlayers() {
    return Array.from(players, ([id, { position }]) => ({ id, ...position, active: !respawning.has(id) }));
  }

  function isLive() {
    return setupUntil === null && round.snapshot().phase === 'live';
  }

  function clearTrapPoint(point) {
    if (!navigation.isWalkable(point)) return false;
    if (level.spawns.some(spawn => distance(point, spawn) < 1.6)) return false;
    if (distance(point, layout.exit) < layout.exit.radius || distance(point, layout.release) < 1.1) return false;
    if (layout.cold && distance(point, layout.cold.site) < 1.05) return false;
    return setupUntil !== null || activePlayers().every(player => distance(point, player) >= 1.1);
  }

  function start() {
    if (!round.start(players.size)) return false;
    treasure.reset();
    respawning.clear();
    protectedUntil.clear();
    contact.clear();
    actions.clear();
    collapsed.clear();
    trapEvents.length = 0;
    cold?.reset();
    traps?.reset();
    brute = null;
    memory = null;
    alert = null;
    for (const player of players.values()) resetPlayer(player);
    setupUntil = layout.trapZones ? tick + Math.ceil((layout.setupSeconds ?? 25) * tickHz) : null;
    revision++;
    return true;
  }

  function begin() {
    if (setupUntil === null) return false;
    setupUntil = null;
    revision++;
    return true;
  }

  function placeTrap(kind, point) {
    if (!traps || (setupUntil === null && !isLive()) || !traps.place(kind, point)) return false;
    revision++;
    return true;
  }

  function release() {
    const point = layout.release;
    if (!isLive() || brute || !navigation.isWalkable(point)) return false;
    if ([...players.values()].some(player => distance(player.position, point) < 1.8)) return false;
    brute = { ...point, yaw: Math.PI, mode: 'searching' };
    revision++;
    return true;
  }

  function queueAction(id, action) {
    if (!isLive() || respawning.has(id) || !players.has(id)) return false;
    actions.set(id, action);
    return true;
  }

  function remove(id) {
    const player = players.get(id);
    if (player && treasure.drop(id, player.position)) revision++;
    if (cold) revision++;
    cold?.remove(id);
    collapsed.delete(id);
    respawning.delete(id);
    protectedUntil.delete(id);
    contact.delete(id);
    actions.delete(id);
  }

  function returnHunters() {
    for (const [id, deadline] of respawning) {
      if (tick < deadline) continue;
      respawning.delete(id);
      const player = players.get(id);
      if (!player) continue;
      resetPlayer(player);
      if (collapsed.delete(id)) cold?.restore(id);
      protectedUntil.set(id, tick + Math.ceil(layout.graceSeconds * tickHz));
      revision++;
    }
  }

  function applyActions() {
    // Use stable player order for simultaneous attempts at the single piece of treasure.
    for (const [id, { position }] of players) {
      const action = actions.get(id);
      if (action === 'interact') {
        const pickedUp = treasure.snapshot().mode === 'ground' && treasure.pickUp(id, position);
        if (pickedUp || cold?.tryLight(id, activePlayers())) revision++;
      }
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

  function moveBrute() {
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
    const fire = cold?.snapshot().fire;
    const beacon = fire?.beacon ? fire : null;
    const target = closest ?? alert?.point ?? beacon ?? memory?.point ?? layout.treasure;
    const goal = navigableTarget(target);
    const destination = goal && navigation.nextWaypoint(brute, goal);
    brute.mode = closest ? 'hunting' : alert ? 'alarm' : beacon ? 'fire' : 'searching';
    if (!destination) return;
    const range = distance(brute, destination);
    if (range < 1e-8) return;
    const yaw = Math.atan2(brute.x - destination.x, brute.z - destination.z);
    const seconds = Math.min(1 / tickHz, range / layout.bruteSpeed);
    Object.assign(brute, advancePosition(brute, { strafe: 0, forward: 1, yaw }, level, bruteTuning, seconds));
  }

  function downHunter(id, position) {
    treasure.drop(id, position);
    respawning.set(id, tick + Math.ceil(layout.respawnSeconds * tickHz));
    revision++;
  }

  function catchHunters() {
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
      downHunter(id, position);
    }
  }

  function updateCold() {
    if (!cold) return;
    const fire = cold.snapshot().fire;
    for (const id of cold.step(activePlayers())) {
      const player = players.get(id);
      if (!player || respawning.has(id)) continue;
      collapsed.add(id);
      contact.delete(id);
      downHunter(id, player.position);
    }
    const changed = cold.snapshot().fire;
    if (changed.mode !== fire.mode || changed.beacon !== fire.beacon) revision++;
  }

  function updateTraps() {
    if (alert && tick >= alert.expires) {
      alert = null;
      revision++;
    }
    if (!traps) return;
    for (const event of traps.step(activePlayers())) {
      trapEvents.push({ ...event, tick });
      if (event.kind === 'alarm') {
        const hunter = players.get(event.playerId);
        alert = { point: { ...(hunter?.position ?? event) }, expires: tick + Math.ceil(8 * tickHz) };
      }
      revision++;
    }
  }

  function step(nextTick) {
    tick = nextTick;
    if (setupUntil !== null && tick >= setupUntil) begin();
    // Finish pending respawns even if another hunter just ended the round.
    returnHunters();
    if (!isLive()) return;
    applyActions();
    updateTraps();
    if (brute) {
      moveBrute();
      catchHunters();
    }
    updateCold();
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
      round: setupUntil !== null
        ? { ...round.snapshot(), phase: 'setup', ticksRemaining: Math.max(0, setupUntil - tick) }
        : round.snapshot(),
      treasure: treasureState,
      brute: brute ? { ...brute } : null,
      exit: { ...layout.exit },
      treasureAnchor: { ...layout.treasure },
      respawning: [...respawning.keys()],
      tickHz,
      revision,
      ...(cold ? { cold: { ...cold.snapshot(), collapsed: [...collapsed] } } : {}),
      ...(traps ? { traps: traps.snapshot(), trapZones: layout.trapZones, trapEvents: [...trapEvents] } : {}),
      ...(alert ? { alert: { x: alert.point.x, z: alert.point.z } } : {}),
    };
  }

  const speedFactor = id => isLive() ? (traps?.speedFactor(id) ?? 1) : 1;
  return {
    start, begin, release, placeTrap, queueAction, remove, step, snapshot, speedFactor,
    canMove: id => setupUntil === null && !respawning.has(id),
    joiningLocked: () => round.snapshot().phase === 'live',
  };
}
