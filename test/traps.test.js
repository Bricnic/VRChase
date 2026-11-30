import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createTrapSystem } from '../src/host/traps.js';
import { TRAP_TRIGGER_RADIUS } from '../src/shared/trap-rules.js';

const ZONE = [{ minX: 0, maxX: 10, minZ: 0, maxZ: 10 }];

function fresh(zones = ZONE, options = {}) {
  return createTrapSystem(zones.map((zone) => ({ ...zone })), { ...options });
}

function hunter(id, x, z, active = true) {
  return { id, x, z, active };
}

function steps(system, count, players = []) {
  for (let i = 0; i < count; i += 1) system.step(players);
}

test('placement accepts finite points in authored zones and copies input', () => {
  const traps = fresh();
  assert.equal(traps.place('alarm', { x: 2, z: 3 }), true);
  assert.equal(traps.place('snare', { x: 7, z: 8 }), true);
  assert.deepEqual(traps.snapshot(), [
    { kind: 'alarm', x: 2, z: 3, spent: false },
    { kind: 'snare', x: 7, z: 8, spent: false },
  ]);

  const owned = fresh();
  const point = { x: 4, z: 4 };
  assert.equal(owned.place('alarm', point), true);
  point.x = 99;
  point.z = 99;
  assert.deepEqual(owned.snapshot(), [{ kind: 'alarm', x: 4, z: 4, spent: false }]);
});

test('at most one alarm and one snare per round until reset', () => {
  const traps = fresh();
  assert.equal(traps.place('alarm', { x: 1, z: 1 }), true);
  assert.equal(traps.place('alarm', { x: 3, z: 3 }), false);
  assert.equal(traps.place('snare', { x: 5, z: 5 }), true);
  assert.equal(traps.place('snare', { x: 7, z: 7 }), false);
  assert.equal(traps.snapshot().length, 2);
  traps.reset();
  assert.deepEqual(traps.snapshot(), []);
  assert.equal(traps.place('alarm', { x: 3, z: 3 }), true);
  assert.equal(traps.place('snare', { x: 7, z: 7 }), true);
});

test('placement rejects invalid kinds and non-finite points without state change', () => {
  const traps = fresh();
  for (const kind of [null, undefined, '', 'ALARM', 'fire', 'trap', 42, {}]) {
    assert.equal(traps.place(kind, { x: 5, z: 5 }), false);
  }
  for (const point of [
    null, undefined, {}, { x: 1 }, { z: 1 }, { x: NaN, z: 1 }, { x: 1, z: NaN },
    { x: Infinity, z: 1 }, { x: 1, z: -Infinity }, { x: '1', z: 1 }, 'point', 42,
  ]) {
    assert.equal(traps.place('alarm', point), false);
  }
  assert.deepEqual(traps.snapshot(), []);
  assert.equal(traps.place('alarm', { x: 5, z: 5 }), true);
});

test('placement requires authored zones with inclusive boundaries', () => {
  const zones = [
    { minX: 0, maxX: 2, minZ: 0, maxZ: 2 },
    { minX: 5, maxX: 6, minZ: 5, maxZ: 6 },
  ];
  const traps = fresh(zones);
  assert.equal(traps.place('alarm', { x: 1, z: 1 }), true);
  traps.reset();
  assert.equal(traps.place('alarm', { x: 5.5, z: 5.5 }), true);
  for (const point of [{ x: 0, z: 0 }, { x: 2, z: 2 }, { x: 0, z: 2 }, { x: 2, z: 0 }]) {
    traps.reset();
    assert.equal(traps.place('alarm', point), true);
  }
  for (const point of [
    { x: -0.01, z: 1 }, { x: 2.01, z: 1 }, { x: 1, z: -0.01 }, { x: 1, z: 2.01 }, { x: 3, z: 3 },
  ]) {
    traps.reset();
    assert.equal(traps.place('alarm', point), false);
  }
  assert.deepEqual(fresh([]).snapshot(), []);
  assert.equal(fresh([]).place('alarm', { x: 5, z: 5 }), false);
});

test('placement defers to manager isClear and fails closed', () => {
  assert.equal(fresh(ZONE, { isClear: () => false }).place('alarm', { x: 5, z: 5 }), false);
  assert.equal(
    fresh(ZONE, { isClear: () => { throw new Error('nav down'); } }).place('alarm', { x: 5, z: 5 }),
    false,
  );
  assert.equal(fresh(ZONE, { isClear: () => 0 }).place('alarm', { x: 5, z: 5 }), false);
  assert.equal(fresh(ZONE, { isClear: () => 1 }).place('alarm', { x: 5, z: 5 }), true);

  const seen = [];
  const traps = fresh(ZONE, { isClear: (point) => { seen.push(point); return true; } });
  assert.equal(traps.place('alarm', { x: 4, z: 6 }), true);
  assert.deepEqual(seen, [{ x: 4, z: 6 }]);

  // Manager is consulted only for otherwise-valid placements.
  let calls = 0;
  const counted = fresh(ZONE, { isClear: () => { calls += 1; return true; } });
  assert.equal(counted.place('nope', { x: 5, z: 5 }), false);
  assert.equal(counted.place('alarm', null), false);
  assert.equal(counted.place('alarm', { x: 50, z: 50 }), false);
  assert.equal(calls, 0);
  assert.equal(counted.place('alarm', { x: 5, z: 5 }), true);
  assert.equal(calls, 1);
  assert.equal(counted.place('alarm', { x: 7, z: 7 }), false);
  assert.equal(counted.place('snare', { x: 5.1, z: 5 }), false);
  assert.equal(calls, 1);

  // Missing isClear defaults to allowing in-zone placement.
  assert.equal(fresh().place('alarm', { x: 5, z: 5 }), true);
  assert.equal(createTrapSystem(ZONE).place('snare', { x: 5, z: 5 }), true);
});

test('placement rejects crowding within 1m and allows exactly 1m', () => {
  const traps = fresh();
  assert.equal(traps.place('alarm', { x: 5, z: 5 }), true);
  assert.equal(traps.place('snare', { x: 5, z: 5 }), false);
  assert.equal(traps.place('snare', { x: 5.5, z: 5 }), false);
  assert.equal(traps.place('snare', { x: 5.99, z: 5 }), false);
  assert.equal(traps.place('snare', { x: 5.7, z: 5.7 }), false);
  assert.deepEqual(traps.snapshot(), [{ kind: 'alarm', x: 5, z: 5, spent: false }]);
  assert.equal(traps.place('snare', { x: 6, z: 5 }), true);

  const axis = fresh();
  assert.equal(axis.place('alarm', { x: 5, z: 5 }), true);
  assert.equal(axis.place('snare', { x: 5, z: 6 }), true);
});

test('constructor validates zones, tickHz, and isClear', () => {
  for (const zones of [null, undefined, {}, 'zones']) {
    assert.throws(() => createTrapSystem(zones), TypeError);
  }
  for (const zones of [[null], [{}], [{ minX: 0, maxX: 1, minZ: 0 }], [{ minX: 0, maxX: 1, minZ: 0, maxZ: NaN }]]) {
    assert.throws(() => createTrapSystem(zones), TypeError);
  }
  assert.throws(() => createTrapSystem([{ minX: 2, maxX: 1, minZ: 0, maxZ: 1 }]), RangeError);
  assert.throws(() => createTrapSystem([{ minX: 0, maxX: 1, minZ: 2, maxZ: 1 }]), RangeError);
  for (const tickHz of ['20', NaN, Infinity, {}, null]) {
    assert.throws(() => createTrapSystem(ZONE, { tickHz }), TypeError);
  }
  for (const tickHz of [0, -1, -20]) {
    assert.throws(() => createTrapSystem(ZONE, { tickHz }), RangeError);
  }
  for (const isClear of ['yes', 42, true, {}]) {
    assert.throws(() => createTrapSystem(ZONE, { isClear }), TypeError);
  }
  // Empty zones are valid but never accept placement.
  assert.deepEqual(createTrapSystem([]).snapshot(), []);

  // Constructor copies zones; later mutation of the input has no effect.
  const zones = [{ minX: 0, maxX: 10, minZ: 0, maxZ: 10 }];
  const traps = createTrapSystem(zones);
  zones[0].maxX = -10;
  assert.equal(traps.place('alarm', { x: 5, z: 5 }), true);
});

test('step triggers each trap once within its marked radius in stable placement order', () => {
  assert.deepEqual(fresh().step([hunter('a', 1, 1)]), []);
  const traps = fresh();
  assert.equal(traps.place('snare', { x: 1, z: 1 }), true);
  assert.equal(traps.place('alarm', { x: 5, z: 5 }), true);
  const events = traps.step([hunter('a', 1, 1), hunter('b', 5, 5)]);
  assert.deepEqual(events, [
    { kind: 'snare', x: 1, z: 1, playerId: 'a' },
    { kind: 'alarm', x: 5, z: 5, playerId: 'b' },
  ]);
  assert.deepEqual(traps.step([hunter('a', 1, 1), hunter('b', 5, 5)]), []);
  assert.deepEqual(traps.snapshot(), [
    { kind: 'snare', x: 1, z: 1, spent: true },
    { kind: 'alarm', x: 5, z: 5, spent: true },
  ]);
});

test('step respects the trigger boundary and ignores inactive or invalid players', () => {
  const traps = fresh();
  assert.equal(traps.place('alarm', { x: 0, z: 0 }), true);
  assert.deepEqual(traps.step([hunter('edge', TRAP_TRIGGER_RADIUS, 0)]),
    [{ kind: 'alarm', x: 0, z: 0, playerId: 'edge' }]);

  const outside = fresh();
  assert.equal(outside.place('alarm', { x: 0, z: 0 }), true);
  assert.deepEqual(outside.step([hunter('a', TRAP_TRIGGER_RADIUS + 0.01, 0)]), []);
  assert.deepEqual(outside.snapshot(), [{ kind: 'alarm', x: 0, z: 0, spent: false }]);

  const filtered = fresh();
  assert.equal(filtered.place('alarm', { x: 5, z: 5 }), true);
  assert.deepEqual(filtered.step([
    null, undefined, {}, hunter('', 5, 5), { id: 42, x: 5, z: 5, active: true },
    { id: 'nonfinite', x: NaN, z: 5, active: true }, { x: 5, z: 5, active: true },
    hunter('off', 5, 5, false), { id: 'missing', x: 5, z: 5 },
  ]), []);
  assert.deepEqual(filtered.snapshot(), [{ kind: 'alarm', x: 5, z: 5, spent: false }]);
  assert.deepEqual(filtered.step([hunter('on', 5, 5, true)]), [
    { kind: 'alarm', x: 5, z: 5, playerId: 'on' },
  ]);

  for (const players of [null, undefined, {}, 'players']) {
    assert.deepEqual(fresh().step(players), []);
  }
});

test('snare slows only the tripped hunter to 45% for 2.5 seconds', () => {
  const traps = fresh(ZONE, { tickHz: 20 });
  assert.equal(traps.place('snare', { x: 5, z: 5 }), true);
  assert.equal(traps.place('alarm', { x: 8, z: 8 }), true);
  assert.deepEqual(traps.step([hunter('a', 5, 5), hunter('b', 0, 0)]), [
    { kind: 'snare', x: 5, z: 5, playerId: 'a' },
  ]);
  assert.equal(traps.speedFactor('a'), 0.45);
  assert.equal(traps.speedFactor('b'), 1);
  assert.equal(traps.speedFactor('unknown'), 1);
  steps(traps, 49);
  assert.equal(traps.speedFactor('a'), 0.45);
  traps.step([]);
  assert.equal(traps.speedFactor('a'), 1);

  const alarm = fresh(ZONE, { tickHz: 20 });
  assert.equal(alarm.place('alarm', { x: 5, z: 5 }), true);
  assert.deepEqual(alarm.step([hunter('a', 5, 5)]), [{ kind: 'alarm', x: 5, z: 5, playerId: 'a' }]);
  assert.equal(alarm.speedFactor('a'), 1);
  for (const id of [null, undefined, '', 42, {}]) {
    assert.equal(alarm.speedFactor(id), 1);
  }
});

test('snare timers tick without players and scale with tickHz', () => {
  const slow = fresh(ZONE, { tickHz: 10 });
  assert.equal(slow.place('snare', { x: 5, z: 5 }), true);
  assert.equal(slow.step([hunter('a', 5, 5)]).length, 1);
  steps(slow, 24, null);
  assert.equal(slow.speedFactor('a'), 0.45);
  slow.step(undefined);
  assert.equal(slow.speedFactor('a'), 1);

  const single = fresh(ZONE, { tickHz: 1 });
  assert.equal(single.place('snare', { x: 5, z: 5 }), true);
  assert.equal(single.step([hunter('a', 5, 5)]).length, 1);
  steps(single, 2);
  assert.equal(single.speedFactor('a'), 0.45);
  single.step([]);
  assert.equal(single.speedFactor('a'), 1);

  // Omitted tickHz defaults to 20 Hz, so the snare lasts 50 ticks.
  const implicit = fresh();
  assert.equal(implicit.place('snare', { x: 5, z: 5 }), true);
  assert.equal(implicit.step([hunter('a', 5, 5)]).length, 1);
  steps(implicit, 49);
  assert.equal(implicit.speedFactor('a'), 0.45);
  implicit.step([]);
  assert.equal(implicit.speedFactor('a'), 1);
});

test('snapshot returns copies and reset clears traps and timers', () => {
  const traps = fresh(ZONE, { tickHz: 20 });
  assert.equal(traps.place('alarm', { x: 1, z: 1 }), true);
  assert.equal(traps.place('snare', { x: 5, z: 5 }), true);
  assert.equal(traps.step([hunter('a', 5, 5)]).length, 1);
  assert.equal(traps.speedFactor('a'), 0.45);
  const first = traps.snapshot();
  assert.deepEqual(first, [
    { kind: 'alarm', x: 1, z: 1, spent: false },
    { kind: 'snare', x: 5, z: 5, spent: true },
  ]);
  first[0].spent = true;
  first[0].x = 99;
  first.push({ kind: 'alarm', x: 0, z: 0, spent: false });
  assert.deepEqual(traps.snapshot(), [
    { kind: 'alarm', x: 1, z: 1, spent: false },
    { kind: 'snare', x: 5, z: 5, spent: true },
  ]);

  traps.reset();
  assert.deepEqual(traps.snapshot(), []);
  assert.equal(traps.speedFactor('a'), 1);
  traps.reset();
  assert.equal(traps.place('alarm', { x: 1, z: 1 }), true);
});

test('overlapping coverage trips both traps for one hunter in a single step', () => {
  const traps = fresh();
  assert.equal(traps.place('alarm', { x: 5, z: 5 }), true);
  assert.equal(traps.place('snare', { x: 6, z: 5 }), true);
  assert.deepEqual(traps.step([hunter('a', 5.5, 5)]), [
    { kind: 'alarm', x: 5, z: 5, playerId: 'a' },
    { kind: 'snare', x: 6, z: 5, playerId: 'a' },
  ]);
  assert.equal(traps.speedFactor('a'), 0.45);
  assert.deepEqual(traps.step([hunter('a', 5.5, 5)]), []);
});

test('each trap trips on the first active player in range', () => {
  const traps = fresh();
  assert.equal(traps.place('alarm', { x: 5, z: 5 }), true);
  assert.deepEqual(traps.step([
    hunter('far', 0, 0), hunter('b', 5, 5), hunter('c', 5, 5),
  ]), [{ kind: 'alarm', x: 5, z: 5, playerId: 'b' }]);

  const skipped = fresh();
  assert.equal(skipped.place('alarm', { x: 5, z: 5 }), true);
  assert.deepEqual(skipped.step([hunter('x', 5, 5, false), hunter('y', 5, 5)]), [
    { kind: 'alarm', x: 5, z: 5, playerId: 'y' },
  ]);
});
