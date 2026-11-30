export const DEFAULT_TUNING = Object.freeze({
  tickHz: 20,
  walkSpeed: 3,
  playerRadius: 0.25,
  maxHunters: 4,
  inputTimeoutMs: 400,
});

const BOUNDS = {
  tickHz: { min: 1, max: 120, integer: true },
  walkSpeed: { min: 0.1, max: 20, integer: false },
  playerRadius: { min: 0.05, max: 2, integer: false },
  maxHunters: { min: 1, max: 16, integer: true },
  inputTimeoutMs: { min: 0, max: 10000, integer: false },
};

function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function validateTuning(overrides = {}) {
  if (!isRecord(overrides)) {
    throw new TypeError('tuning overrides must be an object');
  }
  for (const key of Object.keys(overrides)) {
    if (!(key in DEFAULT_TUNING)) {
      throw new TypeError(`unknown tuning key: ${key}`);
    }
  }
  const result = { ...DEFAULT_TUNING };
  for (const [key, value] of Object.entries(overrides)) {
    const { min, max, integer } = BOUNDS[key];
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      throw new TypeError(`${key} must be a finite number`);
    }
    if (integer && !Number.isInteger(value)) {
      throw new TypeError(`${key} must be an integer`);
    }
    if (value < min || value > max) {
      throw new RangeError(`${key} must be between ${min} and ${max}`);
    }
    result[key] = value;
  }
  return result;
}
