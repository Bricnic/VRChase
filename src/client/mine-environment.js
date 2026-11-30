import * as THREE from 'three';
import { block, disposeModel, facet, sculpt, tube } from './model-kit.js';

const assets = {
  wall: new URL('./textures/dark_rock_02-diffuse.jpg', import.meta.url).href,
  wallNormal: new URL('./textures/dark_rock_02-nor_gl.jpg', import.meta.url).href,
  stone: new URL('./textures/dry_riverbed_rock-diffuse.jpg', import.meta.url).href,
  stoneNormal: new URL('./textures/dry_riverbed_rock-nor_gl.jpg', import.meta.url).href,
  snow: new URL('./textures/snow_01-diffuse.jpg', import.meta.url).href,
  timber: new URL('./textures/dark_wood-diffuse.jpg', import.meta.url).href,
};

export function buildArena(scene, level) {
  const isMine = Boolean(level.outdoors?.length);
  const arena = new THREE.Group();
  scene.add(arena);
  const loader = new THREE.TextureLoader();
  const textures = [];
  function load(key, diffuse = true) {
    const map = loader.load(assets[key]);
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.anisotropy = diffuse ? 4 : 2;
    if (diffuse) map.colorSpace = THREE.SRGBColorSpace;
    textures.push(map);
    return map;
  }
  const wall = new THREE.MeshStandardMaterial({
    color: 0xa8c9d9, map: load('wall'), normalMap: load('wallNormal', false),
    normalScale: new THREE.Vector2(0.6, 0.6), roughness: 0.94,
  });
  const floor = new THREE.MeshStandardMaterial({
    color: 0x9abcc7, map: load('stone'), normalMap: load('stoneNormal', false),
    normalScale: new THREE.Vector2(0.4, 0.4), roughness: 0.98,
  });
  const { minX, maxX, minZ, maxZ } = level.bounds;
  const x = (minX + maxX) / 2, z = (minZ + maxZ) / 2;
  const width = maxX - minX, depth = maxZ - minZ;

  function texturedBox(w, h, d, x, y, z, material, repeatMetres) {
    const geometry = new THREE.BoxGeometry(w, h, d);
    const point = geometry.getAttribute('position');
    const normal = geometry.getAttribute('normal');
    const uv = geometry.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) {
      const px = x + point.getX(i), py = y + point.getY(i), pz = z + point.getZ(i);
      if (normal.getY(i)) uv.setXY(i, px / repeatMetres, -pz / repeatMetres);
      else if (normal.getX(i)) uv.setXY(i, -Math.sign(normal.getX(i)) * pz / repeatMetres, py / repeatMetres);
      else uv.setXY(i, Math.sign(normal.getZ(i)) * px / repeatMetres, py / repeatMetres);
    }
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    arena.add(mesh);
  }

  texturedBox(width, 0.2, depth, x, -0.1, z, floor, 3.3);
  const edgeHeight = isMine ? 4.3 : 2.6;
  texturedBox(width, edgeHeight, 0.23, x, edgeHeight / 2, minZ - 0.115, wall, 2.6);
  texturedBox(width, isMine ? 2.2 : edgeHeight, 0.23, x, (isMine ? 2.2 : edgeHeight) / 2, maxZ + 0.115, wall, 2.6);
  texturedBox(0.23, edgeHeight, depth, minX - 0.115, edgeHeight / 2, z, wall, 2.6);
  texturedBox(0.23, edgeHeight, depth, maxX + 0.115, edgeHeight / 2, z, wall, 2.6);
  for (const box of level.obstacles) {
    texturedBox(box.width, box.height, box.depth, box.x, box.height / 2, box.z, wall, 2.4);
  }

  scene.background = new THREE.Color(isMine ? 0x344c62 : 0x334f60);
  scene.fog = new THREE.FogExp2(isMine ? 0x344c62 : 0x334f60, isMine ? 0.046 : 0.032);
  arena.add(new THREE.HemisphereLight(0xc7eaff, 0x69788b, 2.0));
  const key = new THREE.DirectionalLight(0xa0c6ef, 1.7);
  key.position.set(-4, 8, 4);
  arena.add(key);
  const bounce = new THREE.DirectionalLight(0x9dcddc, 0.65);
  bounce.position.set(4, 3, -9);
  arena.add(bounce);

  if (isMine) {
    const snow = new THREE.MeshStandardMaterial({ color: 0xaecadd, map: load('snow'), roughness: 0.91 });
    const timber = new THREE.MeshStandardMaterial({ color: 0xcead88, map: load('timber'), roughness: 0.93 });
    for (const zone of level.outdoors) {
      texturedBox(zone.maxX-zone.minX, 0.009, zone.maxZ-zone.minZ,
        (zone.maxX+zone.minX)/2, 0, (zone.maxZ+zone.minZ)/2, snow, 3.6);
    }
    const roof = new THREE.MeshStandardMaterial({
      color: 0x809dae, map: wall.map, normalMap: wall.normalMap, roughness: 1,
      emissive: 0x213745, emissiveIntensity: 0.28,
    });
    const portalZ = level.outdoors[0].minZ - 0.5;
    texturedBox(width, 0.43, portalZ - minZ, x, 4.0, (portalZ + minZ) / 2, roof, 4.4);
    // The posts sit against the collision openings already authored in the level.
    for (const [cx, cz] of [[0, 6.04], [4.5, -1], [-4.5, -6], [4.5, -14], [-4.5, -25]]
      .filter(([cx, cz]) => [-1, 1].every(side => level.obstacles.some(wall =>
        Math.abs(wall.z - cz) < 0.1 && Math.abs(wall.x - side * wall.width / 2 - (cx + side * 1.5)) < 0.1)))) {
      for (const sign of [-1, 1]) {
        texturedBox(0.33, 3.08, 0.46, cx + sign * 1.56, 1.54, cz + 0.28, timber, 1.6);
      }
      texturedBox(3.53, 0.28, 0.49, cx, 2.96, cz + 0.27, timber, 1.6);
    }
    dressMine(arena, textures);
  } else {
    const landmark = sculpt(arena, 'warm tunnel marker');
    landmark.add(block(0.7, 1.1, 0.04), 0xe9ad55, [x, 1.35, minZ + 0.005], [0, 0, 0], true);
    landmark.finish();
  }
  return () => {
    disposeModel(arena);
    textures.forEach(texture => texture.dispose());
  };
}

function dressMine(scene, textures) {
  const dressing = sculpt(scene, 'mine rails, icicles and lanterns');
  for (const z of [3.8, 4.5, 5.17, 5.84, 6.52, 7.2, 7.85, 8.5, 9.15, 9.8, 10.45]) {
    dressing.add(block(1.25, 0.039, 0.19), 0x5d4a3c, [0, 0.023, z], [0, Math.sin(z * 6) * 0.07, 0]);
  }
  for (const sign of [-1, 1]) {
    dressing.add(block(0.068, 0.027, 7.1), 0x707f87, [sign * 0.42, 0.055, 7.1]);
  }
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const context = canvas.getContext('2d');
  context.clearRect(0, 0, 64, 64);
  const gradient = context.createRadialGradient(32, 32, 0, 32, 32, 32);
  gradient.addColorStop(0, 'rgba(255, 189, 107, 0.9)');
  gradient.addColorStop(0.24, 'rgba(250, 153, 70, 0.4)');
  gradient.addColorStop(1, 'rgba(255, 150, 66, 0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, 64, 64);
  const halo = new THREE.CanvasTexture(canvas);
  halo.colorSpace = THREE.SRGBColorSpace;
  textures.push(halo);
  const glow = new THREE.SpriteMaterial({ map: halo, opacity: 0.53, blending: THREE.AdditiveBlending, depthWrite: false });
  const lamps = [[1.43, 6.7, 2.77], [-1.75, 3.08, 3.78], [5.97, -0.24, 3.78],
    [-3.04, -5.23, 3.78], [5.1, -10.4, 3.78], [5.97, -13.25, 3.78], [-2.9, -21.4, 3.78], [7.4, -27.9, 3.78]];
  for (const [cx, cz, top] of lamps) {
    dressing.add(tube([cx, 2.08, cz], [cx, top, cz], 0.016, 0.016, 5), 0x4a403c);
    dressing.add(new THREE.CylinderGeometry(0.087, 0.081, 0.195, 6), 0xffbb6f,
      [cx, 1.95, cz], [0, 0.37, 0], true);
    dressing.add(block(0.244, 0.055, 0.224), 0x76593f, [cx, 2.08, cz]);
    dressing.add(block(0.22, 0.043, 0.21), 0x514138, [cx, 1.825, cz]);
    for (const sign of [-1, 1]) {
      for (const other of [-1, 1]) {
        dressing.add(block(0.024, 0.235, 0.024), 0x645242, [cx + sign * 0.097, 1.949, cz + other * 0.085]);
      }
    }
    const sprite = new THREE.Sprite(glow);
    sprite.position.set(cx, 1.949, cz);
    sprite.scale.setScalar(0.95);
    scene.add(sprite);
  }
  for (let i = 0; i < 25; i++) {
    const sign = i % 2 ? -1 : 1;
    const x = sign * (1.8 + (i % 8) * 1.49);
    const z = [5.8, -0.8, -5.9][i % 3];
    const length = 0.16 + (i % 6) * 0.12;
    dressing.add(tube([x, 2.66, z], [x + Math.sin(i) * 0.085, 2.66 - length, z + 0.05], 0.004, 0.036 + length * 0.09, 5),
      i % 4 ? 0x93c3d9 : 0xb1e2e9);
  }
  for (let i = 0; i < 18; i++) {
    const x = (i % 2 ? -1 : 1) * (7.4 + (i % 7));
    const z = 6.7 + (i * 1.78) % 3.8;
    dressing.add(facet(0.4 + (i % 5) * 0.16, 0.18 + (i % 4) * 0.13, 0.55),
      i % 3 ? 0x688a9f : 0x9bb7c6, [x, 0.13, z], [0.1, i * 0.63, 0.15]);
  }
  dressing.finish();
}
