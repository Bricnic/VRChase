import * as THREE from 'three';
import { advancePosition } from '../shared/movement.js';
import { createFrameMonitor } from './frame-monitor.js';
import { chaseCue, createChaseInput } from './chase-input.js';
import { createChaseScene } from './chase-scene.js';
import { coldCue, createColdEffects } from './cold-effects.js';
import { createTrapView } from './trap-view.js';
import { deriveSnapshotAudio } from './audio-events.js';
import { createHunterModel, createMitten } from './hunter-model.js';
import { buildArena } from './mine-environment.js';
import { disposeModel } from './model-kit.js';
import { createFlailDetector } from './flail.js';
import { handTouchesGem, isGemInChest } from '../shared/gem-reach.js';

const headDirection = new THREE.Vector3();
const headRotation = new THREE.Quaternion();
const TURN_STEP = Math.PI / 6;
const wrapYaw = yaw => Math.atan2(Math.sin(yaw), Math.cos(yaw));
const deadzone = value => Math.abs(value) < 0.2 ? 0 : value;
export const DESKTOP_PITCH_SPEED = 1.8;
export const DESKTOP_PITCH_LIMIT = 1.2;
export function stepDesktopPitch(pitch, up, down, dt) {
  const next = pitch + (Number(up) - Number(down)) * DESKTOP_PITCH_SPEED * dt;
  return Math.max(-DESKTOP_PITCH_LIMIT, Math.min(DESKTOP_PITCH_LIMIT, next));
}

function readThumbstick(session, hand) {
  const axes = [...session.inputSources].find(source => source.handedness === hand)?.gamepad?.axes;
  if (!axes || axes.length < 2) return [0, 0];
  const offset = axes.length >= 4 ? 2 : 0;
  return [deadzone(axes[offset]), deadzone(axes[offset + 1])];
}

export function createHunterView(container, level, tuning, id,
  { avatar, initialLayoutRevision = 0, onMove, onStats, onSession, onInteract, onTouchGem, onDrop, onFlail = () => {}, onCue, audio = null }) {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.xr.enabled = true;
  renderer.xr.setReferenceSpaceType('local-floor');
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.23;
  container.append(renderer.domElement);
  const scene = new THREE.Scene();
  let disposeArena = buildArena(scene, level);
  const rig = new THREE.Group();
  scene.add(rig);
  const camera = new THREE.PerspectiveCamera(68, 1, 0.05, 120);
  camera.position.y = 1.65;
  rig.add(camera);
  const hands = new Map();
  let preferredHand = 'right';
  const previousHands = new Map();
  const palmRotation = new THREE.Quaternion();
  const palmPosition = new THREE.Vector3();
  const previewHand = createMitten(1, avatar);
  previewHand.position.set(0.31, -0.27, -0.62);
  previewHand.rotation.x = -0.36;
  const previewGem = new THREE.Group();
  previewGem.position.set(0, 0.085, -0.08);
  previewHand.add(previewGem);
  camera.add(previewHand);
  previewHand.visible = false;
  for (let index = 0; index < 2; index++) {
    const grip = renderer.xr.getControllerGrip(index);
    const left = createMitten(-1, avatar);
    const right = createMitten(1, avatar);
    const gemHand = new THREE.Group();
    gemHand.position.set(0, 0.085, -0.08);
    function setHand(event) {
      left.visible = event.data.handedness === 'left';
      right.visible = !left.visible;
      hands.set(event.data.handedness, gemHand);
    }
    left.visible = right.visible = false;
    grip.add(left, right, gemHand);
    grip.addEventListener('connected', setHand);
    grip.addEventListener('disconnected', event => hands.delete(event.data.handedness));
    rig.add(grip);
  }
  const remote = new Map();
  const chaseScene = createChaseScene(scene, camera, carrier => carrier === id
    ? (session ? hands.get(preferredHand) ?? hands.values().next().value : previewGem)
    : remote.get(carrier)?.model.gemHand);
  const coldEffects = createColdEffects(THREE, scene);
  const trapView = createTrapView(scene);
  const heardTraps = new Set();
  const flail = createFlailDetector((...args) => { audio?.play('flail'); onFlail(...args); });
  let lastBark = -1;
  let prevSnapshot = null;
  let lastGrowlTick = -Infinity;
  let stepAcc = 0;
  let stepFrom = null;
  const chaseInput = createChaseInput({
    onInteract(hand) {
      if (!carrierIds.has(id) && (hand === 'left' || hand === 'right')) preferredHand = hand;
      onInteract();
    },
    onDrop,
  });
  const keys = new Set();
  let yaw = 0;
  let pitch = 0;
  let session = null;
  let nextTurn = true;
  let seq = 0;
  let lastSent = -Infinity;
  let lastFrame = 0;
  let target = null;
  let position = null;
  let lastAck = 0;
  let frameMonitor = null;
  let roundId = 0;
  let caught = false;
  let preparing = false;
  let teleport = null;
  let revealAt = 0;
  let cue = '';
  let looseChestGems = [];
  let carrierIds = new Set();
  let layoutRevision = initialLayoutRevision;

  const resize = () => {
    if (renderer.xr.isPresenting) return;
    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height);
  };
  const observer = new ResizeObserver(resize);
  observer.observe(container);
  resize();
  const controlKeys = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']);
  const keyDown = event => {
    if (event.target instanceof HTMLInputElement) return;
    if (event.code === 'KeyF' && !session && !event.repeat) {
      audio?.play('flail');
      onFlail();
      return;
    }
    if (!controlKeys.has(event.code)) return;
    event.preventDefault();
    if (!event.repeat) audio?.unlock();
    keys.add(event.code);
  };
  const keyUp = event => keys.delete(event.code);
  const clearKeys = () => keys.clear();
  window.addEventListener('keydown', keyDown);
  window.addEventListener('keyup', keyUp);
  window.addEventListener('blur', clearKeys);

  function receive(snapshot) {
    const chase = snapshot.chase;
    const geometryChanged = snapshot.level && snapshot.layoutRevision !== layoutRevision;
    if (geometryChanged) {
      level = snapshot.level;
      layoutRevision = snapshot.layoutRevision;
      disposeArena();
      disposeArena = buildArena(scene, level);
      previousHands.clear();
    }
    carrierIds = new Set(chase?.treasures.map(item => item.carrierId).filter(Boolean));
    looseChestGems = chase?.round.phase === 'live' && !carrierIds.has(id)
      ? chase.treasures.filter(isGemInChest) : [];
    chaseScene.update(chase, snapshot.tick);
    coldEffects.update(chase ?? null);
    trapView.update(snapshot);
    const audioCue = audio ? deriveSnapshotAudio(prevSnapshot, snapshot, id) : null;
    prevSnapshot = snapshot;
    if (audioCue) {
      for (const event of audioCue.events) audio.play(event.name, { gain: event.gain ?? 1 });
      audio.setChase(audioCue.chase.level);
      audio.setFire(audioCue.fire);
      const cooldown = 4 * (chase?.tickHz ?? 20);
      if (audioCue.chase.newlyHunted && snapshot.tick - lastGrowlTick > cooldown) {
        lastGrowlTick = snapshot.tick;
        audio.growl();
      }
    }
    const nextRound = chase?.round.id ?? 0;
    if (nextRound !== roundId) {
      heardTraps.clear();
      lastBark = -1;
    }
    const own = snapshot.players.find(player => player.id === id);
    const bark = chase?.bark;
    if (own && bark && bark.tick !== lastBark && snapshot.tick - bark.tick < 0.6 * chase.tickHz &&
        Math.hypot(own.x - bark.x, own.z - bark.z) < 11) {
      audio?.play('dog');
      lastBark = bark.tick;
    }
    preparing = chase?.round.phase === 'setup';
    let text = chase ? chaseCue(chase, id) : '';
    if (preparing) text = 'The Dungeon Master is placing traps.';
    else if (chase?.cold?.collapsed?.includes(id)) text = 'Collapsed from cold. Returning to entry…';
    else if (chase?.cold && chase.round.phase === 'live' && !chase.respawning.includes(id)) {
      const { treasures, cold } = chase;
      let action = coldCue(chase, id);
      if (treasures.some(treasure => treasure.carrierId === id)) action = 'Carry the gem to the cyan exit.';
      if (!carrierIds.has(id) && own && treasures.some(treasure => treasure.mode === 'ground' &&
          Math.hypot(own.x - treasure.x, own.z - treasure.z) <= 1.25)) {
        action = session ? 'Touch the gem with a hand or pull the trigger.' : 'Press E to take the gem.';
      }
      let recentTrap;
      for (const event of chase.trapEvents ?? []) {
        if (event.playerId !== id || snapshot.tick - event.tick > 3 * chase.tickHz) continue;
        recentTrap = event.kind;
        if (!heardTraps.has(event.kind)) {
          heardTraps.add(event.kind);
          audio?.play(event.kind);
        }
      }
      if (own?.speedFactor < 1) action = 'Snared! Movement slowed.';
      else if (recentTrap === 'alarm') action = 'Alarm tripped! Your position was revealed.';
      else if (recentTrap === 'snare') action = 'Snare released.';
      else if (chase.injuries[id]) action = `Skeleton hits ${chase.injuries[id]}/3. Swing to knock it back.`;
      else if (own && chase.monsters.some(actor => actor.kind !== 'brute' &&
          Math.hypot(actor.x - own.x, actor.z - own.z) < 2)) {
        action = session ? 'Swing your arms to fend it off.' : 'Press F to fend it off.';
      }
      const heat = cold.heat[id];
      text = Number.isFinite(heat) ? `Heat ${Math.round(heat)}% · ${action}` : action;
    }
    chaseScene.setCue(session ? text : '');
    if (cue !== text) {
      cue = text;
      onCue(text);
    }
    const nextCaught = chase?.respawning.includes(id) ?? false;
    const seen = new Set();
    for (const player of snapshot.players) {
      if (player.id === id) {
        target = player;
        if (!position) {
          position = { x: player.x, z: player.z };
          yaw = player.yaw;
        } else if (geometryChanged) {
          position = { x: player.x, z: player.z };
          lastAck = player.ackSeq;
        } else if (roundId !== nextRound || (caught && !nextCaught)) {
          teleport = { x: player.x, z: player.z, at: performance.now() + 120 };
          revealAt = teleport.at + 60;
        }
        continue;
      }
      seen.add(player.id);
      let record = remote.get(player.id);
      if (!record) {
        const model = createHunterModel(player.avatar);
        model.root.position.set(player.x, 0, player.z);
        model.root.rotation.y = player.yaw;
        record = { model, mesh: model.root };
        remote.set(player.id, record);
        scene.add(model.root);
      }
      record.target = player;
      record.mesh.visible = !chase?.respawning.includes(player.id);
    }
    roundId = nextRound;
    caught = nextCaught;
    for (const [playerId, record] of remote) {
      if (!seen.has(playerId)) {
        chaseScene.detachHand(record.model.gemHand);
        disposeModel(record.mesh);
        remote.delete(playerId);
      }
    }
  }

  function sampleGemHands(frame) {
    const reference = renderer.xr.getReferenceSpace();
    if (!frame || !reference) {
      previousHands.clear();
      return;
    }
    for (const source of session.inputSources) {
      const hand = source.handedness;
      if (!source.gripSpace || (hand !== 'left' && hand !== 'right')) continue;
      const pose = frame.getPose(source.gripSpace, reference);
      if (!pose) {
        previousHands.delete(source);
        continue;
      }
      const { position: point, orientation } = pose.transform;
      palmRotation.set(orientation.x, orientation.y, orientation.z, orientation.w);
      palmPosition.set(0, -0.016, -0.055).applyQuaternion(palmRotation).add(point);
      rig.localToWorld(palmPosition);
      const to = { x: palmPosition.x, y: palmPosition.y, z: palmPosition.z };
      const last = previousHands.get(source);
      const from = last && Math.hypot(to.x - last.point.x, to.y - last.point.y, to.z - last.point.z) <= 0.9
        ? last.point : to;
      const gem = looseChestGems.find(item => handTouchesGem(from, to, item));
      previousHands.set(source, { point: to, gemId: gem?.id });
      if (!gem || last?.gemId === gem.id) continue;
      preferredHand = hand;
      onTouchGem({ gemId: gem.id, from, to });
      break;
    }
  }

  function controls(dt, frame) {
    if (session) {
      const [strafe, back] = readThumbstick(session, 'left');
      const [turn] = readThumbstick(session, 'right');
      if (Math.abs(turn) < 0.3) nextTurn = true;
      if (nextTurn && Math.abs(turn) > 0.7) {
        yaw = wrapYaw(yaw - Math.sign(turn) * TURN_STEP);
        previousHands.clear();
        nextTurn = false;
      }
      const space = renderer.xr.getReferenceSpace();
      const orientation = space && frame?.getViewerPose(space)?.transform.orientation;
      let heading = yaw;
      if (orientation) {
        const { x, y, z, w } = orientation;
        headDirection.set(0, 0, -1).applyQuaternion(headRotation.set(x, y, z, w));
        if (Math.hypot(headDirection.x, headDirection.z) > 0.05) {
          heading = wrapYaw(yaw + Math.atan2(-headDirection.x, -headDirection.z));
        }
      }
      return { strafe, forward: -back, yaw: heading };
    }
    yaw = wrapYaw(yaw + (Number(keys.has('ArrowLeft')) - Number(keys.has('ArrowRight'))) * 1.8 * dt);
    pitch = stepDesktopPitch(pitch, keys.has('ArrowUp'), keys.has('ArrowDown'), dt);
    return {
      strafe: Number(keys.has('KeyD')) - Number(keys.has('KeyA')),
      forward: Number(keys.has('KeyW')) - Number(keys.has('KeyS')),
      yaw,
    };
  }

  function trackFrame(now) {
    if (session?.visibilityState !== 'visible' || !frameMonitor) return;
    const rate = frameMonitor.record(now);
    if (!rate) return;
    const { calls, triangles } = renderer.info.render;
    onStats({ ...rate, targetHz: session.frameRate ?? 72, calls, triangles });
  }

  renderer.setAnimationLoop((time, frame) => {
    const frameMs = lastFrame ? time - lastFrame : 0;
    lastFrame = time;
    const dt = Math.min(Math.max(frameMs, 0) / 1000, 0.05);
    if (teleport && time >= teleport.at) {
      position = { x: teleport.x, z: teleport.z };
      teleport = null;
      if (target) lastAck = target.ackSeq;
    }
    if (position) {
      const input = controls(dt, frame);
      const canWalk = !preparing && !caught && !teleport;
      if (canWalk && session) flail.sample(time, frame, session, renderer.xr.getReferenceSpace());
      if (canWalk && time - lastSent >= 1000 / tuning.tickHz) {
        lastSent = time;
        onMove({ ...input, seq: ++seq });
      }
      const magnitude = Math.max(1, Math.hypot(input.strafe, input.forward));
      if (canWalk) {
        position = advancePosition(position, {
          ...input, strafe: input.strafe / magnitude, forward: input.forward / magnitude,
        }, level, tuning, dt * (target.speedFactor ?? 1));
      }
      if (canWalk && (target.ackSeq !== lastAck || Math.hypot(position.x - target.x, position.z - target.z) > 0.35)) {
        lastAck = target.ackSeq;
        // Smooth only the shared body. XR head pose remains local to the headset.
        const weight = Math.min(1, dt * 7);
        position.x += (target.x - position.x) * weight;
        position.z += (target.z - position.z) * weight;
      }
      if (canWalk && Math.hypot(input.strafe, input.forward) > 0.1 && stepFrom) {
        stepAcc += Math.hypot(position.x - stepFrom.x, position.z - stepFrom.z);
        if (stepAcc >= 2.3) {
          stepAcc = 0;
          audio?.step();
        }
      } else if (!canWalk) {
        stepAcc = 0;
      }
      stepFrom = { x: position.x, z: position.z };
      rig.position.set(position.x, 0, position.z);
      rig.rotation.y = yaw;
      if (!session) {
        camera.rotation.x = pitch;
      }
    }
    for (const { mesh, model, target: player } of remote.values()) {
      const weight = Math.min(1, dt * 12);
      const dx = player.x - mesh.position.x, dz = player.z - mesh.position.z;
      mesh.position.x += dx * weight;
      mesh.position.z += dz * weight;
      mesh.rotation.y += wrapYaw(player.yaw - mesh.rotation.y) * weight;
      model.animate(time, Math.hypot(dx, dz) * 4, carrierIds.has(player.id));
    }
    if (session && !preparing && !caught && !teleport && looseChestGems.length) sampleGemHands(frame);
    else previousHands.clear();
    previewHand.visible = !session && carrierIds.has(id);
    const blackout = caught || teleport ? 1 : Math.max(0, Math.min(1, 1 - (time - revealAt) / 180));
    chaseScene.frame(time, dt, revealAt || caught ? blackout : 0);
    trapView.frame();
    coldEffects.frame(time);
    renderer.render(scene, camera);
    trackFrame(time);
  });

  let disposed = false;
  return {
    receive,
    async enterVr() {
      if (session) return;
      if (!navigator.xr || !isSecureContext) {
        throw new Error('Quest VR requires a trusted HTTPS address for this host.');
      }
      audio?.unlock();
      const requested = await navigator.xr.requestSession('immersive-vr', { requiredFeatures: ['local-floor'] });
      if (disposed) {
        await requested.end();
        return;
      }
      session = requested;
      function visibilityChanged() {
        frameMonitor?.pause();
      }
      requested.addEventListener('visibilitychange', visibilityChanged);
      requested.addEventListener('end', () => {
        requested.removeEventListener('visibilitychange', visibilityChanged);
        chaseInput.setSession(null);
        flail.reset();
        session = null;
        pitch = 0;
        chaseScene.setCue('');
        frameMonitor = null;
        lastFrame = 0;
        lastSent = -Infinity;
        if (disposed) return;
        resize();
        camera.position.set(0, 1.65, 0);
        camera.quaternion.identity();
        camera.scale.setScalar(1);
        onSession(false);
      }, { once: true });
      pitch = 0;
      camera.rotation.x = 0;
      try {
        await renderer.xr.setSession(requested);
      } catch (error) {
        await requested.end().catch(() => {});
        throw error;
      }
      lastFrame = 0;
      lastSent = -Infinity;
      frameMonitor = createFrameMonitor();
      chaseInput.setSession(requested);
      onSession(true);
    },
    destroy() {
      disposed = true;
      observer.disconnect();
      renderer.setAnimationLoop(null);
      chaseInput.destroy();
      coldEffects.dispose();
      void session?.end().catch(() => {});
      window.removeEventListener('keydown', keyDown);
      window.removeEventListener('keyup', keyUp);
      window.removeEventListener('blur', clearKeys);
      disposeArena();
      const resources = new Set();
      scene.traverse(node => {
        if (node.geometry) resources.add(node.geometry);
        if (Array.isArray(node.material)) for (const resource of node.material) resources.add(resource);
        else if (node.material) resources.add(node.material);
      });
      for (const resource of resources) resource.dispose();
      chaseScene.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
