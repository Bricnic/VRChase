import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRound } from '../src/host/round.js';

test('start requires enough hunters and stays in lobby otherwise', () => {
  const round = createRound({ durationTicks: 3, minHunters: 2 });
  assert.deepEqual(round.snapshot(), {
    id: 0, phase: 'lobby', ticksRemaining: 3, banked: 0, catches: 0, winner: null, reason: null,
  });
  assert.equal(round.start(1), false);
  assert.equal(round.start(0), false);
  assert.deepEqual(round.snapshot(), {
    id: 0, phase: 'lobby', ticksRemaining: 3, banked: 0, catches: 0, winner: null, reason: null,
  });
  assert.equal(round.start(2), true);
  assert.deepEqual(round.snapshot(), {
    id: 1, phase: 'live', ticksRemaining: 3, banked: 0, catches: 0, winner: null, reason: null,
  });
});

test('duplicate start while live fails without resetting the round', () => {
  const round = createRound({ durationTicks: 3 });
  assert.equal(round.start(2), true);
  assert.equal(round.recordCatch(), true);
  round.step();
  assert.equal(round.start(2), false);
  assert.equal(round.start(4), false);
  assert.deepEqual(round.snapshot(), {
    id: 1, phase: 'live', ticksRemaining: 2, banked: 0, catches: 1, winner: null, reason: null,
  });
});

test('catches score during a live round and bank ends it for the hunters', () => {
  const round = createRound({ durationTicks: 5 });
  assert.equal(round.recordCatch(), false);
  assert.equal(round.recordBank(), false);
  assert.equal(round.start(2), true);
  assert.equal(round.recordCatch(), true);
  assert.equal(round.recordCatch(), true);
  assert.equal(round.snapshot().catches, 2);
  assert.equal(round.recordBank(), true);
  assert.deepEqual(round.snapshot(), {
    id: 1, phase: 'results', ticksRemaining: 5, banked: 1, catches: 2, winner: 'hunters', reason: 'banked',
  });
});

test('stepping through every tick times out for the dungeon master', () => {
  const round = createRound({ durationTicks: 3 });
  assert.equal(round.start(2), true);
  assert.equal(round.recordCatch(), true);
  round.step();
  assert.equal(round.snapshot().phase, 'live');
  round.step();
  assert.equal(round.snapshot().phase, 'live');
  round.step();
  assert.deepEqual(round.snapshot(), {
    id: 1, phase: 'results', ticksRemaining: 0, banked: 0, catches: 1, winner: 'dm', reason: 'timeout',
  });
  round.step();
  assert.deepEqual(round.snapshot(), {
    id: 1, phase: 'results', ticksRemaining: 0, banked: 0, catches: 1, winner: 'dm', reason: 'timeout',
  });
});

test('bank and catch are single-round actions with no double bank', () => {
  const round = createRound({ durationTicks: 4 });
  assert.equal(round.start(2), true);
  assert.equal(round.recordBank(), true);
  assert.equal(round.recordBank(), false);
  assert.equal(round.recordCatch(), false);
  assert.deepEqual(round.snapshot(), {
    id: 1, phase: 'results', ticksRemaining: 4, banked: 1, catches: 0, winner: 'hunters', reason: 'banked',
  });
});

test('starting again from results resets values and increments the round id', () => {
  const round = createRound({ durationTicks: 2 });
  assert.equal(round.start(2), true);
  assert.equal(round.recordCatch(), true);
  assert.equal(round.recordBank(), true);
  assert.equal(round.start(0), false);
  assert.equal(round.snapshot().id, 1);
  assert.equal(round.start(1), true);
  assert.deepEqual(round.snapshot(), {
    id: 2, phase: 'live', ticksRemaining: 2, banked: 0, catches: 0, winner: null, reason: null,
  });
  round.step();
  round.step();
  assert.equal(round.snapshot().reason, 'timeout');
  assert.equal(round.start(3), true);
  assert.deepEqual(round.snapshot(), {
    id: 3, phase: 'live', ticksRemaining: 2, banked: 0, catches: 0, winner: null, reason: null,
  });
});

test('constructor rejects a non-positive tick budget', () => {
  assert.throws(() => createRound({ durationTicks: 0 }), RangeError);
  assert.throws(() => createRound({}), RangeError);
  assert.throws(() => createRound({ durationTicks: 10, minHunters: 0 }), RangeError);
});
