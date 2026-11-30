import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  CHASE_FAR, CHASE_NEAR, FIRE_FAR, FIRE_NEAR, HUNTED_ON,
  chaseLevelFor, createGameAudio, fireLevelFor, nearestHuntingDistance, proximityLevel,
} from '../src/client/audio.js';

describe('proximityLevel', () => {
  it('is 1 inside near, 0 beyond far, linear between', () => {
    assert.equal(proximityLevel(0, CHASE_NEAR, CHASE_FAR), 1);
    assert.equal(proximityLevel(CHASE_NEAR, CHASE_NEAR, CHASE_FAR), 1);
    assert.equal(proximityLevel(CHASE_FAR, CHASE_NEAR, CHASE_FAR), 0);
    assert.equal(proximityLevel(99, CHASE_NEAR, CHASE_FAR), 0);
    assert.equal(proximityLevel((CHASE_NEAR + CHASE_FAR) / 2, CHASE_NEAR, CHASE_FAR), 0.5);
  });

  it('ignores non-finite distances', () => {
    assert.equal(proximityLevel(NaN, 1, 2), 0);
    assert.equal(proximityLevel(undefined, 1, 2), 0);
  });
});

describe('nearestHuntingDistance', () => {
  const self = { x: 0, z: 0 };
  it('considers only actively engaging monsters', () => {
    const monsters = [
      { kind: 'brute', x: 2, z: 0, mode: 'searching' },
      { kind: 'dog', x: 20, z: 0, mode: 'hunting' },
      { kind: 'skeleton', x: 7, z: 0, mode: 'attacking' },
    ];
    assert.equal(nearestHuntingDistance(monsters, self), 7);
  });

  it('counts leaping as engaging and skips malformed entries', () => {
    const monsters = [null, { kind: 'dog', mode: 'leaping' }, { kind: 'dog', x: 5, z: 0, mode: 'leaping' }];
    assert.equal(nearestHuntingDistance(monsters, self), 5);
  });

  it('returns Infinity without a valid self or engaging monster', () => {
    assert.equal(nearestHuntingDistance([{ x: 1, z: 0, mode: 'hunting' }], null), Infinity);
    assert.equal(nearestHuntingDistance([{ x: 1, z: 0, mode: 'fleeing' }], self), Infinity);
    assert.equal(nearestHuntingDistance([], self), Infinity);
  });
});

describe('chaseLevelFor', () => {
  it('scales volume by proximity', () => {
    const self = { x: 0, z: 0 };
    assert.equal(chaseLevelFor([{ x: 1, z: 0, mode: 'hunting' }], self), 1);
    assert.equal(chaseLevelFor([{ x: 99, z: 0, mode: 'hunting' }], self), 0);
    assert.equal(chaseLevelFor([{ x: 1, z: 0, mode: 'searching' }], self), 0);
  });
});

describe('fireLevelFor', () => {
  it('is silent unless the fire is lighting or lit', () => {
    assert.equal(fireLevelFor({ x: 0, z: 0, mode: 'unlit' }, { x: 0, z: 0 }), 0);
    assert.equal(fireLevelFor(null, { x: 0, z: 0 }), 0);
    assert.ok(fireLevelFor({ x: 0, z: 0, mode: 'lit' }, { x: 0, z: 0 }) > 0);
  });

  it('scales by distance and quiets the lighting phase', () => {
    const self = { x: 0, z: 0 };
    const lit = { x: FIRE_NEAR, z: 0, mode: 'lit' };
    assert.equal(fireLevelFor(lit, self), 1);
    assert.equal(fireLevelFor({ ...lit, x: FIRE_FAR }, self), 0);
    assert.ok(fireLevelFor({ ...lit, mode: 'lighting' }, self) < 1);
  });

  it('gives hosts a fixed bed without a position', () => {
    assert.equal(fireLevelFor({ x: 1, z: 2, mode: 'lit' }, null), 0.5);
  });
});

function param() {
  return {
    value: 0,
    setValueAtTime(value) { this.value = value; },
    linearRampToValueAtTime() {},
    exponentialRampToValueAtTime() {},
    setTargetAtTime(value) { this.value = value; },
  };
}

function createFakeContext() {
  const calls = { oscillators: 0, sources: 0, started: 0 };
  const context = {
    state: 'running',
    currentTime: 0,
    sampleRate: 48000,
    destination: {},
    calls,
    createGain: () => ({ gain: param(), connect() {} }),
    createBufferSource: () => {
      calls.sources++;
      return { buffer: null, loop: false, playbackRate: param(), connect() {}, start() { calls.started++; } };
    },
    createOscillator: () => {
      calls.oscillators++;
      return { type: '', frequency: param(), connect() {}, start() {}, stop() {} };
    },
    createBuffer: (channels, frames) => ({ getChannelData: () => new Float32Array(frames) }),
    createBiquadFilter: () => ({ type: '', frequency: param(), connect() {} }),
    createDynamicsCompressor: () => ({ connect() {} }),
    decodeAudioData: async bytes => ({ bytes }),
    resume: async () => {},
    close: async () => {},
  };
  return context;
}

async function flush(times = 10) {
  for (let i = 0; i < times; i++) await Promise.resolve();
}

describe('createGameAudio', () => {
  it('creates the context once and plays synth without samples', () => {
    let created = 0;
    const audio = createGameAudio({ createContext: () => (created++, createFakeContext()) });
    audio.unlock();
    audio.unlock();
    assert.equal(created, 1);
    audio.play('win');
    audio.play('unknown-preset');
  });

  it('ignores playback before unlock', () => {
    const audio = createGameAudio({ createContext: () => { throw new Error('no webaudio'); } });
    audio.unlock();
    audio.play('win');
    audio.step();
    audio.growl();
    audio.setChase(1);
  });

  it('decodes samples and plays them back', async () => {
    const fetched = [];
    const context = createFakeContext();
    const audio = createGameAudio({
      samples: { click: 'click-url' },
      createContext: () => context,
      fetchBuffer: async url => (fetched.push(url), new ArrayBuffer(8)),
    });
    audio.unlock();
    await flush();
    assert.deepEqual(fetched, ['click-url']);
    audio.play('click');
    assert.equal(context.calls.started, 1);
  });

  it('round-robins footsteps and ramps the chase loop', async () => {
    const context = createFakeContext();
    const gains = [];
    const sourceContext = {
      ...context,
      createGain: () => {
        const node = context.createGain();
        gains.push(node.gain);
        return node;
      },
    };
    const audio = createGameAudio({
      samples: { chase: 'chase-url' },
      steps: ['step-a', 'step-b'],
      createContext: () => sourceContext,
      fetchBuffer: async () => new ArrayBuffer(8),
    });
    audio.unlock();
    await flush();
    audio.step();
    audio.step();
    audio.step();
    assert.equal(context.calls.started, 4); // loop + 3 steps
    audio.setChase(2);
    audio.setChase(-1);
    audio.setChase(0.5);
  });

  it('toggles mute and survives dispose', () => {
    const audio = createGameAudio({ createContext: createFakeContext });
    assert.equal(audio.isMuted(), false);
    audio.unlock();
    audio.setMuted(true);
    assert.equal(audio.isMuted(), true);
    audio.dispose();
    audio.play('win');
    audio.setMuted(false);
  });
});

assert.ok(HUNTED_ON > 0 && HUNTED_ON < 1);
