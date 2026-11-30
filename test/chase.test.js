import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createWorld } from '../src/host/world.js';
import { FIRST_CHASE_LAYOUT } from '../src/shared/chase-layout.js';
import { DEFAULT_TUNING } from '../src/shared/tuning.js';

const level = {
  bounds: { minX: -5, maxX: 5, minZ: -5, maxZ: 5 },
  obstacles: [],
  spawns: [{ x: -2, z: 0, yaw: 0 }, { x: 2, z: 0, yaw: 0 }],
};
const layout = {
  ...FIRST_CHASE_LAYOUT,
  treasure: { x: -2, z: 0 },
  exit: { x: -2, z: -2, radius: 0.45 },
  release: { x: -0.15, z: 0 },
  graceSeconds: 0.6,
};

function setup(arena = level, config = layout) {
  const world = createWorld(arena, DEFAULT_TUNING, config);
  assert.equal(world.addPlayer('a'), true);
  assert.equal(world.chase.start(), false);
  assert.equal(world.addPlayer('b'), true);
  assert.equal(world.chase.start(), true);
  return world;
}

test('the M1 chase replays a catch, drop, and respawn deterministically', () => {
  function replay() {
    const world = setup();
    assert.equal(world.chase.queueAction('a', 'interact'), true);
    world.step();
    assert.equal(world.snapshot().chase.treasure.carrierId, 'a');
    assert.equal(world.chase.release(), true);
    assert.equal(world.chase.release(), false);
    const frames = [];
    let frame;
    do {
      world.step();
      frame = world.snapshot();
      frames.push(frame);
    } while (!frame.chase.respawning.includes('a') && frames.length < 20);
    assert.equal(frame.chase.round.catches, 1);
    assert.deepEqual(frame.chase.respawning, ['a']);
    assert.deepEqual(frame.chase.treasure, { mode: 'ground', x: -2, z: 0, carrierId: null });
    assert.equal(world.queueMove('a', { seq: 1, strafe: 0, forward: 1, yaw: 0 }), false);
    for (let index = 0; index < Math.ceil(layout.respawnSeconds * DEFAULT_TUNING.tickHz); index++) {
      world.step();
      frames.push(world.snapshot());
    }
    assert.equal(frames.at(-1).chase.respawning.includes('a'), false);
    assert.deepEqual(frames.at(-1).players[0], { id: 'a', x: -2, z: 0, yaw: 0, ackSeq: 0 });
    return frames;
  }
  assert.deepEqual(replay(), replay());
});

test('an obstacle blocks catch contact and the brute routes around it', () => {
  const arena = {
    ...level,
    obstacles: [{ id: 'wall', x: 0, z: 0, width: 0.2, depth: 4, height: 2 }],
    spawns: [{ x: -0.36, z: 0, yaw: 0 }, { x: 4, z: 4, yaw: 0 }],
  };
  const config = { ...layout, treasure: { x: -1, z: 0 }, release: { x: 1.55, z: 0 }, sightRange: 3 };
  const world = setup(arena, config);
  assert.equal(world.chase.release(), true);
  for (let i = 0; i < 30; i++) {
    world.step();
    assert.equal(world.snapshot().chase.round.catches, 0);
  }
  for (let i = 0; i < 120 && world.snapshot().chase.round.catches === 0; i++) world.step();
  assert.ok(world.snapshot().chase.brute.x < 0, 'the brute rounded the wall');
  assert.equal(world.snapshot().chase.round.catches, 1);
});

test('banking ends the round once and starting over clears the score and restores loot', () => {
  const world = setup();
  assert.equal(world.chase.queueAction('a', 'interact'), true);
  for (let seq = 1; seq <= 20; seq++) {
    world.queueMove('a', { seq, strafe: 0, forward: 1, yaw: 0 });
    world.step();
  }
  const result = world.snapshot().chase;
  assert.equal(result.round.winner, 'hunters');
  assert.equal(result.round.phase, 'results');
  assert.equal(result.round.banked, 1);
  assert.equal(world.chase.queueAction('b', 'interact'), false);
  assert.equal(world.chase.start(), true);
  const next = world.snapshot().chase;
  assert.equal(next.round.id, 2);
  assert.equal(next.round.banked, 0);
  assert.equal(next.treasure.mode, 'ground');
  assert.equal(next.brute, null);
});
