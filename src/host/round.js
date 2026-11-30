import { MIN_HUNTERS } from '../shared/chase-layout.js';

export function createRound({ durationTicks, minHunters = MIN_HUNTERS, bankTarget = 1 } = {}) {
  if (!Number.isSafeInteger(durationTicks) || durationTicks < 1) {
    throw new RangeError('durationTicks must be an integer >= 1');
  }
  if (!Number.isSafeInteger(minHunters) || minHunters < 1) {
    throw new RangeError('minHunters must be an integer >= 1');
  }

  let id = 0;
  let phase = 'lobby';
  let ticksRemaining = durationTicks;
  let banked = 0;
  let catches = 0;
  let winner = null;
  let reason = null;

  function start(hunterCount) {
    if (phase === 'live') return false;
    if (typeof hunterCount !== 'number' || !Number.isFinite(hunterCount)) return false;
    if (hunterCount < minHunters) return false;
    id += 1;
    phase = 'live';
    ticksRemaining = durationTicks;
    banked = 0;
    catches = 0;
    winner = null;
    reason = null;
    return true;
  }

  function step() {
    if (phase !== 'live') return;
    if (ticksRemaining > 0) ticksRemaining -= 1;
    if (ticksRemaining <= 0) {
      ticksRemaining = 0;
      phase = 'results';
      winner = 'dm';
      reason = 'timeout';
    }
  }

  function recordCatch() {
    if (phase !== 'live') return false;
    catches += 1;
    return true;
  }

  function recordBank() {
    if (phase !== 'live') return false;
    banked++;
    if (banked < bankTarget) return true;
    phase = 'results';
    winner = 'hunters';
    reason = 'banked';
    return true;
  }

  function snapshot() {
    return { id, phase, ticksRemaining, banked, catches, winner, reason };
  }

  return { start, step, recordCatch, recordBank, snapshot };
}
