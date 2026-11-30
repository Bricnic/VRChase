import * as THREE from 'three';
import { createBruteModel, createTreasureModels } from './chase-models.js';
import { createDogModel, createSkeletonModel } from './monster-models.js';
import { disposeModel } from './model-kit.js';

export function createChaseScene(scene, camera, playerId) {
  const chests = new Map();
  const monsters = new Map();
  const factories = { brute: createBruteModel, dog: createDogModel, skeleton: createSkeletonModel };
  const clock = { tick: 0, hz: 20, bark: null };
  const extraction = new THREE.Mesh(new THREE.RingGeometry(0.88, 1, 32),
    new THREE.MeshBasicMaterial({ color: 0x5deed6, side: THREE.DoubleSide }));
  extraction.rotation.x = -Math.PI / 2;
  const flag = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.9, 0.16),
    new THREE.MeshBasicMaterial({ color: 0x5deed6 }));
  scene.add(extraction, flag);
  extraction.visible = flag.visible = false;

  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 128;
  const context = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const cue = new THREE.Mesh(new THREE.PlaneGeometry(1.32, 0.22),
    new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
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

  function update(chase, tick) {
    if (!chase) return;
    const { round, exit } = chase;
    const visible = round.phase !== 'lobby';
    for (const loot of chase.treasures) {
      let model = chests.get(loot.id);
      if (!model) {
        model = createTreasureModels(loot.id);
        chests.set(loot.id, model);
        scene.add(model.chest, model.gem);
      }
      const { chest, gem } = model;
      const atChest = loot.mode === 'ground' && Math.hypot(loot.x - loot.anchor.x, loot.z - loot.anchor.z) <= 0.04;
      chest.visible = visible;
      chest.position.set(loot.anchor.x, 0, loot.anchor.z);
      model.lidAngle = visible ? (atChest ? 1.13 : 0.94) : 0;
      gem.visible = visible && (loot.mode === 'ground' ||
        (loot.mode === 'carried' && loot.carrierId !== playerId));
      gem.position.set(loot.x, atChest ? 0.95 : loot.mode === 'carried' ? 1.04 : 0.36, loot.z);
    }
    extraction.visible = flag.visible = visible;
    extraction.position.set(exit.x, 0.012, exit.z);
    extraction.scale.setScalar(exit.radius);
    flag.position.set(exit.x, 0.95, exit.z + exit.radius);
    clock.tick = tick;
    clock.hz = chase.tickHz;
    clock.bark = chase.bark;
    const seen = new Set();
    for (const target of chase.monsters) {
      seen.add(target.id);
      let model = monsters.get(target.id);
      if (!model) {
        model = factories[target.kind]();
        model.root.position.set(target.x, 0, target.z);
        scene.add(model.root);
        monsters.set(target.id, model);
      }
      model.target = target;
    }
    for (const [id, model] of monsters) {
      if (seen.has(id)) continue;
      disposeModel(model.root);
      monsters.delete(id);
    }
  }

  function frame(time, dt, blackout) {
    for (const { gem, lid, lidAngle } of chests.values()) {
      gem.rotation.y = time / 1300;
      lid.rotation.x += (lidAngle - lid.rotation.x) * Math.min(1, dt * 7);
    }
    for (const { root, target, animate } of monsters.values()) {
      const blend = Math.min(1, dt * 12);
      const dx = target.x - root.position.x, dz = target.z - root.position.z;
      root.position.x += dx * blend;
      root.position.z += dz * blend;
      root.rotation.y = target.yaw;
      const pace = Math.min(1, Math.hypot(dx, dz) * 4);
      if (target.kind === 'brute') animate(time, pace, target.mode === 'hunting');
      else animate(time, pace, {
        mode: target.mode,
        leap: Math.max(0, Math.min(1, 1 - (target.leapUntil - clock.tick) / (0.42 * clock.hz))),
        barking: clock.bark && clock.tick - clock.bark.tick < 0.5 * clock.hz &&
          Math.hypot(target.x - clock.bark.x, target.z - clock.bark.z) < 1.3,
      });
    }
    cover.visible = blackout > 0;
    cover.material.opacity = blackout;
  }

  return { setCue, update, frame, dispose: () => texture.dispose() };
}
