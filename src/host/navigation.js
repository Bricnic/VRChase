// Monster navigation for the M1 first chase.
// Host-authoritative, no engine dependencies. Routes around axis-aligned
// obstacles with radius clearance using a small visibility graph over
// padded-rectangle corners.

const EPS = 1e-9;

function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFinitePoint(point) {
  return (
    isRecord(point) &&
    typeof point.x === 'number' &&
    typeof point.z === 'number' &&
    Number.isFinite(point.x) &&
    Number.isFinite(point.z)
  );
}

function strictlyInside(x, z, rect) {
  return (
    x > rect.minX + EPS &&
    x < rect.maxX - EPS &&
    z > rect.minZ + EPS &&
    z < rect.maxZ - EPS
  );
}

// True when the open segment passes through the interior of rect.
// Touching an edge or corner (grazing) does not count as blocked, but any
// positive-length run through the interior does.
function segmentThroughInterior(ax, az, bx, bz, rect) {
  const dx = bx - ax;
  const dz = bz - az;
  if (dx * dx + dz * dz < EPS * EPS) {
    return strictlyInside(ax, az, rect);
  }
  let tmin = 0;
  let tmax = 1;
  if (Math.abs(dx) < 1e-12) {
    if (ax < rect.minX - EPS || ax > rect.maxX + EPS) return false;
  } else {
    const tx1 = (rect.minX - ax) / dx;
    const tx2 = (rect.maxX - ax) / dx;
    tmin = Math.max(tmin, Math.min(tx1, tx2));
    tmax = Math.min(tmax, Math.max(tx1, tx2));
    if (tmin > tmax + EPS) return false;
  }
  if (Math.abs(dz) < 1e-12) {
    if (az < rect.minZ - EPS || az > rect.maxZ + EPS) return false;
  } else {
    const tz1 = (rect.minZ - az) / dz;
    const tz2 = (rect.maxZ - az) / dz;
    tmin = Math.max(tmin, Math.min(tz1, tz2));
    tmax = Math.min(tmax, Math.max(tz1, tz2));
    if (tmin > tmax + EPS) return false;
  }
  const t0 = Math.max(tmin, 0);
  const t1 = Math.min(tmax, 1);
  if (t0 > t1) return false;
  if (t1 - t0 < EPS) {
    const px = ax + dx * t0;
    const pz = az + dz * t0;
    return strictlyInside(px, pz, rect);
  }
  const tm = (t0 + t1) / 2;
  return strictlyInside(ax + dx * tm, az + dz * tm, rect);
}

function checkBounds(bounds) {
  if (!isRecord(bounds)) throw new TypeError('level bounds must be an object');
  for (const key of ['minX', 'maxX', 'minZ', 'maxZ']) {
    if (typeof bounds[key] !== 'number' || !Number.isFinite(bounds[key])) {
      throw new TypeError(`bounds.${key} must be a finite number`);
    }
  }
  if (!(bounds.minX < bounds.maxX)) throw new RangeError('bounds need minX < maxX');
  if (!(bounds.minZ < bounds.maxZ)) throw new RangeError('bounds need minZ < maxZ');
}

function checkObstacles(obstacles) {
  if (!Array.isArray(obstacles)) throw new TypeError('level obstacles must be an array');
  obstacles.forEach((obstacle, index) => {
    const label = `obstacles[${index}]`;
    if (!isRecord(obstacle)) throw new TypeError(`${label} must be an object`);
    for (const key of ['x', 'z', 'width', 'depth']) {
      if (typeof obstacle[key] !== 'number' || !Number.isFinite(obstacle[key])) {
        throw new TypeError(`${label}.${key} must be a finite number`);
      }
    }
    if (obstacle.width <= 0 || obstacle.depth <= 0) {
      throw new RangeError(`${label} needs positive width and depth`);
    }
  });
}

export function createNavigation(level, { radius = 0.4 } = {}) {
  if (!isRecord(level)) throw new TypeError('level must be an object');
  checkBounds(level.bounds);
  checkObstacles(level.obstacles);
  if (typeof radius !== 'number' || !Number.isFinite(radius)) {
    throw new TypeError('radius must be a finite number');
  }
  if (radius < 0) throw new RangeError('radius must be >= 0');

  const bounds = level.bounds;
  const inset = {
    minX: bounds.minX + radius,
    maxX: bounds.maxX - radius,
    minZ: bounds.minZ + radius,
    maxZ: bounds.maxZ - radius,
  };
  const padded = level.obstacles.map((obstacle) => ({
    minX: obstacle.x - obstacle.width / 2 - radius,
    maxX: obstacle.x + obstacle.width / 2 + radius,
    minZ: obstacle.z - obstacle.depth / 2 - radius,
    maxZ: obstacle.z + obstacle.depth / 2 + radius,
  }));

  function isWalkable(point) {
    if (!isFinitePoint(point)) return false;
    if (inset.minX > inset.maxX || inset.minZ > inset.maxZ) return false;
    if (
      point.x < inset.minX - EPS ||
      point.x > inset.maxX + EPS ||
      point.z < inset.minZ - EPS ||
      point.z > inset.maxZ + EPS
    ) {
      return false;
    }
    for (const rect of padded) {
      if (strictlyInside(point.x, point.z, rect)) return false;
    }
    return true;
  }

  function canSee(from, to) {
    if (!isWalkable(from) || !isWalkable(to)) return false;
    const dx = to.x - from.x;
    const dz = to.z - from.z;
    if (dx * dx + dz * dz < EPS * EPS) return true;
    for (const rect of padded) {
      if (segmentThroughInterior(from.x, from.z, to.x, to.z, rect)) return false;
    }
    return true;
  }

  // Padded-rectangle corners, filtered to walkable and sorted for
  // deterministic indices. Exact padded corners sit on the clearance
  // boundary, which is walkable by design.
  const waypoints = [];
  for (const rect of padded) {
    const corners = [
      { x: rect.minX, z: rect.minZ },
      { x: rect.maxX, z: rect.minZ },
      { x: rect.maxX, z: rect.maxZ },
      { x: rect.minX, z: rect.maxZ },
    ];
    for (const corner of corners) {
      if (!isWalkable(corner)) continue;
      const duplicate = waypoints.some(
        (seen) => Math.abs(seen.x - corner.x) <= EPS && Math.abs(seen.z - corner.z) <= EPS,
      );
      if (!duplicate) waypoints.push({ x: corner.x, z: corner.z });
    }
  }
  waypoints.sort((a, b) => (a.x === b.x ? a.z - b.z : a.x - b.x));

  function shortestPath(start, goal, candidates) {
    const nodes = [start, goal, ...candidates];
    const n = nodes.length;
    const dist = new Array(n).fill(Infinity);
    const prev = new Array(n).fill(-1);
    const visited = new Array(n).fill(false);
    // Visibility cache for this query; symmetric.
    const visible = Array.from({ length: n }, () => new Array(n).fill(undefined));
    const sees = (i, j) => {
      const cached = visible[i][j];
      if (cached !== undefined) return cached;
      const result = canSee(nodes[i], nodes[j]);
      visible[i][j] = result;
      visible[j][i] = result;
      return result;
    };
    dist[0] = 0;
    for (let iter = 0; iter < n; iter += 1) {
      let u = -1;
      let best = Infinity;
      for (let i = 0; i < n; i += 1) {
        if (visited[i]) continue;
        if (dist[i] < best - EPS || (Math.abs(dist[i] - best) <= EPS && (u === -1 || i < u))) {
          best = dist[i];
          u = i;
        }
      }
      if (u === -1 || best === Infinity) break;
      visited[u] = true;
      if (u === 1) break;
      for (let v = 0; v < n; v += 1) {
        if (visited[v] || v === u) continue;
        if (!sees(u, v)) continue;
        const w = Math.hypot(nodes[v].x - nodes[u].x, nodes[v].z - nodes[u].z);
        const nd = dist[u] + w;
        if (nd < dist[v] - EPS) {
          dist[v] = nd;
          prev[v] = u;
        }
      }
    }
    if (dist[1] === Infinity) return null;
    const path = [1];
    let cur = 1;
    while (cur !== 0) {
      cur = prev[cur];
      if (cur === -1) return null;
      path.push(cur);
    }
    path.reverse();
    return path.map((index) => nodes[index]);
  }

  function nextWaypoint(from, to) {
    if (!isWalkable(from) || !isWalkable(to)) return null;
    if (canSee(from, to)) return { x: to.x, z: to.z };
    const start = { x: from.x, z: from.z };
    const goal = { x: to.x, z: to.z };
    // Drop waypoints coincident with either endpoint so the first step is
    // always a real move.
    const candidates = waypoints.filter(
      (wp) =>
        Math.hypot(wp.x - start.x, wp.z - start.z) > 1e-7 &&
        Math.hypot(wp.x - goal.x, wp.z - goal.z) > 1e-7,
    );
    const path = shortestPath(start, goal, candidates);
    if (!path || path.length < 2) return null;
    return { x: path[1].x, z: path[1].z };
  }

  return { isWalkable, canSee, nextWaypoint };
}
