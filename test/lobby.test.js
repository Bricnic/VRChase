import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// lobby.js statically imports its CSS for Vite. Node cannot load CSS, so the
// tests load the module from source with that one line stripped.
const lobbyUrl = new URL('../src/client/lobby.js', import.meta.url);
const lobbySrc = readFileSync(lobbyUrl, 'utf8');
assert.ok(
  lobbySrc.includes("./lobby.css"),
  'lobby.js must import lobby.css for Vite',
);
const namesSpecifier = '../shared/hunter-names.js';
const stripped = lobbySrc.replace(/^\s*import\s+['"]\.\/lobby\.css['"];?\s*$/m, '')
  .replace(namesSpecifier, new URL(namesSpecifier, lobbyUrl).href);
assert.ok(!stripped.includes('lobby.css'), 'test loader must strip the CSS import');
const { mountLobby } = await import(`data:text/javascript,${encodeURIComponent(stripped)}`);

// Minimal DOM stub so the lobby contract can be tested without dependencies.
class FakeClassList {
  constructor(el) {
    this.el = el;
  }
  add(...names) {
    for (const n of names) this.el._classes.add(n);
    this.el._syncClassName();
  }
  remove(...names) {
    for (const n of names) this.el._classes.delete(n);
    this.el._syncClassName();
  }
  contains(name) {
    return this.el._classes.has(name);
  }
}

class FakeElement {
  constructor(tag, ownerDocument) {
    this.tagName = String(tag).toUpperCase();
    this.ownerDocument = ownerDocument;
    this.children = [];
    this.attributes = new Map();
    this.dataset = {};
    this._classes = new Set();
    this._className = '';
    this.classList = new FakeClassList(this);
    this.textContent = '';
    this._innerHTML = '';
    this.value = '';
    this.disabled = false;
    this.hidden = false;
    this.listeners = new Map();
  }
  get className() {
    return this._className;
  }
  set className(v) {
    this._className = String(v ?? '');
    this._classes = new Set(this._className.split(/\s+/).filter(Boolean));
  }
  _syncClassName() {
    this._className = [...this._classes].join(' ');
  }
  get innerHTML() {
    return this._innerHTML;
  }
  set innerHTML(v) {
    this._innerHTML = String(v);
    this.children = [];
  }
  appendChild(child) {
    this.children.push(child);
    return child;
  }
  setAttribute(k, v) {
    this.attributes.set(k, String(v));
    if (k === 'hidden') this.hidden = true;
    if (k === 'disabled') this.disabled = true;
  }
  getAttribute(k) {
    return this.attributes.has(k) ? this.attributes.get(k) : null;
  }
  removeAttribute(k) {
    this.attributes.delete(k);
    if (k === 'hidden') this.hidden = false;
    if (k === 'disabled') this.disabled = false;
  }
  hasAttribute(k) {
    return this.attributes.has(k);
  }
  addEventListener(type, fn) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push(fn);
  }
  _emit(type, event) {
    for (const fn of this.listeners.get(type) ?? []) fn(event);
  }
  click() {
    this._emit('click', {});
  }
  submit() {
    this._emit('submit', { preventDefault() {} });
  }
  emitInput() {
    this._emit('input', {});
  }
  querySelector(selector) {
    const cls = selector.startsWith('.') ? selector.slice(1) : null;
    const stack = [...this.children];
    while (stack.length > 0) {
      const el = stack.shift();
      const hit = cls
        ? el._classes.has(cls)
        : el.tagName.toLowerCase() === selector.toLowerCase();
      if (hit) return el;
      stack.unshift(...el.children);
    }
    return null;
  }
}

class FakeDocument {
  createElement(tag) {
    return new FakeElement(tag, this);
  }
}

function makeContainer() {
  const doc = new FakeDocument();
  return doc.createElement('div');
}

function mount(handlers = {}) {
  const container = makeContainer();
  const calls = { host: 0, join: [], vr: 0 };
  const api = mountLobby(container, {
    onHost: () => {
      calls.host += 1;
    },
    onJoin: (code) => {
      calls.join.push(code);
    },
    onEnterVr: () => {
      calls.vr += 1;
    },
    ...handlers,
  });
  const q = (sel) => container.querySelector(sel);
  return { container, api, calls, q };
}

describe('lobby contract', () => {
  it('submits the optional name and selected character and shows the server assigned player label', () => {
    const joined = [];
    const { api, q } = mount({ onJoin: (...args) => joined.push(args) });
    q('.vr-lobby__input').value = 'bcdf';
    q('.vr-lobby__name').value = '  Jules  ';
    q('.vr-lobby__character').value = 'female';
    q('.vr-lobby__join').submit();
    assert.deepEqual(joined, [['BCDF', 'Jules', 'female']]);
    api.update({ message: 'Room not found.' });
    assert.equal(q('.vr-lobby__name').value, '  Jules  ');
    assert.equal(q('.vr-lobby__character').value, 'female');
    api.update({ role: 'hunter', hunterLabel: 'Player 2 · Jules (1)' });
    assert.equal(q('.vr-lobby__role').textContent, 'Player 2 · Jules (1)');
  });

  it('mounts hosting, join, share, message, and VR controls', () => {
    const { api, q } = mount();
    assert.ok(api && typeof api.update === 'function');
    assert.ok(q('.vr-lobby'));
    assert.ok(q('.vr-lobby__host'));
    assert.ok(q('.vr-lobby__join'));
    assert.ok(q('.vr-lobby__input'));
    assert.ok(q('.vr-lobby__share'));
    assert.ok(q('.vr-lobby__message'));
    assert.ok(q('.vr-lobby__vr'));
  });

  it('calls onHost from the host button', () => {
    const { calls, q } = mount();
    q('.vr-lobby__host').click();
    assert.equal(calls.host, 1);
  });

  it('rejects empty codes inline without calling onJoin', () => {
    const { calls, q } = mount();
    const input = q('.vr-lobby__input');
    input.value = '   ';
    q('.vr-lobby__join').submit();
    assert.equal(calls.join.length, 0);
    assert.match(q('.vr-lobby__message').textContent, /4-letter/i);
  });

  it('rejects malformed codes inline without calling onJoin', () => {
    const { calls, q } = mount();
    const input = q('.vr-lobby__input');
    for (const bad of ['A', 'AB1', 'ABCDE', '12', 'A B']) {
      input.value = bad;
      q('.vr-lobby__join').submit();
    }
    assert.equal(calls.join.length, 0);
    assert.match(q('.vr-lobby__message').textContent, /4 letters/i);
  });

  it('normalizes valid codes to uppercase for onJoin', () => {
    const { calls, q } = mount();
    q('.vr-lobby__input').value = 'abcd';
    q('.vr-lobby__join').submit();
    assert.deepEqual(calls.join, ['ABCD']);
  });

  it('preserves typed code when lookup fails', () => {
    const { api, q } = mount();
    const input = q('.vr-lobby__input');
    input.value = 'WXYZ';
    q('.vr-lobby__join').submit();
    api.update({ role: 'idle', code: '', message: 'Room not found', connecting: false });
    assert.equal(input.value, 'WXYZ');
    assert.equal(q('.vr-lobby__message').textContent, 'Room not found');
  });

  it('shares the room code and role from state', () => {
    const { api, q } = mount();
    assert.equal(q('.vr-lobby__share').hidden, true);
    api.update({ role: 'host', code: 'abcd', message: '' });
    assert.equal(q('.vr-lobby__share').hidden, false);
    assert.equal(q('.vr-lobby__code').textContent, 'ABCD');
    assert.match(q('.vr-lobby__role').textContent, /host/i);
    api.update({ role: 'hunter', code: 'QWER' });
    assert.equal(q('.vr-lobby__code').textContent, 'QWER');
    assert.match(q('.vr-lobby__role').textContent, /hunter/i);
  });

  it('gates the VR button on canEnterVr and connecting', () => {
    const { api, calls, q } = mount();
    const vr = q('.vr-lobby__vr');
    assert.equal(vr.disabled, true);
    vr.click();
    assert.equal(calls.vr, 0);
    api.update({ canEnterVr: true });
    assert.equal(vr.disabled, false);
    vr.click();
    assert.equal(calls.vr, 1);
    api.update({ connecting: true });
    assert.equal(vr.disabled, true);
  });

  it('disables hosting and join while connecting', () => {
    const { api, calls, q } = mount();
    api.update({ connecting: true });
    assert.equal(q('.vr-lobby__host').disabled, true);
    assert.equal(q('.vr-lobby__input').disabled, true);
    q('.vr-lobby__host').click();
    q('.vr-lobby__input').value = 'ABCD';
    q('.vr-lobby__join').submit();
    assert.equal(calls.host, 0);
    assert.equal(calls.join.length, 0);
    api.update({ connecting: false });
    assert.equal(q('.vr-lobby__host').disabled, false);
  });

  it('ships the dark blue-teal lobby stylesheet', () => {
    const css = readFileSync(new URL('../src/client/lobby.css', import.meta.url), 'utf8');
    for (const token of ['.vr-lobby', '.vr-lobby__input', '.vr-lobby__vr', '@media', '#0b1e26', '#ffb020']) {
      assert.ok(css.includes(token), `lobby.css should include ${token}`);
    }
  });
});
