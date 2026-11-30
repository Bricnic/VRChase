// Cold Mines graybox level (M2, larger mine).
// Metres in Three.js Y-up space, floor at Y=0. Yaw zero faces negative Z
// and positive yaw turns left. Collision uses the XZ plane only.
//
// Mood Board geometry: outdoor mine entrance and extraction in the south,
// a distinct camp chamber in the middle, staggered tunnel turns forcing an
// S-route north, treasure deeper in the north-east, and a safe brute
// release in the north-west away from hunter spawns. Past the deep
// chamber the mine continues north through a staggered depths doorway
// into an east gallery and west delve split by a rock spine, then through
// a second staggered doorway into a far-north sanctum. All rock is pruned
// opaque axis-aligned boxes ready for Three.js BoxGeometry.
import { FIRST_CHASE_LAYOUT } from './chase-layout.js';

function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function deepFreeze(value) {
  if (isRecord(value) || Array.isArray(value)) {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
}

export const COLD_MINES_LEVEL = deepFreeze({
  id: 'cold-mines-graybox',
  name: 'Cold Mines',
  bounds: { minX: -15, maxX: 15, minZ: -30, maxZ: 12 },
  spawns: [
    { x: -4, z: 9, yaw: 0 },
    { x: 4, z: 9, yaw: 0 },
    { x: 0, z: 10.5, yaw: 0 },
    { x: 0, z: 7.5, yaw: 0 },
  ],
  obstacles: [
    { id: 'portal-west', x: -8.25, z: 6, width: 13.5, depth: 1, height: 2.6 },
    { id: 'portal-east', x: 8.25, z: 6, width: 13.5, depth: 1, height: 2.6 },
    { id: 'camp-north-west', x: -6, z: -1, width: 18, depth: 1, height: 2.6 },
    { id: 'camp-north-east', x: 10.5, z: -1, width: 9, depth: 1, height: 2.6 },
    { id: 'deep-south-west', x: -10.5, z: -6, width: 9, depth: 1, height: 2.6 },
    { id: 'deep-south-east', x: 6, z: -6, width: 18, depth: 1, height: 2.6 },
    { id: 'camp-timber-west', x: -5, z: 2, width: 1.2, depth: 1.2, height: 2.2 },
    { id: 'camp-timber-east', x: 5, z: 2, width: 1.2, depth: 1.2, height: 2.2 },
    { id: 'deep-cover', x: 2, z: -9, width: 2.5, depth: 1.2, height: 1 },
    { id: 'depths-south-west', x: -6, z: -14, width: 18, depth: 1, height: 2.6 },
    { id: 'depths-south-east', x: 10.5, z: -14, width: 9, depth: 1, height: 2.6 },
    { id: 'depths-spine', x: 0, z: -19.5, width: 1, depth: 5, height: 2.6 },
    { id: 'sanctum-south-west', x: -10.5, z: -25, width: 9, depth: 1, height: 2.6 },
    { id: 'sanctum-south-east', x: 6, z: -25, width: 18, depth: 1, height: 2.6 },
    { id: 'gallery-cover', x: 9, z: -18, width: 2.5, depth: 1.2, height: 1 },
    { id: 'delve-timber', x: -9, z: -22.5, width: 1.2, depth: 1.2, height: 2.2 },
    { id: 'sanctum-cover', x: -1, z: -28, width: 2.5, depth: 1.2, height: 1 },
  ],
});

export const COLD_MINES_LAYOUT = deepFreeze({
  ...FIRST_CHASE_LAYOUT,
  treasure: { x: 6, z: -9.5 },
  treasures: [
    { id: 'sunstone', x: 6, z: -9.5 },
    { id: 'moonstone', x: -10, z: -19.5 },
    { id: 'emberstone', x: 8, z: -27.5 },
  ],
  exit: { x: 0, z: 10, radius: 1.6 },
  release: { x: -8, z: -9.5 },
  cold: {
    site: { x: 0, z: 2.5 },
    outdoors: [{ minX: -15, maxX: 15, minZ: 6.5, maxZ: 12 }],
  },
  trapZones: [
    { minX: -1.5, maxX: 1.5, minZ: 4, maxZ: 8 },
    { minX: 3, maxX: 6, minZ: -3, maxZ: 1 },
    { minX: -6, maxX: -3, minZ: -8, maxZ: -4 },
  ],
});
