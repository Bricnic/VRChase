import { TRAP_TRIGGER_RADIUS } from '../shared/trap-rules.js';
import { hunterLabel } from '../shared/hunter-names.js';
import { DUNGEON_GRID_STEP } from '../shared/dungeon-grid.js';

const BACKGROUND = '#0c141c';
const FLOOR = '#15222e';
const FLOOR_BORDER = '#3d5a6b';
const GRID = 'rgba(148, 196, 210, 0.1)';
const MAJOR_GRID = 'rgba(148, 196, 210, 0.22)';
const OBSTACLE_FILL = '#2a4b5c';
const OBSTACLE_STROKE = '#6fa9bd';
const SPAWN_STROKE = '#4e8a99';
const PLAYER_FILL = '#f0b64c';
const PLAYER_STROKE = '#101820';
const PLAYER_DIR = '#ffffff';
const LABEL_FILL = '#ffffff';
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
    out.push({ id: p.id, name: p.name, x: p.x, z: p.z, yaw: isFiniteNumber(p.yaw) ? p.yaw : 0 });
  }
  return out;
}

/**
 * Create a standalone top-down graybox map.
 * @param {Element} container DOM element to mount a canvas into.
 * @param {object} level Level data with bounds, obstacles, and spawns.
 * @returns {{render(snapshot?: {tick?: number, players?: Array}): void, destroy(): void}}
 */
export function createMapView(container, level, { onPoint } = {}) {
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
  let obstacles = sanitizeObstacles(level.obstacles);
  let spawns = sanitizeSpawns(level.spawns);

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
  if ('ariaLabel' in canvas) canvas.ariaLabel = 'Dungeon overview';
  container.appendChild(canvas);

  const ctx = typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null;
  if (!ctx) throw new Error('createMapView requires a 2d canvas context');

  let cssW = 300;
  let cssH = 150;
  let players = [];
  let chase = null;
  let trapKind = null;
  let monsterKind = null;
  let dungeonPiece = null;
  let layoutRevision;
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

  function drawGrid(v, step, color) {
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.beginPath();
    const x0 = Math.ceil(bounds.minX / step) * step;
    for (let wx = x0; wx <= bounds.maxX; wx += step) {
      ctx.moveTo(v.x(wx), v.floor.y);
      ctx.lineTo(v.x(wx), v.floor.y + v.floor.h);
    }
    const z0 = Math.ceil(bounds.minZ / step) * step;
    for (let wz = z0; wz <= bounds.maxZ; wz += step) {
      ctx.moveTo(v.floor.x, v.y(wz));
      ctx.lineTo(v.floor.x + v.floor.w, v.y(wz));
    }
    ctx.stroke();
  }

  function drawSpawns(v) {
    for (const [index, s] of spawns.entries()) {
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
      if (chase?.round.phase === 'lobby') {
        ctx.font = 'bold 10px system-ui, sans-serif';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#a7d9e3';
        ctx.fillText(String(index + 1), cx + 8, cy);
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
      ctx.strokeStyle = dungeonPiece?.kind === 'wall' && dungeonPiece.id === o.id ? '#ffb020' : OBSTACLE_STROKE;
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
      const label = hunterLabel(p);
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
    if (!chase) return;
    const { exit } = chase;
    ctx.beginPath();
    ctx.arc(v.x(exit.x), v.y(exit.z), exit.radius * v.scale, 0, Math.PI * 2);
    ctx.strokeStyle = '#67e6ce';
    ctx.lineWidth = 2;
    ctx.stroke();
    for (const treasure of chase.treasures ?? []) {
      ctx.strokeStyle = '#b8915d';
      ctx.strokeRect(v.x(treasure.anchor.x) - 5, v.y(treasure.anchor.z) - 5, 10, 10);
      if (treasure.mode !== 'banked') {
        ctx.fillStyle = '#ffd276';
        ctx.fillRect(v.x(treasure.x) - 3, v.y(treasure.z) - 3, 6, 6);
      }
    }
    if (dungeonPiece && dungeonPiece.kind !== 'wall') {
      const anchor = dungeonPiece.kind === 'spawn' ? spawns[dungeonPiece.id] : dungeonPiece.kind === 'exit' ? exit :
        chase.treasures.find(item => item.id === dungeonPiece.id)?.anchor;
      if (anchor) {
        ctx.beginPath();
        const size = dungeonPiece.kind === 'exit' ? Math.max(11, exit.radius * v.scale + 4) : 10;
        ctx.arc(v.x(anchor.x), v.y(anchor.z), size, 0, Math.PI * 2);
        ctx.strokeStyle = '#ffb020';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }
    for (const actor of chase.monsters ?? []) {
      ctx.beginPath();
      ctx.arc(v.x(actor.x), v.y(actor.z), actor.kind === 'brute' ? 9 : 7, 0, Math.PI * 2);
      const colors = { brute: '#ee8269', skeleton: '#e5dcc0', dog: '#addbe8' };
      ctx.fillStyle = colors[actor.kind];
      ctx.fill();
      ctx.fillStyle = '#132630';
      ctx.font = 'bold 10px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(actor.kind === 'dog' ? 'D' : actor.kind === 'brute' ? 'B' : 'S', v.x(actor.x), v.y(actor.z));
    }
  }

  function drawMine(v) {
    if (!chase?.cold || chase.round.phase === 'lobby') return;
    if (trapKind) {
      ctx.fillStyle = 'rgba(255, 198, 120, 0.12)';
      for (const zone of chase.trapZones ?? []) {
        ctx.fillRect(v.x(zone.minX), v.y(zone.minZ), (zone.maxX - zone.minX) * v.scale,
          (zone.maxZ - zone.minZ) * v.scale);
      }
    }
    const { fire } = chase.cold;
    ctx.beginPath();
    ctx.arc(v.x(fire.x), v.y(fire.z), fire.mode === 'lit' ? 9 : 6, 0, Math.PI * 2);
    ctx.fillStyle = fire.mode === 'lit' ? '#ffac58' : '#92b7bd';
    ctx.fill();
    for (const trap of chase.traps ?? []) {
      const size = 6;
      const color = trap.spent ? '#728593' : trap.kind === 'alarm' ? '#eeb9ee' : '#e4ae62';
      ctx.beginPath();
      ctx.arc(v.x(trap.x), v.y(trap.z), TRAP_TRIGGER_RADIUS * v.scale, 0, Math.PI * 2);
      ctx.strokeStyle = color;
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(v.x(trap.x), v.y(trap.z) - size);
      ctx.lineTo(v.x(trap.x) + size, v.y(trap.z) + size);
      ctx.lineTo(v.x(trap.x) - size, v.y(trap.z) + size);
      ctx.closePath();
      ctx.fillStyle = color;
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
    drawGrid(v, DUNGEON_GRID_STEP, GRID);
    drawGrid(v, 4 * DUNGEON_GRID_STEP, MAJOR_GRID);
    ctx.restore();
    ctx.beginPath();
    ctx.rect(v.floor.x, v.floor.y, v.floor.w, v.floor.h);
    ctx.strokeStyle = FLOOR_BORDER;
    ctx.lineWidth = 2;
    ctx.stroke();
    drawObstacles(v);
    drawSpawns(v);
    drawMine(v);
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
    if (snapshot.level && snapshot.layoutRevision !== layoutRevision) {
      obstacles = sanitizeObstacles(snapshot.level.obstacles);
      spawns = sanitizeSpawns(snapshot.level.spawns);
      layoutRevision = snapshot.layoutRevision;
    }
    draw();
  }

  function clickMap(event) {
    if ((!trapKind && !monsterKind && !dungeonPiece) || !onPoint) return;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const v = view();
    const x = bounds.minX + ((event.clientX - rect.left) * cssW / rect.width - v.floor.x) / v.scale;
    const z = bounds.minZ + ((event.clientY - rect.top) * cssH / rect.height - v.floor.y) / v.scale;
    if (x >= bounds.minX && x <= bounds.maxX && z >= bounds.minZ && z <= bounds.maxZ) onPoint({ x, z });
  }

  if (onPoint) canvas.addEventListener('click', clickMap);

  function setTrapKind(kind) {
    trapKind = kind;
    if (canvas.style) canvas.style.cursor = kind || monsterKind || dungeonPiece ? 'crosshair' : '';
    draw();
  }

  function setMonsterKind(kind) {
    monsterKind = kind;
    if (canvas.style) canvas.style.cursor = kind || trapKind || dungeonPiece ? 'crosshair' : '';
  }

  function setDungeonPiece(piece) {
    dungeonPiece = piece;
    if (canvas.style) canvas.style.cursor = piece || trapKind || monsterKind ? 'crosshair' : '';
    draw();
  }

  function destroy() {
    if (destroyed) return;
    destroyed = true;
    if (onPoint) canvas.removeEventListener('click', clickMap);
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

  return { render, setTrapKind, setMonsterKind, setDungeonPiece, destroy };
}
