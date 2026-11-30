import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createTreasure } from '../src/host/treasure.js';

const anchor = { x: 0, z: 0 };
const exit = { x: 10, z: 0, radius: 2 };

function fresh(options) {
  return createTreasure({ ...anchor }, { ...exit }, options);
}

test('treasure starts unclaimed on the ground and reset restores the anchor', () => {
  const treasure = fresh();
  assert.deepEqual(treasure.snapshot(), { mode: 'ground', x: 0, z: 0, carrierId: null });
  assert.equal(treasure.pickUp('a', { x: 0, z: 0 }), true);
  assert.equal(treasure.drop('a', { x: 3, z: 4 }), true);
  assert.deepEqual(treasure.snapshot(), { mode: 'ground', x: 3, z: 4, carrierId: null });
  treasure.reset();
  assert.deepEqual(treasure.snapshot(), { mode: 'ground', x: 0, z: 0, carrierId: null });
  assert.equal(treasure.pickUp('b', { x: 0, z: 0 }), true);
  assert.equal(treasure.bank('b', { x: 10, z: 0 }), true);
  assert.equal(treasure.snapshot().mode, 'banked');
  treasure.reset();
  assert.deepEqual(treasure.snapshot(), { mode: 'ground', x: 0, z: 0, carrierId: null });
});

test('pickup needs reach and keeps the last ground position while carried', () => {
  const treasure = fresh();
  assert.equal(treasure.pickUp('a', { x: 5, z: 0 }), false);
  assert.deepEqual(treasure.snapshot(), { mode: 'ground', x: 0, z: 0, carrierId: null });
  assert.equal(treasure.pickUp('a', { x: 1.25, z: 0, yaw: 1 }), true);
  assert.deepEqual(treasure.snapshot(), { mode: 'carried', x: 0, z: 0, carrierId: 'a' });
});

test('contested pickup fails for the second hunter until the treasure drops', () => {
  const treasure = fresh();
  assert.equal(treasure.pickUp('a', { x: 0.5, z: 0 }), true);
  assert.equal(treasure.pickUp('b', { x: 0.5, z: 0 }), false);
  assert.deepEqual(treasure.snapshot(), { mode: 'carried', x: 0, z: 0, carrierId: 'a' });
  assert.equal(treasure.drop('a', { x: 4, z: 0 }), true);
  assert.equal(treasure.pickUp('b', { x: 4, z: 0 }), true);
  assert.deepEqual(treasure.snapshot(), { mode: 'carried', x: 4, z: 0, carrierId: 'b' });
  assert.equal(treasure.pickUp('a', { x: 4, z: 0 }), false);
});

test('pickup reach is measured from current ground, honours custom reach', () => {
  const treasure = fresh();
  assert.equal(treasure.pickUp('a', { x: 0, z: 0 }), true);
  assert.equal(treasure.drop('a', { x: 4, z: 0 }), true);
  assert.equal(treasure.pickUp('b', { x: 0, z: 0 }), false);
  assert.equal(treasure.pickUp('b', { x: 4, z: 1 }), true);

  const short = fresh({ reach: 0.5 });
  assert.equal(short.pickUp('a', { x: 1, z: 0 }), false);
  assert.equal(short.pickUp('a', { x: 0.5, z: 0 }), true);
});

test('only the carrier can drop, and a drop lands at the hunter position', () => {
  const treasure = fresh();
  assert.equal(treasure.drop('a', { x: 0, z: 0 }), false);
  assert.equal(treasure.pickUp('a', { x: 0, z: 0 }), true);
  assert.equal(treasure.drop('b', { x: 2, z: 2 }), false);
  assert.deepEqual(treasure.snapshot(), { mode: 'carried', x: 0, z: 0, carrierId: 'a' });
  assert.equal(treasure.drop('a', { x: 2, z: 2, yaw: -1 }), true);
  assert.deepEqual(treasure.snapshot(), { mode: 'ground', x: 2, z: 2, carrierId: null });
  assert.equal(treasure.drop('a', { x: 3, z: 3 }), false);
  assert.deepEqual(treasure.snapshot(), { mode: 'ground', x: 2, z: 2, carrierId: null });
});

test('only the carrier can bank, and banking needs the exit radius', () => {
  const treasure = fresh();
  assert.equal(treasure.bank('a', { x: 10, z: 0 }), false);
  assert.equal(treasure.pickUp('a', { x: 0, z: 0 }), true);
  assert.equal(treasure.bank('b', { x: 10, z: 0 }), false);
  assert.deepEqual(treasure.snapshot(), { mode: 'carried', x: 0, z: 0, carrierId: 'a' });
  assert.equal(treasure.bank('a', { x: 5, z: 0 }), false);
  assert.deepEqual(treasure.snapshot(), { mode: 'carried', x: 0, z: 0, carrierId: 'a' });
  assert.equal(treasure.bank('a', { x: 8, z: 0 }), true);
  const banked = treasure.snapshot();
  assert.equal(banked.mode, 'banked');
  assert.equal(banked.carrierId, null);
  assert.equal(treasure.bank('a', { x: 10, z: 0 }), false);
  assert.equal(treasure.drop('a', { x: 10, z: 0 }), false);
  assert.equal(treasure.pickUp('a', { x: 0, z: 0 }), false);
  assert.equal(treasure.pickUp('b', { x: 10, z: 0 }), false);
});

test('carrier pickup retries are idempotent and terminal states are stable', () => {
  const treasure = fresh();
  assert.equal(treasure.pickUp('a', { x: 0, z: 0 }), true);
  assert.equal(treasure.pickUp('a', { x: 9, z: 0 }), true);
  assert.deepEqual(treasure.snapshot(), { mode: 'carried', x: 0, z: 0, carrierId: 'a' });
  assert.equal(treasure.bank('a', { x: 10, z: 0 }), true);
  const banked = treasure.snapshot();
  assert.equal(treasure.bank('a', { x: 10, z: 0 }), false);
  assert.deepEqual(treasure.snapshot(), banked);

  const dropped = fresh();
  assert.equal(dropped.pickUp('a', { x: 0, z: 0 }), true);
  assert.equal(dropped.drop('a', { x: 1, z: 1 }), true);
  const ground = dropped.snapshot();
  assert.equal(dropped.drop('a', { x: 1, z: 1 }), false);
  assert.deepEqual(dropped.snapshot(), ground);
});

test('invalid ids and positions fail without changing state', () => {
  const treasure = fresh();
  const before = treasure.snapshot();
  for (const id of ['', null, undefined, 42]) {
    assert.equal(treasure.pickUp(id, { x: 0, z: 0 }), false);
  }
  for (const position of [null, undefined, {}, { x: 0 }, { x: NaN, z: 0 }, { x: 0, z: Infinity }]) {
    assert.equal(treasure.pickUp('a', position), false);
  }
  assert.deepEqual(treasure.snapshot(), before);
  assert.equal(treasure.pickUp('a', { x: 0, z: 0 }), true);
  const carried = treasure.snapshot();
  assert.equal(treasure.drop('a', null), false);
  assert.equal(treasure.drop('a', { x: NaN, z: 0 }), false);
  assert.equal(treasure.bank('a', { x: 10, z: Infinity }), false);
  assert.deepEqual(treasure.snapshot(), carried);
});

test('snapshots are copies and constructor input is validated', () => {
  const treasure = fresh();
  const first = treasure.snapshot();
  first.mode = 'banked';
  first.carrierId = 'x';
  assert.deepEqual(treasure.snapshot(), { mode: 'ground', x: 0, z: 0, carrierId: null });

  const anchorInput = { x: 1, z: 2 };
  const exitInput = { x: 5, z: 5, radius: 1 };
  const owned = createTreasure(anchorInput, exitInput);
  anchorInput.x = 99;
  exitInput.radius = 99;
  owned.reset();
  assert.deepEqual(owned.snapshot(), { mode: 'ground', x: 1, z: 2, carrierId: null });

  assert.throws(() => createTreasure(null, exit), TypeError);
  assert.throws(() => createTreasure({ x: 0, z: NaN }, exit), TypeError);
  assert.throws(() => createTreasure(anchor, null), TypeError);
  assert.throws(() => createTreasure(anchor, { x: 10, z: 0, radius: -1 }), TypeError);
  assert.throws(() => createTreasure(anchor, exit, { reach: -1 }), TypeError);
  assert.throws(() => createTreasure(anchor, exit, { reach: NaN }), TypeError);
});
