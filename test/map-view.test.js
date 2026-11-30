import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createMapView } from '../src/client/map-view.js';

const LEVEL = {
  id: 'graybox',
  name: 'Graybox',
  bounds: { minX: -10, maxX: 10, minZ: -8, maxZ: 8 },
  spawns: [
    { x: -8, z: 6, yaw: 0 },
    { x: 8, z: -6, yaw: Math.PI },
  ],
  obstacles: [
    { id: 'a', x: -4, z: -2, width: 2, depth: 2, height: 1 },
    { id: 'b', x: 3, z: 3, width: 4, depth: 1, height: 1 },
  ],
};

class FakeContext {
  constructor() {
    this.calls = [];
    this.fillStyle = '';
    this.strokeStyle = '';
    this.lineWidth = 1;
    this.font = '';
    this.textAlign = '';
    this.textBaseline = '';
  }
  record(name, args) {
    this.calls.push({ name, args: Array.from(args) });
  }
  count(name) {
    return this.calls.filter((c) => c.name === name).length;
  }
  setTransform() { this.record('setTransform', arguments); }
  fillRect() { this.record('fillRect', arguments); }
  save() { this.record('save', arguments); }
  restore() { this.record('restore', arguments); }
  beginPath() { this.record('beginPath', arguments); }
  rect() { this.record('rect', arguments); }
  fill() { this.record('fill', arguments); }
  clip() { this.record('clip', arguments); }
  stroke() { this.record('stroke', arguments); }
  moveTo() { this.record('moveTo', arguments); }
  lineTo() { this.record('lineTo', arguments); }
  arc() { this.record('arc', arguments); }
  strokeText() { this.record('strokeText', arguments); }
  fillText() { this.record('fillText', arguments); }
}

class FakeCanvas {
  constructor() {
    this.style = {};
    this.width = 300;
    this.height = 150;
    this.ctx = new FakeContext();
    this.removed = false;
    this.ariaLabel = '';
  }
  getContext(kind) {
    return kind === '2d' ? this.ctx : null;
  }
  remove() {
    this.removed = true;
  }
}

class FakeContainer {
  constructor(w = 400, h = 300, doc = null) {
    this.clientWidth = w;
    this.clientHeight = h;
    this.children = [];
    this.ownerDocument = doc;
  }
  appendChild(el) {
    this.children.push(el);
    return el;
  }
  removeChild(el) {
    const i = this.children.indexOf(el);
    if (i >= 0) this.children.splice(i, 1);
    return el;
  }
}

class FakeDocument {
  constructor() {
    this.created = [];
  }
  createElement(tag) {
    if (tag !== 'canvas') return { style: {} };
    const canvas = new FakeCanvas();
    this.created.push(canvas);
    return canvas;
  }
}

class FakeResizeObserver {
  static instances = [];
  constructor(cb) {
    this.cb = cb;
    this.observed = [];
    this.disconnected = false;
    FakeResizeObserver.instances.push(this);
  }
  observe(el) {
    this.observed.push(el);
  }
  disconnect() {
    this.disconnected = true;
  }
  fire() {
    this.cb();
  }
}

const originals = {
  document: globalThis.document,
  resizeObserver: globalThis.ResizeObserver,
  devicePixelRatio: globalThis.devicePixelRatio,
  window: globalThis.window,
};

let doc;

beforeEach(() => {
  FakeResizeObserver.instances = [];
  doc = new FakeDocument();
  globalThis.document = doc;
  globalThis.ResizeObserver = FakeResizeObserver;
  globalThis.devicePixelRatio = 1;
  globalThis.window = undefined;
});

afterEach(() => {
  globalThis.document = originals.document;
  globalThis.ResizeObserver = originals.resizeObserver;
  globalThis.devicePixelRatio = originals.devicePixelRatio;
  globalThis.window = originals.window;
});

function labels(ctx) {
  return ctx.calls.filter((c) => c.name === 'fillText').map((c) => c.args[0]);
}

describe('map-view', () => {
  it('mounts a canvas and draws the level on creation', () => {
    const container = new FakeContainer(400, 300, doc);
    const view = createMapView(container, LEVEL);
    assert.equal(typeof view.render, 'function');
    assert.equal(typeof view.destroy, 'function');
    assert.equal(container.children.length, 1);
    const canvas = container.children[0];
    assert.ok(canvas instanceof FakeCanvas);
    assert.equal(canvas.width, 400);
    assert.equal(canvas.height, 300);
    assert.ok(canvas.ctx.count('fillRect') >= 1);
    assert.ok(canvas.ctx.count('rect') >= 1);
    assert.equal(FakeResizeObserver.instances.length, 1);
    assert.deepEqual(FakeResizeObserver.instances[0].observed, [container]);
    view.destroy();
  });

  it('renders player markers with ids and direction ticks', () => {
    const container = new FakeContainer(400, 300, doc);
    const view = createMapView(container, LEVEL);
    const canvas = container.children[0];
    const arcsBefore = canvas.ctx.count('arc');
    view.render({
      tick: 1,
      players: [
        { id: 'h1', x: 0, z: 0, yaw: 0, ackSeq: 1 },
        { id: 'h2', x: 2, z: -3, yaw: Math.PI / 2, ackSeq: 2 },
      ],
    });
    assert.ok(canvas.ctx.count('arc') >= arcsBefore + 2);
    assert.ok(labels(canvas.ctx).includes('h1'));
    assert.ok(labels(canvas.ctx).includes('h2'));
    assert.ok(canvas.ctx.count('lineTo') > 0);
    view.destroy();
  });

  it('accepts empty snapshots without throwing', () => {
    const container = new FakeContainer(400, 300, doc);
    const view = createMapView(container, LEVEL);
    assert.doesNotThrow(() => view.render(undefined));
    assert.doesNotThrow(() => view.render(null));
    assert.doesNotThrow(() => view.render({}));
    assert.doesNotThrow(() => view.render({ tick: 2 }));
    assert.doesNotThrow(() => view.render({ tick: 3, players: [] }));
    assert.doesNotThrow(() => view.render({ tick: 4, players: 'nope' }));
    view.destroy();
  });

  it('ignores stale ticks', () => {
    const container = new FakeContainer(400, 300, doc);
    const view = createMapView(container, LEVEL);
    const canvas = container.children[0];
    view.render({ tick: 10, players: [{ id: 'fresh', x: 0, z: 0, yaw: 0 }] });
    assert.ok(labels(canvas.ctx).includes('fresh'));
    const callsAfterFresh = canvas.ctx.calls.length;
    view.render({ tick: 5, players: [{ id: 'stale', x: 1, z: 1, yaw: 0 }] });
    assert.equal(canvas.ctx.calls.length, callsAfterFresh);
    assert.ok(!labels(canvas.ctx).includes('stale'));
    view.destroy();
  });

  it('adapts to container resizing', () => {
    const container = new FakeContainer(400, 300, doc);
    const view = createMapView(container, LEVEL);
    const canvas = container.children[0];
    const drawsBefore = canvas.ctx.count('fillRect');
    container.clientWidth = 800;
    container.clientHeight = 600;
    FakeResizeObserver.instances[0].fire();
    assert.equal(canvas.width, 800);
    assert.equal(canvas.height, 600);
    assert.ok(canvas.ctx.count('fillRect') > drawsBefore);
    view.destroy();
  });

  it('skips malformed players and obstacles without throwing', () => {
    const container = new FakeContainer(400, 300, doc);
    const messy = {
      ...LEVEL,
      bounds: { ...LEVEL.bounds },
      obstacles: [
        null,
        { id: 'bad', x: 'x', z: 0, width: 2, depth: 2 },
        { id: 'neg', x: 0, z: 0, width: -1, depth: 2 },
        { id: 'ok', x: 0, z: 0, width: 2, depth: 2, height: 1 },
      ],
    };
    const view = createMapView(container, messy);
    assert.doesNotThrow(() => view.render({
      tick: 1,
      players: [null, { id: 'bad' }, { id: 'bad2', x: NaN, z: 0 }, { id: 'ok', x: 1, z: 1 }],
    }));
    assert.ok(labels(container.children[0].ctx).includes('ok'));
    view.destroy();
  });

  it('rejects invalid containers and levels', () => {
    assert.throws(() => createMapView(null, LEVEL), TypeError);
    assert.throws(() => createMapView({}, LEVEL), TypeError);
    const container = new FakeContainer(400, 300, doc);
    assert.throws(() => createMapView(container, null), TypeError);
    assert.throws(() => createMapView(container, {}), TypeError);
    assert.throws(() => createMapView(container, { bounds: { minX: 5, maxX: 5, minZ: 0, maxZ: 1 } }), TypeError);
  });

  it('destroy cleans up observers and canvas and is idempotent', () => {
    const container = new FakeContainer(400, 300, doc);
    const view = createMapView(container, LEVEL);
    const canvas = container.children[0];
    const callsBefore = canvas.ctx.calls.length;
    view.destroy();
    assert.equal(FakeResizeObserver.instances[0].disconnected, true);
    assert.equal(canvas.removed, true);
    view.render({ tick: 99, players: [{ id: 'ghost', x: 0, z: 0, yaw: 0 }] });
    assert.equal(canvas.ctx.calls.length, callsBefore);
    assert.doesNotThrow(() => view.destroy());
  });

  it('falls back to window resize when ResizeObserver is missing', () => {
    globalThis.ResizeObserver = undefined;
    const added = [];
    const removed = [];
    globalThis.window = {
      devicePixelRatio: 1,
      addEventListener: (name, fn) => added.push([name, fn]),
      removeEventListener: (name, fn) => removed.push([name, fn]),
    };
    const container = new FakeContainer(400, 300, doc);
    const view = createMapView(container, LEVEL);
    assert.equal(added.length, 1);
    assert.equal(added[0][0], 'resize');
    container.clientWidth = 500;
    added[0][1]();
    assert.equal(container.children[0].width, 500);
    view.destroy();
    assert.equal(removed.length, 1);
    assert.equal(removed[0][0], 'resize');
  });
});
