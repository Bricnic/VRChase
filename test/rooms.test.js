import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ROOM_CODE_ALPHABET, createRoomRegistry, isRoomCode } from '../src/host/rooms.js';

describe('ROOM_CODE_ALPHABET', () => {
  it('is an unambiguous subset of uppercase letters', () => {
    assert.equal(typeof ROOM_CODE_ALPHABET, 'string');
    assert.ok(ROOM_CODE_ALPHABET.length >= 16);
    assert.match(ROOM_CODE_ALPHABET, /^[A-Z]+$/);
    assert.equal(new Set(ROOM_CODE_ALPHABET).size, ROOM_CODE_ALPHABET.length);
    assert.ok(!ROOM_CODE_ALPHABET.includes('I'));
    assert.ok(!ROOM_CODE_ALPHABET.includes('O'));
    assert.ok(!ROOM_CODE_ALPHABET.includes('L'));
  });
});

describe('isRoomCode', () => {
  it('accepts four letters from the alphabet in any case', () => {
    assert.equal(isRoomCode('ABCD'), true);
    assert.equal(isRoomCode('abcd'), true);
    assert.equal(isRoomCode('Wxyz'), true);
  });

  it('rejects wrong lengths, non-letters, and ambiguous letters', () => {
    assert.equal(isRoomCode('ABC'), false);
    assert.equal(isRoomCode('ABCDE'), false);
    assert.equal(isRoomCode('AB12'), false);
    assert.equal(isRoomCode('AB C'), false);
    assert.equal(isRoomCode('ABCI'), false);
    assert.equal(isRoomCode('ABCO'), false);
    assert.equal(isRoomCode(''), false);
    assert.equal(isRoomCode(null), false);
    assert.equal(isRoomCode(undefined), false);
    assert.equal(isRoomCode(1234), false);
    assert.equal(isRoomCode(['ABCD']), false);
  });
});

describe('createRoomRegistry', () => {
  it('creates rooms with unique valid codes', () => {
    const registry = createRoomRegistry();
    const seen = new Set();
    for (let i = 0; i < 50; i += 1) {
      const room = registry.create(`host-${i}`);
      assert.equal(room.hostId, `host-${i}`);
      assert.equal(isRoomCode(room.code), true);
      assert.ok(!seen.has(room.code));
      seen.add(room.code);
    }
  });

  it('looks up rooms case-insensitively and misses unknown codes', () => {
    const registry = createRoomRegistry();
    assert.equal(registry.lookup('ABCD'), null);
    const room = registry.create('host-1');
    assert.equal(registry.lookup(room.code.toLowerCase()), room);
    const other = room.code === 'ABCD' ? 'ABCE' : 'ABCD';
    assert.equal(registry.lookup(other), null);
    assert.equal(registry.lookup('nope!'), null);
    assert.equal(registry.lookup(''), null);
    assert.equal(registry.lookup(null), null);
  });

  it('joins hunters and keeps duplicate joins idempotent', () => {
    const registry = createRoomRegistry({ maxHunters: 4 });
    const room = registry.create('host-1');
    const first = registry.join(room.code, 'hunter-1');
    assert.equal(first.ok, true);
    assert.equal(first.room, room);
    assert.deepEqual(room.members, ['hunter-1']);
    const second = registry.join(room.code.toLowerCase(), 'hunter-1');
    assert.equal(second.ok, true);
    assert.deepEqual(room.members, ['hunter-1']);
  });

  it('treats the host as already present without consuming capacity', () => {
    const registry = createRoomRegistry({ maxHunters: 1 });
    const room = registry.create('host-1');
    const joined = registry.join(room.code, 'host-1');
    assert.equal(joined.ok, true);
    assert.deepEqual(room.members, []);
    assert.equal(registry.join(room.code, 'hunter-1').ok, true);
  });

  it('enforces capacity with a full reason', () => {
    const registry = createRoomRegistry({ maxHunters: 1 });
    const room = registry.create('host-1');
    assert.equal(registry.join(room.code, 'hunter-1').ok, true);
    const full = registry.join(room.code, 'hunter-2');
    assert.deepEqual(full, { ok: false, reason: 'full' });
  });

  it('returns not-found when joining missing rooms', () => {
    const registry = createRoomRegistry();
    const room = registry.create('host-1');
    registry.close(room.code, 'host-1');
    assert.deepEqual(registry.join(room.code, 'hunter-1'), { ok: false, reason: 'not-found' });
    assert.deepEqual(registry.join('bad!', 'hunter-1'), { ok: false, reason: 'not-found' });
  });

  it('removes hunter membership with leave', () => {
    const registry = createRoomRegistry({ maxHunters: 1 });
    const room = registry.create('host-1');
    registry.join(room.code, 'hunter-1');
    registry.leave(room.code.toLowerCase(), 'hunter-1');
    assert.deepEqual(room.members, []);
    assert.equal(registry.join(room.code, 'hunter-2').ok, true);
    registry.leave(room.code, 'nobody');
    const other = room.code === 'ABCD' ? 'ABCE' : 'ABCD';
    registry.leave(other, 'hunter-2');
    assert.deepEqual(registry.lookup(room.code).members, ['hunter-2']);
  });

  it('closes rooms only for the owning host', () => {
    const registry = createRoomRegistry();
    const room = registry.create('host-1');
    assert.equal(registry.close(room.code.toLowerCase(), 'someone-else'), false);
    assert.equal(registry.lookup(room.code), room);
    assert.equal(registry.close(room.code, 'host-1'), true);
    assert.equal(registry.lookup(room.code), null);
    assert.equal(registry.close(room.code, 'host-1'), false);
    assert.equal(registry.close('ZZZZ', 'host-1'), false);
  });

  it('expires rooms using the injected clock', () => {
    let t = 1_000_000;
    const registry = createRoomRegistry({ ttlMs: 1000, now: () => t });
    const room = registry.create('host-1');
    assert.equal(registry.lookup(room.code), room);
    t += 999;
    assert.equal(registry.lookup(room.code), room);
    t += 1;
    assert.equal(registry.lookup(room.code), null);
    assert.deepEqual(registry.join(room.code, 'hunter-1'), { ok: false, reason: 'not-found' });
    assert.equal(registry.close(room.code, 'host-1'), false);
  });

  it('validates registry options and ids', () => {
    assert.throws(() => createRoomRegistry({ maxHunters: 0 }), RangeError);
    assert.throws(() => createRoomRegistry({ ttlMs: -1 }), RangeError);
    assert.throws(() => createRoomRegistry({ now: Date.now() }), TypeError);
    const registry = createRoomRegistry();
    assert.throws(() => registry.create(''), TypeError);
    const room = registry.create('host-1');
    assert.throws(() => registry.join(room.code, ''), TypeError);
  });
});
