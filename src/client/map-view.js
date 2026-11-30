const BACKGROUND = '#0c141c';
const FLOOR = '#15222e';
const FLOOR_BORDER = '#3d5a6b';
const GRID = 'rgba(148, 196, 210, 0.12)';
const OBSTACLE_FILL = '#2a4b5c';
const OBSTACLE_STROKE = '#6fa9bd';
const SPAWN_STROKE = '#4e8a99';
const PLAYER_FILL = '#f0b64c';
const PLAYER_STROKE = '#101820';
const PLAYER_DIR = '#ffffff';
const LABEL_FILL = '#ffffff';
const GRID_STEP_M = 2;
const PADDING_PX = 14;

function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

function sanitizeObstacles(obstacles) {
  if (!Array.isArray(obstacles)) return [];
  return obstacles.filter((o) => (
    o && isFiniteNumber(o.x) && isFiniteNumber(o.z) &&
    isFiniteNumber(o.width) && isFiniteNumber(o.depth) &&
    o.width > 0 && o.depth > 0
  ));
}

function sanitizeSpawns(spawns) {
  if (!Array.isArray(spawns)) return [];
  return spawns.filter((s) => s && isFiniteNumber(s.x) && isFiniteNumber(s.z));
}

function sanitizePlayers(players) {
  if (!Array.isArray(players)) return [];
  const out = [];
  for (const p of players) {
    if (!p || !isFiniteNumber(p.x) || !isFiniteNumber(p.z)) continue;
    out.push({ id: p.id, x: p.x, z: p.z, yaw: isFiniteNumber(p.yaw) ? p.yaw : 0 });
  }
  return out;
}

/**
 * Create a standalone top-down graybox map.
 * @param {Element} container DOM element to mount a canvas into.
 * @param {object} level Level data with bounds, obstacles, and spawns.
 * @returns {{render(snapshot?: {tick?: number, players?: Array}): void, destroy(): void}}
 */
export function createMapView(container, level) {
  if (!container || typeof container.appendChild !== 'function') {
    throw new TypeError('createMapView requires a DOM container element');
  }
  const bounds = level?.bounds;
  if (
    !bounds || !isFiniteNumber(bounds.minX) || !isFiniteNumber(bounds.maxX) ||
    !isFiniteNumber(bounds.minZ) || !isFiniteNumber(bounds.maxZ) ||
    !(bounds.minX < bounds.maxX) || !(bounds.minZ < bounds.maxZ)
  ) {
    throw new TypeError('createMapView requires a level with valid bounds');
  }
  const obstacles = sanitizeObstacles(level.obstacles);
  const spawns = sanitizeSpawns(level.spawns);

  const doc = container.ownerDocument ?? globalThis.document;
  if (!doc || typeof doc.createElement !== 'function') {
    throw new Error('createMapView requires a DOM document');
  }
  const canvas = doc.createElement('canvas');
  if (canvas.style) {
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
  }
  if ('ariaLabel' in canvas) canvas.ariaLabel = 'Top-down graybox map';
  container.appendChild(canvas);

  const ctx = typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null;
  if (!ctx) throw new Error('createMapView requires a 2d canvas context');

  let cssW = 300;
  let cssH = 150;
  let players = [];
  let chase = null;
  let lastTick = Number.NEGATIVE_INFINITY;
  let destroyed = false;
  let observer = null;
  let onWindowResize = null;

  function view() {
    const worldW = bounds.maxX - bounds.minX;
    const worldD = bounds.maxZ - bounds.minZ;
    const pad = Math.min(PADDING_PX, Math.max(0, (Math.min(cssW, cssH) - 8) / 2));
    const availW = Math.max(1, cssW - pad * 2);
    const availH = Math.max(1, cssH - pad * 2);
    const scale = Math.min(availW / worldW, availH / worldD);
    const ox = (cssW - worldW * scale) / 2;
    const oy = (cssH - worldD * scale) / 2;
    return {
      scale,
      x: (wx) => ox + (wx - bounds.minX) * scale,
      y: (wz) => oy + (wz - bounds.minZ) * scale,
      floor: { x: ox, y: oy, w: worldW * scale, h: worldD * scale },
    };
  }

  function resize() {
    const w = Number(container.clientWidth);
    const h = Number(container.clientHeight);
    cssW = Number.isFinite(w) && w > 0 ? w : 300;
    cssH = Number.isFinite(h) && h > 0 ? h : 150;
    const rawDpr = globalThis.devicePixelRatio
      ?? globalThis.window?.devicePixelRatio;
    const dpr = isFiniteNumber(rawDpr) && rawDpr > 0 ? Math.min(rawDpr, 3) : 1;
    canvas.width = Math.max(1, Math.round(cssW * dpr));
    canvas.height = Math.max(1, Math.round(cssH * dpr));
    if (typeof ctx.setTransform === 'function') ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function drawGrid(v) {
    ctx.strokeStyle = GRID;
    ctx.lineWidth = 1;
    ctx.beginPath();
    const x0 = Math.ceil(bounds.minX / GRID_STEP_M) * GRID_STEP_M;
    for (let wx = x0; wx <= bounds.maxX; wx += GRID_STEP_M) {
      ctx.moveTo(v.x(wx), v.floor.y);
      ctx.lineTo(v.x(wx), v.floor.y + v.floor.h);
    }
    const z0 = Math.ceil(bounds.minZ / GRID_STEP_M) * GRID_STEP_M;
    for (let wz = z0; wz <= bounds.maxZ; wz += GRID_STEP_M) {
      ctx.moveTo(v.floor.x, v.y(wz));
      ctx.lineTo(v.floor.x + v.floor.w, v.y(wz));
    }
    ctx.stroke();
  }

  function drawSpawns(v) {
    for (const s of spawns) {
      const cx = v.x(s.x);
      const cy = v.y(s.z);
      ctx.beginPath();
      ctx.arc(cx, cy, 4, 0, Math.PI * 2);
      ctx.strokeStyle = SPAWN_STROKE;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      if (isFiniteNumber(s.yaw)) {
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx - Math.sin(s.yaw) * 8, cy - Math.cos(s.yaw) * 8);
        ctx.stroke();
      }
    }
  }

  function drawObstacles(v) {
    for (const o of obstacles) {
      const rx = v.x(o.x - o.width / 2);
      const rz = v.y(o.z - o.depth / 2);
      ctx.beginPath();
      ctx.rect(rx, rz, o.width * v.scale, o.depth * v.scale);
      ctx.fillStyle = OBSTACLE_FILL;
      ctx.fill();
      ctx.strokeStyle = OBSTACLE_STROKE;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }

  function drawPlayers(v) {
    const radius = Math.max(7, 0.25 * v.scale);
    for (const p of players) {
      const cx = v.x(p.x);
      const cy = v.y(p.z);
      const dx = -Math.sin(p.yaw);
      const dy = -Math.cos(p.yaw);
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.fillStyle = PLAYER_FILL;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = PLAYER_STROKE;
      ctx.stroke();
      const tipX = cx + dx * (radius + 7);
      const tipY = cy + dy * (radius + 7);
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(tipX, tipY);
      ctx.lineWidth = 4;
      ctx.strokeStyle = PLAYER_STROKE;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(tipX, tipY);
      ctx.lineWidth = 2;
      ctx.strokeStyle = PLAYER_DIR;
      ctx.stroke();
      const id = p.id === undefined || p.id === null ? '' : String(p.id);
      const label = id.length > 12 ? id.slice(0, 8) : id;
      if (label) {
        ctx.font = '11px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.lineWidth = 3;
        ctx.strokeStyle = PLAYER_STROKE;
        ctx.strokeText(label, cx, cy - radius - 4);
        ctx.fillStyle = LABEL_FILL;
        ctx.fillText(label, cx, cy - radius - 4);
      }
    }
  }

  function drawChase(v) {
    if (!chase || chase.round.phase === 'lobby') return;
    const { exit, treasure, brute } = chase;
    ctx.beginPath();
    ctx.arc(v.x(exit.x), v.y(exit.z), exit.radius * v.scale, 0, Math.PI * 2);
    ctx.strokeStyle = '#67e6ce';
    ctx.lineWidth = 2;
    ctx.stroke();
    if (treasure.mode !== 'banked') {
      ctx.fillStyle = '#ffd276';
      ctx.fillRect(v.x(treasure.x) - 4, v.y(treasure.z) - 12, 8, 8);
    }
    if (brute) {
      ctx.beginPath();
      ctx.arc(v.x(brute.x), v.y(brute.z), 9, 0, Math.PI * 2);
      ctx.fillStyle = brute.mode === 'hunting' ? '#ee8269' : '#b6d2df';
      ctx.fill();
    }
  }

  function draw() {
    if (destroyed) return;
    const v = view();
    ctx.fillStyle = BACKGROUND;
    ctx.fillRect(0, 0, cssW, cssH);
    ctx.save();
    ctx.beginPath();
    ctx.rect(v.floor.x, v.floor.y, v.floor.w, v.floor.h);
    ctx.fillStyle = FLOOR;
    ctx.fill();
    ctx.clip();
    drawGrid(v);
    ctx.restore();
    ctx.beginPath();
    ctx.rect(v.floor.x, v.floor.y, v.floor.w, v.floor.h);
    ctx.strokeStyle = FLOOR_BORDER;
    ctx.lineWidth = 2;
    ctx.stroke();
    drawObstacles(v);
    drawSpawns(v);
    drawPlayers(v);
    drawChase(v);
  }

  function render(snapshot) {
    if (destroyed) return;
    if (snapshot === undefined || snapshot === null) {
      players = [];
      chase = null;
      draw();
      return;
    }
    if (typeof snapshot !== 'object') return;
    const tick = snapshot.tick;
    if (isFiniteNumber(tick)) {
      if (tick < lastTick) return;
      lastTick = tick;
    }
    players = sanitizePlayers(snapshot.players);
    chase = snapshot.chase;
    draw();
  }

  function destroy() {
    if (destroyed) return;
    destroyed = true;
    if (observer && typeof observer.disconnect === 'function') observer.disconnect();
    observer = null;
    const win = globalThis.window;
    if (onWindowResize && win && typeof win.removeEventListener === 'function') {
      win.removeEventListener('resize', onWindowResize);
    }
    onWindowResize = null;
    if (typeof canvas.remove === 'function') {
      canvas.remove();
    } else if (typeof container.removeChild === 'function') {
      try { container.removeChild(canvas); } catch { /* already detached */ }
    }
  }

  resize();
  draw();

  const ResizeObserverCtor = globalThis.ResizeObserver;
  if (typeof ResizeObserverCtor === 'function') {
    observer = new ResizeObserverCtor(() => {
      if (destroyed) return;
      resize();
      draw();
    });
    if (typeof observer.observe === 'function') observer.observe(container);
  } else {
    const win = globalThis.window;
    if (win && typeof win.addEventListener === 'function') {
      onWindowResize = () => {
        if (destroyed) return;
        resize();
        draw();
      };
      win.addEventListener('resize', onWindowResize);
    }
  }

  return { render, destroy };
}
