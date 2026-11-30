import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createWorld } from '../src/host/world.js';
import { FIRST_CHASE_LAYOUT } from '../src/shared/chase-layout.js';
import { createDelta, projectForHunter } from '../src/shared/sync.js';
import { DEFAULT_TUNING } from '../src/shared/tuning.js';

const level = {
  bounds: { minX: -7, maxX: 7, minZ: -7, maxZ: 7 },
  obstacles: [],
  spawns: [{ x: -4, z: 0, yaw: 0 }],
};
const layout = {
  ...FIRST_CHASE_LAYOUT,
  treasure: { x: 2, z: -5 },
  exit: { x: 5, z: 5, radius: 1 },
  release: { x: 4, z: 2 },
  cold: { site: { x: -2, z: 0 }, outdoors: [] },
  trapZones: [{ minX: -6, maxX: -3, minZ: -5, maxZ: -1 }],
  sightRange: 0.1,
};

function readyWorld() {
  const world = createWorld(level, DEFAULT_TUNING, layout);
  world.addPlayer('hunter');
  assert.equal(world.chase.start(), true);
  return world;
}

function advance(world, ticks) {
  for (let index = 0; index < ticks; index++) world.step();
}

test('setup holds the hunter, then a lit fire warms them and draws the brute', () => {
  const world = readyWorld();
  assert.equal(world.snapshot().chase.round.phase, 'setup');
  assert.equal(world.queueMove('hunter', { seq: 1, strafe: 0, forward: 1, yaw: 0 }), false);
  assert.equal(world.chase.release(), false);
  assert.equal(world.chase.placeTrap('alarm', { x: -4, z: -2 }), true);
  assert.equal(world.chase.placeTrap('snare', { x: -2, z: 0 }), false);
  assert.equal(world.chase.begin(), true);
  assert.equal(world.chase.begin(), false);

  for (let seq = 1; seq <= 14; seq++) {
    world.queueMove('hunter', { seq, strafe: 0, forward: 1, yaw: -Math.PI / 2 });
    world.step();
  }
  world.queueMove('hunter', { seq: 15, strafe: 0, forward: 0, yaw: 0 });
  assert.equal(world.chase.queueAction('hunter', 'interact'), true);
  world.step();
  assert.equal(world.snapshot().chase.cold.fire.mode, 'lighting');
  advance(world, 99);
  const lit = world.snapshot().chase;
  assert.equal(lit.cold.fire.mode, 'lit');
  assert.equal(world.chase.release(), true);
  advance(world, 42);
  const warming = world.snapshot().chase;
  assert.ok(warming.cold.heat.hunter > lit.cold.heat.hunter + 15);
  assert.equal(warming.cold.fire.beacon, true);
  assert.equal(warming.brute.mode, 'fire');
  assert.ok(Math.hypot(warming.brute.x + 2, warming.brute.z) < Math.hypot(6, 2));
});

test('live placement, alarm attraction, snare speed, and trap visibility use the host state', () => {
  const world = readyWorld();
  assert.equal(world.chase.placeTrap('alarm', { x: -4, z: -2 }), true);
  const setup = world.snapshot();
  const projected = projectForHunter({ type: 'snapshot', snapshot: setup }).snapshot;
  assert.equal(setup.chase.traps.length, 1);
  assert.deepEqual(projected.chase.traps, [{ kind: 'alarm', x: -4, z: -2, spent: false }]);
  assert.equal(projected.chase.trapZones, undefined);
  world.chase.begin();
  assert.equal(world.chase.placeTrap('snare', { x: -4, z: -4 }), true);
  assert.equal(world.chase.placeTrap('alarm', { x: -5, z: -3 }), false);
  assert.equal(world.chase.release(), true);

  let after;
  for (let seq = 1; seq <= 35; seq++) {
    world.queueMove('hunter', { seq, strafe: 0, forward: 1, yaw: 0 });
    world.step();
    after = world.snapshot();
    if (after.players[0].speedFactor === 0.45) break;
  }
  assert.equal(after.chase.traps.every(trap => trap.spent), true);
  assert.equal(after.chase.brute.mode, 'alarm');
  assert.equal(after.players[0].speedFactor, 0.45);
  const publicDelta = projectForHunter(createDelta(setup, after));
  assert.equal(publicDelta.players[0].speedFactor, 0.45);
  assert.equal(publicDelta.chase.alert, undefined);
  assert.equal(publicDelta.chase.traps.length, 2);
  assert.deepEqual(publicDelta.chase.trapEvents.map(event => [event.kind, event.playerId]),
    [['alarm', 'hunter'], ['snare', 'hunter']]);
  assert.ok(publicDelta.chase.trapEvents[0].tick < publicDelta.chase.trapEvents[1].tick);
});
