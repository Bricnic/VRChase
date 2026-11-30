import { randomUUID } from 'node:crypto';
import { WebSocket } from 'ws';
import { isRecord, PROTOCOL_VERSION } from '../shared/protocol.js';
import { createDelta, projectForHunter } from '../shared/sync.js';
import { uniqueHunterName } from '../shared/hunter-names.js';
import { createRoomRegistry, isRoomCode } from './rooms.js';
import { createWorld } from './world.js';

function send(socket, message, optional = false) {
  if (socket.readyState !== WebSocket.OPEN || (optional && socket.bufferedAmount > 64 * 1024)) return;
  socket.send(JSON.stringify(message));
}

export function attachSessions(sockets, { level, tuning, chaseLayout }) {
  const directory = createRoomRegistry({ maxHunters: tuning.maxHunters });
  const rooms = new Map();
  const stepMs = 1000 / tuning.tickHz;
  let nextStep = performance.now() + stepMs;
  let nextHunterNumber = 1;

  function publishFull(room, snapshot = room.world.snapshot()) {
    room.base = snapshot;
    const message = { type: 'snapshot', snapshot: room.base };
    send(room.host.socket, message);
    if (room.hunters.size) {
      const visible = projectForHunter(message);
      for (const client of room.hunters.values()) send(client.socket, visible);
    }
  }

  function closeRoom(room) {
    if (!rooms.delete(room.code)) return;
    directory.close(room.code, room.host.id);
    const participants = [room.host, ...room.hunters.values()];
    for (const participant of participants) {
      participant.room = null;
      send(participant.socket, { type: 'room-ended' });
    }
  }

  function detach(client) {
    const { room } = client;
    if (!room) return;
    if (room.host === client) {
      closeRoom(room);
      return;
    }
    client.room = null;
    const wasPeer = room.hunters.delete(client.id);
    if (!wasPeer) return;
    directory.leave(room.code, client.id);
    room.world.removePlayer(client.id);
    send(room.host.socket, { type: 'peer-left', peerId: client.id });
    publishFull(room);
  }

  function startRoom(client) {
    if (client.room) return;
    client.id = client.connectionId;
    const { code } = directory.create(client.id);
    const previous = rooms.get(code);
    if (previous) closeRoom(previous);
    const world = createWorld(level, tuning, chaseLayout);
    const room = { code, host: client, hunters: new Map(), world, base: world.snapshot() };
    client.room = room;
    rooms.set(code, room);
    send(client.socket, { type: 'joined', role: 'host', code, id: client.id, level, tuning });
    publishFull(room);
  }

  function joinRoom(client, code, requestedName, requestedAvatar) {
    if (client.room) return;
    const now = Date.now();
    if (client.retryAt > now) {
      send(client.socket, { type: 'error', reason: 'rate-limit' });
      return;
    }
    const normalized = typeof code === 'string' ? code.trim().toUpperCase() : '';
    const room = rooms.get(normalized);
    if (room?.world.chase?.joiningLocked() && directory.lookup(normalized)) {
      send(client.socket, { type: 'error', reason: 'in-progress' });
      return;
    }
    const id = String(nextHunterNumber);
    const entry = isRoomCode(normalized) && directory.join(normalized, id);
    if (!entry?.ok) {
      client.failedAttempts++;
      if (client.failedAttempts >= 6) {
        client.retryAt = now + 5000;
        client.failedAttempts = 0;
      }
      send(client.socket, { type: 'error', reason: entry?.reason ?? 'not-found' });
      return;
    }
    const name = room ? uniqueHunterName(requestedName, [...room.hunters.values()].map(hunter => hunter.name)) : '';
    const avatar = requestedAvatar === 'female' ? 'female' : 'male';
    if (!room?.world.addPlayer(id, name, avatar)) {
      directory.leave(normalized, id);
      send(client.socket, { type: 'error', reason: 'not-found' });
      return;
    }
    client.failedAttempts = 0;
    client.fastPath = false;
    nextHunterNumber++;
    client.id = id;
    client.name = name;
    client.room = room;
    room.hunters.set(client.id, client);
    send(client.socket, { type: 'joined', role: 'hunter', code: room.code, id, name, avatar,
      level: room.world.level, layoutRevision: room.world.layoutRevision, tuning });
    publishFull(room);
  }

  function chaseCommand(client, message) {
    const { type } = message;
    const room = client.room;
    const chase = room?.world.chase;
    if (!chase) return;
    if (type === 'interact' || type === 'drop-treasure' || type === 'flail') {
      if (room.hunters.has(client.id)) chase.queueAction(client.id, type);
      return;
    }
    if (type === 'touch-gem') {
      if (room.hunters.has(client.id) && chase.touchGem(client.id, message)) publishFull(room);
      return;
    }
    if (room.host !== client) return;
    let ok;
    let reason;
    switch (type) {
      case 'edit-dungeon': {
        const error = room.world.editDungeon(message);
        send(client.socket, { type: 'game-notice', message: error ?? 'Dungeon layout updated.' });
        if (!error) publishFull(room);
        return;
      }
      case 'start-round':
        ok = chase.start();
        reason = 'Wait for a hunter to join and for any active round to finish.';
        break;
      case 'begin-chase':
        ok = chase.begin();
        reason = 'The chase can only begin during trap setup.';
        break;
      case 'release-brute':
        ok = chase.release();
        reason = 'Release the brute during a live round when the release point is clear.';
        break;
      case 'place-trap':
        ok = chase.placeTrap(message.kind, { x: message.x, z: message.z });
        reason = 'Choose a clear spot in a marked trap zone. Each type can be placed once per round.';
        break;
      case 'place-monster':
        ok = chase.placeMonster(message.kind, { x: message.x, z: message.z });
        reason = 'Place the monster on clear floor away from hunters, starts, and extraction.';
        break;
    }
    if (ok) {
      publishFull(room);
      return;
    }
    if (reason) send(client.socket, { type: 'game-notice', message: reason });
  }

  function signal(client, message) {
    const room = client.room;
    if (!room || !isRecord(message.description) || typeof message.description.sdp !== 'string') return;
    const isHost = room.host === client;
    if (message.description.type !== (isHost ? 'answer' : 'offer')) return;
    const target = isHost ? room.hunters.get(message.peerId) : room.host;
    if (!target) return;
    send(target.socket, {
      type: 'signal',
      peerId: client.id,
      description: { type: message.description.type, sdp: message.description.sdp },
    });
  }

  sockets.on('connection', socket => {
    const client = { socket, connectionId: randomUUID(), room: null, failedAttempts: 0, retryAt: 0 };
    socket.on('error', () => socket.terminate());
    socket.on('close', () => detach(client));
    socket.on('pong', () => { socket.alive = true; });
    socket.alive = true;
    send(socket, { type: 'hello', version: PROTOCOL_VERSION });
    socket.on('message', buffer => {
      let message;
      try { message = JSON.parse(buffer); } catch { return; }
      if (!isRecord(message)) return;
      const room = client.room;
      switch (message.type) {
        case 'host': startRoom(client); break;
        case 'join': joinRoom(client, message.code, message.name, message.avatar); break;
        case 'leave': detach(client); break;
        case 'move': room?.world.queueMove(client.id, message); break;
        case 'start-round':
        case 'begin-chase':
        case 'place-trap':
        case 'place-monster':
        case 'edit-dungeon':
        case 'release-brute':
        case 'interact':
        case 'touch-gem':
        case 'flail':
        case 'drop-treasure': chaseCommand(client, message); break;
        case 'signal': signal(client, message); break;
        case 'fast-path':
          if (room?.hunters.has(client.id)) client.fastPath = message.active === true;
          break;
        case 'resync':
          if (room) {
            const snapshot = { type: 'snapshot', snapshot: room.base };
            send(socket, room.host === client ? snapshot : projectForHunter(snapshot));
          }
          break;
      }
    });
  });

  function tickRooms() {
    for (const room of rooms.values()) {
      if (!directory.lookup(room.code)) {
        closeRoom(room);
        continue;
      }
      room.world.step();
      const snapshot = room.world.snapshot();
      if (snapshot.tick % tuning.tickHz === 0 || snapshot.chase?.revision !== room.base.chase?.revision) {
        publishFull(room, snapshot);
        continue;
      }
      const delta = createDelta(room.base, snapshot);
      send(room.host.socket, delta, true);
      const visible = projectForHunter(delta);
      for (const hunter of room.hunters.values()) {
        if (!hunter.fastPath) send(hunter.socket, visible, true);
      }
    }
  }

  const timer = setInterval(() => {
    const now = performance.now();
    let steps = 0;
    while (now >= nextStep && steps < 4) {
      tickRooms();
      nextStep += stepMs;
      steps++;
    }
    if (now >= nextStep) nextStep = now + stepMs;
  }, Math.max(5, Math.floor(stepMs / 2)));
  const heartbeat = setInterval(() => {
    for (const socket of sockets.clients) {
      if (!socket.alive) {
        socket.terminate();
        continue;
      }
      socket.alive = false;
      socket.ping();
    }
  }, 10000);

  return () => {
    clearInterval(timer);
    clearInterval(heartbeat);
    for (const socket of sockets.clients) socket.terminate();
  };
}
