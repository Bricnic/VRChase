import * as THREE from 'three';
import { TRAP_TRIGGER_RADIUS } from '../shared/trap-rules.js';
import { block, facet, sculpt, tube } from './model-kit.js';

const colors = { alarm: 0xed83ed, snare: 0xffad55 };
const inactiveColor = 0x8babb6;

function makeMarker(kind) {
  const group = new THREE.Group();
  const signal = new THREE.MeshBasicMaterial({ color: colors[kind], toneMapped: false });
  const ring = new THREE.Mesh(new THREE.RingGeometry(TRAP_TRIGGER_RADIUS - 0.035, TRAP_TRIGGER_RADIUS, 32),
    new THREE.MeshBasicMaterial({ color: colors[kind], transparent: true, depthWrite: false, toneMapped: false }));
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.012;
  group.add(ring);
  const parts = sculpt(group, kind === 'alarm' ? 'mechanical bell alarm' : 'spring jaw snare');
  const jaws = [];
  const iron = 0x364853, brass = 0x9c7651, steel = 0x83949a;

  if (kind === 'alarm') {
    parts.add(new THREE.CylinderGeometry(0.21, 0.28, 0.075, 10), iron, [0, 0.047, 0]);
    parts.add(new THREE.CylinderGeometry(0.17, 0.245, 0.095, 10), brass, [0, 0.119, 0]);
    parts.add(new THREE.CylinderGeometry(0.123, 0.183, 0.17, 12), brass, [0, 0.259, 0]);
    parts.add(new THREE.TorusGeometry(0.175, 0.024, 6, 12), steel, [0, 0.177, 0], [Math.PI / 2, 0, 0]);
    for (const side of [-1, 1]) {
      parts.add(tube([side * 0.22, 0.079, 0.033], [side * 0.17, 0.38, 0.01], 0.025, 0.032), iron);
      for (const z of [-0.13, 0.13]) parts.add(facet(0.034, 0.025, 0.034), steel, [side * 0.17, 0.086, z]);
    }
    parts.add(tube([-0.18, 0.38, 0.01], [0.18, 0.38, 0.01], 0.028, 0.028), iron);
    const lens = new THREE.Mesh(new THREE.OctahedronGeometry(0.086).scale(1, 0.78, 1), signal);
    lens.position.set(0, 0.383, 0);
    group.add(lens);
  } else {
    parts.add(new THREE.CylinderGeometry(0.263, 0.3, 0.05, 12).scale(1.405, 1, 1), iron, [0, 0.046, 0]);
    const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.139, 0.153, 0.022, 10).scale(1.6, 1, 0.82), signal);
    plate.position.y = 0.079;
    group.add(plate);
    for (const sign of [-1, 1]) {
      const jaw = sculpt(group, 'hinged snare jaw', [0, 0.12, 0]);
      const points = [-0.3, -0.23, -0.13, 0, 0.13, 0.23, 0.3].map(x =>
        [x, 0, sign * (0.07 + 0.213 * (1 - Math.abs(x) / 0.3))]);
      for (const side of [-1, 1]) {
        jaw.add(tube([side * 0.3, 0, sign * 0.07], [side * 0.307, 0, 0], 0.036, 0.036, 6), steel);
      }
      for (let index = 1; index < points.length; index++) {
        jaw.add(tube(points[index - 1], points[index], 0.038, 0.039, 6), steel);
        if (index < points.length - 1) {
          const [x, y, z] = points[index];
          jaw.add(tube([x, y + 0.008, z], [x, y + 0.071, z - sign * 0.048], 0.006, 0.036, 4), steel);
        }
      }
      jaws.push({ sign, hinge: jaw.finish() });
      parts.add(new THREE.TorusGeometry(0.075, 0.023, 6, 12), brass, [sign * 0.307, 0.1, 0], [0, Math.PI / 2, 0]);
    }
  }
  parts.finish();

  group.visible = false;
  return { group, ring, signal, jaws };
}

export function createTrapView(scene) {
  const markers = { alarm: makeMarker('alarm'), snare: makeMarker('snare') };
  scene.add(markers.alarm.group, markers.snare.group);
  let snareAge = Infinity;
  let receivedAt = 0;

  function poseSnare(age) {
    const travel = Math.min(1, age / 0.16);
    for (const { sign, hinge } of markers.snare.jaws) {
      hinge.rotation.x = -sign * 1.42 * travel * travel;
    }
  }

  function update(snapshot) {
    const chase = snapshot.chase;
    const live = chase?.round.phase === 'live';
    for (const [kind, marker] of Object.entries(markers)) {
      const trap = live ? chase.traps?.find(item => item.kind === kind) : null;
      marker.group.visible = Boolean(trap);
      if (!trap) continue;
      marker.group.position.set(trap.x, 0, trap.z);
      const event = chase.trapEvents?.find(item => item.kind === kind);
      const age = event ? (snapshot.tick - event.tick) / chase.tickHz : Infinity;
      if (kind === 'snare') {
        snareAge = trap.spent ? Math.max(0, age) : 0;
        receivedAt = trap.spent ? performance.now() : 0;
        poseSnare(snareAge);
      }
      const burst = Math.max(0, 1 - age / 0.55);
      marker.ring.scale.setScalar(1 + burst * 0.28);
      const color = trap.spent && !burst ? inactiveColor : colors[kind];
      marker.ring.material.color.set(color);
      marker.ring.material.opacity = trap.spent ? 0.35 + burst * 0.6 : 0.75;
      marker.signal.color.set(color);
    }
  }
  function frame() {
    if (markers.snare.group.visible && receivedAt) {
      poseSnare(snareAge + (performance.now() - receivedAt) / 1000);
    }
  }
  return { update, frame };
}

export function createTrapAudio() {
  let context;

  function unlock() {
    if (!globalThis.AudioContext) return;
    try {
      context ??= new AudioContext();
      if (context.state === 'suspended') void context.resume().catch(() => {});
    } catch { /* Gameplay and the visual cue remain available. */ }
  }

  function play(kind) {
    if (context?.state !== 'running') return;
    if (kind === 'dog') {
      const start = context.currentTime;
      const length = Math.floor(context.sampleRate * 0.25);
      const buffer = context.createBuffer(1, length, context.sampleRate);
      const wave = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        const t = i / context.sampleRate;
        const low = Math.sin(2 * Math.PI * (168 * t - 180 * t * t));
        wave[i] = (0.72 * low + 0.32 * (Math.random() * 2 - 1)) * Math.min(1, t * 100) * Math.exp(-15 * t);
      }
      const source = context.createBufferSource();
      const gain = context.createGain();
      source.buffer = buffer;
      gain.gain.value = 0.2;
      source.connect(gain).connect(context.destination);
      source.onended = () => { source.disconnect(); gain.disconnect(); };
      source.start(start);
      return;
    }
    const pitches = kind === 'alarm' ? [740, 980] : [245, 155];
    for (const [index, frequency] of pitches.entries()) {
      const start = context.currentTime + index * 0.12;
      const source = context.createOscillator();
      const gain = context.createGain();
      source.type = 'triangle';
      source.frequency.value = frequency;
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.12, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.11);
      source.connect(gain).connect(context.destination);
      source.onended = () => {
        source.disconnect();
        gain.disconnect();
      };
      source.start(start);
      source.stop(start + 0.12);
    }
  }

  return { unlock, play, dispose: () => { void context?.close().catch(() => {}); } };
}
