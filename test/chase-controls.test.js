import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// chase-controls.js statically imports its CSS for Vite. Node cannot load CSS,
// so the tests load the module from source with that one line stripped.
const controlsUrl = new URL('../src/client/chase-controls.js', import.meta.url);
const controlsSrc = readFileSync(controlsUrl, 'utf8');
assert.ok(
  controlsSrc.includes('./chase-controls.css'),
  'chase-controls.js must import chase-controls.css for Vite',
);
const layoutSpecifier = '../shared/chase-layout.js';
const stripped = controlsSrc
  .replace(/^\s*import\s+['"]\.\/chase-controls\.css['"];?\s*$/m, '')
  .replace(layoutSpecifier, new URL(layoutSpecifier, controlsUrl).href);
assert.ok(!stripped.includes('chase-controls.css'), 'test loader must strip the CSS import');
const { mountChaseControls } = await import(`data:text/javascript,${encodeURIComponent(stripped)}`);

// Minimal DOM stub so the controls contract can be tested without dependencies.
class FakeElement {
  constructor(tag, ownerDocument) {
    this.tagName = String(tag).toUpperCase();
    this.ownerDocument = ownerDocument;
    this.children = [];
    this.attributes = new Map();
    this.textContent = '';
    this._innerHTML = '';
    this.value = '';
    this.disabled = false;
    this.hidden = false;
    this.type = '';
    this.listeners = new Map();
    this._classes = new Set();
    this._className = '';
    this.parent = null;
  }
  get className() {
    return this._className;
  }
  set className(v) {
    this._className = String(v ?? '');
    this._classes = new Set(this._className.split(/\s+/).filter(Boolean));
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
    child.parent = this;
    return child;
  }
  removeChild(child) {
    const i = this.children.indexOf(child);
    if (i < 0) throw new Error('child not found');
    this.children.splice(i, 1);
    child.parent = null;
    return child;
  }
  remove() {
    if (this.parent) this.parent.removeChild(this);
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
  addEventListener(type, fn) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push(fn);
  }
  click() {
    for (const fn of this.listeners.get('click') ?? []) fn({});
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

function players(n) {
  return Array.from({ length: n }, (_, i) => ({ id: `h${i + 1}`, x: 0, z: 0, yaw: 0, ackSeq: 0 }));
}

function snap({
  phase = 'lobby',
  hunterCount = 2,
  brute = null,
  ticksRemaining = 1200,
  tickHz = 20,
  id = 1,
  banked = 0,
  catches = 0,
  winner = null,
  reason = null,
} = {}) {
  return {
    players: players(hunterCount),
    chase: {
      tickHz,
      brute,
      round: { id, phase, ticksRemaining, banked, catches, winner, reason },
    },
  };
}

function mount(handlers = {}) {
  const container = makeContainer();
  const calls = { start: 0, spawn: 0 };
  const api = mountChaseControls(container, {
    onStart: () => { calls.start += 1; },
    onSpawn: () => { calls.spawn += 1; },
    ...handlers,
  });
  const q = (sel) => container.querySelector(sel);
  return { container, api, calls, q };
}

describe('chase-controls contract', () => {
  it('mounts controls with real labels and keyboard-accessible buttons', () => {
    const { api, q } = mount();
    assert.ok(api && typeof api.update === 'function');
    assert.ok(typeof api.destroy === 'function');
    const root = q('.chase-controls');
    assert.ok(root);
    assert.ok(q('.chase-controls__timer'));
    assert.ok(q('.chase-controls__result'));
    assert.ok(q('.chase-controls__status'));
    const start = q('.chase-controls__start');
    const spawn = q('.chase-controls__spawn');
    assert.equal(start?.tagName, 'BUTTON');
    assert.equal(spawn?.tagName, 'BUTTON');
    assert.equal(start.type, 'button');
    assert.equal(spawn.type, 'button');
    assert.equal(start.textContent, 'Start round');
    assert.equal(spawn.textContent, 'Release brute');
  });

  it('enables start in lobby with one connected hunter', () => {
    const { api, calls, q } = mount();
    api.update(snap({ phase: 'lobby', hunterCount: 0 }));
    assert.equal(q('.chase-controls__start').disabled, true);
    q('.chase-controls__start').click();
    assert.equal(calls.start, 0);
    assert.match(q('.chase-controls__result').textContent, /waiting for a hunter/i);

    api.update(snap({ phase: 'lobby', hunterCount: 1 }));
    assert.equal(q('.chase-controls__start').disabled, false);
    assert.match(q('.chase-controls__result').textContent, /ready to start/i);
    q('.chase-controls__start').click();
    assert.equal(calls.start, 1);
  });

  it('shows play-again in results gated on hunter count', () => {
    const { api, calls, q } = mount();
    api.update(snap({ phase: 'results', hunterCount: 1, winner: 'hunters', reason: 'banked', banked: 1, catches: 2 }));
    const start = q('.chase-controls__start');
    assert.equal(start.textContent, 'Play again');
    assert.equal(start.disabled, false);
    start.click();
    assert.equal(calls.start, 1);

    api.update(snap({ phase: 'results', hunterCount: 0, winner: 'dm', reason: 'timeout' }));
    assert.equal(q('.chase-controls__start').textContent, 'Play again');
    assert.equal(q('.chase-controls__start').disabled, true);
  });

  it('disables start while live', () => {
    const { api, q } = mount();
    api.update(snap({ phase: 'live', hunterCount: 2 }));
    assert.equal(q('.chase-controls__start').disabled, true);
    assert.equal(q('.chase-controls__start').textContent, 'Start round');
  });

  it('enables release-brute only when live and unspawned', () => {
    const { api, calls, q } = mount();
    api.update(snap({ phase: 'lobby', hunterCount: 2 }));
    assert.equal(q('.chase-controls__spawn').disabled, true);

    api.update(snap({ phase: 'live', hunterCount: 2, brute: null }));
    assert.equal(q('.chase-controls__spawn').disabled, false);
    q('.chase-controls__spawn').click();
    assert.equal(calls.spawn, 1);

    api.update(snap({ phase: 'live', hunterCount: 2, brute: { x: 0, z: 0 } }));
    assert.equal(q('.chase-controls__spawn').disabled, true);
    assert.match(q('.chase-controls__status').textContent, /brute released/i);
    q('.chase-controls__spawn').click();
    assert.equal(calls.spawn, 1);

    api.update(snap({ phase: 'results', hunterCount: 2, winner: 'dm', reason: 'timeout' }));
    assert.equal(q('.chase-controls__spawn').disabled, true);
  });

  it('formats the timer from authoritative ticks and tickHz', () => {
    const { api, q } = mount();
    api.update(snap({ phase: 'live', ticksRemaining: 1200, tickHz: 20 }));
    assert.match(q('.chase-controls__timer').textContent, /1:00/);
    api.update(snap({ phase: 'live', ticksRemaining: 900, tickHz: 20 }));
    assert.match(q('.chase-controls__timer').textContent, /0:45/);
    api.update(snap({ phase: 'live', ticksRemaining: 0, tickHz: 20 }));
    assert.match(q('.chase-controls__timer').textContent, /0:00/);
  });

  it('shows meaningful results for banked and timeout endings', () => {
    const { api, q } = mount();
    api.update(snap({ phase: 'results', winner: 'hunters', reason: 'banked', banked: 1, catches: 2 }));
    const banked = q('.chase-controls__result').textContent;
    assert.match(banked, /hunters win/i);
    assert.match(banked, /banked/i);
    assert.match(banked, /catches: 2/i);

    api.update(snap({ phase: 'results', winner: 'dm', reason: 'timeout', banked: 0, catches: 3 }));
    const timeout = q('.chase-controls__result').textContent;
    assert.match(timeout, /dungeon master wins/i);
    assert.match(timeout, /expired/i);
    assert.match(timeout, /catches: 3/i);
  });

  it('shows live round detail with brute and score state', () => {
    const { api, q } = mount();
    api.update(snap({ phase: 'live', id: 2, brute: null, banked: 0, catches: 1 }));
    assert.match(q('.chase-controls__result').textContent, /round 2 live/i);
    assert.match(q('.chase-controls__result').textContent, /brute waiting/i);
    assert.match(q('.chase-controls__result').textContent, /banked: 0/i);
  });

  it('handles null and malformed snapshots without throwing', () => {
    const { api, q } = mount();
    assert.doesNotThrow(() => api.update(null));
    assert.doesNotThrow(() => api.update(undefined));
    assert.doesNotThrow(() => api.update({}));
    assert.doesNotThrow(() => api.update({ players: 'nope', chase: null }));
    assert.doesNotThrow(() => api.update({ players: [], chase: { round: { phase: 'live' } } }));
    // Live and unspawned enables the brute action from authoritative data alone.
    assert.equal(q('.chase-controls__spawn').disabled, false);
    api.update(null);
    assert.equal(q('.chase-controls__start').disabled, true);
    assert.equal(q('.chase-controls__spawn').disabled, true);
  });

  it('destroy removes the controls and is idempotent', () => {
    const { container, api, q } = mount();
    assert.ok(q('.chase-controls'));
    api.destroy();
    assert.equal(container.querySelector('.chase-controls'), null);
    assert.doesNotThrow(() => api.destroy());
    assert.doesNotThrow(() => api.update(snap({ phase: 'live' })));
    assert.equal(container.querySelector('.chase-controls'), null);
  });

  it('ships the dark teal and amber controls stylesheet', () => {
    const css = readFileSync(new URL('../src/client/chase-controls.css', import.meta.url), 'utf8');
    for (const token of ['.chase-controls', '.chase-controls__button', '.chase-controls__timer', '.chase-controls__result', '@media', '#0b1e26', '#ffb020']) {
      assert.ok(css.includes(token), `chase-controls.css should include ${token}`);
    }
  });
});
