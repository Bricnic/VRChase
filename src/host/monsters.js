import { advancePosition } from '../shared/movement.js';
import { createNavigation } from './navigation.js';

export const MONSTER_LIMIT = 6;
const SKELETON_SPACING = 0.8;
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export function createMonsters(level, layout, tickHz) {
  const sight = createNavigation(level, { radius: 0 });
  const settings = new Map([
    ['brute', { speed: layout.bruteSpeed, radius: layout.bruteRadius, range: layout.sightRange, reach: layout.catchRadius, swing: 0.42 }],
    ['dog', { speed: 3.05, radius: 0.32, range: 13, reach: 0.9 }],
    ['skeleton', { speed: 1.65, radius: 0.32, range: 11, reach: 1.05, swing: 0.78 }],
  ]);
  const paths = new Map();
  const actors = [];
  const swings = new Map();
  const seconds = value => Math.ceil(value * tickHz);
  let nextId = 1;
  let bark = null;

  function path(kind) {
    if (!paths.has(kind)) paths.set(kind, createNavigation(level, { radius: settings.get(kind).radius }));
    return paths.get(kind);
  }

  function place(kind, point) {
    if (!settings.has(kind) || actors.length >= MONSTER_LIMIT || !path(kind).isWalkable(point) ||
        actors.some(actor => distance(actor, point) < 1)) return false;
    actors.push({ id: nextId++, kind, ...point, yaw: Math.PI, mode: 'searching', hits: 0,
      until: 0, attack: null, barkAt: 0, leapAt: 0, leapUntil: 0 });
    return true;
  }

  function move(actor, target, speed, maximum = speed / tickHz) {
    const range = distance(actor, target);
    if (range < 1e-8 || maximum <= 0) return;
    const yaw = Math.atan2(actor.x - target.x, actor.z - target.z);
    const radius = settings.get(actor.kind).radius;
    const stride = Math.min(range, maximum);
    const steps = Math.ceil(stride / radius);
    const avoidsBodies = actor.kind === 'skeleton';
    for (const angle of avoidsBodies ? [0, 0.55, -0.55, 1.1, -1.1, 1.55, -1.55] : [0]) {
      let next = actor;
      for (let step = 0; step < steps; step++) {
        const position = advancePosition(next, { strafe: 0, forward: 1, yaw: yaw + angle }, level,
          { walkSpeed: speed, playerRadius: radius }, stride / (steps * speed));
        if (avoidsBodies && actors.some(other => other !== actor && other.kind === 'skeleton' &&
            distance(position, other) < SKELETON_SPACING)) break;
        next = position;
      }
      if (distance(actor, next) < 1e-6) continue;
      Object.assign(actor, next, { yaw });
      return;
    }
  }

  function clearSkeletonPath(actor, point) {
    if (!path(actor.kind).canSee(actor, point)) return false;
    const dx = point.x - actor.x, dz = point.z - actor.z;
    const lengthSquared = dx * dx + dz * dz;
    return actors.every(other => {
      if (other === actor || other.kind !== 'skeleton') return true;
      const x = other.x - actor.x, z = other.z - actor.z;
      const along = lengthSquared ? Math.max(0, Math.min(1, (x * dx + z * dz) / lengthSquared)) : 0;
      return Math.hypot(x - dx * along, z - dz * along) >= SKELETON_SPACING;
    });
  }

  function flankHunter(actor, hunter, reach) {
    const bearing = Math.atan2(actor.z - hunter.z, actor.x - hunter.x);
    const side = actor.id % 2 ? 1 : -1;
    const around = (offset, radius) => ({
      x: hunter.x + Math.cos(bearing + offset) * radius,
      z: hunter.z + Math.sin(bearing + offset) * radius,
    });
    // Claim an open approach to melee range. If a packmate blocks every
    // nearby slot, circle the hunter until another approach opens up.
    for (const offset of [0, 0.42, -0.42, 0.84, -0.84, 1.26, -1.26]) {
      const point = around(offset * side, reach - 0.09);
      if (clearSkeletonPath(actor, point)) return point;
    }
    const range = distance(actor, hunter);
    for (const offset of [0.34, -0.34]) {
      const point = around(offset * side, range + 0.08);
      if (clearSkeletonPath(actor, point)) return point;
    }
    return hunter;
  }

  function route(actor, target, speed) {
    const navigation = path(actor.kind);
    let goal = target;
    if (!navigation.isWalkable(goal)) {
      goal = null;
      const radius = settings.get(actor.kind).radius;
      for (let index = 0; index < 8; index++) {
        const angle = index * Math.PI / 4;
        const point = { x: target.x + Math.cos(angle) * radius, z: target.z + Math.sin(angle) * radius };
        if (navigation.isWalkable(point) && sight.canSee(point, target) &&
            (!goal || distance(actor, point) < distance(actor, goal))) goal = point;
      }
    }
    const waypoint = goal && navigation.nextWaypoint(actor, goal);
    if (waypoint) move(actor, waypoint, speed);
  }

  function away(actor, hunter, range) {
    const separation = distance(actor, hunter) || 1;
    return { x: actor.x + (actor.x - hunter.x || 0.015) * range / separation,
      z: actor.z + (actor.z - hunter.z) * range / separation };
  }

  function flail(player, tick) {
    if ((swings.get(player.id) ?? 0) > tick) return false;
    const actor = actors.filter(a => a.kind !== 'brute' && a.mode !== 'fleeing' &&
      distance(a, player) <= 1.8 && sight.canSee(a, player))
      .sort((a, b) => distance(a, player) - distance(b, player))[0];
    if (!actor) return false;
    swings.set(player.id, tick + seconds(0.38));
    if (actor.kind === 'skeleton') {
      actor.mode = 'stumbling';
      actor.until = tick + seconds(0.7);
      actor.attack = null;
      move(actor, away(actor, player, 0.5), 2, 0.5);
    } else if (++actor.hits >= 3) {
      actor.mode = 'fleeing';
      actor.until = tick + seconds(4.5);
      actor.threat = { x: player.x, z: player.z };
      actor.hits = 0;
    } else {
      actor.mode = 'cowering';
      actor.until = tick + seconds(0.48);
    }
    actor.leapUntil = 0;
    return true;
  }

  function step(tick, players, alert, beacon) {
    const events = [];
    const active = players.filter(player => player.active);
    for (const actor of actors) {
      const config = settings.get(actor.kind);
      if (actor.until > tick) {
        if (actor.mode === 'fleeing') {
          const direct = away(actor, actor.threat, 4);
          const navigation = path(actor.kind);
          const destinations = [direct, ...[0, 1, 2, 3, 4, 5].map(index => {
            const angle = index * Math.PI / 3;
            return { x: actor.x + Math.cos(angle) * 2, z: actor.z + Math.sin(angle) * 2 };
          })].filter(point => navigation.canSee(actor, point));
          destinations.sort((a, b) => distance(b, actor.threat) - distance(a, actor.threat));
          if (destinations.length) move(actor, destinations[0], 3.35);
        }
        continue;
      }
      const canHit = player => player && !player.protected &&
        distance(actor, player) <= config.reach && sight.canSee(actor, player);
      if (actor.attack) {
        const { targetId, end, recover } = actor.attack;
        if (tick === end) {
          const player = active.find(candidate => candidate.id === targetId);
          if (canHit(player)) events.push({ id: player.id, kind: actor.kind });
        }
        if (tick < recover) continue;
        actor.attack = null;
      }
      const visible = active.filter(player => distance(actor, player) <= config.range && sight.canSee(actor, player))
        .sort((a, b) => distance(actor, a) - distance(actor, b))[0];
      if (visible) actor.memory = { point: { x: visible.x, z: visible.z }, expires: tick + seconds(layout.memorySeconds) };
      if (actor.memory?.expires <= tick) actor.memory = null;
      const heardDog = actor.kind !== 'dog' && bark?.until > tick && distance(actor, bark) < 9 ? bark.target : null;
      actor.mode = visible ? 'hunting' : alert || heardDog ? 'alarm' : beacon ? 'fire' : 'searching';
      if (actor.kind === 'dog' && visible) {
        if (actor.barkAt <= tick) {
          actor.barkAt = tick + seconds(3.6);
          bark = { x: actor.x, z: actor.z, target: { x: visible.x, z: visible.z }, until: tick + seconds(4), tick };
        }
        const proximity = distance(actor, visible);
        if (actor.leapAt <= tick && proximity >= 0.65 && proximity < 2.8) {
          actor.leapAt = tick + seconds(2.2);
          actor.leapUntil = tick + seconds(0.42);
          actor.leapGoal = { x: visible.x, z: visible.z };
        }
      }
      const leaping = actor.leapUntil > tick;
      const target = leaping ? actor.leapGoal : visible ?? alert ?? heardDog ?? beacon ?? actor.memory?.point ?? layout.treasure;
      if (leaping) actor.mode = 'leaping';
      if (config.swing && canHit(visible)) {
        actor.yaw = Math.atan2(actor.x - visible.x, actor.z - visible.z);
        const end = tick + seconds(config.swing);
        actor.attack = { targetId: visible.id, start: tick, end,
          recover: end + seconds(actor.kind === 'skeleton' ? 0.46 : 0.36) };
        actor.mode = 'attacking';
        continue;
      }
      const approach = actor.kind === 'skeleton' && visible && distance(actor, visible) < 3.2
        ? flankHunter(actor, visible, config.reach) : target;
      route(actor, approach, leaping ? 7.1 : config.speed);
    }
    return events;
  }

  return {
    place, flail, step,
    reset() { actors.length = 0; swings.clear(); nextId = 1; bark = null; },
    snapshot: () => actors.map(({ id, kind, x, z, yaw, mode, leapUntil, attack }) => ({
      id, kind, x, z, yaw, mode, leapUntil,
      ...(attack ? { swing: { start: attack.start, end: attack.end, recover: attack.recover } } : {}),
    })),
    bark: () => bark && ({ x: bark.x, z: bark.z, tick: bark.tick }),
  };
}
