import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createColdSystem } from '../src/host/cold.js';

const SITE = { x: 0, z: 0 };
const OUTDOORS = [{ minX: 10, maxX: 20, minZ: -5, maxZ: 5 }];
const TICK_HZ = 20;

function fresh(config = {}, options = {}) {
  return createColdSystem(
    { site: { ...SITE }, outdoors: OUTDOORS.map((rect) => ({ ...rect })), ...config },
    { tickHz: TICK_HZ, ...options },
  );
}

function hunter(id, x = 0, z = 0, active = true) {
  return { id, x, z, active };
}

function stepFor(system, players, seconds, tickHz = TICK_HZ) {
  let collapsed = [];
  const ticks = Math.round(seconds * tickHz);
  for (let index = 0; index < ticks; index++) {
    collapsed = collapsed.concat(system.step(players));
  }
  return collapsed;
}

function lightFire(system, players) {
  assert.equal(system.tryLight(players[0].id, players), true);
  stepFor(system, players, 5);
  assert.equal(system.snapshot().fire.mode, 'lit');
}

test('constructor validates site, outdoors and tickHz', () => {
  assert.throws(() => createColdSystem(null, { tickHz: 20 }), TypeError);
  assert.throws(() => createColdSystem({}, { tickHz: 20 }), TypeError);
  assert.throws(() => createColdSystem({ site: { x: 0, z: NaN }, outdoors: [] }, { tickHz: 20 }), TypeError);
  assert.throws(() => createColdSystem({ site: { ...SITE }, outdoors: null }, { tickHz: 20 }), TypeError);
  assert.throws(
    () => createColdSystem({ site: { ...SITE }, outdoors: [{ minX: 0, maxX: 1, minZ: 0 }] }, { tickHz: 20 }),
    TypeError,
  );
  assert.throws(
    () => createColdSystem({ site: { ...SITE }, outdoors: [{ minX: 2, maxX: 1, minZ: 0, maxZ: 1 }] }, { tickHz: 20 }),
    TypeError,
  );
  assert.throws(() => createColdSystem({ site: { ...SITE }, outdoors: [] }, { tickHz: 0 }), RangeError);
  assert.throws(() => createColdSystem({ site: { ...SITE }, outdoors: [] }, { tickHz: 121 }), RangeError);
  assert.throws(() => createColdSystem({ site: { ...SITE }, outdoors: [] }, { tickHz: 20.5 }), TypeError);
  assert.throws(() => createColdSystem({ site: { ...SITE }, outdoors: [] }, { tickHz: '20' }), TypeError);
});

test('heat starts at 75 and drains indoors at 100/240 per second', () => {
  const system = fresh();
  const players = [hunter('a', 0, 0)];
  assert.deepEqual(system.step(players), []);
  assert.equal(system.snapshot().heat.a, 75 - (100 / 240) / TICK_HZ);
  stepFor(system, players, 10 - 1 / TICK_HZ);
  assert.ok(Math.abs(system.snapshot().heat.a - (75 - (100 / 240) * 10)) < 1e-9);
});

test('outdoor hunters drain faster at 100/150 per second', () => {
  const system = fresh();
  const players = [hunter('a', 15, 0)];
  stepFor(system, players, 30);
  assert.ok(Math.abs(system.snapshot().heat.a - (75 - (100 / 150) * 30)) < 1e-9);
});

test('outdoors rect bounds are inclusive and indoors is the default', () => {
  const system = fresh();
  stepFor(system, [hunter('edge', 10, -5)], 6);
  stepFor(system, [hunter('inside', 0, 0)], 0);
  system.step([hunter('inside', 0, 0)]);
  assert.ok(system.snapshot().heat.edge < system.snapshot().heat.inside);
  const edgeRate = (75 - system.snapshot().heat.edge) / 6;
  assert.ok(Math.abs(edgeRate - 100 / 150) < 1e-9);
});

test('inactive hunters keep heat and never collapse', () => {
  const system = fresh();
  const players = [hunter('a', 15, 0, false)];
  assert.deepEqual(stepFor(system, players, 200), []);
  assert.equal(system.snapshot().heat.a, 75);
});

test('tryLight needs an active hunter within 1.5m of an unlit site', () => {
  const system = fresh();
  assert.equal(system.tryLight('ghost', [hunter('a', 0, 0)]), false);
  assert.equal(system.tryLight('a', [hunter('a', 1.5, 0)]), true);
  assert.equal(system.snapshot().fire.mode, 'lighting');

  const far = fresh();
  assert.equal(far.tryLight('a', [hunter('a', 1.51, 0)]), false);
  assert.equal(far.snapshot().fire.mode, 'unlit');

  const idle = fresh();
  assert.equal(idle.tryLight('a', [hunter('a', 0, 0, false)]), false);
  assert.equal(idle.tryLight('a', []), false);
  assert.equal(idle.tryLight('', [hunter('a', 0, 0)]), false);
  assert.equal(idle.snapshot().fire.mode, 'unlit');
});

test('only one channel runs and other modes reject tryLight', () => {
  const system = fresh();
  const players = [hunter('a', 0, 0), hunter('b', 0, 0)];
  assert.equal(system.tryLight('a', players), true);
  assert.equal(system.tryLight('b', players), false);
  assert.equal(system.tryLight('a', players), false);
  stepFor(system, players, 5);
  assert.equal(system.snapshot().fire.mode, 'lit');
  assert.equal(system.tryLight('b', players), false);
  stepFor(system, players, 120);
  assert.equal(system.snapshot().fire.mode, 'cooldown');
  assert.equal(system.tryLight('b', players), false);
});

test('channel completes after 5 uninterrupted seconds', () => {
  const system = fresh();
  const players = [hunter('a', 0, 0)];
  assert.equal(system.tryLight('a', players), true);
  stepFor(system, players, 5 - 1 / TICK_HZ);
  assert.equal(system.snapshot().fire.mode, 'lighting');
  assert.ok(system.snapshot().fire.progress > 0.9);
  assert.equal(system.snapshot().fire.progress <= 1, true);
  system.step(players);
  const fire = system.snapshot().fire;
  assert.equal(fire.mode, 'lit');
  assert.equal(fire.beacon, false);
});

test('channel cancels when the channeler leaves, deactivates or vanishes', () => {
  for (const players of [
    [hunter('a', 1.6, 0)],
    [hunter('a', 0, 0, false)],
    [hunter('b', 0, 0)],
  ]) {
    const system = fresh();
    assert.equal(system.tryLight('a', [hunter('a', 0, 0)]), true);
    stepFor(system, [hunter('a', 0, 0)], 2);
    assert.deepEqual(system.step(players), []);
    const fire = system.snapshot().fire;
    assert.equal(fire.mode, 'unlit');
    assert.equal(fire.progress, 0);
    assert.equal(system.tryLight('a', [hunter('a', 0, 0)]), true);
  }
});

test('other hunters moving does not cancel the channel', () => {
  const system = fresh();
  assert.equal(system.tryLight('a', [hunter('a', 0, 0), hunter('b', 0, 0)]), true);
  stepFor(system, [hunter('a', 0, 0), hunter('b', 30, 30)], 5);
  assert.equal(system.snapshot().fire.mode, 'lit');
});

test('beacon turns on after 2s lit and off after burnout', () => {
  const system = fresh({ outdoors: [] });
  const players = [hunter('a', 30, 30)];
  lightFire(system, [hunter('a', 0, 0)]);
  stepFor(system, players, 2 - 1 / TICK_HZ);
  assert.equal(system.snapshot().fire.beacon, false);
  system.step(players);
  assert.equal(system.snapshot().fire.beacon, true);
  stepFor(system, players, 118 - 1 / TICK_HZ);
  assert.equal(system.snapshot().fire.mode, 'lit');
  assert.equal(system.snapshot().fire.beacon, true);
  system.step(players);
  const fire = system.snapshot().fire;
  assert.equal(fire.mode, 'cooldown');
  assert.equal(fire.beacon, false);
});

test('fire burns 120s then cools down and is relightable', () => {
  const system = fresh();
  const players = [hunter('a', 0, 0)];
  lightFire(system, players);
  stepFor(system, players, 120 - 1 / TICK_HZ);
  assert.equal(system.snapshot().fire.mode, 'lit');
  system.step(players);
  assert.equal(system.snapshot().fire.mode, 'cooldown');
  assert.equal(system.snapshot().fire.progress >= 0, true);
  assert.equal(system.tryLight('a', players), false);
  stepFor(system, players, 5);
  assert.equal(system.snapshot().fire.mode, 'unlit');
  assert.equal(system.snapshot().fire.beacon, false);
  assert.equal(system.tryLight('a', players), true);
  stepFor(system, players, 5);
  assert.equal(system.snapshot().fire.mode, 'lit');
});

test('lit fire restores heat at 10/s within 4m and clamps at 100', () => {
  const system = fresh({ outdoors: [] });
  const near = [hunter('near', 4, 0)];
  stepFor(system, near, 60);
  const before = system.snapshot().heat.near;
  assert.ok(before < 75);
  lightFire(system, [hunter('lighter', 0, 0)]);
  const lit = [hunter('lighter', 0, 0), hunter('near', 4, 0), hunter('far', 4.01, 0)];
  // Seed the far hunter before measuring the net restore rate.
  system.step(lit);
  const farBefore = system.snapshot().heat.far;
  stepFor(system, lit, 5);
  const snap = system.snapshot().heat;
  const expectedNear = Math.min(100, before + ((10 - 100 / 240) * (1 / TICK_HZ)) + (10 - 100 / 240) * 5);
  assert.ok(Math.abs(snap.near - expectedNear) < 1e-6);
  assert.ok(snap.far < farBefore);
  stepFor(system, lit, 60);
  assert.equal(system.snapshot().heat.near, 100);
});

test('unlit and lighting fires give no warmth', () => {
  const system = fresh({ outdoors: [] });
  const players = [hunter('a', 0, 0)];
  stepFor(system, players, 5);
  const unlitHeat = system.snapshot().heat.a;
  assert.ok(Math.abs(unlitHeat - (75 - (100 / 240) * 5)) < 1e-9);
  assert.equal(system.tryLight('a', players), true);
  stepFor(system, players, 4);
  assert.equal(system.snapshot().fire.mode, 'lighting');
  assert.ok(system.snapshot().heat.a < unlitHeat);
});

test('collapse returns newly collapsed IDs once at zero heat', () => {
  const system = fresh({ outdoors: [] }, { tickHz: 10 });
  const players = [hunter('a', 30, 30), hunter('b', 30, 30)];
  const seen = stepFor(system, players, 181, 10);
  assert.deepEqual(seen, ['a', 'b']);
  assert.equal(system.snapshot().heat.a, 0);
  assert.equal(system.snapshot().heat.b, 0);
  assert.deepEqual(system.step(players), []);
  assert.deepEqual(system.step(players), []);
});

test('restore sets respawn heat to 65 and allows a later collapse', () => {
  const system = fresh({ outdoors: [] }, { tickHz: 10 });
  const players = [hunter('a', 30, 30)];
  assert.deepEqual(stepFor(system, players, 181, 10), ['a']);
  system.restore('a');
  assert.equal(system.snapshot().heat.a, 65);
  assert.deepEqual(stepFor(system, players, 100, 10), []);
  assert.deepEqual(stepFor(system, players, 60, 10), ['a']);
});

test('remove clears heat and cancels a channel by that hunter', () => {
  const system = fresh();
  assert.equal(system.tryLight('a', [hunter('a', 0, 0)]), true);
  system.remove('a');
  assert.equal(system.snapshot().fire.mode, 'unlit');
  assert.deepEqual(system.snapshot().heat, {});
  system.remove('missing');
  system.restore('');
  assert.deepEqual(system.snapshot().heat, {});
});

test('remove clears collapse so a returning hunter starts fresh', () => {
  const system = fresh({ outdoors: [] }, { tickHz: 10 });
  assert.deepEqual(stepFor(system, [hunter('a', 30, 30)], 181, 10), ['a']);
  system.remove('a');
  assert.deepEqual(system.step([hunter('a', 30, 30)]), []);
  assert.ok(system.snapshot().heat.a < 75);
  assert.ok(system.snapshot().heat.a > 0);
});

test('reset clears heat, collapse and fire', () => {
  const system = fresh();
  const players = [hunter('a', 0, 0)];
  lightFire(system, players);
  stepFor(system, [hunter('a', 30, 30)], 10);
  system.reset();
  const snap = system.snapshot();
  assert.deepEqual(snap.heat, {});
  assert.deepEqual(snap.fire, { x: 0, z: 0, mode: 'unlit', progress: 0, beacon: false });
  assert.deepEqual(system.step(players), []);
  assert.ok(system.snapshot().heat.a < 75);
});

test('snapshot copies state and keeps progress within 0-1', () => {
  const system = fresh();
  const players = [hunter('a', 0, 0)];
  assert.equal(system.tryLight('a', players), true);
  system.step(players);
  const snap = system.snapshot();
  assert.deepEqual(Object.keys(snap).sort(), ['fire', 'heat']);
  assert.deepEqual(Object.keys(snap.fire).sort(), ['beacon', 'mode', 'progress', 'x', 'z']);
  assert.ok(snap.fire.progress >= 0 && snap.fire.progress <= 1);
  snap.heat.a = 999;
  snap.fire.mode = 'lit';
  snap.fire.progress = 5;
  const again = system.snapshot();
  assert.notEqual(again.heat.a, 999);
  assert.equal(again.fire.mode, 'lighting');
  assert.ok(again.fire.progress >= 0 && again.fire.progress <= 1);
});

test('constructor copies site and outdoors input', () => {
  const site = { x: 3, z: 4 };
  const outdoors = [{ minX: 0, maxX: 1, minZ: 0, maxZ: 1 }];
  const system = createColdSystem({ site, outdoors }, { tickHz: 20 });
  site.x = 99;
  outdoors[0].maxX = 99;
  assert.deepEqual(system.snapshot().fire, { x: 3, z: 4, mode: 'unlit', progress: 0, beacon: false });
  stepFor(system, [hunter('a', 50, 50)], 10);
  assert.ok(Math.abs(system.snapshot().heat.a - (75 - (100 / 240) * 10)) < 1e-9);
});
