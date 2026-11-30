import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// mine-controls.js statically imports its CSS for Vite. Node cannot load CSS,
// so the tests load the module from source with that one line stripped.
const controlsUrl = new URL('../src/client/mine-controls.js', import.meta.url);
const controlsSrc = readFileSync(controlsUrl, 'utf8');
assert.ok(
  controlsSrc.includes('./mine-controls.css'),
  'mine-controls.js must import mine-controls.css for Vite',
);
const namesSpecifier = '../shared/hunter-names.js';
const stripped = controlsSrc.replace(
  /^\s*import\s+['"]\.\/mine-controls\.css['"];?\s*$/m,
  '',
).replace(namesSpecifier, new URL(namesSpecifier, controlsUrl).href);
assert.ok(!stripped.includes('mine-controls.css'), 'test loader must strip the CSS import');
const { mountMineControls } = await import(`data:text/javascript,${encodeURIComponent(stripped)}`);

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

function snap({
  phase = 'setup',
  heat = { h1: 75 },
  fire = null,
  traps = [],
  noCold = false,
} = {}) {
  const chase = {
    round: { id: 1, phase, ticksRemaining: 1200, banked: 0, catches: 0, winner: null, reason: null },
    traps,
  };
  if (!noCold) {
    chase.cold = {
      heat: { ...heat },
      fire: { x: 1, z: 2, mode: 'unlit', progress: 0, beacon: false, ...(fire ?? {}) },
    };
  }
  return { players: [{ id: 'h1', x: 0, z: 0, yaw: 0, ackSeq: 0 }], chase };
}

function heatTexts(container) {
  const list = container.querySelector('.mine-controls__heat-list');
  return (list?.children ?? []).map((li) => li.textContent);
}

function mount(handlers = {}) {
  const container = makeContainer();
  const calls = { begin: 0, trapKinds: [] };
  const api = mountMineControls(container, {
    onBegin: () => { calls.begin += 1; },
    onTrapKind: (kind) => { calls.trapKinds.push(kind); },
    ...handlers,
  });
  const q = (sel) => container.querySelector(sel);
  return { container, api, calls, q };
}

describe('mine-controls contract', () => {
  it('mounts controls with real labels and keyboard-accessible buttons', () => {
    const { api, q } = mount();
    assert.ok(api && typeof api.update === 'function');
    assert.ok(typeof api.destroy === 'function');
    assert.ok(q('.mine-controls'));
    assert.ok(q('.mine-controls__instructions'));
    assert.ok(q('.mine-controls__fire'));
    assert.ok(q('.mine-controls__heat-list'));
    const begin = q('.mine-controls__begin');
    const alarm = q('.mine-controls__trap--alarm');
    const snare = q('.mine-controls__trap--snare');
    assert.equal(begin?.tagName, 'BUTTON');
    assert.equal(alarm?.tagName, 'BUTTON');
    assert.equal(snare?.tagName, 'BUTTON');
    assert.equal(begin.type, 'button');
    assert.equal(alarm.type, 'button');
    assert.equal(snare.type, 'button');
    assert.equal(begin.textContent, 'Begin chase');
    assert.equal(alarm.textContent, 'Alarm');
    assert.equal(snare.textContent, 'Snare');
  });

  it('shows only when snapshot.chase.cold is present', () => {
    const { api, q } = mount();
    assert.equal(q('.mine-controls').hidden, true);
    api.update(null);
    assert.equal(q('.mine-controls').hidden, true);
    api.update({ players: [], chase: null });
    assert.equal(q('.mine-controls').hidden, true);
    // M1 arena snapshot without cold stays hidden.
    api.update(snap({ noCold: true }));
    assert.equal(q('.mine-controls').hidden, true);
    assert.equal(q('.mine-controls').getAttribute('hidden'), '');
    api.update(snap({ phase: 'setup' }));
    assert.equal(q('.mine-controls').hidden, false);
    assert.equal(q('.mine-controls').getAttribute('hidden'), null);
    assert.equal(q('.mine-controls').getAttribute('data-phase'), 'setup');
    api.update(snap({ phase: 'live' }));
    assert.equal(q('.mine-controls').hidden, false);
    assert.equal(q('.mine-controls').getAttribute('data-phase'), 'live');
  });

  it('enables Begin chase in setup only and gates onBegin', () => {
    const { api, calls, q } = mount();
    api.update(snap({ phase: 'setup' }));
    assert.equal(q('.mine-controls__begin').disabled, false);
    q('.mine-controls__begin').click();
    assert.equal(calls.begin, 1);

    for (const phase of ['live', 'lobby', 'results']) {
      api.update(snap({ phase }));
      assert.equal(q('.mine-controls__begin').disabled, true, `begin disabled in ${phase}`);
    }
    q('.mine-controls__begin').click();
    assert.equal(calls.begin, 1);
    assert.match(q('.mine-controls__instructions').textContent, /setup or live play/i);
  });

  it('offers Alarm and Snare in setup/live while unused', () => {
    const { api, q } = mount();
    api.update(snap({ phase: 'setup', traps: [] }));
    assert.equal(q('.mine-controls__trap--alarm').disabled, false);
    assert.equal(q('.mine-controls__trap--snare').disabled, false);

    api.update(snap({ phase: 'live', traps: [] }));
    assert.equal(q('.mine-controls__trap--alarm').disabled, false);
    assert.equal(q('.mine-controls__trap--snare').disabled, false);

    api.update(snap({ phase: 'setup', traps: [{ kind: 'alarm', x: 0, z: 0, spent: false }] }));
    assert.equal(q('.mine-controls__trap--alarm').disabled, true);
    assert.equal(q('.mine-controls__trap--alarm').getAttribute('data-used'), 'true');
    assert.equal(q('.mine-controls__trap--snare').disabled, false);

    api.update(snap({
      phase: 'live',
      traps: [
        { kind: 'alarm', x: 0, z: 0, spent: true },
        { kind: 'snare', x: 1, z: 1, spent: false },
      ],
    }));
    assert.equal(q('.mine-controls__trap--alarm').disabled, true);
    assert.equal(q('.mine-controls__trap--snare').disabled, true);
    assert.match(q('.mine-controls__instructions').textContent, /both traps placed/i);
  });

  it('disables trap tools outside setup and live', () => {
    const { api, q } = mount();
    for (const phase of ['lobby', 'results']) {
      api.update(snap({ phase, traps: [] }));
      assert.equal(q('.mine-controls__trap--alarm').disabled, true, `alarm disabled in ${phase}`);
      assert.equal(q('.mine-controls__trap--snare').disabled, true, `snare disabled in ${phase}`);
    }
  });

  it('selects traps with aria-pressed and notifies onTrapKind', () => {
    const { api, calls, q } = mount();
    api.update(snap({ phase: 'setup', traps: [] }));
    const alarm = q('.mine-controls__trap--alarm');
    const snare = q('.mine-controls__trap--snare');

    alarm.click();
    assert.deepEqual(calls.trapKinds, ['alarm']);
    assert.equal(alarm.getAttribute('aria-pressed'), 'true');
    assert.equal(snare.getAttribute('aria-pressed'), 'false');
    assert.match(q('.mine-controls__instructions').textContent, /placing alarm/i);
    assert.match(q('.mine-controls__instructions').textContent, /click the map/i);

    // Tapping the selected kind again deselects it.
    alarm.click();
    assert.deepEqual(calls.trapKinds, ['alarm', null]);
    assert.equal(alarm.getAttribute('aria-pressed'), 'false');

    // Switching kinds notifies once with the new kind.
    alarm.click();
    snare.click();
    assert.deepEqual(calls.trapKinds, ['alarm', null, 'alarm', 'snare']);
    assert.equal(alarm.getAttribute('aria-pressed'), 'false');
    assert.equal(snare.getAttribute('aria-pressed'), 'true');
  });

  it('ignores clicks on disabled trap buttons', () => {
    const { api, calls, q } = mount();
    api.update(snap({ phase: 'setup', traps: [{ kind: 'alarm', x: 0, z: 0, spent: false }] }));
    q('.mine-controls__trap--alarm').click();
    assert.deepEqual(calls.trapKinds, []);
    assert.equal(q('.mine-controls__trap--alarm').getAttribute('aria-pressed'), 'false');
  });

  it('clears a selection silently once its kind is used', () => {
    const { api, calls, q } = mount();
    api.update(snap({ phase: 'setup', traps: [] }));
    q('.mine-controls__trap--alarm').click();
    assert.deepEqual(calls.trapKinds, ['alarm']);
    api.update(snap({ phase: 'setup', traps: [{ kind: 'alarm', x: 0, z: 0, spent: false }] }));
    assert.equal(q('.mine-controls__trap--alarm').getAttribute('aria-pressed'), 'false');
    assert.deepEqual(calls.trapKinds, ['alarm']);
  });

  it('displays fire mode, lighting progress and beacon', () => {
    const { api, q } = mount();
    api.update(snap({ fire: { mode: 'unlit', progress: 0, beacon: false } }));
    assert.equal(q('.mine-controls__fire').getAttribute('data-mode'), 'unlit');
    assert.match(q('.mine-controls__fire').textContent, /unlit/i);

    api.update(snap({ fire: { mode: 'lighting', progress: 0.45, beacon: false } }));
    assert.equal(q('.mine-controls__fire').getAttribute('data-mode'), 'lighting');
    assert.match(q('.mine-controls__fire').textContent, /lighting/i);
    assert.match(q('.mine-controls__fire').textContent, /45%/);

    api.update(snap({ fire: { mode: 'lit', progress: 1, beacon: true } }));
    assert.equal(q('.mine-controls__fire').getAttribute('data-mode'), 'lit');
    assert.match(q('.mine-controls__fire').textContent, /lit/i);
    assert.match(q('.mine-controls__fire').textContent, /beacon/i);

    api.update(snap({ fire: { mode: 'cooldown', progress: 0, beacon: false } }));
    assert.equal(q('.mine-controls__fire').getAttribute('data-mode'), 'cooldown');
    assert.match(q('.mine-controls__fire').textContent, /cooldown/i);
  });

  it('displays hunter heat per hunter with an empty state', () => {
    const { api, container } = mount();
    api.update(snap({ heat: { h2: 62.4, h1: 18 } }));
    assert.deepEqual(heatTexts(container), ['h1: 18% \u00b7 low', 'h2: 62%']);

    api.update(snap({ heat: {} }));
    assert.deepEqual(heatTexts(container), ['No hunter heat yet.']);
  });

  it('shows setup placement instructions mentioning the map and begin', () => {
    const { api, q } = mount();
    api.update(snap({ phase: 'setup', traps: [] }));
    const setup = q('.mine-controls__instructions').textContent;
    assert.match(setup, /alarm/i);
    assert.match(setup, /snare/i);
    assert.match(setup, /click the map/i);
    assert.match(setup, /begin chase/i);

    api.update(snap({ phase: 'live', traps: [] }));
    assert.match(q('.mine-controls__instructions').textContent, /click the map/i);

    api.update(snap({ phase: 'setup', traps: [{ kind: 'snare', x: 0, z: 0, spent: false }] }));
    assert.match(q('.mine-controls__instructions').textContent, /alarm/i);
  });

  it('handles null and malformed snapshots without throwing', () => {
    const { api, container, q } = mount();
    assert.doesNotThrow(() => api.update(null));
    assert.doesNotThrow(() => api.update(undefined));
    assert.doesNotThrow(() => api.update({}));
    assert.doesNotThrow(() => api.update({ players: 'nope', chase: null }));
    assert.doesNotThrow(() => api.update({ players: [], chase: { round: { phase: 'setup' } } }));
    assert.equal(q('.mine-controls').hidden, true);
    assert.doesNotThrow(() => api.update({ players: [], chase: { round: null, cold: null, traps: 'nope' } }));
    assert.doesNotThrow(() => api.update(snap({ heat: 'nope', fire: null })));
    assert.doesNotThrow(() => api.update(snap({ heat: { h1: NaN }, traps: [null, 'x', {}] })));
    assert.ok(heatTexts(container).length >= 1);
    api.update(null);
    assert.equal(q('.mine-controls__begin').disabled, true);
  });

  it('works without handlers', () => {
    const container = makeContainer();
    const api = mountMineControls(container);
    assert.doesNotThrow(() => api.update(snap({ phase: 'setup', traps: [] })));
    assert.doesNotThrow(() => container.querySelector('.mine-controls__begin').click());
    assert.doesNotThrow(() => container.querySelector('.mine-controls__trap--alarm').click());
    api.destroy();
  });

  it('destroy removes the controls and is idempotent', () => {
    const { container, api, calls, q } = mount();
    assert.ok(q('.mine-controls'));
    api.update(snap({ phase: 'setup', traps: [] }));
    api.destroy();
    assert.equal(container.querySelector('.mine-controls'), null);
    assert.doesNotThrow(() => api.destroy());
    assert.doesNotThrow(() => api.update(snap({ phase: 'setup' })));
    assert.equal(container.querySelector('.mine-controls'), null);
    assert.deepEqual(calls.trapKinds, []);
  });

  it('ships a compact stylesheet beside the map', () => {
    const css = readFileSync(new URL('../src/client/mine-controls.css', import.meta.url), 'utf8');
    for (const token of [
      '.mine-controls',
      '.mine-controls__begin',
      '.mine-controls__trap',
      '.mine-controls__instructions',
      '.mine-controls__fire',
      '.mine-controls__heat-list',
      'aria-pressed',
      'max-width',
      '#0b1e26',
      '#ffb020',
    ]) {
      assert.ok(css.includes(token), `mine-controls.css should include ${token}`);
    }
    assert.match(css, /max-width:\s*1?\drem/);
  });
});
