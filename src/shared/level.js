// M0 graybox arena.
// Metres in Three.js Y-up space, floor at Y=0. Yaw zero faces negative Z
// and positive yaw turns left. Collision uses the XZ plane only.

const MIN_SPAWNS = 2;
const MIN_SPAWN_SEPARATION = 2; // metres between any two spawns
const SPAWN_BOUNDS_MARGIN = 0.5; // spawn inset from the arena edge
const SPAWN_OBSTACLE_CLEARANCE = 0.5; // spawn distance from obstacle boxes

function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function fail(message) {
  throw new Error(`level: ${message}`);
}

function asFiniteNumber(value, label) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    fail(`${label} must be a finite number`);
  }
}

function asNonEmptyString(value, label) {
  if (typeof value !== 'string' || value.length === 0) {
    fail(`${label} must be a non-empty string`);
  }
}

function boundsOf(obstacle) {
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

function rectsOverlap(a, b) {
  return a.minX < b.maxX && b.minX < a.maxX && a.minZ < b.maxZ && b.minZ < a.maxZ;
}

function checkBounds(bounds) {
  if (!isRecord(bounds)) fail('bounds must be an object');
  asFiniteNumber(bounds.minX, 'bounds.minX');
  asFiniteNumber(bounds.maxX, 'bounds.maxX');
  asFiniteNumber(bounds.minZ, 'bounds.minZ');
  asFiniteNumber(bounds.maxZ, 'bounds.maxZ');
  if (!(bounds.minX < bounds.maxX)) fail('bounds need minX < maxX');
  if (!(bounds.minZ < bounds.maxZ)) fail('bounds need minZ < maxZ');
}

function checkObstacles(obstacles, bounds) {
  if (!Array.isArray(obstacles)) fail('obstacles must be an array');
  const seen = new Set();
  obstacles.forEach((obstacle, index) => {
    const label = `obstacles[${index}]`;
    if (!isRecord(obstacle)) fail(`${label} must be an object`);
    asNonEmptyString(obstacle.id, `${label}.id`);
    if (seen.has(obstacle.id)) fail(`${label}.id '${obstacle.id}' is duplicated`);
    seen.add(obstacle.id);
    asFiniteNumber(obstacle.x, `${label}.x`);
    asFiniteNumber(obstacle.z, `${label}.z`);
    asFiniteNumber(obstacle.width, `${label}.width`);
    asFiniteNumber(obstacle.depth, `${label}.depth`);
    asFiniteNumber(obstacle.height, `${label}.height`);
    if (obstacle.width <= 0 || obstacle.depth <= 0 || obstacle.height <= 0) {
      fail(`${label} needs positive width, depth, and height`);
    }
    const rect = boundsOf(obstacle);
    if (
      rect.minX < bounds.minX || rect.maxX > bounds.maxX ||
      rect.minZ < bounds.minZ || rect.maxZ > bounds.maxZ
    ) {
      fail(`${label} '${obstacle.id}' must fit inside the bounds`);
    }
  });
  for (let i = 0; i < obstacles.length; i += 1) {
    for (let j = i + 1; j < obstacles.length; j += 1) {
      if (rectsOverlap(boundsOf(obstacles[i]), boundsOf(obstacles[j]))) {
        fail(`obstacles '${obstacles[i].id}' and '${obstacles[j].id}' overlap`);
      }
    }
  }
}

function checkSpawns(spawns, bounds, obstacles) {
  if (!Array.isArray(spawns)) fail('spawns must be an array');
  if (spawns.length < MIN_SPAWNS) fail(`spawns need at least ${MIN_SPAWNS} entries`);
  spawns.forEach((spawn, index) => {
    const label = `spawns[${index}]`;
    if (!isRecord(spawn)) fail(`${label} must be an object`);
    asFiniteNumber(spawn.x, `${label}.x`);
    asFiniteNumber(spawn.z, `${label}.z`);
    asFiniteNumber(spawn.yaw, `${label}.yaw`);
    if (Math.abs(spawn.yaw) > Math.PI) fail(`${label}.yaw must be within -PI..PI`);
    if (
      spawn.x < bounds.minX + SPAWN_BOUNDS_MARGIN ||
      spawn.x > bounds.maxX - SPAWN_BOUNDS_MARGIN ||
      spawn.z < bounds.minZ + SPAWN_BOUNDS_MARGIN ||
      spawn.z > bounds.maxZ - SPAWN_BOUNDS_MARGIN
    ) {
      fail(`${label} must sit inside the bounds`);
    }
  });
  for (let i = 0; i < spawns.length; i += 1) {
    for (let j = i + 1; j < spawns.length; j += 1) {
      const gap = Math.hypot(spawns[i].x - spawns[j].x, spawns[i].z - spawns[j].z);
      if (gap < MIN_SPAWN_SEPARATION) {
        fail(`spawns[${i}] and spawns[${j}] must be ${MIN_SPAWN_SEPARATION}m apart`);
      }
    }
    obstacles.forEach((obstacle) => {
      const clearance = pointRectDistance(spawns[i].x, spawns[i].z, boundsOf(obstacle));
      if (clearance < SPAWN_OBSTACLE_CLEARANCE) {
        fail(`spawns[${i}] must clear obstacle '${obstacle.id}'`);
      }
    });
  }
}

function deepFreeze(value) {
  if (isRecord(value) || Array.isArray(value)) {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
}

// Small Quest-comfortable chase space: four spawns facing the middle, one
// centre block, two pillars, and two low covers. Corridors stay wide and
// every box is a plain axis-aligned cuboid ready for Three.js BoxGeometry.
export const GRAYBOX_LEVEL = deepFreeze({
  id: 'graybox-m0',
  name: 'M0 Graybox Arena',
  bounds: { minX: -15, maxX: 15, minZ: -10, maxZ: 10 },
  spawns: [
    { x: -12, z: 0, yaw: -Math.PI / 2 },
    { x: 12, z: 0, yaw: Math.PI / 2 },
    { x: 0, z: -8, yaw: Math.PI },
    { x: 0, z: 8, yaw: 0 },
  ],
  obstacles: [
    { id: 'center-block', x: 0, z: 0, width: 4, depth: 2, height: 1.2 },
    { id: 'west-pillar', x: -7, z: 0, width: 1.5, depth: 1.5, height: 2.5 },
    { id: 'east-pillar', x: 7, z: 0, width: 1.5, depth: 1.5, height: 2.5 },
    { id: 'north-cover', x: -4, z: -5, width: 3, depth: 1, height: 1 },
    { id: 'south-cover', x: 4, z: 5, width: 3, depth: 1, height: 1 },
  ],
});

export function loadLevel(data = GRAYBOX_LEVEL) {
  if (!isRecord(data)) fail('level must be an object');
  asNonEmptyString(data.id, 'id');
  asNonEmptyString(data.name, 'name');
  checkBounds(data.bounds);
  checkObstacles(data.obstacles, data.bounds);
  checkSpawns(data.spawns, data.bounds, data.obstacles);
  return {
    id: data.id,
    name: data.name,
    bounds: {
      minX: data.bounds.minX,
      maxX: data.bounds.maxX,
      minZ: data.bounds.minZ,
      maxZ: data.bounds.maxZ,
    },
    spawns: data.spawns.map((spawn) => ({ x: spawn.x, z: spawn.z, yaw: spawn.yaw })),
    obstacles: data.obstacles.map((obstacle) => ({
      id: obstacle.id,
      x: obstacle.x,
      z: obstacle.z,
      width: obstacle.width,
      depth: obstacle.depth,
      height: obstacle.height,
    })),
  };
}
