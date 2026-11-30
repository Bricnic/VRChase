import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createColdEffects, coldCue } from '../src/client/cold-effects.js';

class FakeVector {
  constructor() {
    this.x = 0;
    this.y = 0;
    this.z = 0;
  }
  set(x, y, z) {
    this.x = x;
    this.y = y;
    this.z = z;
  }
}

class FakeScale extends FakeVector {
  setScalar(value) {
    this.set(value, value, value);
  }
}

class FakeColor {
  constructor(value = 0) {
    this.value = value;
  }
  set(value) {
    this.value = value;
  }
}

class FakeObject {
  constructor() {
    this.position = new FakeVector();
    this.rotation = { x: 0, y: 0, z: 0 };
    this.scale = new FakeScale();
    this.visible = true;
    this.children = [];
  }
  add(...items) {
    this.children.push(...items);
  }
  remove(item) {
    const index = this.children.indexOf(item);
    if (index >= 0) this.children.splice(index, 1);
  }
}

class FakeGeometry {
  constructor(kind, args) {
    this.kind = kind;
    this.args = args;
    this.disposed = false;
  }
  dispose() {
    this.disposed = true;
  }
}

class FakeMaterial {
  constructor(kind, options = {}) {
    this.kind = kind;
    this.color = new FakeColor(options.color ?? 0);
    this.disposed = false;
  }
  dispose() {
    this.disposed = true;
  }
}

function makeFakeThree() {
  const created = { lights: [], meshes: [], geometries: [], materials: [] };
  class Group extends FakeObject {}
  class Mesh extends FakeObject {
    constructor(geometry, material) {
      super();
      this.geometry = geometry;
      this.material = material;
      created.meshes.push(this);
    }
  }
  class PointLight extends FakeObject {
    constructor(color, intensity, distance, decay) {
      super();
      this.color = new FakeColor(color);
      this.intensity = intensity;
      this.distance = distance;
      this.decay = decay;
      this.castShadow = undefined;
      this.disposed = false;
      created.lights.push(this);
    }
    dispose() {
      this.disposed = true;
    }
  }
  const geometry = kind => class extends FakeGeometry {
    constructor(...args) {
      super(kind, args);
      created.geometries.push(this);
    }
  };
  const material = kind => class extends FakeMaterial {
    constructor(options) {
      super(kind, options);
      created.materials.push(this);
    }
  };
  return {
    created,
    THREE: {
      Group,
      Mesh,
      PointLight,
      BoxGeometry: geometry('box'),
      CylinderGeometry: geometry('cylinder'),
      ConeGeometry: geometry('cone'),
      MeshLambertMaterial: material('lambert'),
      MeshBasicMaterial: material('basic'),
      DoubleSide: 2,
    },
  };
}

class FakeScene extends FakeObject {}

function setup() {
  const { THREE, created } = makeFakeThree();
  const scene = new FakeScene();
  const effects = createColdEffects(THREE, scene);
  return { THREE, created, scene, effects };
}

function makeChase(overrides = {}) {
  return {
    round: { id: 1, phase: 'live', ticksRemaining: 400, banked: 0, catches: 0, winner: null, reason: null },
    respawning: [],
    cold: {
      heat: { h1: 75, h2: 75 },
      fire: { x: 2, z: -3, mode: 'unlit', progress: 0, beacon: false },
    },
    ...overrides,
  };
}

function groupOf(scene) {
  assert.equal(scene.children.length, 1);
  return scene.children[0];
}

function findMeshes(group) {
  const out = [];
  const walk = node => {
    for (const child of node.children) {
      if (child.geometry) out.push(child);
      walk(child);
    }
  };
  walk(group);
  return out;
}

describe('createColdEffects construction', () => {
  it('rejects missing THREE namespaces and scenes', () => {
    const { THREE } = makeFakeThree();
    assert.throws(() => createColdEffects(null, new FakeScene()), TypeError);
    assert.throws(() => createColdEffects(THREE, null), TypeError);
    assert.throws(() => createColdEffects(THREE, {}), TypeError);
  });

  it('adds one marker group with exactly one capped no-shadow light', () => {
    const { created, scene } = setup();
    assert.equal(scene.children.length, 1);
    assert.equal(created.lights.length, 1);
    const light = created.lights[0];
    assert.equal(light.castShadow, false);
    assert.ok(Number.isFinite(light.distance) && light.distance > 0 && light.distance <= 15);
    assert.ok(Number.isFinite(light.decay) && light.decay > 0);
    assert.ok(Number.isFinite(light.intensity) && light.intensity <= 2.5);
    // Warm light color in the orange range.
    assert.ok(light.color.value >= 0xff8000 && light.color.value <= 0xffc060);
  });

  it('builds a recognizable multi-part pit from graybox primitives', () => {
    const { created, scene } = setup();
    const group = groupOf(scene);
    assert.ok(findMeshes(group).length >= 10);
    const kinds = new Set(created.geometries.map(entry => entry.kind));
    assert.ok(kinds.has('box'));
    assert.ok(kinds.has('cylinder'));
    assert.ok(kinds.has('cone'));
    const materialKinds = new Set(created.materials.map(entry => entry.kind));
    assert.ok(materialKinds.has('lambert'));
    assert.ok(materialKinds.has('basic'));
  });

  it('starts hidden until a valid fire snapshot arrives', () => {
    const { scene } = setup();
    assert.equal(groupOf(scene).visible, false);
  });
});

describe('createColdEffects update', () => {
  it('hides without cold data, bad coordinates, or lobby phase', () => {
    const { scene, effects } = setup();
    const group = groupOf(scene);
    effects.update(makeChase());
    assert.equal(group.visible, true);
    for (const chase of [
      null,
      undefined,
      {},
      { round: { phase: 'live' } },
      makeChase({ cold: null }),
      makeChase({ cold: { heat: {}, fire: null } }),
      makeChase({ cold: { heat: {}, fire: { x: NaN, z: 0, mode: 'lit', progress: 1 } } }),
      makeChase({ round: { phase: 'lobby' } }),
    ]) {
      effects.update(chase);
      assert.equal(group.visible, false);
    }
  });

  it('positions the marker at the replicated fire site', () => {
    const { scene, effects } = setup();
    const group = groupOf(scene);
    effects.update(makeChase({ cold: { heat: {}, fire: { x: 4.5, z: -7.25, mode: 'lit', progress: 1, beacon: true } } }));
    assert.equal(group.visible, true);
    assert.equal(group.position.x, 4.5);
    assert.equal(group.position.z, -7.25);
  });

  it('shows clearly different unlit, lighting, lit, and cooldown states', () => {
    const { scene, effects, created } = setup();
    const group = groupOf(scene);
    const light = created.lights[0];
    const seen = {};
    for (const mode of ['unlit', 'lighting', 'lit', 'cooldown']) {
      effects.update(makeChase({
        cold: { heat: {}, fire: { x: 0, z: 0, mode, progress: mode === 'lighting' ? 0.5 : 1, beacon: mode === 'lit' } },
      }));
      const meshes = findMeshes(group);
      seen[mode] = {
        visibleMeshes: meshes.filter(entry => entry.visible !== false).length,
        light: light.intensity,
        beacon: meshes.at(-1).material.color.value,
      };
    }
    assert.equal(seen.unlit.light, 0);
    assert.ok(seen.lighting.light > 0 && seen.lighting.light < seen.lit.light);
    assert.ok(seen.lit.light > 0 && seen.lit.light <= 2.5);
    assert.ok(seen.cooldown.light > 0 && seen.cooldown.light < seen.lighting.light);
    const signatures = new Set(Object.values(seen).map(entry => JSON.stringify(entry)));
    assert.equal(signatures.size, 4);
  });

  it('grows the ignition progress marker monotonically while lighting', () => {
    const { scene, effects } = setup();
    const group = groupOf(scene);
    const heights = [];
    for (const progress of [0, 0.25, 0.5, 0.75, 1]) {
      effects.update(makeChase({ cold: { heat: {}, fire: { x: 0, z: 0, mode: 'lighting', progress, beacon: false } } }));
      const bars = findMeshes(group).filter(entry => entry.visible !== false && entry.position.x > 0.5 && entry.material.color.value === 0xffc45e);
      assert.equal(bars.length, 1);
      heights.push(bars[0].scale.y);
    }
    for (let i = 1; i < heights.length; i += 1) {
      assert.ok(heights[i] > heights[i - 1]);
    }
    effects.update(makeChase({ cold: { heat: {}, fire: { x: 0, z: 0, mode: 'lit', progress: 1, beacon: true } } }));
    const litBars = findMeshes(group).filter(entry => entry.visible !== false && entry.position.x > 0.5 && entry.material.color.value === 0xffc45e);
    assert.equal(litBars.length, 0);
  });

  it('clamps out-of-range ignition progress', () => {
    const { scene, effects } = setup();
    assert.doesNotThrow(() => {
      effects.update(makeChase({ cold: { heat: {}, fire: { x: 0, z: 0, mode: 'lighting', progress: -3, beacon: false } } }));
      effects.update(makeChase({ cold: { heat: {}, fire: { x: 0, z: 0, mode: 'lighting', progress: 99, beacon: false } } }));
      effects.update(makeChase({ cold: { heat: {}, fire: { x: 0, z: 0, mode: 'lighting', beacon: false } } }));
    });
    assert.equal(groupOf(scene).visible, true);
  });

  it('fails safe on unknown fire modes', () => {
    const { scene, effects, created } = setup();
    effects.update(makeChase({ cold: { heat: {}, fire: { x: 0, z: 0, mode: 'inferno', progress: 1, beacon: true } } }));
    assert.equal(groupOf(scene).visible, true);
    assert.equal(created.lights[0].intensity, 0);
  });

  it('renders no trap markers for untriggered traps', () => {
    const { scene, effects } = setup();
    effects.update(makeChase({
      traps: [
        { kind: 'alarm', x: 1, z: 1, spent: false },
        { kind: 'snare', x: -2, z: 3, spent: false },
      ],
    }));
    assert.equal(scene.children.length, 1);
    const childrenBefore = groupOf(scene).children.length;
    effects.update(makeChase({
      cold: { heat: {}, fire: { x: 5, z: 5, mode: 'lit', progress: 1, beacon: true } },
      traps: [{ kind: 'alarm', x: 5, z: 5, spent: false }],
    }));
    assert.equal(scene.children.length, 1);
    assert.equal(groupOf(scene).children.length, childrenBefore);
  });
});

describe('createColdEffects frame', () => {
  it('animates lit and lighting states while keeping the light capped', () => {
    const { effects, created } = setup();
    effects.update(makeChase({ cold: { heat: {}, fire: { x: 0, z: 0, mode: 'lit', progress: 1, beacon: true } } }));
    const light = created.lights[0];
    const samples = new Set();
    for (let time = 0; time < 2000; time += 100) {
      effects.frame(time);
      assert.ok(light.intensity > 0 && light.intensity <= 2.5);
      samples.add(light.intensity.toFixed(4));
    }
    assert.ok(samples.size > 1);
    effects.update(makeChase({ cold: { heat: {}, fire: { x: 0, z: 0, mode: 'lighting', progress: 0.4, beacon: false } } }));
    assert.doesNotThrow(() => {
      for (let time = 0; time < 1000; time += 100) effects.frame(time);
    });
    assert.ok(light.intensity > 0 && light.intensity <= 2.5);
  });

  it('is a cheap no-op when hidden or given bad timestamps', () => {
    const { effects, created } = setup();
    const light = created.lights[0];
    assert.doesNotThrow(() => {
      effects.frame(100);
      effects.frame(NaN);
      effects.frame(undefined);
    });
    assert.equal(light.intensity, 0);
    effects.update(makeChase({ cold: { heat: {}, fire: { x: 0, z: 0, mode: 'unlit', progress: 0, beacon: false } } }));
    assert.doesNotThrow(() => effects.frame(500));
    assert.equal(light.intensity, 0);
  });
});

describe('createColdEffects dispose', () => {
  it('removes the marker, releases resources, and is idempotent', () => {
    const { scene, effects, created } = setup();
    effects.update(makeChase({ cold: { heat: {}, fire: { x: 0, z: 0, mode: 'lit', progress: 1, beacon: true } } }));
    effects.dispose();
    assert.equal(scene.children.length, 0);
    assert.ok(created.geometries.length > 0 && created.geometries.every(entry => entry.disposed));
    assert.ok(created.materials.length > 0 && created.materials.every(entry => entry.disposed));
    assert.ok(created.lights.every(entry => entry.disposed));
    assert.doesNotThrow(() => effects.dispose());
    assert.doesNotThrow(() => {
      effects.update(makeChase());
      effects.frame(100);
    });
    assert.equal(scene.children.length, 0);
  });
});

describe('coldCue', () => {
  it('stays quiet without a live cold round', () => {
    assert.equal(coldCue(null, 'h1'), '');
    assert.equal(coldCue(undefined, 'h1'), '');
    assert.equal(coldCue({}, 'h1'), '');
    assert.equal(coldCue(makeChase({ round: { phase: 'lobby' } }), 'h1'), '');
    assert.equal(coldCue(makeChase({ round: { phase: 'setup' } }), 'h1'), '');
    assert.equal(coldCue(makeChase({ round: { phase: 'results', winner: 'hunters', reason: 'banked' } }), 'h1'), '');
    assert.equal(coldCue(makeChase({ cold: null }), 'h1'), '');
    assert.equal(coldCue({ round: { phase: 'live' }, respawning: [] }, 'h1'), '');
  });

  it('reports a cold collapse while respawning or at zero heat', () => {
    assert.match(coldCue(makeChase({ respawning: ['h1'] }), 'h1'), /collaps|cold/i);
    const zeroHeat = makeChase({ cold: { heat: { h1: 0 }, fire: { x: 0, z: 0, mode: 'lit', progress: 1, beacon: true } } });
    assert.match(coldCue(zeroHeat, 'h1'), /collaps|cold/i);
    assert.doesNotMatch(coldCue(makeChase({ respawning: ['h2'] }), 'h1'), /collaps/i);
  });

  it('warns freezing hunters before chilly ones', () => {
    const freezing = makeChase({ cold: { heat: { h1: 10 }, fire: { x: 0, z: 0, mode: 'unlit', progress: 0, beacon: false } } });
    assert.match(coldCue(freezing, 'h1'), /freez/i);
    assert.match(coldCue(freezing, 'h1'), /campfire/i);
    const chilly = makeChase({ cold: { heat: { h1: 40 }, fire: { x: 0, z: 0, mode: 'unlit', progress: 0, beacon: false } } });
    assert.match(coldCue(chilly, 'h1'), /cold/i);
    assert.match(coldCue(chilly, 'h1'), /campfire/i);
  });

  it('names the fire state for warm hunters', () => {
    for (const [mode, pattern] of [
      ['unlit', /light/i],
      ['lighting', /lighting|stay close/i],
      ['lit', /lit|warm/i],
      ['cooldown', /fading|relight/i],
    ]) {
      const chase = makeChase({ cold: { heat: { h1: 80 }, fire: { x: 0, z: 0, mode, progress: 0.5, beacon: mode === 'lit' } } });
      assert.match(coldCue(chase, 'h1'), pattern, `mode ${mode}`);
    }
  });

  it('prioritizes collapse and freezing cues over fire status', () => {
    const collapsed = makeChase({
      respawning: ['h1'],
      cold: { heat: { h1: 80 }, fire: { x: 0, z: 0, mode: 'lit', progress: 1, beacon: true } },
    });
    assert.match(coldCue(collapsed, 'h1'), /collaps/i);
    const freezingLit = makeChase({
      cold: { heat: { h1: 5 }, fire: { x: 0, z: 0, mode: 'lit', progress: 1, beacon: true } },
    });
    assert.match(coldCue(freezingLit, 'h1'), /freez/i);
  });

  it('keeps cue copy short and gameplay-only', () => {
    const chase = makeChase({
      round: { ...makeChase().round, ticksRemaining: 987654 },
      cold: {
        heat: { h1: 12.345 },
        fire: { x: 12.345, z: -67.89, mode: 'lighting', progress: 0.5, beacon: false },
      },
    });
    const cue = coldCue(chase, 'h1');
    assert.ok(cue.length > 0 && cue.length <= 100);
    assert.ok(!cue.includes('987654'), 'cue must not leak tick counts');
    assert.ok(!cue.includes('12.345'), 'cue must not leak coordinates');
    assert.ok(!cue.includes('-67.89'), 'cue must not leak coordinates');
    assert.ok(!cue.includes('h1'), 'cue must not leak player IDs');
    const warmLit = coldCue(makeChase({ cold: { heat: { h1: 90 }, fire: { x: 1, z: 2, mode: 'lit', progress: 1, beacon: true } } }), 'h1');
    assert.ok(warmLit.length <= 100);
  });

  it('returns an empty string for unknown fire modes when warm', () => {
    const chase = makeChase({ cold: { heat: { h1: 90 }, fire: { x: 0, z: 0, mode: 'inferno', progress: 1, beacon: true } } });
    assert.equal(coldCue(chase, 'h1'), '');
  });
});
