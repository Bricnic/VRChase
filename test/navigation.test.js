import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { createNavigation } from '../src/host/navigation.js';
import { GRAYBOX_LEVEL, loadLevel } from '../src/shared/level.js';

const BOUNDS = { minX: -10, maxX: 10, minZ: -10, maxZ: 10 };

function makeLevel(obstacles, bounds = BOUNDS) {
  return {
    bounds: { ...bounds },
    obstacles: obstacles.map((obstacle, index) => ({
      id: obstacle.id ?? `box-${index}`,
      x: obstacle.x,
      z: obstacle.z,
      width: obstacle.width,
      depth: obstacle.depth,
      height: obstacle.height ?? 1,
    })),
  };
}

function walkRoute(nav, from, to, maxSteps = 10) {
  const route = [{ ...from }];
  let current = { ...from };
  for (let step = 0; step < maxSteps; step += 1) {
    const next = nav.nextWaypoint(current, to);
    assert.ok(next, `route stalled after ${step} steps from ${JSON.stringify(current)}`);
    assert.ok(nav.isWalkable(next), `waypoint ${JSON.stringify(next)} is not walkable`);
    assert.ok(
      nav.canSee(current, next),
      `step ${step} from ${JSON.stringify(current)} to ${JSON.stringify(next)} is occluded`,
    );
    route.push(next);
    current = next;
    if (Math.hypot(current.x - to.x, current.z - to.z) < 1e-9) return route;
  }
  assert.fail(`route did not reach ${JSON.stringify(to)} within ${maxSteps} steps`);
  return route;
}

describe('navigation input validation', () => {
  it('rejects malformed levels and radii', () => {
    assert.throws(() => createNavigation(null), /level must be an object/);
    assert.throws(() => createNavigation({}), /bounds must be an object/);
    assert.throws(
      () => createNavigation({ bounds: BOUNDS, obstacles: {} }),
      /obstacles must be an array/,
    );
    assert.throws(
      () => createNavigation(makeLevel([{ x: 0, z: 0, width: 0, depth: 1 }])),
      /positive width and depth/,
    );
    assert.throws(() => createNavigation(makeLevel([]), { radius: Number.NaN }), /radius/);
    assert.throws(() => createNavigation(makeLevel([]), { radius: -1 }), /radius/);
  });

  it('treats malformed points as unwalkable and unroutable', () => {
    const nav = createNavigation(makeLevel([]));
    assert.equal(nav.isWalkable(null), false);
    assert.equal(nav.isWalkable({ x: Number.NaN, z: 0 }), false);
    assert.equal(nav.canSee(null, { x: 0, z: 0 }), false);
    assert.equal(nav.canSee({ x: 0, z: 0 }, {}), false);
    assert.equal(nav.nextWaypoint(null, { x: 0, z: 0 }), null);
    assert.equal(nav.nextWaypoint({ x: 0, z: 0 }, { x: 1, z: Infinity }), null);
  });
});

describe('navigation clearance', () => {
  it('keeps radius clearance from bounds and obstacles', () => {
    const nav = createNavigation(makeLevel([{ x: 0, z: 0, width: 2, depth: 2 }]), {
      radius: 0.4,
    });
    assert.equal(nav.isWalkable({ x: 9.6, z: 0 }), true);
    assert.equal(nav.isWalkable({ x: 9.7, z: 0 }), false);
    assert.equal(nav.isWalkable({ x: -9.7, z: 0 }), false);
    assert.equal(nav.isWalkable({ x: 0, z: 9.7 }), false);
    // Original box spans x/z -1..1; padded by 0.4 it spans -1.4..1.4.
    assert.equal(nav.isWalkable({ x: 0, z: 0 }), false);
    assert.equal(nav.isWalkable({ x: 1.2, z: 0 }), false);
    assert.equal(nav.isWalkable({ x: 1.4, z: 0 }), true);
    assert.equal(nav.isWalkable({ x: 1.5, z: 0 }), true);
  });

  it('reports nothing walkable when the radius fills the arena', () => {
    const nav = createNavigation(makeLevel([]), { radius: 20 });
    assert.equal(nav.isWalkable({ x: 0, z: 0 }), false);
    assert.equal(nav.canSee({ x: 0, z: 0 }, { x: 0, z: 0 }), false);
    assert.equal(nav.nextWaypoint({ x: 0, z: 0 }, { x: 1, z: 1 }), null);
  });
});

describe('navigation direct routes', () => {
  it('returns a copy of the target when the route is clear', () => {
    const nav = createNavigation(makeLevel([]));
    const from = { x: -5, z: 0 };
    const to = { x: 5, z: 0 };
    assert.equal(nav.canSee(from, to), true);
    const next = nav.nextWaypoint(from, to);
    assert.deepEqual(next, to);
    assert.notEqual(next, to);
  });

  it('returns the target for a zero-length walkable route', () => {
    const nav = createNavigation(makeLevel([]));
    const point = { x: 1, z: 2 };
    assert.equal(nav.canSee(point, point), true);
    assert.deepEqual(nav.nextWaypoint(point, { ...point }), point);
  });

  it('sees past an obstacle that does not intersect the segment', () => {
    const nav = createNavigation(makeLevel([{ x: 0, z: 4, width: 2, depth: 2 }]));
    const from = { x: -5, z: 0 };
    const to = { x: 5, z: 0 };
    assert.equal(nav.canSee(from, to), true);
    assert.deepEqual(nav.nextWaypoint(from, to), to);
  });
});

describe('navigation wall behavior', () => {
  const wall = makeLevel([{ x: 0, z: 0, width: 10, depth: 1 }]);

  it('detours around a wall through a reachable corner waypoint', () => {
    const nav = createNavigation(wall);
    const from = { x: 0, z: -5 };
    const to = { x: 0, z: 5 };
    assert.equal(nav.canSee(from, to), false);
    const next = nav.nextWaypoint(from, to);
    assert.ok(next);
    assert.notDeepEqual(next, to);
    assert.ok(nav.isWalkable(next));
    assert.ok(nav.canSee(from, next));
    // Padded wall spans x -5.4..5.4, z -0.9..0.9. The first step must be one
    // of its near corners.
    const nearCorners = [
      { x: -5.4, z: -0.9 },
      { x: 5.4, z: -0.9 },
    ];
    const matches = nearCorners.some(
      (corner) => Math.abs(next.x - corner.x) < 1e-9 && Math.abs(next.z - corner.z) < 1e-9,
    );
    assert.ok(matches, `expected a near wall corner, got ${JSON.stringify(next)}`);
    const route = walkRoute(nav, from, to);
    assert.ok(route.length >= 3 && route.length <= 5);
  });

  it('breaks symmetric wall ties deterministically', () => {
    const from = { x: 0, z: -5 };
    const to = { x: 0, z: 5 };
    const first = createNavigation(wall).nextWaypoint(from, to);
    const second = createNavigation(wall).nextWaypoint(from, to);
    assert.deepEqual(first, second);
    // Sorted corner order picks the negative-x side for this symmetric wall.
    assert.ok(first.x < 0, `expected deterministic left detour, got ${JSON.stringify(first)}`);
  });
});

describe('navigation corner behavior', () => {
  it('rounds a pillar corner without cutting through clearance', () => {
    const nav = createNavigation(makeLevel([{ x: 0, z: 0, width: 2, depth: 2 }]));
    const from = { x: -4, z: -4 };
    const to = { x: 4, z: 4 };
    assert.equal(nav.canSee(from, to), false);
    const next = nav.nextWaypoint(from, to);
    assert.ok(next);
    assert.ok(nav.isWalkable(next));
    assert.ok(nav.canSee(from, next));
    const route = walkRoute(nav, from, to);
    assert.deepEqual(route.at(-1), to);
    for (const point of route) {
      const inside =
        point.x > -1.4 + 1e-9 &&
        point.x < 1.4 - 1e-9 &&
        point.z > -1.4 + 1e-9 &&
        point.z < 1.4 - 1e-9;
      assert.equal(inside, false);
    }
  });

  it('allows grazing a corner at clearance while blocking a cut through', () => {
    const nav = createNavigation(makeLevel([{ x: 0, z: 0, width: 2, depth: 2 }]), {
      radius: 0.4,
    });
    // Both segments start/end outside the padded box (-1.4..1.4). The first
    // runs along the padded edge; the second dips through the interior.
    assert.equal(nav.canSee({ x: -3, z: -1.4 }, { x: 3, z: -1.4 }), true);
    assert.equal(nav.canSee({ x: -3, z: -1.39 }, { x: 3, z: -1.39 }), false);
  });
});

describe('navigation doorway behavior', () => {
  it('goes straight through a doorway wider than twice the radius', () => {
    const level = makeLevel([
      { x: -5, z: 0, width: 8, depth: 1 },
      { x: 5, z: 0, width: 8, depth: 1 },
    ]);
    const nav = createNavigation(level);
    const from = { x: 0, z: -5 };
    const to = { x: 0, z: 5 };
    assert.equal(nav.canSee(from, to), true);
    assert.deepEqual(nav.nextWaypoint(from, to), to);
  });

  it('routes around a doorway narrower than twice the radius', () => {
    const level = makeLevel([
      { x: -3.3, z: 0, width: 6, depth: 1 },
      { x: 3.3, z: 0, width: 6, depth: 1 },
    ]);
    const nav = createNavigation(level);
    const from = { x: 0, z: -5 };
    const to = { x: 0, z: 5 };
    assert.equal(nav.canSee(from, to), false);
    const next = nav.nextWaypoint(from, to);
    assert.ok(next);
    assert.notDeepEqual(next, to);
    assert.ok(nav.canSee(from, next));
    const route = walkRoute(nav, from, to, 12);
    assert.deepEqual(route.at(-1), to);
  });
});

describe('navigation unreachable routes', () => {
  it('returns null when either endpoint is unwalkable', () => {
    const nav = createNavigation(makeLevel([{ x: 0, z: 0, width: 2, depth: 2 }]));
    assert.equal(nav.nextWaypoint({ x: 0, z: 0 }, { x: 5, z: 5 }), null);
    assert.equal(nav.nextWaypoint({ x: -5, z: -5 }, { x: 0, z: 0 }), null);
    assert.equal(nav.nextWaypoint({ x: 50, z: 0 }, { x: 5, z: 5 }), null);
  });

  it('returns null when a full-width wall seals the arena', () => {
    const nav = createNavigation(makeLevel([{ x: 0, z: 0, width: 20, depth: 1 }]));
    const from = { x: 0, z: -5 };
    const to = { x: 0, z: 5 };
    assert.ok(nav.isWalkable(from));
    assert.ok(nav.isWalkable(to));
    assert.equal(nav.canSee(from, to), false);
    assert.equal(nav.nextWaypoint(from, to), null);
  });

  it('returns null for a sealed pocket with a walkable interior', () => {
    const level = makeLevel(
      [
        { x: -1.5, z: 0, width: 1, depth: 3 },
        { x: 1.5, z: 0, width: 1, depth: 3 },
        { x: 0, z: -2, width: 4, depth: 1 },
        { x: 0, z: 2, width: 4, depth: 1 },
      ],
      { minX: -6, maxX: 6, minZ: -6, maxZ: 6 },
    );
    const nav = createNavigation(level, { radius: 0.4 });
    const inside = { x: 0, z: 0 };
    const outside = { x: 0, z: -5 };
    assert.ok(nav.isWalkable(inside));
    assert.ok(nav.isWalkable(outside));
    assert.equal(nav.canSee(inside, outside), false);
    assert.equal(nav.nextWaypoint(inside, outside), null);
    assert.equal(nav.nextWaypoint(outside, inside), null);
  });
});

describe('navigation graybox level', () => {
  it('routes between graybox spawns without engine help', () => {
    const level = loadLevel(GRAYBOX_LEVEL);
    const nav = createNavigation(level);
    for (const spawn of level.spawns) {
      assert.ok(nav.isWalkable(spawn), `spawn ${JSON.stringify(spawn)} unwalkable`);
    }
    const from = { x: level.spawns[0].x, z: level.spawns[0].z };
    const to = { x: level.spawns[1].x, z: level.spawns[1].z };
    const route = walkRoute(nav, from, to, 12);
    assert.deepEqual(route.at(-1), to);
  });
});
