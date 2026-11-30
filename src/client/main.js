import { PROTOCOL_VERSION } from '../shared/protocol.js';
import { hunterLabel } from '../shared/hunter-names.js';
import { createSnapshotReceiver, projectForHunter } from '../shared/sync.js';
import { createMapView } from './map-view.js';
import { mountLobby } from './lobby.js';
import { createPeerBridge } from './peer.js';
import { mountChaseControls } from './chase-controls.js';
import { mountMineControls } from './mine-controls.js';
import { mountDungeonControls } from './dungeon-controls.js';
import { AUDIO_GROWLS, AUDIO_SAMPLES, AUDIO_STEPS } from './audio-assets.js';
import { createGameAudio } from './audio.js';
import { deriveSnapshotAudio } from './audio-events.js';
import './app.css';

const lobbyElement = document.querySelector('#lobby');
const viewElement = document.querySelector('#view');
const toolbar = document.createElement('div');
toolbar.id = 'session-tools';
const leaveButton = document.createElement('button');
leaveButton.type = 'button';
const muteButton = document.createElement('button');
muteButton.type = 'button';
const metrics = document.createElement('output');
metrics.id = 'metrics';
const cue = document.createElement('p');
cue.id = 'chase-cue';
const chaseControlsElement = document.createElement('div');
const mineControlsElement = document.createElement('div');
const dungeonControlsElement = document.createElement('div');
const arenaLabel = document.createElement('p');
arenaLabel.id = 'arena-label';
toolbar.append(leaveButton, muteButton, metrics, cue);

const audio = createGameAudio({ samples: AUDIO_SAMPLES, steps: AUDIO_STEPS, growls: AUDIO_GROWLS });
try {
  audio.setMuted(localStorage.getItem('vrchase-muted') === '1');
} catch { /* Private browsing: sound stays on. */ }
function syncMuteLabel() {
  muteButton.textContent = audio.isMuted() ? 'Unmute' : 'Mute';
}
syncMuteLabel();
muteButton.addEventListener('click', () => {
  audio.setMuted(!audio.isMuted());
  try { localStorage.setItem('vrchase-muted', audio.isMuted() ? '1' : '0'); } catch {}
  syncMuteLabel();
});
window.addEventListener('pointerdown', () => audio.unlock());
window.addEventListener('keydown', () => audio.unlock());
document.addEventListener('click', event => {
  if (event.target?.closest?.('button')) audio.play('click');
});
let view;
let worldMessage;
let bridge;
let socket;
let ready;
let latest;
let role = 'idle';
let currentCode = '';
let attemptedCode = '';
let hostVersion = null;
let currentHunterLabel = '';
let canEnterVr = false;
let fastPath = false;
let stats;
let inVr = false;

const errors = {
  'not-found': 'Room not found. Check the code and try again.',
  full: 'That room is full.',
  'in-progress': 'A chase is in progress. Try again after the round ends.',
  'rate-limit': 'Too many attempts. Wait a few seconds and try again.',
};

const lobby = mountLobby(lobbyElement, {
  onHost: () => void request({ type: 'host' }),
  onJoin: (code, name, avatar) => void request({ type: 'join', code, name, avatar }),
  onEnterVr: async () => {
    if (!canEnterVr || !view || inVr) return;
    try { await view.enterVr(); } catch (error) {
      if (role === 'hunter') update(false, error.message || 'Could not enter immersive VR.');
    }
  },
});
lobbyElement.append(toolbar, arenaLabel, dungeonControlsElement, chaseControlsElement, mineControlsElement);
lobby.update({ browserVersion: PROTOCOL_VERSION });

function update(connecting = false, message = '') {
  document.body.dataset.role = role;
  lobby.update({
    role, code: currentCode, attemptedCode, hostVersion,
    hunterLabel: currentHunterLabel, canEnterVr, connecting, message,
  });
  leaveButton.textContent = role === 'host' ? 'End room' : 'Leave room';
}

function updateMetrics() {
  if (role === 'host') {
    const count = latest?.players.length ?? 0;
    metrics.textContent = `${count} ${count === 1 ? 'hunter' : 'hunters'}`;
    return;
  }
  if (role !== 'hunter') return;
  const path = fastPath ? 'Direct LAN updates' : 'WebSocket updates';
  metrics.textContent = stats
    ? `${path} · ${stats.fps.toFixed(1)} fps / ${stats.targetHz} Hz · ${stats.lowestFps.toFixed(1)} lowest 1s fps · ${stats.worstMs.toFixed(1)} ms worst frame · ${stats.calls} draw calls · ${stats.triangles} triangles${stats.longGaps ? ` · ${stats.longGaps} unclassified gaps ≥5s` : ''}`
    : `${path} · ${inVr ? 'Measuring headset frames' : 'Desktop preview · WASD to walk · Arrows to look · F to swing'}`;
  metrics.dataset.transport = fastPath ? 'rtc' : 'ws';
}

function send(message) {
  if (socket?.readyState === WebSocket.OPEN && socket.bufferedAmount < 64 * 1024) {
    socket.send(JSON.stringify(message));
  }
}

function clearRoom(message = '') {
  audio.setAmbience(false);
  audio.setChase(0);
  audio.setFire(0);
  bridge?.destroy();
  view?.destroy();
  view = bridge = latest = worldMessage = stats = undefined;
  canEnterVr = fastPath = inVr = false;
  role = 'idle';
  currentCode = '';
  currentHunterLabel = '';
  delete metrics.dataset.transport;
  metrics.textContent = '';
  cue.textContent = '';
  arenaLabel.textContent = '';
  update(false, message);
}

leaveButton.addEventListener('click', () => {
  send({ type: 'leave' });
  clearRoom();
});

let lastHostGrowl = 0;

function driveHostAudio(previous, snapshot) {
  const result = deriveSnapshotAudio(previous, snapshot, null);
  for (const event of result.events) audio.play(event.name, { gain: event.gain ?? 1 });
  audio.setChase(result.chase.level);
  audio.setFire(result.fire);
  const now = performance.now();
  if (result.chase.newlyHunted && now - lastHostGrowl > 4000) {
    lastHostGrowl = now;
    audio.growl();
  }
}

function receiveState(message) {
  const snapshot = worldMessage?.(message);
  if (!snapshot) return;
  const previous = latest;
  latest = snapshot;
  if (role === 'host') driveHostAudio(previous, snapshot);
  view?.render(snapshot);
  updateMetrics();
}

function handleMessage(message) {
  switch (message.type) {
    case 'joined': {
      role = message.role;
      currentHunterLabel = role === 'hunter' ? hunterLabel(message) : '';
      arenaLabel.textContent = message.level.name;
      currentCode = message.code;
      audio.play('confirm');
      audio.setAmbience(true);
      const receiver = createSnapshotReceiver();
      worldMessage = receiver;
      document.body.dataset.role = role;
      bridge = createPeerBridge({
        role, send, onDelta: receiveState,
        onStatus(active) {
          fastPath = active;
          updateMetrics();
        },
      });
      if (role === 'host') {
        let trapKind = null;
        let monsterKind = null;
        let dungeonPiece = null;
        const map = createMapView(viewElement, message.level, {
          onPoint(point) {
            if (dungeonPiece) {
              audio.play('confirm', { gain: 0.7 });
              send({ type: 'edit-dungeon', kind: dungeonPiece.kind, id: dungeonPiece.id, ...point });
            } else if (monsterKind) {
              audio.play('monsterplace');
              send({ type: 'place-monster', kind: monsterKind, ...point });
            } else if (trapKind) {
              audio.play('trapplace');
              send({ type: 'place-trap', kind: trapKind, ...point });
            }
          },
        });
        const dungeon = mountDungeonControls(dungeonControlsElement, {
          onSelection(piece) {
            dungeonPiece = piece;
            map.setDungeonPiece(piece);
          },
        });
        const chase = mountChaseControls(chaseControlsElement, {
          onStart: () => send({ type: 'start-round' }),
          onMonsterKind(kind) {
            monsterKind = kind;
            map.setMonsterKind(kind);
            if (kind) {
              trapKind = null;
              map.setTrapKind(null);
              mine.clearSelection();
            }
          },
        });
        const mine = mountMineControls(mineControlsElement, {
          onBegin: () => send({ type: 'begin-chase' }),
          onTrapKind(kind) {
            trapKind = kind;
            map.setTrapKind(kind);
            if (kind) {
              monsterKind = null;
              map.setMonsterKind(null);
              chase.setMonsterPlacement(false);
            }
          },
        });
        view = {
          render(snapshot) {
            const state = snapshot.chase;
            dungeon.update(snapshot.level ?? message.level, state);
            if (dungeonPiece && state?.round.phase !== 'lobby') {
              dungeonPiece = null;
              map.setDungeonPiece(null);
            }
            const canPlace = state?.round.phase === 'setup' || state?.round.phase === 'live';
            if (trapKind && (!canPlace || state?.traps?.some(trap => trap.kind === trapKind))) {
              trapKind = null;
              map.setTrapKind(null);
            }
            if (monsterKind && (!canPlace || state.monsters.length >= state.monsterLimit)) {
              monsterKind = null;
              map.setMonsterKind(null);
              chase.setMonsterPlacement(false);
            }
            map.render(snapshot);
            chase.update(snapshot);
            mine.update(snapshot);
          },
          destroy() {
            chase.destroy();
            mine.destroy();
            dungeon.destroy();
            map.destroy();
          },
        };
        update(false, 'Share the room code with hunters.');
        break;
      }
      update(false, 'Joined. Enter VR when ready.');
      void import('./hunter-view.js').then(({ createHunterView }) => {
        if (worldMessage !== receiver || role !== 'hunter') return;
        const hunter = createHunterView(viewElement, message.level, message.tuning, message.id, {
          audio,
          avatar: message.avatar,
          initialLayoutRevision: message.layoutRevision,
          onMove: move => send({ type: 'move', ...move }),
          onInteract: () => send({ type: 'interact' }),
          onTouchGem: contact => send({ type: 'touch-gem', ...contact }),
          onDrop: () => send({ type: 'drop-treasure' }),
          onFlail: () => send({ type: 'flail' }),
          onCue: text => { cue.textContent = text; },
          onStats(sample) {
            stats = sample;
            updateMetrics();
          },
          onSession(active) {
            if (role !== 'hunter') return;
            inVr = active;
            if (active) stats = undefined;
            update(false, active ? 'In VR.' : 'VR session ended.');
            updateMetrics();
          },
        });
        view = { render: hunter.receive, destroy: hunter.destroy, enterVr: hunter.enterVr };
        if (latest) view.render(latest);
        canEnterVr = true;
        update(false, 'Joined. Enter VR when ready.');
      }).catch(error => {
        if (worldMessage === receiver && role === 'hunter') update(false, `Graybox view unavailable. ${error.message}`);
      });
      break;
    }
    case 'snapshot': receiveState(message); break;
    case 'delta':
      if (role === 'host') bridge?.broadcast(projectForHunter(message));
      receiveState(message);
      break;
    case 'signal': void bridge?.receiveSignal(message); break;
    case 'peer-left': bridge?.remove(message.peerId); break;
    case 'room-ended': audio.play('drop'); clearRoom('The host ended the room.'); break;
    case 'game-notice': update(false, message.message); break;
    case 'error': audio.play('error'); update(false, errors[message.reason] ?? 'Could not join that room.'); break;
  }
}

function connect() {
  if (ready) return ready;
  const url = new URL('/session', location.href);
  url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const connection = new WebSocket(url);
  socket = connection;
  ready = new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      reject(new Error('The host did not respond. Check the address and try again.'));
      connection.close();
    }, 6000);
    connection.addEventListener('message', event => {
      const message = JSON.parse(event.data);
      if (message.type === 'hello') {
        clearTimeout(timeout);
        hostVersion = Number.isSafeInteger(message.version) ? message.version : null;
        if (hostVersion === PROTOCOL_VERSION) {
          lobby.update({ hostVersion });
          resolve();
        } else {
          socket = ready = undefined;
          connection.close();
          reject(new Error('This browser and host use incompatible protocol versions.'));
        }
      } else {
        handleMessage(message);
      }
    });
    connection.addEventListener('close', () => {
      clearTimeout(timeout);
      if (socket === connection) {
        socket = ready = undefined;
        if (role !== 'idle') {
          audio.play('error');
          clearRoom('Lost connection to the host.');
        }
      }
      reject(new Error('Could not reach the host. Check the address and try again.'));
    });
  });
  return ready;
}

async function request(message) {
  if (role !== 'idle') return;
  attemptedCode = message.type === 'join' ? message.code : '';
  if (!ready) hostVersion = null;
  update(true, 'Connecting…');
  try {
    await connect();
    send(message);
  } catch (error) {
    update(false, error.message);
  }
}
