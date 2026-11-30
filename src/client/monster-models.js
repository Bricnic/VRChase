import * as THREE from 'three';
import { block, facet, sculpt, tube } from './model-kit.js';

export function createDogModel() {
  const root = new THREE.Group();
  root.name = 'Cold Mines · Frost hound';
  const coat = 0x52646d, shadow = 0x2a353d, frost = 0x9ab0b7, leather = 0x79503a;
  const trunk = sculpt(root, 'shaggy silver coat and harness');
  trunk.add(facet(0.29, 0.30, 0.61, 1), coat, [0, 0.66, 0.03], [0.04, 0.11, 0]);
  trunk.add(facet(0.255, 0.24, 0.34), shadow, [0, 0.66, 0.33]);
  trunk.add(facet(0.313, 0.32, 0.31, 1), frost, [0, 0.71, -0.31], [-0.29, 0.03, 0.04]);
  for (const sign of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      trunk.add(facet(0.077, 0.116, 0.14), i % 2 ? 0xb0bab9 : coat,
        [sign * (0.225 - i * 0.017), 0.87 - i * 0.087, -0.32 + i * 0.043], [0.3, 0, sign * -0.44]);
    }
    trunk.add(block(0.025, 0.36, 0.075), leather, [sign * 0.268, 0.69, -0.11], [0.6, 0, 0]);
  }
  trunk.add(new THREE.TorusGeometry(0.259, 0.038, 5, 12).scale(1, 0.96, 0.75), leather,
    [0, 0.713, -0.20], [0.35, 0, 0]);
  trunk.add(facet(0.053, 0.053, 0.02), 0xc89657, [0, 0.49, -0.43]);
  trunk.finish();

  const head = sculpt(root, 'pricked ears and angular snout', [0, 0.91, -0.48]);
  head.add(facet(0.221, 0.215, 0.218, 1), frost, [0, 0.011, -0.009]);
  head.add(facet(0.177, 0.16, 0.201), coat, [0, 0.053, -0.007]);
  head.add(facet(0.14, 0.098, 0.208), shadow, [0, -0.063, -0.177], [0.14, 0, 0]);
  head.add(facet(0.082, 0.05, 0.061), 0x182329, [0, -0.048, -0.338]);
  for (const sign of [-1, 1]) {
    head.add(tube([sign * 0.125, 0.128, 0.056], [sign * 0.183, 0.37, 0.016], 0.007, 0.077, 4), coat);
    head.add(tube([sign * 0.129, 0.160, 0.024], [sign * 0.175, 0.32, 0.009], 0.006, 0.041, 3), 0x9d7974);
    head.add(facet(0.056, 0.035, 0.028), shadow, [sign * 0.12, 0.038, -0.146], [0, sign * 0.57, 0]);
    head.add(facet(0.024, 0.018, 0.011), 0xead37e, [sign * 0.119, 0.038, -0.169],
      [0, sign * 0.57, 0], true);
  }
  head.finish();
  const jaw = sculpt(head.joint, 'barking jaw', [0, -0.088, -0.094]);
  jaw.add(facet(0.122, 0.048, 0.198), 0xaebcbe, [0, -0.049, -0.084]);
  for (const sign of [-1, 1]) {
    jaw.add(tube([sign * 0.081, -0.023, -0.18], [sign * 0.077, 0.038, -0.19], 0.005, 0.019, 4), 0xe6dcc3);
  }
  jaw.finish();
  const tail = sculpt(root, 'tapered frost tail', [0, 0.78, 0.49]);
  tail.add(tube([0, 0, 0], [0, 0.09, 0.22], 0.082, 0.092), coat);
  tail.add(tube([0, 0.09, 0.22], [0, 0.175, 0.40], 0.012, 0.083), frost);
  tail.finish();
  const legs = [-1, 1].flatMap(side => [-1, 1].map(row => {
    const leg = sculpt(root, 'articulated paw', [side * 0.17, 0.61, row * 0.32]);
    leg.add(facet(0.125, 0.19, 0.135), coat, [0, -0.073, 0.03], [row * 0.27, 0, 0]);
    leg.add(tube([0, -0.16, 0.041], [0, -0.49, 0.006], 0.051, 0.067), frost);
    leg.add(facet(0.082, 0.074, 0.137), shadow, [0, -0.541, -0.035]);
    return leg.finish();
  }));
  return { root, animate(time, pace, state) {
    const down = state.mode === 'cowering', leap = state.mode === 'leaping';
    root.position.y = leap ? Math.sin(Math.PI * state.leap) * 0.66 : 0;
    trunk.joint.position.y = down ? -0.16 : 0;
    head.joint.position.y = down ? 0.67 : 0.91;
    head.joint.rotation.x = down ? -0.3 : leap ? 0.19 : 0;
    jaw.joint.rotation.x = state.barking ? -0.38 - 0.17 * Math.sin(time * 0.031) : -0.07;
    tail.joint.rotation.y = Math.sin(time * 0.008) * 0.34;
    tail.joint.rotation.x = down ? 0.5 : 0;
    for (const [index, leg] of legs.entries()) {
      leg.rotation.x = leap ? (index % 2 ? -0.76 : 0.7) :
        Math.sin(time * 0.014 + (index === 0 || index === 3 ? Math.PI : 0)) * pace * 0.68;
      leg.scale.y = down ? 0.69 : 1;
      leg.position.y = down ? 0.43 : 0.61;
    }
  } };
}

export function createSkeletonModel() {
  const root = new THREE.Group();
  root.name = 'Cold Mines · Rimebound skeleton';
  const ivory = 0xe0d4b9, edge = 0xb4a991, socket = 0x292d32, frost = 0x617784, band = 0x775141;
  const chest = sculpt(root, 'individual ribs and frost-torn harness');
  chest.add(tube([0, 0.76, 0.075], [0, 1.48, 0.057], 0.049, 0.064), edge);
  for (let index = 0; index < 7; index++) {
    const y = 0.86 + index * 0.079;
    chest.add(facet(0.074, 0.044, 0.062), ivory, [0, y, 0.06]);
    for (const sign of [-1, 1]) {
      const span = 0.15 + Math.sin(index * 0.38) * 0.085;
      const a = [sign * 0.035, y + 0.045, 0.062], b = [sign * span, y + 0.018, -0.012];
      const c = [sign * span * 0.8, y - 0.017, -0.114], d = [sign * 0.045, y - 0.021, -0.163];
      chest.add(tube(a, b, 0.021, 0.028, 5), edge);
      chest.add(tube(b, c, 0.022, 0.023, 5), ivory);
      chest.add(tube(c, d, 0.015, 0.022, 5), ivory);
    }
  }
  chest.add(tube([0, 0.98, -0.158], [0, 1.37, -0.16], 0.038, 0.026, 5), ivory);
  for (const sign of [-1, 1]) {
    chest.add(tube([0, 1.37, -0.11], [sign * 0.242, 1.405, 0], 0.051, 0.035), ivory);
    chest.add(facet(0.137, 0.104, 0.113), edge, [sign * 0.105, 0.735, 0.024], [0.15, 0, sign * 0.33]);
  }
  chest.add(block(0.38, 0.07, 0.23), band, [0, 0.737, 0.008]);
  chest.add(block(0.095, 0.087, 0.029), 0x9a8d72, [0, 0.746, -0.121]);
  chest.add(facet(0.16, 0.32, 0.079), frost, [-0.089, 0.6, -0.073], [0.26, 0.23, -0.1]);
  chest.add(facet(0.105, 0.135, 0.105), frost, [0.229, 1.407, 0.02], [-0.37, -0.35, 0.17]);
  chest.finish();
  const head = sculpt(root, 'skull with jaw and hollow eyes', [0, 1.58, 0.009]);
  head.add(facet(0.194, 0.194, 0.171, 1), ivory, [0, 0.009, 0.007], [0.27, 0.13, 0]);
  head.add(facet(0.115, 0.092, 0.124), edge, [0, -0.113, -0.035]);
  head.add(facet(0.038, 0.056, 0.023), socket, [0, -0.046, -0.161], [0.15, 0, 0]);
  for (const sign of [-1, 1]) {
    head.add(facet(0.073, 0.059, 0.027), socket, [sign * 0.075, 0.023, -0.153], [0, sign * 0.42, sign * 0.17]);
    head.add(facet(0.023, 0.024, 0.014), 0x9ee2d7, [sign * 0.077, 0.017, -0.174], [0, 0, 0], true);
    head.add(tube([sign * 0.112, -0.011, -0.131], [sign * 0.137, -0.057, -0.112], 0.03, 0.025, 5), ivory);
  }
  for (let i = -2; i <= 2; i++) head.add(block(0.023, 0.038, 0.025), ivory, [i * 0.025, -0.102, -0.153 + Math.abs(i) * 0.008]);
  head.finish();
  const arms = [], legs = [];
  for (const side of [-1, 1]) {
    const arm = sculpt(root, 'forearm and phalanges', [side * 0.23, 1.385, 0]);
    arm.add(tube([0, -0.03, 0], [side * 0.076, -0.33, 0.01], 0.046, 0.05), ivory);
    arm.add(facet(0.056, 0.059, 0.054), edge, [side * 0.077, -0.32, 0.015]);
    for (const offset of [-0.027, 0.024]) arm.add(tube([side * 0.076 + offset, -0.315, -0.012],
      [side * 0.095 + offset, -0.554, -0.04], 0.023, 0.026, 5), ivory);
    arm.add(facet(0.061, 0.08, 0.038), edge, [side * 0.096, -0.587, -0.043]);
    for (let i = 0; i < 4; i++) arm.add(tube([side * 0.09 + (i - 1.5) * 0.022, -0.62, -0.04],
      [side * 0.097 + (i - 1.5) * 0.023, -0.714 + Math.abs(i - 1.5) * 0.016, -0.05], 0.007, 0.012, 4), ivory);
    arms.push(arm.finish());
    const leg = sculpt(root, 'femur and shins', [side * 0.112, 0.75, 0]);
    leg.add(tube([0, 0, 0], [side * 0.039, -0.333, -0.015], 0.049, 0.058), ivory);
    leg.add(facet(0.057, 0.058, 0.061), edge, [side * 0.042, -0.335, -0.013]);
    for (const shift of [-0.023, 0.023]) leg.add(tube([side * 0.041 + shift, -0.36, 0.012],
      [side * 0.072 + shift, -0.655, 0.014], 0.018, 0.027, 5), ivory);
    leg.add(facet(0.075, 0.06, 0.135), edge, [side * 0.067, -0.692, -0.043]);
    for (let i = 0; i < 3; i++) leg.add(facet(0.022, 0.023, 0.057), ivory,
      [side * 0.067 + (i - 1) * 0.042, -0.727, -0.128]);
    legs.push(leg.finish());
  }
  return { root, animate(time, pace, state) {
    const stagger = state.mode === 'stumbling';
    root.rotation.z = stagger ? Math.sin(time * 0.02) * 0.24 : 0;
    head.joint.rotation.z = stagger ? 0.24 : Math.sin(time * 0.003) * 0.052;
    const drive = Math.sin(time * 0.008) * pace;
    for (let side = 0; side < 2; side++) {
      const swing = side ? drive : -drive;
      arms[side].rotation.x = state.strike != null
        ? state.strike * (side ? 1 : 0.82)
        : stagger ? -1.1 - swing : -0.47 - swing * 0.52;
      arms[side].rotation.z = state.strike != null ? (side ? 1 : -1) * 0.2 : 0;
      legs[side].rotation.x = swing * 0.47;
    }
  } };
}
