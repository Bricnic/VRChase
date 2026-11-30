import assert from 'node:assert/strict';
import { test } from 'node:test';
import { scenario } from '../src/host/scenarios.js';
import { createWorld } from '../src/host/world.js';
import { DUNGEON_GRID_STEP } from '../src/shared/dungeon-grid.js';
import { createDelta, createSnapshotReceiver } from '../src/shared/sync.js';
import { DEFAULT_TUNING } from '../src/shared/tuning.js';

test('authored and moved wall faces line up with the dungeon grid', () => {
  for (const name of ['cold-mines', 'first-chase']) {
    const { level } = scenario(name);
    for (const { x, z, width, depth } of level.obstacles) {
      for (const edge of [x - width / 2, x + width / 2, z - depth / 2, z + depth / 2]) {
        assert.equal(Math.abs(edge % DUNGEON_GRID_STEP), 0);
      }
    }
  }
  const { level, chaseLayout } = scenario();
  const world = createWorld(level, DEFAULT_TUNING, chaseLayout);
  assert.equal(world.editDungeon({ kind: 'wall', id: 'depths-spine', x: 1.12, z: -19.62 }), null);
  assert.deepEqual(world.level.obstacles.find(wall => wall.id === 'depths-spine'),
    { id: 'depths-spine', x: 1, z: -19.5, width: 1, depth: 5, height: 2.6 });
});

test('lobby edits publish new geometry and spawn points, survive deltas, and lock on start', () => {
  const { level, chaseLayout } = scenario();
  const world = createWorld(level, DEFAULT_TUNING, chaseLayout);
  world.addPlayer('1');
  for (let tick = 0; tick < 650; tick++) world.step();
  assert.equal(world.editDungeon({ kind: 'spawn', id: 0, x: -5.22, z: 9.09 }), null);
  assert.equal(world.editDungeon({ kind: 'chest', id: 'moonstone', x: -11, z: -19 }), null);
  assert.equal(world.editDungeon({ kind: 'exit', x: -3, z: 10 }), null);
  assert.match(world.editDungeon({ kind: 'wall', id: 'camp-timber-east', x: -5, z: 9 }), /spawn/);
  const base = world.snapshot();
  assert.equal(base.layoutRevision, 3);
  assert.equal(base.players[0].x, -5);
  assert.equal(base.chase.exit.x, -3);
  assert.deepEqual(base.chase.treasures[1].anchor, { x: -11, z: -19 });
  const receive = createSnapshotReceiver();
  receive({ type: 'snapshot', snapshot: base });
  assert.ok(world.chase.start());
  world.step();
  const synced = receive(createDelta(base, world.snapshot()));
  assert.equal(synced.level.spawns[0].x, -5);
  assert.equal(synced.chase.round.phase, 'setup');
  assert.equal(synced.chase.round.ticksRemaining, (chaseLayout.setupSeconds ?? 25) * DEFAULT_TUNING.tickHz - 1);
  assert.match(world.editDungeon({ kind: 'exit', x: 0, z: 10 }), /before the first round/);
});
