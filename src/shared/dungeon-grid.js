export const DUNGEON_GRID_STEP = 0.5;

export function snapDungeonCoordinate(value, size = 0) {
  const half = size / 2;
  return Math.round((value - half) / DUNGEON_GRID_STEP) * DUNGEON_GRID_STEP + half;
}
