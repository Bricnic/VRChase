export const MIN_HUNTERS = 1;

export const FIRST_CHASE_LAYOUT = Object.freeze({
  treasure: Object.freeze({ x: 0, z: -5.5 }),
  exit: Object.freeze({ x: 0, z: 7, radius: 1.6 }),
  release: Object.freeze({ x: 0, z: -8 }),
  durationSeconds: 150,
  bruteSpeed: 2.45,
  bruteRadius: 0.42,
  sightRange: 14,
  memorySeconds: 3,
  catchRadius: 1.2,
  catchSeconds: 0.15,
  respawnSeconds: 2,
  graceSeconds: 1.25,
});
