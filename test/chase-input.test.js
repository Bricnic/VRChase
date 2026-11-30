import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createChaseInput, chaseCue } from '../src/client/chase-input.js';

class FakeTarget {
  constructor() {
    this.listeners = new Map();
  }
  addEventListener(type, fn) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push(fn);
  }
  removeEventListener(type, fn) {
    const list = this.listeners.get(type) ?? [];
    this.listeners.set(type, list.filter((entry) => entry !== fn));
  }
  emit(type, event = {}) {
    for (const fn of [...(this.listeners.get(type) ?? [])]) fn(event);
  }
  count(type) {
    return (this.listeners.get(type) ?? []).length;
  }
}

function makeChase(overrides = {}) {
  return {
    round: {
      id: 1, phase: 'live', ticksRemaining: 400, banked: 0, catches: 0,
      winner: null, reason: null,
    },
    treasure: { mode: 'ground', x: 1.5, z: -2.5, carrierId: null },
    brute: null,
    exit: { x: 8, z: 8, radius: 1.5 },
    respawning: [],
    tickHz: 20,
    ...overrides,
  };
}

describe('createChaseInput desktop keys', () => {
  it('calls onInteract for E and onDrop for Q', () => {
    const keyboard = new FakeTarget();
    const calls = [];
    const input = createChaseInput({
      keyboardTarget: keyboard,
      onInteract: () => calls.push('interact'),
      onDrop: () => calls.push('drop'),
    });
    keyboard.emit('keydown', { code: 'KeyE' });
    keyboard.emit('keydown', { code: 'KeyQ' });
    assert.deepEqual(calls, ['interact', 'drop']);
    input.destroy();
  });

  it('accepts key values when codes are missing', () => {
    const keyboard = new FakeTarget();
    const calls = [];
    const input = createChaseInput({
      keyboardTarget: keyboard,
      onInteract: () => calls.push('interact'),
      onDrop: () => calls.push('drop'),
    });
    keyboard.emit('keydown', { key: 'e' });
    keyboard.emit('keydown', { key: 'Q' });
    assert.deepEqual(calls, ['interact', 'drop']);
    input.destroy();
  });

  it('ignores held-key repeats', () => {
    const keyboard = new FakeTarget();
    let count = 0;
    const input = createChaseInput({
      keyboardTarget: keyboard,
      onInteract: () => { count += 1; },
      onDrop: () => { count += 1; },
    });
    keyboard.emit('keydown', { code: 'KeyE', repeat: true });
    keyboard.emit('keydown', { code: 'KeyQ', repeat: true });
    assert.equal(count, 0);
    input.destroy();
  });

  it('ignores unrelated keys', () => {
    const keyboard = new FakeTarget();
    let count = 0;
    const input = createChaseInput({
      keyboardTarget: keyboard,
      onInteract: () => { count += 1; },
      onDrop: () => { count += 1; },
    });
    keyboard.emit('keydown', { code: 'KeyW' });
    keyboard.emit('keydown', { code: 'Space', key: ' ' });
    keyboard.emit('keydown', {});
    assert.equal(count, 0);
    input.destroy();
  });

  it('ignores E and Q typed into editable fields', () => {
    const keyboard = new FakeTarget();
    let count = 0;
    const input = createChaseInput({
      keyboardTarget: keyboard,
      onInteract: () => { count += 1; },
      onDrop: () => { count += 1; },
    });
    const editables = [
      { tagName: 'input' },
      { tagName: 'TEXTAREA' },
      { tagName: 'select' },
      { tagName: 'div', isContentEditable: true },
      { tagName: 'div', getAttribute: () => 'true' },
      { tagName: 'div', closest: () => ({}) },
    ];
    for (const target of editables) {
      keyboard.emit('keydown', { code: 'KeyE', target });
      keyboard.emit('keydown', { code: 'KeyQ', target });
    }
    assert.equal(count, 0);
    keyboard.emit('keydown', { code: 'KeyE', target: { tagName: 'canvas' } });
    assert.equal(count, 1);
    input.destroy();
  });

  it('binds window by default and tolerates a missing window', () => {
    const previous = globalThis.window;
    const fakeWindow = new FakeTarget();
    globalThis.window = fakeWindow;
    try {
      let count = 0;
      const input = createChaseInput({ onInteract: () => { count += 1; } });
      fakeWindow.emit('keydown', { code: 'KeyE' });
      assert.equal(count, 1);
      input.destroy();
    } finally {
      if (previous === undefined) delete globalThis.window;
      else globalThis.window = previous;
    }
    assert.doesNotThrow(() => {
      const input = createChaseInput({ onInteract: () => {}, onDrop: () => {} });
      input.destroy();
    });
  });

  it('tolerates missing callbacks', () => {
    const keyboard = new FakeTarget();
    const input = createChaseInput({ keyboardTarget: keyboard });
    assert.doesNotThrow(() => {
      keyboard.emit('keydown', { code: 'KeyE' });
      keyboard.emit('keydown', { code: 'KeyQ' });
    });
    input.destroy();
  });
});

describe('createChaseInput XR sessions', () => {
  it('maps select to pick up and squeeze to drop', () => {
    const keyboard = new FakeTarget();
    const session = new FakeTarget();
    const calls = [];
    const input = createChaseInput({
      keyboardTarget: keyboard,
      onInteract: () => calls.push('interact'),
      onDrop: () => calls.push('drop'),
    });
    input.setSession(session);
    session.emit('select');
    session.emit('squeeze');
    assert.deepEqual(calls, ['interact', 'drop']);
    input.destroy();
  });

  it('rebinds cleanly and ignores the previous session', () => {
    const keyboard = new FakeTarget();
    const first = new FakeTarget();
    const second = new FakeTarget();
    let count = 0;
    const input = createChaseInput({
      keyboardTarget: keyboard,
      onInteract: () => { count += 1; },
      onDrop: () => { count += 1; },
    });
    input.setSession(first);
    input.setSession(second);
    first.emit('select');
    first.emit('squeeze');
    assert.equal(count, 0);
    assert.equal(first.count('select'), 0);
    assert.equal(first.count('squeeze'), 0);
    second.emit('select');
    second.emit('squeeze');
    assert.equal(count, 2);
    input.destroy();
  });

  it('detaches on setSession(null)', () => {
    const keyboard = new FakeTarget();
    const session = new FakeTarget();
    let count = 0;
    const input = createChaseInput({
      keyboardTarget: keyboard,
      onInteract: () => { count += 1; },
    });
    input.setSession(session);
    input.setSession(null);
    session.emit('select');
    assert.equal(count, 0);
    assert.equal(session.count('select'), 0);
    input.destroy();
  });

  it('does not double-bind the same session', () => {
    const keyboard = new FakeTarget();
    const session = new FakeTarget();
    let count = 0;
    const input = createChaseInput({
      keyboardTarget: keyboard,
      onInteract: () => { count += 1; },
    });
    input.setSession(session);
    input.setSession(session);
    session.emit('select');
    assert.equal(count, 1);
    input.destroy();
  });

  it('clears the binding when the session ends', () => {
    const keyboard = new FakeTarget();
    const session = new FakeTarget();
    let count = 0;
    const input = createChaseInput({
      keyboardTarget: keyboard,
      onInteract: () => { count += 1; },
    });
    input.setSession(session);
    session.emit('end');
    session.emit('select');
    assert.equal(count, 0);
    const fresh = new FakeTarget();
    input.setSession(fresh);
    fresh.emit('select');
    assert.equal(count, 1);
    input.destroy();
  });

  it('ignores invalid sessions without throwing', () => {
    const keyboard = new FakeTarget();
    const input = createChaseInput({ keyboardTarget: keyboard, onInteract: () => {} });
    assert.doesNotThrow(() => {
      input.setSession({});
      input.setSession(undefined);
    });
    input.destroy();
  });
});

describe('createChaseInput cleanup', () => {
  it('destroy removes keyboard and XR listeners and is idempotent', () => {
    const keyboard = new FakeTarget();
    const session = new FakeTarget();
    let count = 0;
    const input = createChaseInput({
      keyboardTarget: keyboard,
      onInteract: () => { count += 1; },
      onDrop: () => { count += 1; },
    });
    input.setSession(session);
    input.destroy();
    keyboard.emit('keydown', { code: 'KeyE' });
    session.emit('select');
    session.emit('squeeze');
    assert.equal(count, 0);
    assert.equal(keyboard.count('keydown'), 0);
    assert.equal(session.count('select'), 0);
    assert.equal(session.count('squeeze'), 0);
    assert.doesNotThrow(() => input.destroy());
  });

  it('setSession is a no-op after destroy', () => {
    const keyboard = new FakeTarget();
    const session = new FakeTarget();
    let count = 0;
    const input = createChaseInput({
      keyboardTarget: keyboard,
      onInteract: () => { count += 1; },
    });
    input.destroy();
    input.setSession(session);
    session.emit('select');
    assert.equal(count, 0);
    assert.equal(session.count('select'), 0);
  });
});

describe('chaseCue', () => {
  it('prompts lobby waiting copy', () => {
    const cue = chaseCue(makeChase({ round: { ...makeChase().round, phase: 'lobby' } }), 'h1');
    assert.match(cue, /lobby/i);
    assert.match(cue, /wait|start/i);
  });

  it('prompts pick up while the treasure is on the ground', () => {
    const cue = chaseCue(makeChase(), 'h1');
    assert.match(cue, /pick up/i);
  });

  it('prompts banking while carrying the treasure', () => {
    const chase = makeChase({ treasure: { mode: 'carried', x: 0, z: 0, carrierId: 'h1' } });
    const cue = chaseCue(chase, 'h1');
    assert.match(cue, /bank/i);
    assert.match(cue, /exit/i);
  });

  it('names the teammate objective while they carry the treasure', () => {
    const chase = makeChase({ treasure: { mode: 'carried', x: 0, z: 0, carrierId: 'h2' } });
    const cue = chaseCue(chase, 'h1');
    assert.match(cue, /teammate/i);
    assert.match(cue, /exit/i);
  });

  it('reports caught while the player is respawning', () => {
    const chase = makeChase({ respawning: ['h1'] });
    const cue = chaseCue(chase, 'h1');
    assert.match(cue, /caught|respawn/i);
  });

  it('prefers the caught cue over the carry cue', () => {
    const chase = makeChase({
      treasure: { mode: 'carried', x: 0, z: 0, carrierId: 'h1' },
      respawning: ['h1'],
    });
    assert.match(chaseCue(chase, 'h1'), /caught|respawn/i);
  });

  it('does not show the caught cue for other hunters', () => {
    const chase = makeChase({ respawning: ['h2'] });
    assert.doesNotMatch(chaseCue(chase, 'h1'), /caught|respawn/i);
  });

  it('reports results for hunters and the Dungeon Master', () => {
    const banked = makeChase({
      round: { ...makeChase().round, phase: 'results', winner: 'hunters', reason: 'banked' },
    });
    assert.match(chaseCue(banked, 'h1'), /hunters win/i);
    const timeout = makeChase({
      round: { ...makeChase().round, phase: 'results', winner: 'dm', reason: 'timeout' },
    });
    assert.match(chaseCue(timeout, 'h1'), /dungeon master wins/i);
    assert.match(chaseCue(timeout, 'h1'), /expir|time/i);
  });

  it('keeps cue copy gameplay-only', () => {
    const chase = makeChase({
      round: { ...makeChase().round, ticksRemaining: 987654 },
      treasure: { mode: 'ground', x: 12.345, z: -67.89, carrierId: null },
    });
    const cue = chaseCue(chase, 'h1');
    assert.ok(!cue.includes('987654'), 'cue must not leak tick counts');
    assert.ok(!cue.includes('12.345'), 'cue must not leak coordinates');
    assert.ok(!cue.includes('-67.89'), 'cue must not leak coordinates');
  });

  it('returns an empty string for missing or unknown state', () => {
    assert.equal(chaseCue(null, 'h1'), '');
    assert.equal(chaseCue(undefined, 'h1'), '');
    assert.equal(chaseCue({}, 'h1'), '');
    assert.equal(chaseCue({ round: { phase: 'warp' } }, 'h1'), '');
  });
});
