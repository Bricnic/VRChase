import * as THREE from 'three';
import { TRAP_TRIGGER_RADIUS } from '../shared/trap-rules.js';

const colors = { alarm: 0xed83ed, snare: 0xffad55 };
const inactiveColor = 0x8babb6;

function makeMarker(kind) {
  const group = new THREE.Group();
  const metal = new THREE.MeshLambertMaterial({ color: 0x2c414d });
  const signal = new THREE.MeshBasicMaterial({ color: colors[kind], toneMapped: false });
  const ring = new THREE.Mesh(new THREE.RingGeometry(TRAP_TRIGGER_RADIUS - 0.035, TRAP_TRIGGER_RADIUS, 32),
    new THREE.MeshBasicMaterial({ color: colors[kind], transparent: true, depthWrite: false, toneMapped: false }));
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.012;
  group.add(ring);

  if (kind === 'alarm') {
    const housing = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.24, 0.27, 8), metal);
    const bell = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.23, 8), signal);
    housing.position.y = 0.135;
    bell.position.y = 0.37;
    group.add(housing, bell);
  } else {
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.08, 0.44), metal);
    base.position.y = 0.04;
    group.add(base);
    for (const sign of [-1, 1]) {
      const jaw = new THREE.Mesh(new THREE.BoxGeometry(0.57, 0.11, 0.09), signal);
      jaw.position.set(0, 0.13, sign * 0.19);
      jaw.rotation.y = sign * 0.17;
      group.add(jaw);
    }
  }

  group.visible = false;
  return { group, ring, signal };
}

export function createTrapView(scene) {
  const markers = { alarm: makeMarker('alarm'), snare: makeMarker('snare') };
  scene.add(markers.alarm.group, markers.snare.group);
  return function update(snapshot) {
    const chase = snapshot.chase;
    const live = chase?.round.phase === 'live';
    for (const [kind, marker] of Object.entries(markers)) {
      const trap = live ? chase.traps?.find(item => item.kind === kind) : null;
      marker.group.visible = Boolean(trap);
      if (!trap) continue;
      marker.group.position.set(trap.x, 0, trap.z);
      const event = chase.trapEvents?.find(item => item.kind === kind);
      const age = event ? (snapshot.tick - event.tick) / chase.tickHz : Infinity;
      const burst = Math.max(0, 1 - age / 0.55);
      marker.ring.scale.setScalar(1 + burst * 0.28);
      const color = trap.spent && !burst ? inactiveColor : colors[kind];
      marker.ring.material.color.set(color);
      marker.ring.material.opacity = trap.spent ? 0.35 + burst * 0.6 : 0.75;
      marker.signal.color.set(color);
    }
  };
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
