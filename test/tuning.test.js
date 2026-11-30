import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_TUNING, validateTuning } from '../src/shared/tuning.js';

describe('DEFAULT_TUNING', () => {
  it('matches the framework defaults', () => {
    assert.deepEqual(DEFAULT_TUNING, {
      tickHz: 20,
      walkSpeed: 3,
      playerRadius: 0.25,
      maxHunters: 4,
      inputTimeoutMs: 400,
    });
  });

  it('is frozen', () => {
    assert.equal(Object.isFrozen(DEFAULT_TUNING), true);
  });
});

describe('validateTuning', () => {
  it('returns defaults when called with no overrides', () => {
    assert.deepEqual(validateTuning(), { ...DEFAULT_TUNING });
  });

  it('returns defaults for an empty object', () => {
    assert.deepEqual(validateTuning({}), { ...DEFAULT_TUNING });
  });

  it('returns a new object that does not alias the defaults', () => {
    const result = validateTuning();
    assert.notEqual(result, DEFAULT_TUNING);
    result.tickHz = 60;
    assert.equal(DEFAULT_TUNING.tickHz, 20);
  });

  it('applies valid overrides', () => {
    const result = validateTuning({
      tickHz: 60,
      walkSpeed: 5.5,
      playerRadius: 0.5,
      maxHunters: 8,
      inputTimeoutMs: 1000,
    });
    assert.deepEqual(result, {
      tickHz: 60,
      walkSpeed: 5.5,
      playerRadius: 0.5,
      maxHunters: 8,
      inputTimeoutMs: 1000,
    });
  });

  it('accepts boundary values', () => {
    const result = validateTuning({
      tickHz: 1,
      walkSpeed: 0.1,
      playerRadius: 0.05,
      maxHunters: 1,
      inputTimeoutMs: 0,
    });
    assert.equal(result.tickHz, 1);
    assert.equal(result.walkSpeed, 0.1);
    assert.equal(result.playerRadius, 0.05);
    assert.equal(result.maxHunters, 1);
    assert.equal(result.inputTimeoutMs, 0);

    const upper = validateTuning({
      tickHz: 120,
      walkSpeed: 20,
      playerRadius: 2,
      maxHunters: 16,
      inputTimeoutMs: 10000,
    });
    assert.equal(upper.tickHz, 120);
    assert.equal(upper.walkSpeed, 20);
    assert.equal(upper.playerRadius, 2);
    assert.equal(upper.maxHunters, 16);
    assert.equal(upper.inputTimeoutMs, 10000);
  });

  it('leaves unspecified keys at their defaults', () => {
    const result = validateTuning({ tickHz: 30 });
    assert.equal(result.tickHz, 30);
    assert.equal(result.walkSpeed, DEFAULT_TUNING.walkSpeed);
    assert.equal(result.playerRadius, DEFAULT_TUNING.playerRadius);
    assert.equal(result.maxHunters, DEFAULT_TUNING.maxHunters);
    assert.equal(result.inputTimeoutMs, DEFAULT_TUNING.inputTimeoutMs);
  });

  it('rejects unknown keys', () => {
    assert.throws(() => validateTuning({ unknownKey: 1 }), TypeError);
    assert.throws(() => validateTuning({ tickHz: 30, bogus: 1 }), TypeError);
  });

  it('rejects non-object overrides', () => {
    assert.throws(() => validateTuning(null), TypeError);
    assert.throws(() => validateTuning(42), TypeError);
    assert.throws(() => validateTuning('tickHz'), TypeError);
    assert.throws(() => validateTuning([]), TypeError);
  });

  it('rejects non-numeric and non-finite values', () => {
    assert.throws(() => validateTuning({ tickHz: '60' }), TypeError);
    assert.throws(() => validateTuning({ walkSpeed: null }), TypeError);
    assert.throws(() => validateTuning({ playerRadius: true }), TypeError);
    assert.throws(() => validateTuning({ maxHunters: '4' }), TypeError);
    assert.throws(() => validateTuning({ inputTimeoutMs: undefined }), TypeError);
    assert.throws(() => validateTuning({ tickHz: Number.NaN }), TypeError);
    assert.throws(() => validateTuning({ walkSpeed: Number.POSITIVE_INFINITY }), TypeError);
    assert.throws(() => validateTuning({ playerRadius: Number.NEGATIVE_INFINITY }), TypeError);
  });

  it('rejects non-integers for integer settings', () => {
    assert.throws(() => validateTuning({ tickHz: 20.5 }), TypeError);
    assert.throws(() => validateTuning({ maxHunters: 2.5 }), TypeError);
  });

  it('rejects out-of-range values', () => {
    assert.throws(() => validateTuning({ tickHz: 0 }), RangeError);
    assert.throws(() => validateTuning({ tickHz: 121 }), RangeError);
    assert.throws(() => validateTuning({ walkSpeed: 0 }), RangeError);
    assert.throws(() => validateTuning({ walkSpeed: 21 }), RangeError);
    assert.throws(() => validateTuning({ playerRadius: 0 }), RangeError);
    assert.throws(() => validateTuning({ playerRadius: 3 }), RangeError);
    assert.throws(() => validateTuning({ maxHunters: 0 }), RangeError);
    assert.throws(() => validateTuning({ maxHunters: 17 }), RangeError);
    assert.throws(() => validateTuning({ inputTimeoutMs: -1 }), RangeError);
    assert.throws(() => validateTuning({ inputTimeoutMs: 10001 }), RangeError);
  });

  it('does not mutate the defaults on failure', () => {
    const before = { ...DEFAULT_TUNING };
    assert.throws(() => validateTuning({ tickHz: 9999 }), RangeError);
    assert.throws(() => validateTuning({ nope: 1 }), TypeError);
    assert.deepEqual({ ...DEFAULT_TUNING }, before);
  });
});
