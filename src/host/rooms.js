import { randomInt } from 'node:crypto';

// M0 rooms (J1-J2): LAN test baseline for four-letter room codes.
// The host process owns this registry. One room is one lobby session.

export const ROOM_CODE_ALPHABET = 'ABCDFGHJKMPRSUWXYZ';

const ROOM_CODE_LENGTH = 4;
const ALPHABET_SET = new Set(ROOM_CODE_ALPHABET);
const DEFAULT_MAX_HUNTERS = 4;
const DEFAULT_TTL_MS = 4 * 60 * 60 * 1000;
const MAX_ALLOCATION_ATTEMPTS = 1000;

export function isRoomCode(value) {
  if (typeof value !== 'string' || value.length !== ROOM_CODE_LENGTH) return false;
  for (const char of value.toUpperCase()) {
    if (!ALPHABET_SET.has(char)) return false;
  }
  return true;
}

function normalizeCode(code) {
  if (typeof code !== 'string') return null;
  const upper = code.trim().toUpperCase();
  return upper.length === ROOM_CODE_LENGTH ? upper : null;
}

function isValidId(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function randomCode() {
  let code = '';
  for (let i = 0; i < ROOM_CODE_LENGTH; i += 1) {
    code += ROOM_CODE_ALPHABET[randomInt(ROOM_CODE_ALPHABET.length)];
  }
  return code;
}

export function createRoomRegistry({ maxHunters = DEFAULT_MAX_HUNTERS, ttlMs = DEFAULT_TTL_MS, now = Date.now } = {}) {
  if (!Number.isSafeInteger(maxHunters) || maxHunters < 1) {
    throw new RangeError('maxHunters must be an integer >= 1');
  }
  if (typeof ttlMs !== 'number' || !Number.isFinite(ttlMs) || ttlMs < 0) {
    throw new RangeError('ttlMs must be a finite number >= 0');
  }
  if (typeof now !== 'function') {
    throw new TypeError('now must be a function returning milliseconds');
  }

  const rooms = new Map();

  function getLiveRoom(normalized) {
    if (normalized === null) return null;
    const room = rooms.get(normalized) ?? null;
    if (room === null) return null;
    if (now() >= room.expiresAt) {
      rooms.delete(normalized);
      return null;
    }
    return room;
  }

  function allocateCode() {
    for (let attempt = 0; attempt < MAX_ALLOCATION_ATTEMPTS; attempt += 1) {
      const code = randomCode();
      if (getLiveRoom(code) === null && !rooms.has(code)) return code;
    }
    throw new Error('room code space exhausted');
  }

  return {
    create(hostId) {
      if (!isValidId(hostId)) throw new TypeError('hostId must be a non-empty string');
      const code = allocateCode();
      const createdAt = now();
      const room = { code, hostId, members: [], createdAt, expiresAt: createdAt + ttlMs };
      rooms.set(code, room);
      return room;
    },

    lookup(code) {
      return getLiveRoom(normalizeCode(code));
    },

    join(code, playerId) {
      if (!isValidId(playerId)) throw new TypeError('playerId must be a non-empty string');
      const room = getLiveRoom(normalizeCode(code));
      if (room === null) return { ok: false, reason: 'not-found' };
      if (playerId === room.hostId || room.members.includes(playerId)) {
        return { ok: true, room };
      }
      if (room.members.length >= maxHunters) return { ok: false, reason: 'full' };
      room.members.push(playerId);
      return { ok: true, room };
    },

    leave(code, playerId) {
      const room = getLiveRoom(normalizeCode(code));
      if (room === null || !isValidId(playerId)) return;
      const index = room.members.indexOf(playerId);
      if (index !== -1) room.members.splice(index, 1);
    },

    close(code, hostId) {
      const normalized = normalizeCode(code);
      const room = getLiveRoom(normalized);
      if (room === null || room.hostId !== hostId) return false;
      rooms.delete(normalized);
      return true;
    },
  };
}
