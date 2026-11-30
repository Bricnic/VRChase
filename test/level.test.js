import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { GRAYBOX_LEVEL, loadLevel } from '../src/shared/level.js';

const clone = (value) => JSON.parse(JSON.stringify(value));
const freshLevel = () => clone(GRAYBOX_LEVEL);

function rectOf(obstacle) {
  return {
    minX: obstacle.x - obstacle.width / 2,
    maxX: obstacle.x + obstacle.width / 2,
    minZ: obstacle.z - obstacle.depth / 2,
    maxZ: obstacle.z + obstacle.depth / 2,
  };
}

function pointRectDistance(x, z, rect) {
  const dx = Math.max(rect.minX - x, 0, x - rect.maxX);
  const dz = Math.max(rect.minZ - z, 0, z - rect.maxZ);
  return Math.hypot(dx, dz);
}

function rectGap(a, b) {
  const dx = Math.max(a.minX - b.maxX, b.minX - a.maxX, 0);
  const dz = Math.max(a.minZ - b.maxZ, b.minZ - a.maxZ, 0);
  return Math.hypot(dx, dz);
}

describe('GRAYBOX_LEVEL', () => {
  it('has the documented level shape', () => {
    assert.equal(typeof GRAYBOX_LEVEL.id, 'string');
    assert.equal(typeof GRAYBOX_LEVEL.name, 'string');
    assert.ok(GRAYBOX_LEVEL.id.length > 0);
    assert.ok(GRAYBOX_LEVEL.name.length > 0);
    for (const key of ['minX', 'maxX', 'minZ', 'maxZ']) {
      assert.equal(typeof GRAYBOX_LEVEL.bounds[key], 'number');
      assert.ok(Number.isFinite(GRAYBOX_LEVEL.bounds[key]));
    }
    assert.ok(Array.isArray(GRAYBOX_LEVEL.spawns));
    assert.ok(Array.isArray(GRAYBOX_LEVEL.obstacles));
  });

  it('uses distinct well-separated spawns facing the arena', () => {
    assert.ok(GRAYBOX_LEVEL.spawns.length >= 2);
    for (const spawn of GRAYBOX_LEVEL.spawns) {
      assert.ok(Number.isFinite(spawn.x));
      assert.ok(Number.isFinite(spawn.z));
      assert.ok(Number.isFinite(spawn.yaw));
      assert.ok(Math.abs(spawn.yaw) <= Math.PI);
    }
    let smallest = Infinity;
    for (let i = 0; i < GRAYBOX_LEVEL.spawns.length; i += 1) {
      for (let j = i + 1; j < GRAYBOX_LEVEL.spawns.length; j += 1) {
        const gap = Math.hypot(
          GRAYBOX_LEVEL.spawns[i].x - GRAYBOX_LEVEL.spawns[j].x,
          GRAYBOX_LEVEL.spawns[i].z - GRAYBOX_LEVEL.spawns[j].z,
        );
        smallest = Math.min(smallest, gap);
      }
    }
    assert.ok(smallest >= 3, `spawns only ${smallest}m apart`);
  });

  it('keeps spawns inside the bounds and clear of obstacles', () => {
    const { bounds, obstacles, spawns } = GRAYBOX_LEVEL;
    for (const spawn of spawns) {
      assert.ok(spawn.x >= bounds.minX + 0.5 && spawn.x <= bounds.maxX - 0.5);
      assert.ok(spawn.z >= bounds.minZ + 0.5 && spawn.z <= bounds.maxZ - 0.5);
      for (const obstacle of obstacles) {
        const clearance = pointRectDistance(spawn.x, spawn.z, rectOf(obstacle));
        assert.ok(clearance >= 1, `spawn too close to ${obstacle.id}: ${clearance}m`);
      }
    }
  });

  it('uses a few low-poly obstacle boxes inside the bounds', () => {
    const { bounds, obstacles } = GRAYBOX_LEVEL;
    assert.ok(obstacles.length >= 1 && obstacles.length <= 12);
    const ids = new Set();
    for (const obstacle of obstacles) {
      assert.equal(typeof obstacle.id, 'string');
      assert.ok(obstacle.id.length > 0);
      assert.ok(!ids.has(obstacle.id), `duplicate obstacle id ${obstacle.id}`);
      ids.add(obstacle.id);
      for (const key of ['x', 'z', 'width', 'depth', 'height']) {
        assert.ok(Number.isFinite(obstacle[key]), `${obstacle.id}.${key} not finite`);
      }
      assert.ok(obstacle.width > 0 && obstacle.depth > 0 && obstacle.height > 0);
      const rect = rectOf(obstacle);
      assert.ok(rect.minX >= bounds.minX && rect.maxX <= bounds.maxX);
      assert.ok(rect.minZ >= bounds.minZ && rect.maxZ <= bounds.maxZ);
    }
  });

  it('keeps practical traversal corridors between obstacles and walls', () => {
    const { bounds, obstacles } = GRAYBOX_LEVEL;
    const rects = obstacles.map(rectOf);
    for (let i = 0; i < rects.length; i += 1) {
      for (let j = i + 1; j < rects.length; j += 1) {
        const gap = rectGap(rects[i], rects[j]);
        assert.ok(gap >= 1.5, `obstacles ${i}/${j} leave a ${gap}m corridor`);
      }
      const wallGap = Math.min(
        rects[i].minX - bounds.minX,
        bounds.maxX - rects[i].maxX,
        rects[i].minZ - bounds.minZ,
        bounds.maxZ - rects[i].maxZ,
      );
      assert.ok(wallGap >= 1.5, `obstacle ${i} leaves a ${wallGap}m wall corridor`);
    }
  });
});

describe('loadLevel', () => {
  it('loads the default graybox level', () => {
    assert.deepEqual(loadLevel(), GRAYBOX_LEVEL);
    assert.deepEqual(loadLevel(GRAYBOX_LEVEL), GRAYBOX_LEVEL);
  });

  it('returns an independent level each call', () => {
    const first = loadLevel();
    const second = loadLevel();
    assert.notEqual(first, second);
    assert.notEqual(first.spawns, second.spawns);
    assert.notEqual(first.obstacles, GRAYBOX_LEVEL.obstacles);
    first.spawns[0].x = 999;
    first.obstacles[0].width = 999;
    first.bounds.minX = 999;
    assert.deepEqual(second, GRAYBOX_LEVEL);
    assert.deepEqual(loadLevel(), GRAYBOX_LEVEL);
  });

  it('does not keep references to the input data', () => {
    const input = freshLevel();
    const level = loadLevel(input);
    input.spawns[0].x = 999;
    input.obstacles.pop();
    assert.deepEqual(level, GRAYBOX_LEVEL);
  });

  it('accepts a level with no obstacles', () => {
    const input = freshLevel();
    input.obstacles = [];
    const level = loadLevel(input);
    assert.deepEqual(level.obstacles, []);
    assert.equal(level.spawns.length, GRAYBOX_LEVEL.spawns.length);
  });

  it('rejects malformed levels, bounds, and names', () => {
    for (const bad of [null, [], 'graybox', 42]) {
      assert.throws(() => loadLevel(bad), /level must be an object/);
    }
    const emptyId = freshLevel();
    emptyId.id = '';
    assert.throws(() => loadLevel(emptyId), /id must be a non-empty string/);
    const emptyName = freshLevel();
    emptyName.name = '';
    assert.throws(() => loadLevel(emptyName), /name must be a non-empty string/);
    const noBounds = freshLevel();
    delete noBounds.bounds;
    assert.throws(() => loadLevel(noBounds), /bounds must be an object/);
    const badBounds = freshLevel();
    badBounds.bounds.maxX = Number.NaN;
    assert.throws(() => loadLevel(badBounds), /bounds\.maxX must be a finite number/);
    const flipped = freshLevel();
    flipped.bounds.minX = 10;
    flipped.bounds.maxX = -10;
    assert.throws(() => loadLevel(flipped), /bounds need minX < maxX/);
    const flat = freshLevel();
    flat.bounds.minZ = 3;
    flat.bounds.maxZ = 3;
    assert.throws(() => loadLevel(flat), /bounds need minZ < maxZ/);
  });

  it('rejects malformed spawns', () => {
    const notArray = freshLevel();
    notArray.spawns = {};
    assert.throws(() => loadLevel(notArray), /spawns must be an array/);
    const single = freshLevel();
    single.spawns = [single.spawns[0]];
    assert.throws(() => loadLevel(single), /spawns need at least 2 entries/);
    const badShape = freshLevel();
    badShape.spawns[0] = { x: 0, z: 0 };
    assert.throws(() => loadLevel(badShape), /spawns\[0\]\.yaw must be a finite number/);
    const badYaw = freshLevel();
    badYaw.spawns[1].yaw = Math.PI + 0.1;
    assert.throws(() => loadLevel(badYaw), /spawns\[1\]\.yaw must be within -PI\.\.PI/);
    const outside = freshLevel();
    outside.spawns[0].x = outside.bounds.minX - 1;
    assert.throws(() => loadLevel(outside), /spawns\[0\] must sit inside the bounds/);
    const onEdge = freshLevel();
    onEdge.spawns[0].x = onEdge.bounds.minX;
    assert.throws(() => loadLevel(onEdge), /spawns\[0\] must sit inside the bounds/);
    const stacked = freshLevel();
    stacked.spawns[1] = { ...stacked.spawns[0] };
    assert.throws(() => loadLevel(stacked), /must be 2m apart/);
  });

  it('rejects spawns inside collision boxes', () => {
    const input = freshLevel();
    input.spawns[0] = { x: 0, z: 0, yaw: 0 };
    assert.throws(() => loadLevel(input), /must clear obstacle 'center-block'/);
  });

  it('rejects malformed obstacles', () => {
    const notArray = freshLevel();
    notArray.obstacles = {};
    assert.throws(() => loadLevel(notArray), /obstacles must be an array/);
    const badShape = freshLevel();
    badShape.obstacles[0] = { id: 'broken' };
    assert.throws(() => loadLevel(badShape), /obstacles\[0\]\.x must be a finite number/);
    const emptyId = freshLevel();
    emptyId.obstacles[0].id = '';
    assert.throws(() => loadLevel(emptyId), /obstacles\[0\]\.id must be a non-empty string/);
    const duplicateId = freshLevel();
    duplicateId.obstacles[1].id = duplicateId.obstacles[0].id;
    assert.throws(() => loadLevel(duplicateId), /is duplicated/);
    const flat = freshLevel();
    flat.obstacles[0].width = 0;
    assert.throws(() => loadLevel(flat), /needs positive width, depth, and height/);
    const outside = freshLevel();
    outside.obstacles[0].x = outside.bounds.maxX;
    assert.throws(() => loadLevel(outside), /must fit inside the bounds/);
    const overlapping = freshLevel();
    overlapping.obstacles[1] = { ...overlapping.obstacles[0], id: 'overlap-copy' };
    assert.throws(() => loadLevel(overlapping), /overlap/);
  });
});
