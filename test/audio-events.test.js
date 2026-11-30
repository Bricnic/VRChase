import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { deriveSnapshotAudio } from '../src/client/audio-events.js';

function snapshot({ tick = 2, players = [], chase = {} } = {}) {
  return {
    tick,
    players,
    chase: {
      round: { phase: 'live', banked: 0, id: 1, ...(chase.round ?? {}) },
      monsters: chase.monsters ?? [],
      treasures: chase.treasures ?? [],
      respawning: chase.respawning ?? [],
      injuries: chase.injuries ?? {},
      cold: chase.cold ?? null,
    },
  };
}

const hunter = (id, x = 0, z = 0) => ({ id, x, z, yaw: 0 });

describe('deriveSnapshotAudio', () => {
  it('emits no events without a previous snapshot but still levels beds', () => {
    const next = snapshot({
      players: [hunter('1')],
      chase: { monsters: [{ x: 1, z: 0, mode: 'hunting' }] },
    });
    const result = deriveSnapshotAudio(null, next, '1');
    assert.deepEqual(result.events, []);
    assert.equal(result.chase.level, 1);
    assert.equal(result.chase.newlyHunted, true);
    assert.equal(result.fire, 0);
  });

  it('announces round phase transitions', () => {
    const lobby = snapshot({ tick: 1, chase: { round: { phase: 'lobby', banked: 0, id: 0 } } });
    const setup = snapshot({ chase: { round: { phase: 'setup', banked: 0, id: 1 } } });
    assert.deepEqual(deriveSnapshotAudio(lobby, setup, null).events, [{ name: 'roundstart' }]);
    const live = snapshot({ chase: { round: { phase: 'live', banked: 0, id: 1 } } });
    assert.deepEqual(deriveSnapshotAudio(setup, live, null).events, [{ name: 'begin' }]);
    const won = snapshot({ chase: { round: { phase: 'results', banked: 1, id: 1, winner: 'hunters' } } });
    assert.deepEqual(
      deriveSnapshotAudio(live, won, null).events.map(event => event.name).sort(),
      ['bank', 'win'],
    );
    const lost = snapshot({ chase: { round: { phase: 'results', banked: 0, id: 1, winner: 'dm' } } });
    assert.deepEqual(deriveSnapshotAudio(live, lost, null).events, [{ name: 'lose' }]);
  });

  it('tracks gem pickup, drop, and banking', () => {
    const gem = anchor => ({ anchor, mode: 'ground', carrierId: null, x: 0, z: 0 });
    const base = snapshot({ tick: 1, players: [hunter('1'), hunter('2')],
      chase: { treasures: [gem('a')] } });
    const carried = snapshot({ players: [hunter('1'), hunter('2')],
      chase: { treasures: [{ ...gem('a'), mode: 'carried', carrierId: '1' }] } });
    assert.deepEqual(deriveSnapshotAudio(base, carried, '1').events, [{ name: 'pickup' }]);
    assert.deepEqual(deriveSnapshotAudio(base, carried, '2').events, [{ name: 'pickup', gain: 0.5 }]);
    assert.deepEqual(deriveSnapshotAudio(carried, base, '1').events, [{ name: 'drop' }]);
    assert.deepEqual(deriveSnapshotAudio(carried, base, '2').events, []);
  });

  it('tracks catches, collapses, and skeleton hits', () => {
    const calm = snapshot({ tick: 1, players: [hunter('1'), hunter('2')] });
    const caught = snapshot({ players: [hunter('1'), hunter('2')], chase: { respawning: ['1'] } });
    assert.deepEqual(deriveSnapshotAudio(calm, caught, '1').events, [{ name: 'caught' }]);
    assert.deepEqual(deriveSnapshotAudio(calm, caught, '2').events, [{ name: 'caught', gain: 0.45 }]);
    const cold = snapshot({ players: [hunter('1')],
      chase: { cold: { fire: { x: 0, z: 0, mode: 'unlit' }, collapsed: ['1'] } } });
    assert.deepEqual(deriveSnapshotAudio(calm, cold, '1').events, [{ name: 'caught' }]);
    const hit = snapshot({ players: [hunter('1')], chase: { injuries: { 1: 2 } } });
    assert.deepEqual(deriveSnapshotAudio(calm, hit, '1').events, [{ name: 'hit' }]);
  });

  it('announces fire lighting and levels the crackle bed', () => {
    const unlit = snapshot({ tick: 1, players: [hunter('1')],
      chase: { cold: { fire: { x: 0, z: 0, mode: 'unlit' } } } });
    const lit = snapshot({ players: [hunter('1')],
      chase: { cold: { fire: { x: 0, z: 0, mode: 'lit' } } } });
    const result = deriveSnapshotAudio(unlit, lit, '1');
    assert.deepEqual(result.events, [{ name: 'ignite' }]);
    assert.equal(result.fire, 1);
    assert.equal(deriveSnapshotAudio(unlit, unlit, '1').fire, 0);
    assert.equal(deriveSnapshotAudio(unlit, lit, null).fire, 0.5);
  });

  it('detects newly hunting monsters for the chase score', () => {
    const far = snapshot({ tick: 1, players: [hunter('1')],
      chase: { monsters: [{ x: 30, z: 0, mode: 'searching' }] } });
    const near = snapshot({ players: [hunter('1')],
      chase: { monsters: [{ x: 2, z: 0, mode: 'hunting' }] } });
    const result = deriveSnapshotAudio(far, near, '1');
    assert.equal(result.chase.level, 1);
    assert.equal(result.chase.newlyHunted, true);
    const steady = deriveSnapshotAudio(near, near, '1');
    assert.equal(steady.chase.newlyHunted, false);
  });

  it('gives the host the hottest pursuit and join notices', () => {
    const solo = snapshot({ tick: 1, players: [hunter('1', 40, 0)],
      chase: { monsters: [{ x: 0, z: 0, mode: 'hunting' }] } });
    const duo = snapshot({ players: [hunter('1', 40, 0), hunter('2', 1, 0)],
      chase: { monsters: [{ x: 0, z: 0, mode: 'hunting' }] } });
    const result = deriveSnapshotAudio(solo, duo, null);
    assert.equal(result.chase.level, 1);
    assert.equal(result.chase.newlyHunted, true);
    assert.deepEqual(result.events, [{ name: 'confirm', gain: 0.5 }]);
  });
});
