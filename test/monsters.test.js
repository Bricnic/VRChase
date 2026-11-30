import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createMonsters } from '../src/host/monsters.js';
import { createWorld } from '../src/host/world.js';
import { FIRST_CHASE_LAYOUT } from '../src/shared/chase-layout.js';
import { DEFAULT_TUNING } from '../src/shared/tuning.js';

const level = { bounds: { minX: -10, maxX: 10, minZ: -10, maxZ: 10 }, obstacles: [],
  spawns: [{ x: 0, z: 0, yaw: 0 }] };
const layout = { ...FIRST_CHASE_LAYOUT, exit: { x: -5, z: -5, radius: 0.4 },
  treasure: { x: 5, z: 5 }, release: { x: 8, z: 8 } };
const player = { id: '1', x: 0, z: 0, active: true };

test('a hound barks, leaps, cowers twice and flees from the third swing', () => {
  const system = createMonsters(level, layout, 20);
  assert.equal(system.place('dog', { x: 1.3, z: 0 }), true);
  assert.equal(system.step(1, [player]).length, 0);
  assert.equal(system.bark().tick, 1);
  assert.equal(system.snapshot()[0].mode, 'leaping');
  assert.equal(system.flail(player, 2), true);
  assert.equal(system.snapshot()[0].mode, 'cowering');
  assert.equal(system.flail(player, 3), false);
  assert.equal(system.flail(player, 10), true);
  assert.equal(system.snapshot()[0].mode, 'cowering');
  assert.equal(system.flail(player, 18), true);
  assert.equal(system.snapshot()[0].mode, 'fleeing');
  const before = Math.abs(system.snapshot()[0].x);
  system.step(19, [player]);
  assert.ok(Math.abs(system.snapshot()[0].x) > before);
  system.step(120, [player]);
  assert.notEqual(system.snapshot()[0].mode, 'fleeing');
});

test('a skeleton is knocked back briefly and a brute ignores swinging', () => {
  const system = createMonsters(level, layout, 20);
  system.place('brute', { x: -1, z: 0 });
  assert.equal(system.flail(player, 1), false);
  system.place('skeleton', { x: 1, z: 0 });
  assert.equal(system.flail(player, 2), true);
  assert.equal(system.snapshot()[1].mode, 'stumbling');
  assert.ok(system.snapshot()[1].x > 1.3);
  system.step(20, [player]);
  assert.equal(system.snapshot()[1].mode, 'hunting');
});

test('a bark directs nearby monsters that cannot see the hunter', () => {
  const system = createMonsters(level, { ...layout, sightRange: 0.05 }, 20);
  system.place('dog', { x: 1.5, z: 0 });
  system.place('brute', { x: -2, z: 1 });
  system.place('brute', { x: -9, z: 3 });
  system.step(1, [player]);
  assert.deepEqual(system.snapshot().map(actor => actor.mode), ['leaping', 'alarm', 'searching']);
});

test('the third skeleton strike fells a hunter and counts one catch', () => {
  const world = createWorld(level, DEFAULT_TUNING, layout);
  world.addPlayer('1');
  world.chase.start();
  assert.equal(world.chase.placeMonster('skeleton', { x: 2.1, z: 0 }), true);
  const seen = new Set();
  for (let index = 0; index < 120; index++) {
    world.step();
    const state = world.snapshot().chase;
    if (state.injuries['1']) seen.add(state.injuries['1']);
    if (state.respawning.includes('1')) {
      assert.deepEqual([...seen], [1, 2]);
      assert.equal(state.round.catches, 1);
      return;
    }
  }
  assert.fail('skeleton did not land three distinct blows');
});

test('three chest gems increment the score without ending the round early', () => {
  const world = createWorld(level, DEFAULT_TUNING, {
    ...layout, exit: { x: 0, z: 0, radius: 0.5 },
    treasures: [0, 0.1, 0.2].map((x, i) => ({ id: String(i), x, z: 0 })),
  });
  world.addPlayer('1');
  world.chase.start();
  for (let score = 1; score <= 3; score++) {
    assert.equal(world.chase.queueAction('1', 'interact'), true);
    world.step();
    const state = world.snapshot().chase;
    assert.equal(state.treasures.filter(gem => gem.mode === 'banked').length, score);
    assert.equal(state.round.banked, score);
    assert.equal(state.round.phase, score < 3 ? 'live' : 'results');
  }
});
