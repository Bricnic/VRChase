import * as THREE from 'three';
import { block, facet, sculpt, tube } from './model-kit.js';

const stone = [0x305168, 0x537c8f, 0x729bab, 0x243948];
const amber = 0xffa546;

function fracture(part, points) {
  for (let i = 1; i < points.length; i++) {
    part.add(tube(points[i - 1], points[i], 0.016, 0.019, 4), amber, [0, 0, 0], [0, 0, 0], true);
  }
}

export function createBruteModel() {
  const root = new THREE.Group();
  root.name = 'Cold Mines · Cave Brute';
  const shell = sculpt(root, 'shale carapace');
  shell.add(facet(0.48, 0.52, 0.37), stone[0], [0, 1.14, 0.04], [0.12, 0.13, -0.25]);
  shell.add(facet(0.55, 0.47, 0.39), stone[1], [-0.2, 1.39, 0.035], [0.32, -0.24, 0.2]);
  shell.add(facet(0.5, 0.43, 0.38), stone[2], [0.27, 1.49, 0.07], [-0.23, 0.12, -0.28]);
  shell.add(facet(0.32, 0.27, 0.36), stone[0], [0.23, 1.06, 0.08], [0.32, 0.31, 0]);
  shell.add(facet(0.326, 0.22, 0.31), stone[2], [-0.12, 1.22, -0.16], [-0.24, 0.37, 0.32]);
  fracture(shell, [[0.27, 1.7, -0.242], [0.23, 1.49, -0.303], [0.073, 1.38, -0.414],
    [0.125, 1.25, -0.365], [0.045, 1.11, -0.303]]);
  for (const [i, x] of [-0.36, -0.08, 0.22, 0.43].entries()) {
    shell.add(facet(0.125, 0.34 - i * 0.035, 0.18), stone[i % 3],
      [x, 1.82 + (i % 2) * 0.11, 0.23], [0.52, i * 0.7, -0.2]);
  }
  shell.finish();

  const face = sculpt(root, 'mask and eyes', [0.026, 1.59, -0.29]);
  face.add(facet(0.32, 0.285, 0.28), stone[3], [0, 0.05, -0.079], [0.19, 0.41, 0]);
  face.add(facet(0.26, 0.125, 0.24), stone[0], [0, -0.15, -0.078]);
  for (const sign of [-1, 1]) {
    face.add(facet(0.125, 0.09, 0.124), stone[2], [sign * 0.124, 0.116, -0.223], [0, 0, -sign * 0.35]);
    face.add(facet(0.081, 0.032, 0.045), amber, [sign * 0.114, 0.064, -0.302],
      [0, 0, -sign * 0.29], true);
    face.add(tube([sign * 0.2, 0.17, -0.045], [sign * 0.32, 0.39, 0.0], 0.012, 0.096, 5), stone[2]);
    face.add(tube([sign * 0.11, -0.072, -0.27], [sign * 0.10, -0.123, -0.281], 0.014, 0.029, 4), stone[2]);
  }
  face.finish();

  const arms = [], legs = [];
  for (const sign of [-1, 1]) {
    const arm = sculpt(root, 'boulder arm', [sign * 0.54, 1.57, 0.015]);
    arm.add(facet(0.36, 0.42, 0.33), stone[2], [sign * 0.08, 0.01, 0], [sign * 0.4, 0.2, sign * 0.5]);
    arm.add(facet(0.27, 0.36, 0.26), stone[0], [sign * 0.22, -0.35, -0.03], [0.2, sign * 0.45, sign * 0.25]);
    arm.add(facet(0.31, 0.3, 0.3), stone[1], [sign * 0.26, -0.64, -0.19], [-0.36, 0.3, sign * 0.2]);
    fracture(arm, [[sign * 0.17, -0.37, -0.25], [sign * 0.25, -0.47, -0.36],
      [sign * 0.20, -0.59, -0.44], [sign * 0.31, -0.67, -0.44]]);
    for (const offset of [-0.11, 0, 0.11]) {
      arm.add(tube([sign * 0.26 + offset, -0.70, -0.28], [sign * 0.27 + offset, -0.91, -0.34],
        0.015, 0.075, 4), stone[2]);
    }
    arms.push(arm.finish());

    const leg = sculpt(root, 'shale leg', [sign * 0.28, 1.01, 0.025]);
    leg.add(facet(0.254, 0.38, 0.26), stone[3], [sign * 0.023, -0.24, 0.035], [0.16, 0.3, sign * 0.33]);
    leg.add(facet(0.21, 0.32, 0.24), stone[1], [sign * 0.055, -0.62, 0.025], [0.17, sign * 0.3, 0.4]);
    leg.add(facet(0.274, 0.18, 0.325), stone[0], [sign * 0.077, -0.84, -0.112], [0.08, sign * 0.17, 0]);
    legs.push(leg.finish());
  }
  return {
    root,
    animate(time, pace, { mode, strike }) {
      const hunting = mode === 'hunting';
      const stride = Math.sin(time * 0.007) * Math.min(1, pace);
      for (let side = 0; side < 2; side++) {
        const move = (side ? stride : -stride);
        arms[side].rotation.x = strike === null ? -move * 0.47 + (hunting ? 0.22 : 0) : strike;
        arms[side].rotation.z = (side ? 1 : -1) * (strike === null ? (hunting ? 0.09 : 0) : 0.16);
        legs[side].rotation.x = move * 0.36;
      }
      shell.joint.position.y = Math.abs(stride) * 0.055;
      face.joint.rotation.x = strike === null ? (hunting ? 0.18 : Math.sin(time * 0.002) * 0.08) : (strike + 1) * 0.24;
    },
  };
}

function chestBarrel() {
  const section = new THREE.Shape();
  section.moveTo(-0.35, 0);
  for (let step = 0; step <= 8; step++) {
    const angle = Math.PI * (1 - step / 8);
    section.lineTo(Math.cos(angle) * 0.35, Math.sin(angle) * 0.22 + 0.015);
  }
  section.lineTo(0.35, 0);
  section.closePath();
  return function arch(width) {
    return new THREE.ExtrudeGeometry(section, { depth: width, bevelEnabled: false })
      .translate(0, 0, -width / 2).rotateY(Math.PI / 2);
  };
}

function cutGem(glow, shade) {
  const sides = 8;
  const point = (index, radius, y) => {
    const angle = index * Math.PI * 2 / sides;
    return [Math.cos(angle) * radius, y, Math.sin(angle) * radius];
  };
  const positions = [], colors = [];
  const bright = new THREE.Color(glow);
  const dark = new THREE.Color(shade);
  function triangle(a, b, c, lightness) {
    positions.push(...a, ...b, ...c);
    const tint = dark.clone().lerp(bright, lightness);
    colors.push(tint.r, tint.g, tint.b, tint.r, tint.g, tint.b, tint.r, tint.g, tint.b);
  }
  for (let index = 0; index < sides; index++) {
    const rim = point(index, 0.22, 0), nextRim = point(index + 1, 0.22, 0);
    const crown = point(index, 0.115, 0.155), nextCrown = point(index + 1, 0.115, 0.155);
    const alternating = index % 2 ? 0.27 : 0.65;
    triangle([0, -0.225, 0], rim, nextRim, alternating + 0.1);
    triangle(rim, crown, nextRim, alternating);
    triangle(crown, nextCrown, nextRim, alternating + 0.28);
    triangle([0, 0.155, 0], nextCrown, crown, 0.97);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({
    vertexColors: true, emissive: shade, emissiveIntensity: 0.72, roughness: 0.35, metalness: 0.12,
  }));
}

export function createTreasureModels(kind = 'sunstone') {
  const chest = new THREE.Group();
  chest.name = 'Cold Mines · Brassbound chest';
  const wood = [0x574435, 0x73563b, 0x846043];
  const brass = 0xc69550;
  const bright = 0xf7c96b;
  const edge = 0x343132;
  const bottom = sculpt(chest, 'planked chest with brass bands');
  bottom.add(block(1.06, 0.072, 0.65), edge, [0, 0.104, 0]);
  for (let row = 0; row < 3; row++) {
    const y = 0.132 + row * 0.114;
    for (const sign of [-1, 1]) {
      bottom.add(block(1.074, 0.11, 0.062), wood[row], [0, y, sign * 0.30]);
      bottom.add(block(0.068, 0.11, 0.536), wood[row], [sign * 0.505, y, 0]);
    }
  }
  bottom.add(block(1.12, 0.075, 0.72), brass, [0, 0.075, 0]);
  for (const sign of [-1, 1]) {
    bottom.add(block(1.112, 0.045, 0.057), brass, [0, 0.45, sign * 0.323]);
    bottom.add(block(0.067, 0.045, 0.587), brass, [sign * 0.522, 0.45, 0]);
    bottom.add(block(0.086, 0.43, 0.706), brass, [sign * 0.455, 0.251, 0]);
    bottom.add(block(0.16, 0.087, 0.62), edge, [sign * 0.45, 0.047, 0]);
    for (let rivet = 0; rivet < 3; rivet++) {
      bottom.add(facet(0.022, 0.022, 0.014), bright, [sign * 0.455, 0.15 + rivet * 0.112, -0.36]);
    }
    bottom.add(new THREE.TorusGeometry(0.084, 0.016, 5, 12), brass, [sign * 0.541, 0.255, 0],
      [0, Math.PI / 2, 0]);
  }
  bottom.add(block(0.127, 0.138, 0.044), bright, [0, 0.35, -0.356]);
  bottom.add(facet(0.027, 0.037, 0.01), edge, [0, 0.335, -0.382]);
  for (let i = 0; i < 21; i++) {
    const angle = i * 2.39996;
    bottom.add(new THREE.CylinderGeometry(0.043, 0.043, 0.017, 7), i % 2 ? bright : brass,
      [Math.cos(angle) * (0.25 + (i % 4) * 0.041), 0.18 + (i % 6) * 0.021, Math.sin(angle) * 0.21],
      [i % 3 * 0.21, 0, i * 0.43]);
  }
  bottom.add(facet(0.092, 0.074, 0.077), 0x9c4439, [-0.22, 0.29, 0.12], [0.24, 0.33, 0.15]);
  bottom.add(facet(0.071, 0.111, 0.066), 0x53a7a1, [0.24, 0.31, 0.04], [0.12, -0.4, -0.29]);
  for (let i = 0; i < 12; i++) {
    const angle = i * 2.39996;
    const radius = 0.55 + i * 0.019;
    bottom.add(new THREE.CylinderGeometry(0.031, 0.031, 0.014, 8), i % 2 ? bright : brass,
      [Math.cos(angle) * radius, 0.024 + i * 0.0004, -0.15 + Math.sin(angle) * radius * 0.67], [i % 3 * 0.23, 0, 0.18]);
  }
  bottom.finish();

  const openLid = sculpt(chest, 'hinged arched lid', [0, 0.478, 0.335]);
  const arch = chestBarrel();
  openLid.add(arch(1.06), wood[1], [0, 0, -0.335]);
  for (const sign of [-1, 1]) {
    // The band hugs the exterior curve only. A solid extrusion shares the wood's underside.
    const band = new THREE.CylinderGeometry(1, 1, 0.085, 8, 1, true, 0, Math.PI)
      .rotateZ(Math.PI / 2).scale(1, 0.228, 0.361);
    openLid.add(band, brass, [sign * 0.455, 0.015, -0.335]);
  }
  openLid.add(block(1.12, 0.054, 0.034), brass, [0, 0.028, -0.695]);
  openLid.add(block(0.074, 0.109, 0.035), bright, [0, -0.008, -0.698]);
  const lid = openLid.finish();

  const gem = new THREE.Group();
  gem.name = `Cold Mines · ${kind}`;
  const glow = kind === 'moonstone' ? 0x85e1e1 : kind === 'emberstone' ? 0xff8471 : 0xffc86c;
  const shade = kind === 'moonstone' ? 0x4d8b9e : kind === 'emberstone' ? 0xb55742 : 0xc8893d;
  gem.add(cutGem(glow, shade));
  return { chest, lid, gem };
}
