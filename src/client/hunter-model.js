import * as THREE from 'three';
import { block, facet, sculpt, tube } from './model-kit.js';
import { buildFemaleHead } from './female-hunter-head.js';

const classic = {
  wool: 0x527f96, sleeves: 0x355d72, frost: 0xb9c9c4, canvas: 0x7b694a, leather: 0x31373b,
  seams: 0x243e4b, steel: 0x8bb3c2, skin: 0xa96f54, visor: 0x243941, lamp: 0xffc775,
};
const expedition = {
  ...classic, wool: 0x376b87, sleeves: 0x284f68, seams: 0x2d414d, canvas: 0x997346,
};

export function createHunterModel(avatar = 'male') {
  const female = avatar === 'female';
  const C = female ? expedition : classic;
  const root = new THREE.Group();
  root.name = female ? 'Cold Mines · Female hunter' : 'Cold Mines · Hunter';
  if (female) root.scale.set(0.89, 0.93, 0.96);
  const body = sculpt(root, 'parka');
  body.add(new THREE.CylinderGeometry(0.32, 0.28, 0.65, 8).scale(1, 1, 0.69), C.wool, [0, 1.04, 0]);
  body.add(facet(0.36, 0.245, 0.21), C.wool, [0, 1.27, 0]);
  body.add(new THREE.CylinderGeometry(0.28, 0.285, 0.064, 8).scale(1, 1, 0.72), C.seams, [0, 0.84, 0]);
  body.add(block(0.022, 0.61, 0.022), C.frost, [0, 1.065, -0.209]);
  for (const sign of [-1, 1]) {
    body.add(facet(0.115, 0.14, 0.055), C.sleeves, [sign * 0.15, 0.94, -0.21]);
    body.add(block(0.1, 0.021, 0.02), C.steel, [sign * 0.15, 1.04, -0.247], [0, 0, sign * 0.22]);
    body.add(block(0.046, 0.43, 0.023), C.canvas, [sign * 0.205, 1.15, -0.188], [0, 0, sign * -0.09]);
  }
  body.add(facet(0.245, 0.29, 0.145), C.canvas, [0, 1.10, 0.24]);
  body.add(facet(0.215, 0.13, 0.125), 0x9e906c, [0, 1.21, 0.33]);
  body.add(tube([-0.26, 1.43, 0.25], [0.26, 1.43, 0.25], 0.104, 0.104, 9), C.frost);
  for (const sign of [-1, 1]) {
    body.add(tube([sign * 0.152 - 0.018, 1.43, 0.25], [sign * 0.152 + 0.018, 1.43, 0.25],
      0.108, 0.108, 9), C.canvas);
  }
  body.add(facet(0.12, 0.135, 0.1), C.leather, [0.29, 0.82, 0.03]);
  if (female) {
    for (const sign of [-1, 1]) {
      body.add(facet(0.122, 0.06, 0.039), 0x4a7890, [sign * 0.142, 1.056, -0.228], [0, 0, sign * 0.15]);
      body.add(block(0.034, 0.036, 0.018), 0xcc9353, [sign * 0.205, 1.26, -0.203]);
      body.add(block(0.12, 0.038, 0.028), 0x9d7045, [sign * 0.135, 0.91, -0.255], [0, 0, sign * 0.16]);
    }
    body.add(new THREE.TorusGeometry(0.036, 0.007, 6, 11), 0xb8bcaa, [-0.2, 1.15, -0.236], [0, 0, -0.5]);
    body.add(new THREE.CylinderGeometry(0.104, 0.117, 0.09, 11), 0x354f60, [0, 1.365, -0.028]);
  }
  body.finish();
  if (female) body.joint.scale.x = 0.93;

  if (female) buildFemaleHead(root);
  else buildClassicHead(root, C);

  const arms = [];
  const legs = [];
  for (const sign of [-1, 1]) {
    const arm = sculpt(root, 'sleeve', [sign * (female ? 0.275 : 0.32), 1.29, 0]);
    arm.add(tube([0, 0.025, 0], [sign * 0.075, -0.23, 0.015], 0.103, 0.147), C.wool);
    arm.add(facet(0.116, 0.119, 0.111), C.sleeves, [sign * 0.076, -0.24, 0.013]);
    arm.add(tube([sign * 0.073, -0.22, 0.006], [sign * 0.065, -0.43, -0.088], 0.083, 0.103), C.sleeves);
    arm.add(tube([sign * 0.065, -0.405, -0.087], [sign * 0.065, -0.466, -0.108], 0.081, 0.083), C.frost);
    arm.add(facet(0.075, 0.09, 0.075), C.leather, [sign * 0.063, -0.505, -0.127]);
    if (female) {
      arm.joint.scale.set(0.87, 1, 0.94);
      arm.add(block(0.082, 0.081, 0.019), 0x9d7045, [sign * 0.065, -0.126, -0.13]);
    }
    arms.push(arm.finish());

    const leg = sculpt(root, 'snow boot and trouser', [sign * 0.15, 0.8, 0]);
    leg.add(tube([0, -0.01, 0], [sign * 0.015, -0.337, 0.01], 0.11, 0.142), C.seams);
    leg.add(facet(0.107, 0.112, 0.066), C.sleeves, [sign * 0.018, -0.31, -0.077]);
    leg.add(tube([sign * 0.018, -0.34, 0.018], [sign * 0.035, -0.69, 0.015], 0.101, 0.111),
      female ? 0x3d515a : C.canvas);
    leg.add(facet(0.13, 0.126, 0.21), C.leather, [sign * 0.038, -0.667, -0.043]);
    leg.add(block(0.236, 0.042, 0.377), C.leather, [sign * 0.038, -0.765, -0.043]);
    if (female) {
      leg.joint.scale.set(0.9, 1, 0.95);
      for (let index = 0; index < 3; index++) {
        leg.add(block(0.09, 0.013, 0.012), 0x77716a, [sign * 0.038, -0.599 - index * 0.029, -0.17 - index * 0.018],
          [0.1, 0, index % 2 ? -0.15 : 0.15]);
      }
    }
    legs.push(leg.finish());
  }
  const gemHand = new THREE.Group();
  gemHand.position.set(0.063, -0.53, -0.228);
  arms[1].add(gemHand);
  return {
    root, gemHand,
    animate(time, pace, carrying) {
      const stride = Math.sin(time * 0.009) * Math.min(1, pace) * 0.55;
      for (let side = 0; side < 2; side++) {
        const swing = side ? stride : -stride;
        arms[side].rotation.x = carrying && side === 1 ? -1.06 - swing * 0.12 : -swing;
        legs[side].rotation.x = swing;
      }
      body.joint.position.y = Math.sin(time * 0.003) * 0.012 + Math.abs(stride) * 0.05;
    },
  };
}

function buildClassicHead(root, C) {
  const head = sculpt(root, 'fleece hood and headlamp', [0, 1.56, 0]);
  head.add(facet(0.244, 0.244, 0.229), C.sleeves, [0, 0.059, 0.017], [0.05, 0.12, 0]);
  head.add(new THREE.TorusGeometry(0.166, 0.042, 5, 12).scale(1.02, 1.11, 1), C.frost, [0, 0.038, -0.136]);
  head.add(facet(0.143, 0.163, 0.094), C.skin, [0, 0.021, -0.152], [0.05, 0, 0]);
  head.add(facet(0.155, 0.07, 0.059), C.visor, [0, 0.055, -0.216]);
  for (const sign of [-1, 1]) {
    head.add(facet(0.057, 0.034, 0.019), C.steel, [sign * 0.067, 0.059, -0.257]);
    head.add(block(0.034, 0.008, 0.007), 0xc6e8eb, [sign * 0.067, 0.073, -0.272], [0, 0, 0.24]);
  }
  head.add(facet(0.133, 0.066, 0.069), C.wool, [0, -0.057, -0.213]);
  head.add(facet(0.079, 0.053, 0.045), C.leather, [0, 0.186, -0.133]);
  head.add(facet(0.041, 0.034, 0.017), C.lamp, [0, 0.187, -0.169], [0, 0, 0], true);
  head.finish();
}

export function createMitten(side, avatar = 'male') {
  const C = avatar === 'female' ? expedition : classic;
  const root = new THREE.Group();
  root.name = 'Hunter mitten';
  const hand = sculpt(root, 'wool sleeve and mitten');
  hand.add(tube([0, -0.008, 0.19], [0, -0.013, 0.045], 0.053, 0.073), C.sleeves);
  hand.add(tube([0, -0.013, 0.074], [0, -0.013, 0.029], 0.05, 0.053), C.frost);
  hand.add(facet(0.058, 0.044, 0.089), C.leather, [0, -0.016, -0.031]);
  hand.add(facet(0.028, 0.031, 0.043), C.leather, [side * 0.047, -0.01, -0.026], [0, side * 0.45, 0]);
  hand.finish();
  return root;
}
