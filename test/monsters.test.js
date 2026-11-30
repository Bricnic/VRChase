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

test('swings deal damage on impact only, can miss, and the brute swings faster', () => {
  const durations = [];
  for (const kind of ['brute', 'skeleton']) {
    const system = createMonsters(level, layout, 20);
    system.place(kind, { x: 0.9, z: 0 });
    assert.deepEqual(system.step(1, [player]), []);
    const first = system.snapshot()[0].swing;
    durations.push(first.end - first.start);
    for (let tick = 2; tick < first.end; tick++) assert.deepEqual(system.step(tick, [player]), []);
    assert.deepEqual(system.step(first.end, [{ ...player, x: -2 }]), []);
    system.step(first.recover, [player]);
    const second = system.snapshot()[0].swing;
    for (let tick = second.start + 1; tick < second.end; tick++) assert.deepEqual(system.step(tick, [player]), []);
    assert.deepEqual(system.step(second.end, [player]), [{ id: player.id, kind }]);
  }
  assert.ok(durations[0] < durations[1]);
});

test('skeletons spread around a shared target without overlapping', () => {
  const system = createMonsters(level, layout, 20);
  for (const x of [2, 3, 4]) assert.ok(system.place('skeleton', { x, z: 0 }));
  for (let tick = 1; tick <= 130; tick++) {
    system.step(tick, [player]);
    const actors = system.snapshot();
    for (const [index, actor] of actors.entries()) {
      for (const other of actors.slice(index + 1)) {
        assert.ok(Math.hypot(actor.x - other.x, actor.z - other.z) >= 0.8 - 1e-9);
      }
    }
  }
  assert.ok(system.snapshot().every(actor => Math.hypot(actor.x, actor.z) < 1.15));
});

test('a hand sweep claims a chest gem while guesses and out-of-reach attempts fail', () => {
  const world = createWorld(level, DEFAULT_TUNING, { ...layout, treasure: { x: 1, z: 0 } });
  const contact = { gemId: 'sunstone', from: { x: 1, y: 0.95, z: -0.35 }, to: { x: 1, y: 0.95, z: 0.35 } };
  world.addPlayer('1');
  assert.equal(world.chase.touchGem('1', contact), false);
  world.chase.start();
  assert.equal(world.chase.touchGem('1', { ...contact, gemId: 'unknown' }), false);
  assert.equal(world.chase.touchGem('1', { ...contact, from: { x: 1, y: 2, z: 0 }, to: { x: 1.2, y: 2, z: 0 } }), false);
  assert.equal(world.chase.touchGem('1', { ...contact, from: { x: 20, y: 0.95, z: 0 } }), false);
  assert.equal(world.chase.touchGem('1', contact), true);
  assert.equal(world.snapshot().chase.treasure.carrierId, '1');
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
