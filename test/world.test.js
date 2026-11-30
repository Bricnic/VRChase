import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createWorld } from '../src/host/world.js';
import { createDelta, createSnapshotReceiver } from '../src/shared/sync.js';

const level = {
  bounds: { minX: -4, maxX: 4, minZ: -4, maxZ: 4 },
  spawns: [{ x: 0, z: 0, yaw: 0 }, { x: -2, z: 0, yaw: 0 }],
  obstacles: [{ x: 0, z: -2, width: 2, depth: 1, height: 2 }],
};
const tuning = { walkSpeed: 3, playerRadius: 0.25, tickHz: 20, inputTimeoutMs: 400, maxHunters: 2 };
const move = (seq, axes = {}) => ({ seq, strafe: 0, forward: 1, yaw: 0, ...axes });

test('replay is deterministic, stale inputs fail, and fixed-step movement stops at walls', () => {
  function replay() {
    const world = createWorld(level, tuning);
    assert.equal(world.addPlayer('hunter'), true);
    assert.equal(world.addPlayer('other'), true);
    assert.equal(world.addPlayer('third'), false);
    const frames = [];
    for (let index = 0; index < 12; index++) {
      assert.equal(world.queueMove('hunter', move(index + 1)), true);
      assert.equal(world.queueMove('hunter', move(index + 1, { forward: -1 })), false);
      assert.equal(world.queueMove('unknown', move(index + 1)), false);
      world.step();
      frames.push(world.snapshot());
    }
    assert.equal(frames.at(-1).players[0].z, -1.25);
    assert.equal(frames.at(-1).players[0].ackSeq, 12);
    return frames;
  }
  assert.deepEqual(replay(), replay());
});

test('future steps stop a disconnected movement stream and reject non-finite input', () => {
  const world = createWorld(level, tuning);
  world.addPlayer('hunter');
  assert.equal(world.queueMove('hunter', move(1, { forward: Infinity })), false);
  world.queueMove('hunter', move(1, { strafe: 1, forward: 0 }));
  for (let index = 0; index < 20; index++) world.step();
  assert.ok(Math.abs(world.snapshot().players[0].x - 1.2) < 0.00001);
});

test('a dropped or reordered delta does not affect reconstruction from the checkpoint', () => {
  const base = { tick: 1, players: [{ id: 'a', x: 0 }, { id: 'b', x: 0 }] };
  const latest = { tick: 3, players: [{ id: 'a', x: 3 }, { id: 'c', x: 0 }] };
  const delta = createDelta(base, latest);
  const receive = createSnapshotReceiver();
  assert.equal(receive(delta), null);
  assert.deepEqual(receive({ type: 'snapshot', snapshot: base }), base);
  assert.deepEqual(receive(delta), latest);
  assert.equal(receive(createDelta(base, { ...latest, tick: 2 })), null);
  assert.deepEqual(receive({ type: 'snapshot', snapshot: { ...latest, tick: 4 } }).players, latest.players);
});
