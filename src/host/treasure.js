// M1 one-treasure host rules: ground, carried, or banked. Distances use XZ only.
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

function distance(a, b) {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

function isValidId(id) {
  return typeof id === 'string' && id.length > 0;
}

export function createTreasure(anchor, exit, { reach = 1.25 } = {}) {
  if (!isPoint(anchor)) {
    throw new TypeError('treasure: anchor must be {x,z} with finite numbers');
  }
  if (
    !isPoint(exit) ||
    typeof exit.radius !== 'number' ||
    !Number.isFinite(exit.radius) ||
    exit.radius < 0
  ) {
    throw new TypeError('treasure: exit must be {x,z,radius} with finite numbers and radius >= 0');
  }
  if (typeof reach !== 'number' || !Number.isFinite(reach) || reach < 0) {
    throw new TypeError('treasure: reach must be a finite number >= 0');
  }

  const home = { x: anchor.x, z: anchor.z };
  const vault = { x: exit.x, z: exit.z, radius: exit.radius };
  let mode = 'ground';
  let x = home.x;
  let z = home.z;
  let carrierId = null;

  function reset() {
    mode = 'ground';
    x = home.x;
    z = home.z;
    carrierId = null;
  }

  function pickUp(id, position) {
    if (!isValidId(id) || !isPoint(position)) return false;
    if (mode === 'carried') return carrierId === id;
    if (mode !== 'ground') return false;
    if (distance(position, { x, z }) > reach) return false;
    mode = 'carried';
    carrierId = id;
    return true;
  }

  function drop(id, position) {
    if (mode !== 'carried' || carrierId !== id) return false;
    if (!isPoint(position)) return false;
    mode = 'ground';
    x = position.x;
    z = position.z;
    carrierId = null;
    return true;
  }

  function bank(id, position) {
    if (mode !== 'carried' || carrierId !== id) return false;
    if (!isPoint(position)) return false;
    if (distance(position, vault) > vault.radius) return false;
    mode = 'banked';
    carrierId = null;
    return true;
  }

  function snapshot() {
    return { mode, x, z, carrierId };
  }

  return { reset, pickUp, drop, bank, snapshot };
}
