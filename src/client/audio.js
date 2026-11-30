// Unified game audio: sample one-shots, synthesized stingers, and three
// continuous beds (cave ambience, chase score, fire crackle). The engine
// owns the single AudioContext; asset URLs are passed in so this module
// stays import-safe under Node for tests.

export const CHASE_MODES = new Set(['hunting', 'leaping', 'attacking']);
export const CHASE_NEAR = 3;
export const CHASE_FAR = 16;
export const FIRE_NEAR = 4;
export const FIRE_FAR = 14;
export const HUNTED_ON = 0.15;

const LOOP_DEFS = {
  ambient: { max: 0.32, tau: 0.8 },
  chase: { max: 0.5, tau: 0.35 },
  fire: { max: 0.42, tau: 0.5 },
};
const SFX_GAIN = {
  click: 0.5, confirm: 0.6, error: 0.5, pickup: 0.7, drop: 0.55,
  bank: 0.8, caught: 0.9, roundstart: 0.7, begin: 0.75, monsterplace: 0.7,
  trapplace: 0.6, hit: 0.8, flail: 0.4, growl: 0.85, step: 0.42,
  win: 0.7, lose: 0.7, ignite: 0.6, alarm: 0.8, snare: 0.8, dog: 0.9,
};

// 1 at or inside `near`, 0 at or beyond `far`, linear between.
export function proximityLevel(distance, near, far) {
  if (!Number.isFinite(distance)) return 0;
  if (distance <= near) return 1;
  if (distance >= far) return 0;
  return (far - distance) / (far - near);
}

export function nearestHuntingDistance(monsters, self) {
  if (!self || !Number.isFinite(self.x) || !Number.isFinite(self.z)) return Infinity;
  let nearest = Infinity;
  for (const monster of monsters ?? []) {
    if (!monster || !CHASE_MODES.has(monster.mode)) continue;
    if (!Number.isFinite(monster.x) || !Number.isFinite(monster.z)) continue;
    nearest = Math.min(nearest, Math.hypot(monster.x - self.x, monster.z - self.z));
  }
  return nearest;
}

export function chaseLevelFor(monsters, self) {
  return proximityLevel(nearestHuntingDistance(monsters, self), CHASE_NEAR, CHASE_FAR);
}

export function fireLevelFor(fire, self) {
  if (!fire || typeof fire !== 'object') return 0;
  if (fire.mode !== 'lit' && fire.mode !== 'lighting') return 0;
  const base = fire.mode === 'lit' ? 1 : 0.3;
  if (!self || !Number.isFinite(fire.x) || !Number.isFinite(fire.z)) return base * 0.5;
  return base * proximityLevel(Math.hypot(fire.x - self.x, fire.z - self.z), FIRE_NEAR, FIRE_FAR);
}

function connect(node, ...rest) {
  return rest.reduce((input, output) => (input.connect(output), output), node);
}

function blip(context, master, { type = 'triangle', frequency = 440, at = 0, length = 0.12,
    gain = 0.12, slideTo = null } = {}) {
  const start = context.currentTime + at;
  const source = context.createOscillator();
  const envelope = context.createGain();
  source.type = type;
  source.frequency.setValueAtTime(frequency, start);
  if (slideTo !== null) source.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), start + length);
  envelope.gain.setValueAtTime(0.001, start);
  envelope.gain.linearRampToValueAtTime(gain, start + 0.015);
  envelope.gain.exponentialRampToValueAtTime(0.001, start + length);
  connect(source, envelope, master);
  source.onended = () => { source.disconnect(); envelope.disconnect(); };
  source.start(start);
  source.stop(start + length + 0.02);
}

function noiseBurst(context, master, { at = 0, length = 0.4, gain = 0.2, from = 400, to = 4000 } = {}) {
  const start = context.currentTime + at;
  const frames = Math.max(1, Math.floor(context.sampleRate * length));
  const buffer = context.createBuffer(1, frames, context.sampleRate);
  const wave = buffer.getChannelData(0);
  for (let i = 0; i < frames; i++) wave[i] = (Math.random() * 2 - 1) * (1 - i / frames);
  const source = context.createBufferSource();
  const filter = context.createBiquadFilter();
  const envelope = context.createGain();
  source.buffer = buffer;
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(from, start);
  filter.frequency.exponentialRampToValueAtTime(to, start + length);
  envelope.gain.value = gain;
  connect(source, filter, envelope, master);
  source.onended = () => { source.disconnect(); filter.disconnect(); envelope.disconnect(); };
  source.start(start);
}

// Oscillator/noise presets. The alarm, snare, and dog recipes are the
// original trap sounds, kept identical so existing behavior is preserved.
const SYNTH = {
  error(context, master) {
    blip(context, master, { type: 'square', frequency: 138, length: 0.16, gain: 0.1 });
    blip(context, master, { type: 'square', frequency: 104, at: 0.14, length: 0.22, gain: 0.1 });
  },
  win(context, master) {
    [523.25, 659.25, 783.99, 1046.5].forEach((frequency, index) =>
      blip(context, master, { frequency, at: index * 0.11, length: 0.3, gain: 0.11 }));
  },
  lose(context, master) {
    [440, 349.23, 293.66, 220].forEach((frequency, index) =>
      blip(context, master, { type: 'sine', frequency, at: index * 0.16, length: 0.32, gain: 0.12 }));
  },
  ignite(context, master) {
    noiseBurst(context, master, { length: 0.45, gain: 0.22, from: 300, to: 5200 });
  },
  alarm(context, master) {
    [740, 980].forEach((frequency, index) =>
      blip(context, master, { frequency, at: index * 0.12, length: 0.11, gain: 0.12 }));
  },
  snare(context, master) {
    [245, 155].forEach((frequency, index) =>
      blip(context, master, { frequency, at: index * 0.12, length: 0.11, gain: 0.12 }));
  },
  dog(context, master) {
    const start = context.currentTime;
    const frames = Math.floor(context.sampleRate * 0.25);
    const buffer = context.createBuffer(1, frames, context.sampleRate);
    const wave = buffer.getChannelData(0);
    for (let i = 0; i < frames; i++) {
      const t = i / context.sampleRate;
      const low = Math.sin(2 * Math.PI * (168 * t - 180 * t * t));
      wave[i] = (0.72 * low + 0.32 * (Math.random() * 2 - 1)) * Math.min(1, t * 100) * Math.exp(-15 * t);
    }
    const source = context.createBufferSource();
    const gain = context.createGain();
    source.buffer = buffer;
    gain.gain.value = 0.2;
    connect(source, gain, master);
    source.onended = () => { source.disconnect(); gain.disconnect(); };
    source.start(start);
  },
};

const defaultContext = () => new globalThis.AudioContext();
const defaultFetch = url => fetch(url).then(response => {
  if (!response.ok) throw new Error(`Audio ${response.status} for ${url}`);
  return response.arrayBuffer();
});

export function createGameAudio({ samples = {}, steps = [], growls = [],
    createContext = defaultContext, fetchBuffer = defaultFetch } = {}) {
  let context = null;
  let master = null;
  let muted = false;
  const buffers = new Map();
  const loops = new Map();
  const wanted = { ambient: 0, chase: 0, fire: 0 };
  let stepIndex = 0;

  function ramp(param, value, tau) {
    try {
      param.setTargetAtTime(value, context.currentTime, tau);
    } catch {
      try { param.value = value; } catch { /* Headless stub. */ }
    }
  }

  function syncLoops() {
    if (!context || context.state !== 'running') return;
    for (const [name, def] of Object.entries(LOOP_DEFS)) {
      const buffer = buffers.get(name);
      if (!buffer || !samples[name]) continue;
      let node = loops.get(name);
      if (!node) {
        try {
          const source = context.createBufferSource();
          const gain = context.createGain();
          source.buffer = buffer;
          source.loop = true;
          gain.gain.value = 0;
          connect(source, gain, master);
          source.start();
          node = { source, gain };
          loops.set(name, node);
        } catch { return; }
      }
      ramp(node.gain.gain, wanted[name] * def.max, def.tau);
    }
  }

  function decodeAll() {
    for (const [name, url] of Object.entries(samples)) {
      if (!url || buffers.has(name)) continue;
      Promise.resolve()
        .then(() => fetchBuffer(url))
        .then(bytes => context.decodeAudioData(bytes))
        .then(buffer => {
          buffers.set(name, buffer);
          syncLoops();
        })
        .catch(() => { /* Missing samples stay silent; synth still works. */ });
    }
    for (const url of [...steps, ...growls]) {
      if (!url || buffers.has(url)) continue;
      Promise.resolve()
        .then(() => fetchBuffer(url))
        .then(bytes => context.decodeAudioData(bytes))
        .then(buffer => buffers.set(url, buffer))
        .catch(() => {});
    }
  }

  function oneShot(key, gain, rate) {
    const buffer = buffers.get(key);
    if (!buffer) return;
    try {
      const source = context.createBufferSource();
      const envelope = context.createGain();
      source.buffer = buffer;
      if (Number.isFinite(rate) && rate > 0) source.playbackRate.value = rate;
      envelope.gain.value = gain;
      connect(source, envelope, master);
      source.onended = () => { source.disconnect(); envelope.disconnect(); };
      source.start();
    } catch { /* Ignore races with dispose. */ }
  }

  return {
    unlock() {
      if (context) {
        if (context.state === 'suspended') void context.resume().then(syncLoops).catch(() => {});
        else syncLoops();
        return;
      }
      try {
        context = createContext();
      } catch { return; }
      try {
        master = context.createGain();
        const glue = context.createDynamicsCompressor();
        master.gain.value = muted ? 0 : 0.9;
        connect(master, glue, context.destination);
      } catch {
        context = master = null;
        return;
      }
      decodeAll();
      if (context.state === 'suspended') void context.resume().then(syncLoops).catch(() => {});
      else syncLoops();
    },
    play(name, { gain = 1, rate = 1 } = {}) {
      if (!context || context.state !== 'running' || !master) return;
      const recipe = SYNTH[name];
      if (recipe) {
        try { recipe(context, master); } catch { /* Ignore races with dispose. */ }
        return;
      }
      if (!samples[name]) return;
      oneShot(name, (SFX_GAIN[name] ?? 0.6) * gain, rate);
    },
    step() {
      if (!steps.length) return;
      const url = steps[stepIndex++ % steps.length];
      if (!context || context.state !== 'running' || !master) return;
      oneShot(url, SFX_GAIN.step, 0.92 + Math.random() * 0.16);
    },
    growl() {
      if (!growls.length) return;
      const url = growls[Math.floor(Math.random() * growls.length)];
      if (!context || context.state !== 'running' || !master) return;
      oneShot(url, SFX_GAIN.growl, 0.9 + Math.random() * 0.2);
    },
    setChase(level) {
      wanted.chase = Math.max(0, Math.min(1, Number(level) || 0));
      syncLoops();
    },
    setFire(level) {
      wanted.fire = Math.max(0, Math.min(1, Number(level) || 0));
      syncLoops();
    },
    setAmbience(on) {
      wanted.ambient = on ? 1 : 0;
      syncLoops();
    },
    setMuted(mute) {
      muted = Boolean(mute);
      if (master) ramp(master.gain, muted ? 0 : 0.9, 0.05);
    },
    isMuted: () => muted,
    dispose() {
      try { void context?.close()?.catch(() => {}); } catch { /* Already gone. */ }
      context = master = null;
      buffers.clear();
      loops.clear();
    },
  };
}
