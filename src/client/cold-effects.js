// Cold Mines hunter feedback: graybox campfire marker with ignition progress,
// one warm no-shadow point light, and short first-person heat/fire cues.
//
// createColdEffects builds the firepit once and only touches a few cached
// materials per frame. coldCue derives short gameplay-only copy from
// replicated chase state. Trap markers are never rendered here: untriggered
// traps stay hidden from hunters.

const LIGHT_COLOR = 0xffa04d;
const LIGHT_DISTANCE = 12;
const LIGHT_DECAY = 2;
const LIT_INTENSITY = 2.0;
const MAX_INTENSITY = 2.5;
const COOLDOWN_INTENSITY = 0.25;

const STONE_COLOR = 0x8b95a3;
const PIT_COLOR = 0x3a3f46;
const LOG_COLOR = 0x6b4a2f;
const POLE_COLOR = 0x4a545e;
const FLAME_OUTER_COLOR = 0xff7d1f;
const FLAME_INNER_COLOR = 0xffd34d;
const PROGRESS_COLOR = 0xffc45e;
const EMBER_COLOR = 0xc93a1c;
const BEACON_UNLIT = 0x9fb2c1;
const BEACON_LIGHTING = 0xffc45e;
const BEACON_LIT = 0xff7d1f;
const BEACON_COOLDOWN = 0xc93a1c;

const STONE_COUNT = 8;
const STONE_RADIUS = 0.8;
const FREEZING_BELOW = 25;
const CHILLY_BELOW = 50;

function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

function clamp01(value) {
  if (!isFiniteNumber(value)) return 0;
  if (value < 0) return 0;
  if (value > 1) return 1;
  return value;
}

function setColor(material, hex) {
  if (!material) return;
  if (material.color && typeof material.color.set === 'function') {
    material.color.set(hex);
  } else {
    material.color = hex;
  }
}

function setScale(mesh, x, y, z) {
  if (!mesh || !mesh.scale) return;
  if (typeof mesh.scale.set === 'function') mesh.scale.set(x, y, z);
  else {
    mesh.scale.x = x;
    mesh.scale.y = y;
    mesh.scale.z = z;
  }
}

function setPosition(mesh, x, y, z) {
  if (!mesh || !mesh.position) return;
  if (typeof mesh.position.set === 'function') mesh.position.set(x, y, z);
  else {
    mesh.position.x = x;
    mesh.position.y = y;
    mesh.position.z = z;
  }
}

function disposeResource(resource) {
  if (resource && typeof resource.dispose === 'function') {
    try {
      resource.dispose();
    } catch {
      // Ignore disposal failures on test doubles or torn-down renderers.
    }
  }
}

function isRespawning(chase, playerId) {
  return Array.isArray(chase?.respawning) && chase.respawning.includes(playerId);
}

// Short first-person heat/fire prompts for a live Cold Mines round.
// Gameplay words only: no heat numbers, ticks, positions, or player IDs.
export function coldCue(chase, playerId) {
  if (!chase || typeof chase !== 'object') return '';
  if (chase.round?.phase !== 'live') return '';
  const cold = chase.cold;
  if (!cold || typeof cold !== 'object') return '';
  if (isRespawning(chase, playerId)) {
    return 'You collapsed from the cold — warming up…';
  }
  const heat = cold.heat?.[playerId];
  if (isFiniteNumber(heat)) {
    if (heat <= 0) return 'You collapsed from the cold — warming up…';
    if (heat < FREEZING_BELOW) return 'Freezing! Get to the lit campfire!';
    if (heat < CHILLY_BELOW) return 'Getting cold — warm up at the campfire.';
  }
  switch (cold.fire?.mode) {
    case 'lighting':
      return 'Lighting the campfire… stay close!';
    case 'lit':
      return 'Campfire lit — stay warm but beware the brute!';
    case 'cooldown':
      return 'Campfire fading — relight it soon.';
    case 'unlit':
      return 'Light the campfire — stand close to kindle it.';
    default:
      return '';
  }
}

export function createColdEffects(THREE, scene) {
  if (!THREE || !scene || typeof scene.add !== 'function' || typeof scene.remove !== 'function') {
    throw new TypeError('createColdEffects requires a THREE namespace and a scene');
  }

  const disposables = [];
  function track(resource) {
    disposables.push(resource);
    return resource;
  }
  function mesh(geometry, material) {
    return new THREE.Mesh(track(geometry), track(material));
  }

  const group = new THREE.Group();
  group.visible = false;

  // Stone firepit base.
  const pit = mesh(
    new THREE.CylinderGeometry(0.55, 0.7, 0.14, 12),
    new THREE.MeshLambertMaterial({ color: PIT_COLOR }),
  );
  setPosition(pit, 0, 0.07, 0);
  group.add(pit);

  // Ring of blockout stones.
  const stoneGeometry = track(new THREE.BoxGeometry(0.22, 0.2, 0.16));
  const stoneMaterial = track(new THREE.MeshLambertMaterial({ color: STONE_COLOR }));
  for (let i = 0; i < STONE_COUNT; i += 1) {
    const angle = (i / STONE_COUNT) * Math.PI * 2;
    const stone = new THREE.Mesh(stoneGeometry, stoneMaterial);
    setPosition(stone, Math.cos(angle) * STONE_RADIUS, 0.1, Math.sin(angle) * STONE_RADIUS);
    if (stone.rotation) stone.rotation.y = -angle;
    group.add(stone);
  }

  // Crossed logs over the pit.
  const logGeometry = track(new THREE.BoxGeometry(0.95, 0.12, 0.12));
  const logMaterial = track(new THREE.MeshLambertMaterial({ color: LOG_COLOR }));
  for (let i = 0; i < 3; i += 1) {
    const log = new THREE.Mesh(logGeometry, logMaterial);
    setPosition(log, 0, 0.17 + i * 0.07, 0);
    if (log.rotation) log.rotation.y = (i / 3) * Math.PI;
    group.add(log);
  }

  // Warm emissive-look flames (unlit basic materials stay bright in the dark).
  const flameOuter = mesh(
    new THREE.ConeGeometry(0.34, 0.9, 8),
    new THREE.MeshBasicMaterial({ color: FLAME_OUTER_COLOR }),
  );
  setPosition(flameOuter, 0, 0.68, 0);
  const flameInner = mesh(
    new THREE.ConeGeometry(0.18, 0.55, 8),
    new THREE.MeshBasicMaterial({ color: FLAME_INNER_COLOR }),
  );
  setPosition(flameInner, 0, 0.55, 0);
  group.add(flameOuter, flameInner);

  // Glowing ember bed, visible only while cooling down.
  const ember = mesh(
    new THREE.CylinderGeometry(0.3, 0.34, 0.1, 10),
    new THREE.MeshBasicMaterial({ color: EMBER_COLOR }),
  );
  setPosition(ember, 0, 0.18, 0);
  group.add(ember);

  // Ignition progress pillar beside the pit, growing 0 -> 1 while lighting.
  const progressMesh = mesh(
    new THREE.BoxGeometry(0.16, 1, 0.16),
    new THREE.MeshBasicMaterial({ color: PROGRESS_COLOR }),
  );
  group.add(progressMesh);

  // A fixed pitch torch beside the firepit marks where to kindle the fire.
  const pole = mesh(
    new THREE.CylinderGeometry(0.037, 0.067, 1.51, 8),
    new THREE.MeshLambertMaterial({ color: 0x66503a }),
  );
  setPosition(pole, -1.05, 0.765, 0);
  group.add(pole);
  for (const y of [1.23, 1.34, 1.45]) {
    const wrap = mesh(new THREE.CylinderGeometry(0.074, 0.083, 0.061, 8),
      new THREE.MeshLambertMaterial({ color: y === 1.34 ? 0x45372d : 0x9e7651 }));
    setPosition(wrap, -1.05, y, 0);
    group.add(wrap);
  }
  const cup = mesh(new THREE.CylinderGeometry(0.143, 0.064, 0.2, 8),
    new THREE.MeshLambertMaterial({ color: 0x4d4b41 }));
  setPosition(cup, -1.05, 1.52, 0);
  group.add(cup);
  const beacon = mesh(
    new THREE.ConeGeometry(0.123, 0.29, 8),
    new THREE.MeshBasicMaterial({ color: BEACON_UNLIT }),
  );
  setPosition(beacon, -1.05, 1.688, 0);
  group.add(beacon);

  // The single dynamic light for this workstream: capped, warm, no shadows.
  const light = new THREE.PointLight(LIGHT_COLOR, 0, LIGHT_DISTANCE, LIGHT_DECAY);
  light.castShadow = false;
  setPosition(light, 0, 1.2, 0);
  group.add(light);
  track(light);

  scene.add(group);

  const state = { mode: 'hidden', progress: 0, baseFlame: 0, baseLight: 0 };
  let destroyed = false;

  function setProgressBar(progress) {
    const height = 0.05 + progress * 0.95;
    setScale(progressMesh, 1, height, 1);
    setPosition(progressMesh, 1.05, height / 2 + 0.03, 0);
  }

  function applyMode(mode, progress) {
    state.mode = mode;
    state.progress = progress;
    if (mode === 'unlit') {
      flameOuter.visible = false;
      flameInner.visible = false;
      ember.visible = false;
      progressMesh.visible = false;
      state.baseFlame = 0;
      state.baseLight = 0;
      light.intensity = 0;
      setColor(beacon.material, BEACON_UNLIT);
      return;
    }
    if (mode === 'lighting') {
      flameOuter.visible = true;
      flameInner.visible = false;
      ember.visible = false;
      progressMesh.visible = true;
      setProgressBar(progress);
      const size = 0.35 + 0.45 * progress;
      state.baseFlame = size;
      setScale(flameOuter, size, size, size);
      state.baseLight = 0.4 + 0.9 * progress;
      light.intensity = Math.min(state.baseLight, MAX_INTENSITY);
      setColor(beacon.material, BEACON_LIGHTING);
      return;
    }
    if (mode === 'lit') {
      flameOuter.visible = true;
      flameInner.visible = true;
      ember.visible = false;
      progressMesh.visible = false;
      state.baseFlame = 1;
      setScale(flameOuter, 1, 1, 1);
      setScale(flameInner, 1, 1, 1);
      state.baseLight = LIT_INTENSITY;
      light.intensity = Math.min(LIT_INTENSITY, MAX_INTENSITY);
      setColor(beacon.material, BEACON_LIT);
      return;
    }
    if (mode === 'cooldown') {
      flameOuter.visible = false;
      flameInner.visible = false;
      ember.visible = true;
      progressMesh.visible = false;
      setScale(ember, 1, 1, 1);
      state.baseFlame = 0;
      state.baseLight = COOLDOWN_INTENSITY;
      light.intensity = COOLDOWN_INTENSITY;
      setColor(beacon.material, BEACON_COOLDOWN);
      return;
    }
    // Unknown modes fail safe: dark pit, no flame, gray beacon.
    flameOuter.visible = false;
    flameInner.visible = false;
    ember.visible = false;
    progressMesh.visible = false;
    state.baseFlame = 0;
    state.baseLight = 0;
    light.intensity = 0;
    setColor(beacon.material, BEACON_UNLIT);
  }

  function hide() {
    state.mode = 'hidden';
    state.progress = 0;
    state.baseFlame = 0;
    state.baseLight = 0;
    light.intensity = 0;
    group.visible = false;
  }

  function update(chase) {
    if (destroyed) return;
    const fire = chase?.cold?.fire;
    // Traps are deliberately ignored: untriggered trap markers stay hidden.
    if (!fire || !isFiniteNumber(fire.x) || !isFiniteNumber(fire.z)) {
      hide();
      return;
    }
    if (chase?.round?.phase === 'lobby') {
      hide();
      return;
    }
    setPosition(group, fire.x, 0, fire.z);
    group.visible = true;
    applyMode(fire.mode, clamp01(fire.progress));
  }

  function frame(time) {
    if (destroyed || !group.visible) return;
    const t = isFiniteNumber(time) ? time : 0;
    if (state.mode === 'lit') {
      const wobble = 1 + 0.07 * Math.sin(t / 90) + 0.04 * Math.sin(t / 47);
      const stretch = 1 + 0.1 * Math.sin(t / 70);
      setScale(flameOuter, wobble, stretch, wobble);
      setScale(flameInner, 2 - wobble, 2 - stretch, 2 - wobble);
      light.intensity = Math.min(state.baseLight * (1 + 0.08 * Math.sin(t / 120)), MAX_INTENSITY);
      return;
    }
    if (state.mode === 'lighting') {
      const size = state.baseFlame;
      const wobble = size * (1 + 0.12 * Math.sin(t / 80));
      const stretch = size * (1 + 0.15 * Math.sin(t / 65));
      setScale(flameOuter, wobble, stretch, wobble);
      light.intensity = Math.min(state.baseLight * (1 + 0.12 * Math.sin(t / 110)), MAX_INTENSITY);
      const pulse = 1 + 0.15 * Math.sin(t / 150);
      setScale(beacon, pulse, pulse, pulse);
      return;
    }
    if (state.mode === 'cooldown') {
      const pulse = 1 + 0.06 * Math.sin(t / 200);
      setScale(ember, pulse, 1, pulse);
    }
  }

  function dispose() {
    if (destroyed) return;
    destroyed = true;
    try {
      scene.remove(group);
    } catch {
      // The scene may already be torn down; resources below still release.
    }
    for (const resource of disposables) disposeResource(resource);
  }

  return { update, frame, dispose };
}
