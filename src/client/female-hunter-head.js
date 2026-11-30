import * as THREE from 'three';
import { facet, sculpt, tube } from './model-kit.js';

function ellipsoid(x, y, z, widthSegments = 12, heightSegments = 8) {
  return new THREE.SphereGeometry(1, widthSegments, heightSegments).scale(x, y, z);
}

function sewnHood() {
  const panels = [
    [0.016, 0.02, 0.235, 0.035], [0.122, 0.152, 0.2, 0.036], [0.183, 0.214, 0.132, 0.036],
    [0.221, 0.248, 0.011, 0.032], [0.218, 0.242, -0.105, 0.025],
    [0.194, 0.218, -0.168, 0.02], [0.173, 0.199, -0.191, 0.018],
  ];
  const sides = 18;
  const positions = [], uvs = [], indices = [];
  for (const [row, [a, b, z, centre]] of panels.entries()) {
    for (let side = 0; side <= sides; side++) {
      const angle = side * Math.PI * 2 / sides;
      const quilt = 1 + 0.024 * Math.cos(angle * 6 + row * 0.56);
      positions.push(a * Math.sin(angle) * quilt, centre + b * Math.cos(angle) * quilt, z);
      uvs.push(side / sides, row / (panels.length - 1));
      if (row === panels.length - 1 || side === sides) continue;
      const i = row * (sides + 1) + side;
      const next = i + sides + 1;
      indices.push(i, i + 1, next, i + 1, next + 1, next);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function lock(points, width) {
  const path = new THREE.CatmullRomCurve3(points.map(point => new THREE.Vector3(...point)));
  const segments = 10, sides = 6;
  const geometry = new THREE.TubeGeometry(path, segments, width, sides, false);
  const positions = geometry.getAttribute('position');
  const centre = new THREE.Vector3();
  for (let row = 0; row <= segments; row++) {
    const t = row / segments;
    path.getPointAt(t, centre);
    const taper = 0.1 + 0.9 * Math.pow(1 - t, 0.65);
    for (let side = 0; side <= sides; side++) {
      const i = row * (sides + 1) + side;
      positions.setXYZ(i,
        centre.x + (positions.getX(i) - centre.x) * taper,
        centre.y + (positions.getY(i) - centre.y) * taper,
        centre.z + (positions.getZ(i) - centre.z) * taper);
    }
  }
  geometry.computeVertexNormals();
  return geometry;
}

export function buildFemaleHead(root) {
  const cloth = sculpt(root, 'frost-lined expedition hood', [0, 1.56, 0]);
  cloth.add(sewnHood(), 0x3e7592);
  cloth.add(new THREE.TorusGeometry(1, 0.125, 6, 20).scale(0.181, 0.202, 0.18),
    0x82a7b6, [0, 0.018, -0.182]);
  for (let i = 0; i < 14; i++) {
    const angle = i * Math.PI * 2 / 14;
    const x = Math.sin(angle) * 0.181, y = Math.cos(angle) * 0.205 + 0.018;
    const shape = new THREE.IcosahedronGeometry(1, 0).scale(0.036, 0.034, 0.035 + (i % 2) * 0.01);
    cloth.add(shape, i % 3 ? 0x91b4c2 : 0xa5c5cc, [x, y, -0.179], [0.15, angle, -angle]);
  }
  cloth.add(facet(0.081, 0.048, 0.061), 0x344955, [0, 0.188, -0.171]);
  cloth.add(new THREE.TorusGeometry(0.032, 0.009, 5, 11), 0xa97b44, [0, 0.189, -0.221]);
  cloth.add(ellipsoid(0.025, 0.025, 0.014, 8, 5), 0xffc773, [0, 0.189, -0.225], [0, 0, 0], true);
  cloth.finish();

  const face = sculpt(cloth.joint, 'uncovered face', [0, 0, 0], { flatShading: false });
  const skin = 0xd9a186;
  const shape = ellipsoid(0.144, 0.163, 0.131, 16, 12);
  const p = shape.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    if (p.getY(i) < -0.035) p.setX(i, p.getX(i) * (1 + 2.1 * (p.getY(i) + 0.035)));
  }
  shape.computeVertexNormals();
  face.add(shape, skin, [0, 0.003, -0.129]);
  face.add(ellipsoid(0.024, 0.029, 0.032, 10, 6), 0xda9a82, [0, -0.027, -0.256]);
  for (const sign of [-1, 1]) {
    const x = sign * 0.057;
    face.add(ellipsoid(0.031, 0.017, 0.021, 10, 6), 0x704b43, [x, 0.013, -0.247]);
    face.add(ellipsoid(0.027, 0.013, 0.017, 10, 6), 0xf5e9dc, [x, 0.012, -0.254]);
    face.add(ellipsoid(0.013, 0.013, 0.008, 10, 6), 0x548b70, [x, 0.012, -0.270]);
    face.add(ellipsoid(0.007, 0.010, 0.004, 8, 5), 0x213d3a, [x, 0.012, -0.278]);
    face.add(ellipsoid(0.004, 0.004, 0.002, 6, 4), 0xe9faf7, [x - 0.003, 0.016, -0.282]);
    face.add(tube([x - 0.022, 0.047, -0.249], [x + 0.018, 0.051, -0.245], 0.003, 0.005, 5),
      0xa77542);
  }
  face.add(tube([-0.025, -0.080, -0.244], [0, -0.087, -0.247], 0.004, 0.003, 5), 0x9a514a);
  face.add(tube([0, -0.087, -0.247], [0.026, -0.081, -0.243], 0.0025, 0.004, 5), 0x9a514a);
  face.add(ellipsoid(0.018, 0.004, 0.006, 8, 4), 0xd58778, [0, -0.092, -0.244]);
  face.finish();

  const hair = sculpt(cloth.joint, 'long blonde face-framing locks');
  hair.add(lock([[-0.143, 0.077, -0.213], [-0.088, 0.128, -0.244], [-0.013, 0.147, -0.248],
    [0.064, 0.102, -0.253], [0.107, 0.069, -0.233]], 0.034), 0xe2bc76);
  for (const sign of [-1, 1]) {
    const length = sign > 0 ? 0.39 : 0.46;
    hair.add(lock([[sign * 0.114, 0.113, -0.227], [sign * 0.149, 0.048, -0.219],
      [sign * 0.166, -0.112, -0.231], [sign * 0.213, -0.25, -0.201],
      [sign * 0.168, -length, -0.242]], 0.055), 0xc99952);
    hair.add(lock([[sign * 0.127, 0.106, -0.245], [sign * 0.158, 0.035, -0.253],
      [sign * 0.175, -0.12, -0.272], [sign * 0.213, -0.252, -0.238],
      [sign * 0.167, -length + 0.025, -0.249]], 0.031), 0xeac982);
    hair.add(lock([[sign * 0.161, 0.022, -0.153], [sign * 0.201, -0.122, -0.125],
      [sign * 0.199, -0.249, -0.101], [sign * 0.225, -length + 0.025, -0.127]], 0.041), 0xb98646);
  }
  hair.finish();
}
