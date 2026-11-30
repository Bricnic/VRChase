import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Scene } from 'three';
import { createTrapView } from '../src/client/trap-view.js';
import { TRAP_TRIGGER_RADIUS } from '../src/shared/trap-rules.js';

test('armed traps appear at host positions, use the trigger radius and turn gray when spent', () => {
  const scene = new Scene();
  const { update } = createTrapView(scene);
  const [alarm, snare] = scene.children;
  const traps = [
    { kind: 'alarm', x: 0, z: 5, spent: false },
    { kind: 'snare', x: 4, z: -2, spent: false },
  ];
  const chase = { round: { phase: 'setup' }, traps, tickHz: 20, trapEvents: [] };
  update({ tick: 1, chase });
  assert.ok(!alarm.visible && !snare.visible);
  chase.round.phase = 'live';
  update({ tick: 2, chase });
  assert.ok(alarm.visible && snare.visible);
  assert.deepEqual(alarm.position.toArray(), [0, 0, 5]);
  assert.deepEqual(snare.position.toArray(), [4, 0, -2]);
  const ring = alarm.children[0];
  const snareRing = snare.children[0];
  assert.equal(ring.geometry.parameters.outerRadius, TRAP_TRIGGER_RADIUS);
  assert.notEqual(ring.material.color.getHex(), snareRing.material.color.getHex());
  const armedColor = ring.material.color.getHex();
  traps[0].spent = true;
  chase.trapEvents = [{ kind: 'alarm', playerId: '1', tick: 5 }];
  update({ tick: 5, chase });
  assert.ok(ring.scale.x > 1);
  update({ tick: 20, chase });
  assert.equal(ring.scale.x, 1);
  assert.notEqual(ring.material.color.getHex(), armedColor);

  const jaws = snare.children.filter(child => child.name === 'hinged snare jaw');
  assert.equal(jaws.length, 2);
  traps[1].spent = true;
  chase.trapEvents.push({ kind: 'snare', playerId: '1', tick: 20 });
  update({ tick: 21, chase });
  const partial = Math.abs(jaws[0].rotation.x);
  assert.ok(partial > 0 && partial < 1);
  update({ tick: 24, chase });
  assert.ok(jaws[0].rotation.x > 1.3 && jaws[1].rotation.x < -1.3);
  update({ tick: 120, chase });
  assert.ok(jaws[0].rotation.x > 1.3 && jaws[1].rotation.x < -1.3);
  traps[1].spent = false;
  chase.trapEvents = [];
  update({ tick: 121, chase });
  assert.ok(jaws.every(jaw => jaw.rotation.x === 0));
});
