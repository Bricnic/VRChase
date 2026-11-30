import * as THREE from 'three';

export function createChaseScene(scene, camera, playerId) {
  const chest = new THREE.Group();
  const gold = new THREE.MeshBasicMaterial({ color: 0xffbc57 });
  const crate = new THREE.MeshLambertMaterial({ color: 0x66503b });
  const base = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.48, 0.65), crate);
  base.position.y = 0.25;
  const lid = new THREE.Mesh(new THREE.BoxGeometry(1.03, 0.14, 0.7), gold);
  lid.position.y = 0.53;
  chest.add(base, lid);
  const treasure = new THREE.Mesh(new THREE.OctahedronGeometry(0.27), gold);
  const brute = new THREE.Group();
  const stone = new THREE.MeshLambertMaterial({ color: 0x668fa1 });
  const seams = new THREE.MeshBasicMaterial({ color: 0xff8350 });
  function block(w, h, d, x, y, z, material) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    mesh.position.set(x, y, z);
    brute.add(mesh);
  }
  block(1.25, 1.25, 0.7, 0, 1.05, 0, stone);
  block(0.65, 0.55, 0.66, 0, 1.85, -0.06, stone);
  block(0.4, 0.12, 0.03, 0, 1.88, -0.402, seams);
  block(0.33, 0.85, 0.4, -0.78, 0.96, -0.15, stone);
  block(0.33, 0.85, 0.4, 0.78, 0.96, -0.15, stone);
  const extraction = new THREE.Mesh(new THREE.RingGeometry(0.88, 1, 32),
    new THREE.MeshBasicMaterial({ color: 0x5deed6, side: THREE.DoubleSide }));
  extraction.rotation.x = -Math.PI / 2;
  const flag = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.9, 0.16),
    new THREE.MeshBasicMaterial({ color: 0x5deed6 }));
  scene.add(chest, treasure, brute, extraction, flag);
  for (const item of [chest, treasure, brute, extraction, flag]) item.visible = false;

  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 128;
  const context = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const cue = new THREE.Mesh(new THREE.PlaneGeometry(1.32, 0.22),
    new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthTest: false, depthWrite: false }));
  cue.position.set(0, -0.46, -1.6);
  cue.renderOrder = 4;
  cue.visible = false;
  camera.add(cue);
  const cover = new THREE.Mesh(new THREE.PlaneGeometry(2, 2),
    new THREE.MeshBasicMaterial({ color: 0x14232d, transparent: true, depthTest: false, depthWrite: false }));
  cover.position.z = -0.1;
  cover.renderOrder = 3;
  cover.visible = false;
  camera.add(cover);
  let lastText = '';
  let bruteTarget = null;

  function setCue(text) {
    cue.visible = Boolean(text);
    if (text === lastText || !context) return;
    lastText = text;
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = 'rgba(12, 26, 33, 0.86)';
    context.fillRect(12, 12, 744, 104);
    context.fillStyle = '#edfaff';
    context.font = '600 38px system-ui';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(text, 384, 64, 690);
    texture.needsUpdate = true;
  }

  function update(chase) {
    if (!chase) return;
    const { treasure: loot, round, exit, treasureAnchor: anchor } = chase;
    const visible = round.phase !== 'lobby';
    const atChest = loot.mode === 'ground' && Math.hypot(loot.x - anchor.x, loot.z - anchor.z) <= 0.04;
    chest.visible = visible;
    chest.position.set(anchor.x, 0, anchor.z);
    treasure.visible = visible && (loot.mode === 'ground' ||
      (loot.mode === 'carried' && loot.carrierId !== playerId));
    treasure.position.set(loot.x, atChest ? 0.95 : loot.mode === 'carried' ? 1.04 : 0.36, loot.z);
    extraction.visible = flag.visible = visible;
    extraction.position.set(exit.x, 0.012, exit.z);
    extraction.scale.setScalar(exit.radius);
    flag.position.set(exit.x, 0.95, exit.z + exit.radius);
    if (chase.brute && !brute.visible) brute.position.set(chase.brute.x, 0, chase.brute.z);
    brute.visible = Boolean(chase.brute);
    bruteTarget = chase.brute;
    seams.color.set(bruteTarget?.mode === 'hunting' ? 0xff8350 : 0xbad6df);
  }

  function frame(time, dt, blackout) {
    treasure.rotation.y = time / 1300;
    if (bruteTarget) {
      const blend = Math.min(1, dt * 12);
      brute.position.x += (bruteTarget.x - brute.position.x) * blend;
      brute.position.z += (bruteTarget.z - brute.position.z) * blend;
      brute.rotation.y = bruteTarget.yaw;
    }
    cover.visible = blackout > 0;
    cover.material.opacity = blackout;
  }

  return { setCue, update, frame, dispose: () => texture.dispose() };
}
