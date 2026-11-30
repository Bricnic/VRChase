// M2 Cold Mines host rules: hunter heat/exposure and the single campfire.
// Distances use XZ only. One tick advances all timers by 1/tickHz seconds.
const HEAT_START = 75;
const HEAT_RESPAWN = 65;
const HEAT_MAX = 100;
const HEAT_MIN = 0;
const DRAIN_INDOORS_PER_SECOND = 100 / 240;
const DRAIN_OUTDOORS_PER_SECOND = 100 / 150;
const RESTORE_PER_SECOND = 10;
const LIGHT_RANGE = 1.5;
const WARM_RANGE = 4;
const CHANNEL_SECONDS = 5;
const BURN_SECONDS = 120;
const BEACON_SECONDS = 2;
// Short cooldown after burnout before the site is relightable.
const COOLDOWN_SECONDS = 5;

function isPoint(value) {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof value.x === 'number' &&
    typeof value.z === 'number' &&
    Number.isFinite(value.x) &&
    Number.isFinite(value.z)
  );
}

function isOutdoorsRect(value) {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof value.minX === 'number' &&
    typeof value.maxX === 'number' &&
    typeof value.minZ === 'number' &&
    typeof value.maxZ === 'number' &&
    Number.isFinite(value.minX) &&
    Number.isFinite(value.maxX) &&
    Number.isFinite(value.minZ) &&
    Number.isFinite(value.maxZ) &&
    value.minX <= value.maxX &&
    value.minZ <= value.maxZ
  );
}

function isValidId(id) {
  return typeof id === 'string' && id.length > 0;
}

function distance(a, b) {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

function clamp01(value) {
  if (value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

export function createColdSystem(config, { tickHz = 20 } = {}) {
  const source = config != null && typeof config === 'object' && config.cold != null &&
      (config.site == null || config.outdoors == null)
    ? config.cold
    : config;
  if (typeof source !== 'object' || source === null || !isPoint(source.site)) {
    throw new TypeError('cold: config.site must be {x,z} with finite numbers');
  }
  if (!Array.isArray(source.outdoors) || !source.outdoors.every(isOutdoorsRect)) {
    throw new TypeError('cold: config.outdoors must be an array of {minX,maxX,minZ,maxZ} rects');
  }
  if (typeof tickHz !== 'number' || !Number.isFinite(tickHz)) {
    throw new TypeError('cold: tickHz must be a finite number');
  }
  if (!Number.isInteger(tickHz)) {
    throw new TypeError('cold: tickHz must be an integer');
  }
  if (tickHz < 1 || tickHz > 120) {
    throw new RangeError('cold: tickHz must be between 1 and 120');
  }

  const site = { x: source.site.x, z: source.site.z };
  const outdoors = source.outdoors.map((rect) => ({ ...rect }));
  const dt = 1 / tickHz;
  const channelTicks = Math.max(1, Math.round(CHANNEL_SECONDS * tickHz));
  const burnTicks = Math.max(1, Math.round(BURN_SECONDS * tickHz));
  const beaconTicks = Math.max(1, Math.round(BEACON_SECONDS * tickHz));
  const cooldownTicks = Math.max(1, Math.round(COOLDOWN_SECONDS * tickHz));

  const heat = new Map();
  const collapsed = new Set();
  let mode = 'unlit';
  let channelerId = null;
  let channelElapsed = 0;
  let litElapsed = 0;
  let cooldownElapsed = 0;

  function isOutdoors(point) {
    return outdoors.some((rect) =>
      point.x >= rect.minX && point.x <= rect.maxX && point.z >= rect.minZ && point.z <= rect.maxZ);
  }

  function findPlayer(players, id) {
    if (!Array.isArray(players)) return undefined;
    return players.find((player) =>
      typeof player === 'object' && player !== null && player.id === id);
  }

  function channelerPresent(players) {
    const player = findPlayer(players, channelerId);
    return player != null &&
      player.active === true &&
      isPoint(player) &&
      distance(player, site) <= LIGHT_RANGE;
  }

  function reset() {
    heat.clear();
    collapsed.clear();
    mode = 'unlit';
    channelerId = null;
    channelElapsed = 0;
    litElapsed = 0;
    cooldownElapsed = 0;
  }

  function remove(id) {
    if (!isValidId(id)) return;
    heat.delete(id);
    collapsed.delete(id);
    if (channelerId === id) {
      channelerId = null;
      channelElapsed = 0;
      mode = 'unlit';
    }
  }

  function restore(id) {
    if (!isValidId(id)) return;
    heat.set(id, HEAT_RESPAWN);
    collapsed.delete(id);
  }

  function tryLight(id, players) {
    if (!isValidId(id) || mode !== 'unlit') return false;
    const player = findPlayer(players, id);
    if (player == null || player.active !== true || !isPoint(player)) return false;
    if (distance(player, site) > LIGHT_RANGE) return false;
    mode = 'lighting';
    channelerId = id;
    channelElapsed = 0;
    return true;
  }

  function stepFire(players) {
    if (mode === 'lighting') {
      if (!channelerPresent(players)) {
        mode = 'unlit';
        channelerId = null;
        channelElapsed = 0;
        return;
      }
      channelElapsed += 1;
      if (channelElapsed >= channelTicks) {
        mode = 'lit';
        channelerId = null;
        channelElapsed = 0;
        litElapsed = 0;
      }
      return;
    }
    if (mode === 'lit') {
      litElapsed += 1;
      if (litElapsed >= burnTicks) {
        mode = 'cooldown';
        litElapsed = 0;
        cooldownElapsed = 0;
      }
      return;
    }
    if (mode === 'cooldown') {
      cooldownElapsed += 1;
      if (cooldownElapsed >= cooldownTicks) {
        mode = 'unlit';
        cooldownElapsed = 0;
      }
    }
  }

  function step(players) {
    const list = Array.isArray(players) ? players : [];
    stepFire(list);
    const lit = mode === 'lit';
    const newly = [];
    for (const player of list) {
      if (typeof player !== 'object' || player === null) continue;
      if (!isValidId(player.id) || !isPoint(player)) continue;
      if (!heat.has(player.id)) heat.set(player.id, HEAT_START);
      if (player.active !== true) continue;
      if (collapsed.has(player.id)) continue;
      const drain = isOutdoors(player) ? DRAIN_OUTDOORS_PER_SECOND : DRAIN_INDOORS_PER_SECOND;
      const warm = lit && distance(player, site) <= WARM_RANGE;
      const next = heat.get(player.id) + ((warm ? RESTORE_PER_SECOND : 0) - drain) * dt;
      const clamped = Math.min(HEAT_MAX, Math.max(HEAT_MIN, next));
      heat.set(player.id, clamped);
      if (clamped <= HEAT_MIN) {
        collapsed.add(player.id);
        newly.push(player.id);
      }
    }
    return newly;
  }

  function snapshot() {
    let progress = 0;
    let beacon = false;
    if (mode === 'lighting') {
      progress = clamp01(channelElapsed / channelTicks);
    } else if (mode === 'lit') {
      progress = clamp01(litElapsed / burnTicks);
      beacon = litElapsed >= beaconTicks;
    } else if (mode === 'cooldown') {
      progress = clamp01(cooldownElapsed / cooldownTicks);
    }
    const heatOut = {};
    for (const [id, value] of heat) heatOut[id] = value;
    return { heat: heatOut, fire: { x: site.x, z: site.z, mode, progress, beacon } };
  }

  return { reset, remove, restore, tryLight, step, snapshot };
}
