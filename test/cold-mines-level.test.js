import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { FIRST_CHASE_LAYOUT } from '../src/shared/chase-layout.js';
import { COLD_MINES_LAYOUT, COLD_MINES_LEVEL } from '../src/shared/cold-mines-level.js';
import { loadLevel } from '../src/shared/level.js';
import { DEFAULT_TUNING } from '../src/shared/tuning.js';
import { createNavigation } from '../src/host/navigation.js';

const HUNTER_RADIUS = DEFAULT_TUNING.playerRadius;
const BRUTE_RADIUS = FIRST_CHASE_LAYOUT.bruteRadius;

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

function insideRect(x, z, rect) {
  return x >= rect.minX && x <= rect.maxX && z >= rect.minZ && z <= rect.maxZ;
}

function freshLevel() {
  return loadLevel(JSON.parse(JSON.stringify(COLD_MINES_LEVEL)));
}

function walkRoute(nav, from, to, maxSteps = 24) {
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

describe('COLD_MINES_LEVEL shape', () => {
  it('loads through the shared level validator', () => {
    assert.deepEqual(loadLevel(COLD_MINES_LEVEL), COLD_MINES_LEVEL);
    assert.deepEqual(freshLevel(), COLD_MINES_LEVEL);
  });

  it('returns an independent level each call', () => {
    const level = freshLevel();
    level.spawns[0].x = 999;
    level.obstacles[0].width = 999;
    level.bounds.minX = 999;
    assert.deepEqual(freshLevel(), COLD_MINES_LEVEL);
  });

  it('uses distinct well-separated hunter spawns facing the mine', () => {
    const { spawns } = COLD_MINES_LEVEL;
    assert.ok(spawns.length >= 2);
    for (const spawn of spawns) {
      assert.ok(Number.isFinite(spawn.x));
      assert.ok(Number.isFinite(spawn.z));
      assert.ok(Number.isFinite(spawn.yaw));
      assert.ok(Math.abs(spawn.yaw) <= Math.PI);
    }
    let smallest = Infinity;
    for (let i = 0; i < spawns.length; i += 1) {
      for (let j = i + 1; j < spawns.length; j += 1) {
        smallest = Math.min(
          smallest,
          Math.hypot(spawns[i].x - spawns[j].x, spawns[i].z - spawns[j].z),
        );
      }
    }
    assert.ok(smallest >= 2, `spawns only ${smallest}m apart`);
  });

  it('keeps spawns inside the bounds and clear of rock boxes', () => {
    const { bounds, obstacles, spawns } = COLD_MINES_LEVEL;
    for (const spawn of spawns) {
      assert.ok(spawn.x >= bounds.minX + 0.5 && spawn.x <= bounds.maxX - 0.5);
      assert.ok(spawn.z >= bounds.minZ + 0.5 && spawn.z <= bounds.maxZ - 0.5);
      for (const obstacle of obstacles) {
        const clearance = pointRectDistance(spawn.x, spawn.z, rectOf(obstacle));
        assert.ok(clearance >= 0.5, `spawn too close to ${obstacle.id}: ${clearance}m`);
      }
    }
  });

  it('stays within the graybox opaque-box render budget', () => {
    const { bounds, obstacles } = COLD_MINES_LEVEL;
    assert.ok(obstacles.length >= 1 && obstacles.length <= 20,
      `expected 1..20 boxes, got ${obstacles.length}`);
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
    const rects = obstacles.map(rectOf);
    for (let i = 0; i < rects.length; i += 1) {
      for (let j = i + 1; j < rects.length; j += 1) {
        assert.ok(rectGap(rects[i], rects[j]) > 0,
          `obstacles '${obstacles[i].id}' and '${obstacles[j].id}' overlap`);
      }
    }
  });
});

describe('COLD_MINES_LAYOUT shape', () => {
  it('spreads the first-chase layout with mine overrides', () => {
    for (const key of Object.keys(FIRST_CHASE_LAYOUT)) {
      if (['treasure', 'exit', 'release'].includes(key)) continue;
      assert.deepEqual(COLD_MINES_LAYOUT[key], FIRST_CHASE_LAYOUT[key]);
    }
    for (const key of ['x', 'z']) {
      assert.ok(Number.isFinite(COLD_MINES_LAYOUT.treasure[key]));
      assert.ok(Number.isFinite(COLD_MINES_LAYOUT.release[key]));
      assert.ok(Number.isFinite(COLD_MINES_LAYOUT.exit[key]));
      assert.ok(Number.isFinite(COLD_MINES_LAYOUT.cold.site[key]));
    }
    assert.ok(Number.isFinite(COLD_MINES_LAYOUT.exit.radius));
    assert.ok(COLD_MINES_LAYOUT.exit.radius > 0);
    assert.ok(Array.isArray(COLD_MINES_LAYOUT.cold.outdoors));
    assert.ok(COLD_MINES_LAYOUT.cold.outdoors.length >= 1);
    assert.ok(Array.isArray(COLD_MINES_LAYOUT.trapZones));
    assert.ok(COLD_MINES_LAYOUT.trapZones.length >= 1);
    for (const rect of [...COLD_MINES_LAYOUT.cold.outdoors, ...COLD_MINES_LAYOUT.trapZones]) {
      for (const key of ['minX', 'maxX', 'minZ', 'maxZ']) {
        assert.ok(Number.isFinite(rect[key]), `rect.${key} not finite`);
      }
      assert.ok(rect.minX < rect.maxX);
      assert.ok(rect.minZ < rect.maxZ);
    }
  });

  it('keeps authored rects inside the level bounds', () => {
    const { bounds } = COLD_MINES_LEVEL;
    for (const rect of [...COLD_MINES_LAYOUT.cold.outdoors, ...COLD_MINES_LAYOUT.trapZones]) {
      assert.ok(rect.minX >= bounds.minX && rect.maxX <= bounds.maxX);
      assert.ok(rect.minZ >= bounds.minZ && rect.maxZ <= bounds.maxZ);
    }
  });
});

describe('cold mines chambers', () => {
  it('puts extraction and hunter spawns outdoors, camp and treasure inside', () => {
    const outdoors = COLD_MINES_LAYOUT.cold.outdoors;
    const inOutdoors = (point) => outdoors.some((rect) => insideRect(point.x, point.z, rect));
    assert.ok(inOutdoors(COLD_MINES_LAYOUT.exit), 'exit should be outdoors');
    for (const spawn of COLD_MINES_LEVEL.spawns) {
      assert.ok(inOutdoors(spawn), `spawn ${JSON.stringify(spawn)} should be outdoors`);
    }
    assert.ok(!inOutdoors(COLD_MINES_LAYOUT.cold.site), 'camp site should be inside the mine');
    assert.ok(!inOutdoors(COLD_MINES_LAYOUT.treasure), 'treasure should be deeper inside');
    assert.ok(!inOutdoors(COLD_MINES_LAYOUT.release), 'brute release should be deeper inside');
  });

  it('orders treasure deeper than camp, camp deeper than extraction', () => {
    assert.ok(COLD_MINES_LAYOUT.treasure.z < COLD_MINES_LAYOUT.cold.site.z,
      'treasure should be north of camp');
    assert.ok(COLD_MINES_LAYOUT.cold.site.z < COLD_MINES_LAYOUT.exit.z,
      'camp should be north of extraction');
    const campToExit = Math.hypot(
      COLD_MINES_LAYOUT.cold.site.x - COLD_MINES_LAYOUT.exit.x,
      COLD_MINES_LAYOUT.cold.site.z - COLD_MINES_LAYOUT.exit.z,
    );
    const campToTreasure = Math.hypot(
      COLD_MINES_LAYOUT.cold.site.x - COLD_MINES_LAYOUT.treasure.x,
      COLD_MINES_LAYOUT.cold.site.z - COLD_MINES_LAYOUT.treasure.z,
    );
    assert.ok(campToExit >= 5, `camp too close to exit: ${campToExit}m`);
    assert.ok(campToTreasure >= 5, `camp too close to treasure: ${campToTreasure}m`);
  });

  it('gives camp, treasure, exit, and release standing room', () => {
    const level = freshLevel();
    const hunter = createNavigation(level, { radius: HUNTER_RADIUS });
    const points = {
      camp: COLD_MINES_LAYOUT.cold.site,
      treasure: COLD_MINES_LAYOUT.treasure,
      exit: COLD_MINES_LAYOUT.exit,
      release: COLD_MINES_LAYOUT.release,
    };
    for (const [label, point] of Object.entries(points)) {
      assert.ok(hunter.isWalkable(point), `${label} ${JSON.stringify(point)} unwalkable`);
      for (const obstacle of level.obstacles) {
        const clearance = pointRectDistance(point.x, point.z, rectOf(obstacle));
        assert.ok(clearance >= 0.5, `${label} too close to ${obstacle.id}: ${clearance}m`);
      }
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const near = { x: point.x + dx, z: point.z + dz };
        assert.ok(hunter.isWalkable(near), `${label} offset ${JSON.stringify(near)} unwalkable`);
      }
    }
  });

  it('keeps the brute release safe from hunter spawns', () => {
    const level = freshLevel();
    const brute = createNavigation(level, { radius: BRUTE_RADIUS });
    assert.ok(brute.isWalkable(COLD_MINES_LAYOUT.release), 'release must fit the brute radius');
    let smallest = Infinity;
    for (const spawn of level.spawns) {
      smallest = Math.min(
        smallest,
        Math.hypot(spawn.x - COLD_MINES_LAYOUT.release.x, spawn.z - COLD_MINES_LAYOUT.release.z),
      );
    }
    assert.ok(smallest >= 10, `release only ${smallest}m from a hunter spawn`);
    const releaseToTreasure = Math.hypot(
      COLD_MINES_LAYOUT.release.x - COLD_MINES_LAYOUT.treasure.x,
      COLD_MINES_LAYOUT.release.z - COLD_MINES_LAYOUT.treasure.z,
    );
    assert.ok(releaseToTreasure >= 3, `release too close to treasure: ${releaseToTreasure}m`);
  });
});

describe('cold mines tunnels', () => {
  it('leaves wide doorways between staggered partition walls', () => {
    const byId = new Map(COLD_MINES_LEVEL.obstacles.map((o) => [o.id, rectOf(o)]));
    const portalGap = byId.get('portal-east').minX - byId.get('portal-west').maxX;
    const campGap = byId.get('camp-north-east').minX - byId.get('camp-north-west').maxX;
    const deepGap = byId.get('deep-south-east').minX - byId.get('deep-south-west').maxX;
    for (const [label, gap] of [['portal', portalGap], ['camp', campGap], ['deep', deepGap]]) {
      assert.ok(gap >= 2, `${label} doorway only ${gap}m wide`);
    }
    const campCenter = (byId.get('camp-north-west').maxX + byId.get('camp-north-east').minX) / 2;
    const deepCenter = (byId.get('deep-south-west').maxX + byId.get('deep-south-east').minX) / 2;
    assert.ok(Math.abs(campCenter - deepCenter) >= 3,
      `tunnel turns not staggered: ${campCenter} vs ${deepCenter}`);
  });

  it('forces turns: direct sight blocked but a route exists', () => {
    const level = freshLevel();
    const hunter = createNavigation(level, { radius: HUNTER_RADIUS });
    const spawn = { x: level.spawns[0].x, z: level.spawns[0].z };
    assert.equal(hunter.canSee(spawn, COLD_MINES_LAYOUT.treasure), false);
    assert.equal(hunter.canSee(COLD_MINES_LAYOUT.cold.site, COLD_MINES_LAYOUT.treasure), false);
    const route = walkRoute(hunter, spawn, COLD_MINES_LAYOUT.treasure);
    assert.ok(route.length >= 4, `expected turns, got ${route.length} steps`);
  });

  it('keeps tunnel doorways and trap zones walkable', () => {
    const level = freshLevel();
    const hunter = createNavigation(level, { radius: HUNTER_RADIUS });
    const brute = createNavigation(level, { radius: BRUTE_RADIUS });
    for (const zone of COLD_MINES_LAYOUT.trapZones) {
      const center = { x: (zone.minX + zone.maxX) / 2, z: (zone.minZ + zone.maxZ) / 2 };
      assert.ok(hunter.isWalkable(center), `trap zone center ${JSON.stringify(center)} unwalkable`);
      assert.ok(brute.isWalkable(center), `trap zone center ${JSON.stringify(center)} too tight`);
    }
    assert.ok(hunter.isWalkable({ x: 0, z: 6 }), 'portal doorway blocked');
    assert.ok(hunter.isWalkable({ x: 4.5, z: -1 }), 'camp doorway blocked');
    assert.ok(hunter.isWalkable({ x: -4.5, z: -6 }), 'deep doorway blocked');
  });
});

describe('cold mines routes', () => {
  const pairs = [
    ['outdoors spawn to camp', { x: -4, z: 9 }, 'camp'],
    ['entrance spawn to camp', { x: 0, z: 7.5 }, 'camp'],
    ['camp to treasure', 'camp', 'treasure'],
    ['treasure to extraction', 'treasure', 'exit'],
    ['release to camp', 'release', 'camp'],
    ['release to treasure', 'release', 'treasure'],
  ];

  function resolve(token) {
    if (typeof token !== 'string') return token;
    if (token === 'camp') return { ...COLD_MINES_LAYOUT.cold.site };
    const point = COLD_MINES_LAYOUT[token];
    return { x: point.x, z: point.z };
  }

  for (const radius of [HUNTER_RADIUS, BRUTE_RADIUS]) {
    it(`routes representative hunter/brute paths at radius ${radius}`, () => {
      const level = freshLevel();
      const nav = createNavigation(level, { radius });
      for (const spawn of level.spawns) {
        assert.ok(nav.isWalkable(spawn), `spawn ${JSON.stringify(spawn)} unwalkable`);
      }
      for (const [label, fromToken, toToken] of pairs) {
        const from = resolve(fromToken);
        const to = resolve(toToken);
        assert.ok(nav.isWalkable(from), `${label} start unwalkable`);
        assert.ok(nav.isWalkable(to), `${label} goal unwalkable`);
        const route = walkRoute(nav, from, to);
        assert.deepEqual(route.at(-1), to, `${label} did not reach its goal`);
      }
    });
  }

  it('routes to every treasure deterministically through the tunnels', () => {
    const level = freshLevel();
    for (const chest of COLD_MINES_LAYOUT.treasures) {
      const to = { x: chest.x, z: chest.z };
      const first = createNavigation(level, { radius: HUNTER_RADIUS })
        .nextWaypoint({ x: -4, z: 9 }, to);
      const second = createNavigation(level, { radius: HUNTER_RADIUS })
        .nextWaypoint({ x: -4, z: 9 }, to);
      assert.deepEqual(first, second, `${chest.id} route is not deterministic`);
    }
  });

  it('routes deterministically through the tunnels', () => {
    const level = freshLevel();
    const from = { x: -4, z: 9 };
    const to = { ...COLD_MINES_LAYOUT.treasure };
    const first = createNavigation(level, { radius: HUNTER_RADIUS }).nextWaypoint(from, to);
    const second = createNavigation(level, { radius: HUNTER_RADIUS }).nextWaypoint(from, to);
    assert.deepEqual(first, second);
    const bruteFirst = createNavigation(level, { radius: BRUTE_RADIUS })
      .nextWaypoint({ ...COLD_MINES_LAYOUT.release }, { ...COLD_MINES_LAYOUT.cold.site });
    const bruteSecond = createNavigation(level, { radius: BRUTE_RADIUS })
      .nextWaypoint({ ...COLD_MINES_LAYOUT.release }, { ...COLD_MINES_LAYOUT.cold.site });
    assert.deepEqual(bruteFirst, bruteSecond);
  });
});

describe('cold mines treasures', () => {
  it('keeps the legacy treasure and lists three distinct reachable chests', () => {
    const { bounds } = COLD_MINES_LEVEL;
    const { treasure, treasures } = COLD_MINES_LAYOUT;
    assert.ok(Number.isFinite(treasure.x) && Number.isFinite(treasure.z));
    assert.ok(Array.isArray(treasures));
    assert.equal(treasures.length, 3);
    const ids = new Set();
    for (const chest of treasures) {
      assert.equal(typeof chest.id, 'string');
      assert.ok(chest.id.length > 0);
      assert.ok(!ids.has(chest.id), `duplicate treasure id ${chest.id}`);
      ids.add(chest.id);
      assert.ok(Number.isFinite(chest.x), `${chest.id}.x not finite`);
      assert.ok(Number.isFinite(chest.z), `${chest.id}.z not finite`);
      assert.ok(chest.x >= bounds.minX + 0.5 && chest.x <= bounds.maxX - 0.5);
      assert.ok(chest.z >= bounds.minZ + 0.5 && chest.z <= bounds.maxZ - 0.5);
    }
    let smallest = Infinity;
    for (let i = 0; i < treasures.length; i += 1) {
      for (let j = i + 1; j < treasures.length; j += 1) {
        smallest = Math.min(
          smallest,
          Math.hypot(treasures[i].x - treasures[j].x, treasures[i].z - treasures[j].z),
        );
      }
    }
    assert.ok(smallest >= 5, `treasure chests only ${smallest}m apart`);
    assert.deepEqual(
      { x: treasures[0].x, z: treasures[0].z },
      { x: treasure.x, z: treasure.z },
      'first chest should keep the legacy treasure anchor',
    );
  });

  it('puts every chest inside the mine, deeper than camp, with standing room', () => {
    const level = freshLevel();
    const hunter = createNavigation(level, { radius: HUNTER_RADIUS });
    const brute = createNavigation(level, { radius: BRUTE_RADIUS });
    const outdoors = COLD_MINES_LAYOUT.cold.outdoors;
    const inOutdoors = (point) => outdoors.some((rect) => insideRect(point.x, point.z, rect));
    for (const chest of COLD_MINES_LAYOUT.treasures) {
      const point = { x: chest.x, z: chest.z };
      assert.ok(!inOutdoors(point), `${chest.id} should be deeper inside`);
      assert.ok(point.z < COLD_MINES_LAYOUT.cold.site.z, `${chest.id} should be north of camp`);
      assert.ok(hunter.isWalkable(point), `${chest.id} ${JSON.stringify(point)} unwalkable`);
      assert.ok(brute.isWalkable(point), `${chest.id} ${JSON.stringify(point)} too tight`);
      for (const obstacle of level.obstacles) {
        const clearance = pointRectDistance(point.x, point.z, rectOf(obstacle));
        assert.ok(clearance >= 0.5, `${chest.id} too close to ${obstacle.id}: ${clearance}m`);
      }
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const near = { x: point.x + dx, z: point.z + dz };
        assert.ok(hunter.isWalkable(near), `${chest.id} offset ${JSON.stringify(near)} unwalkable`);
        assert.ok(brute.isWalkable(near), `${chest.id} offset ${JSON.stringify(near)} too tight`);
      }
      const releaseGap = Math.hypot(
        point.x - COLD_MINES_LAYOUT.release.x, point.z - COLD_MINES_LAYOUT.release.z,
      );
      assert.ok(releaseGap >= 3, `${chest.id} too close to release: ${releaseGap}m`);
    }
  });
});

describe('cold mines depths tunnels', () => {
  it('leaves wide staggered doorways into the depths and sanctum', () => {
    const byId = new Map(COLD_MINES_LEVEL.obstacles.map((o) => [o.id, rectOf(o)]));
    const depthsGap = byId.get('depths-south-east').minX - byId.get('depths-south-west').maxX;
    const sanctumGap = byId.get('sanctum-south-east').minX - byId.get('sanctum-south-west').maxX;
    for (const [label, gap] of [['depths', depthsGap], ['sanctum', sanctumGap]]) {
      assert.ok(gap >= 2, `${label} doorway only ${gap}m wide`);
    }
    const deepCenter = (byId.get('deep-south-west').maxX + byId.get('deep-south-east').minX) / 2;
    const depthsCenter = (byId.get('depths-south-west').maxX + byId.get('depths-south-east').minX) / 2;
    const sanctumCenter = (byId.get('sanctum-south-west').maxX
      + byId.get('sanctum-south-east').minX) / 2;
    assert.ok(Math.abs(depthsCenter - deepCenter) >= 3,
      `depths turn not staggered: ${depthsCenter} vs ${deepCenter}`);
    assert.ok(Math.abs(sanctumCenter - depthsCenter) >= 3,
      `sanctum turn not staggered: ${sanctumCenter} vs ${depthsCenter}`);
  });

  it('keeps depths doorways and spine corridors walkable', () => {
    const level = freshLevel();
    const hunter = createNavigation(level, { radius: HUNTER_RADIUS });
    const brute = createNavigation(level, { radius: BRUTE_RADIUS });
    const points = {
      'depths doorway': { x: 4.5, z: -14 },
      'south spine corridor': { x: 0, z: -16 },
      'east gallery': { x: 9, z: -20.5 },
      'west delve': { x: -10, z: -17 },
      'north spine corridor': { x: 0, z: -23.25 },
      'sanctum doorway': { x: -4.5, z: -25 },
      'sanctum floor': { x: 2, z: -27 },
    };
    for (const [label, point] of Object.entries(points)) {
      assert.ok(hunter.isWalkable(point), `${label} ${JSON.stringify(point)} unwalkable`);
      assert.ok(brute.isWalkable(point), `${label} ${JSON.stringify(point)} too tight`);
    }
  });

  it('forces turns into the depths: direct sight blocked but routes exist', () => {
    const level = freshLevel();
    const hunter = createNavigation(level, { radius: HUNTER_RADIUS });
    const camp = { ...COLD_MINES_LAYOUT.cold.site };
    for (const chest of COLD_MINES_LAYOUT.treasures.slice(1)) {
      const to = { x: chest.x, z: chest.z };
      assert.equal(hunter.canSee(camp, to), false, `camp sees ${chest.id} directly`);
      const route = walkRoute(hunter, camp, to, 48);
      assert.ok(route.length >= 4, `expected turns to ${chest.id}, got ${route.length} steps`);
    }
  });
});

describe('cold mines treasure routes', () => {
  for (const radius of [HUNTER_RADIUS, BRUTE_RADIUS]) {
    it(`routes every chest from camp, spawn, and release at radius ${radius}`, () => {
      const level = freshLevel();
      const nav = createNavigation(level, { radius });
      const camp = { ...COLD_MINES_LAYOUT.cold.site };
      const exit = { x: COLD_MINES_LAYOUT.exit.x, z: COLD_MINES_LAYOUT.exit.z };
      const release = { ...COLD_MINES_LAYOUT.release };
      const spawn = { x: level.spawns[0].x, z: level.spawns[0].z };
      for (const chest of COLD_MINES_LAYOUT.treasures) {
        const to = { x: chest.x, z: chest.z };
        for (const [label, from] of [['spawn', spawn], ['camp', camp], ['release', release]]) {
          const route = walkRoute(nav, from, to, 48);
          assert.deepEqual(route.at(-1), to, `${label} did not reach ${chest.id}`);
        }
        const home = walkRoute(nav, to, exit, 48);
        assert.deepEqual(home.at(-1), exit, `${chest.id} did not reach extraction`);
      }
    });
  }
});
