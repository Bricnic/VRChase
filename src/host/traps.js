// M2 Cold Mines trap inventory: at most one alarm and one snare per round.
// Distances use XZ only. Host owns phase, authority, and alarm AI response.
import { TRAP_TRIGGER_RADIUS } from '../shared/trap-rules.js';

const TRIGGER_RADIUS_SQ = TRAP_TRIGGER_RADIUS * TRAP_TRIGGER_RADIUS;
const CROWD_DISTANCE = 1.0;
const CROWD_DISTANCE_SQ = CROWD_DISTANCE * CROWD_DISTANCE;
const SNARE_FACTOR = 0.45;
const SNARE_SECONDS = 2.5;
const DEFAULT_TICK_HZ = 20;

function isTrapKind(kind) {
  return kind === 'alarm' || kind === 'snare';
}

function isPoint(value) {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof value.x === 'number' &&
    typeof value.z === 'number' &&
    Number.isFinite(value.x) &&
    Number.isFinite(value.z)
  );
}

function checkZones(zones) {
  if (!Array.isArray(zones)) {
    throw new TypeError('traps: zones must be an array');
  }
  zones.forEach((zone, index) => {
    const label = `zones[${index}]`;
    if (typeof zone !== 'object' || zone === null) {
      throw new TypeError(`traps: ${label} must be an object`);
    }
    for (const key of ['minX', 'maxX', 'minZ', 'maxZ']) {
      if (typeof zone[key] !== 'number' || !Number.isFinite(zone[key])) {
        throw new TypeError(`traps: ${label}.${key} must be a finite number`);
      }
    }
    if (zone.minX > zone.maxX || zone.minZ > zone.maxZ) {
      throw new RangeError(`traps: ${label} needs min <= max`);
    }
  });
  return zones.map((zone) => ({ minX: zone.minX, maxX: zone.maxX, minZ: zone.minZ, maxZ: zone.maxZ }));
}

function normalizeTickHz(tickHz) {
  if (tickHz === undefined) return DEFAULT_TICK_HZ;
  if (typeof tickHz !== 'number' || !Number.isFinite(tickHz)) {
    throw new TypeError('traps: tickHz must be a finite number');
  }
  if (tickHz <= 0) {
    throw new RangeError('traps: tickHz must be > 0');
  }
  return tickHz;
}

export function createTrapSystem(zones, { tickHz, isClear } = {}) {
  const ownedZones = checkZones(zones);
  const hz = normalizeTickHz(tickHz);
  if (isClear !== undefined && typeof isClear !== 'function') {
    throw new TypeError('traps: isClear must be a function');
  }
  const checkClear = isClear ?? (() => true);
  const snareTicks = Math.max(1, Math.ceil(SNARE_SECONDS * hz));
  // Map preserves placement order, so iteration is the stable trigger order.
  const traps = new Map();
  // Per-hunter snare countdown in ticks; independent entries per player id.
  const slowed = new Map();

  function reset() {
    traps.clear();
    slowed.clear();
  }

  function inZones(x, z) {
    return ownedZones.some((zone) => (
      x >= zone.minX && x <= zone.maxX && z >= zone.minZ && z <= zone.maxZ
    ));
  }

  function crowds(x, z) {
    for (const other of traps.values()) {
      const dx = x - other.x;
      const dz = z - other.z;
      if (dx * dx + dz * dz < CROWD_DISTANCE_SQ) return true;
    }
    return false;
  }

  function place(kind, point) {
    if (!isTrapKind(kind) || !isPoint(point)) return false;
    if (traps.has(kind)) return false;
    const x = point.x;
    const z = point.z;
    if (!inZones(x, z)) return false;
    if (crowds(x, z)) return false;
    let allowed = false;
    try {
      allowed = checkClear({ x, z });
    } catch {
      return false;
    }
    if (!allowed) return false;
    traps.set(kind, { kind, x, z, spent: false });
    return true;
  }

  function tickSlow() {
    for (const [id, remaining] of slowed) {
      if (remaining <= 1) slowed.delete(id);
      else slowed.set(id, remaining - 1);
    }
  }

  function findTrigger(trap, players) {
    for (const player of players) {
      if (typeof player !== 'object' || player === null || !player.active) continue;
      if (typeof player.id !== 'string' || player.id.length === 0) continue;
      if (!isPoint(player)) continue;
      const dx = player.x - trap.x;
      const dz = player.z - trap.z;
      if (dx * dx + dz * dz <= TRIGGER_RADIUS_SQ) return player.id;
    }
    return null;
  }

  function step(players) {
    tickSlow();
    const list = Array.isArray(players) ? players : [];
    const events = [];
    for (const trap of traps.values()) {
      if (trap.spent) continue;
      const playerId = findTrigger(trap, list);
      if (playerId === null) continue;
      trap.spent = true;
      if (trap.kind === 'snare') slowed.set(playerId, snareTicks);
      events.push({ kind: trap.kind, x: trap.x, z: trap.z, playerId });
    }
    return events;
  }

  function speedFactor(id) {
    if (typeof id !== 'string' || id.length === 0) return 1;
    return slowed.has(id) ? SNARE_FACTOR : 1;
  }

  function snapshot() {
    return [...traps.values()].map((trap) => ({ kind: trap.kind, x: trap.x, z: trap.z, spent: trap.spent }));
  }

  return { reset, place, step, speedFactor, snapshot };
}
