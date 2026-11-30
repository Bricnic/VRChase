import { snapDungeonCoordinate } from '../shared/dungeon-grid.js';
import { loadLevel } from '../shared/level.js';
import { createNavigation } from './navigation.js';

export function moveDungeonPiece(level, layout, { kind, id, x, z }, playerRadius) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return { error: 'Choose a point inside the dungeon.' };

  const obstacles = [...level.obstacles];
  const spawns = [...level.spawns];
  const treasures = [...(layout.treasures ?? [{ id: 'sunstone', ...layout.treasure }])];
  let exit = layout.exit;
  const move = (piece, width = 0, depth = 0) => ({
    ...piece, x: snapDungeonCoordinate(x, width), z: snapDungeonCoordinate(z, depth),
  });

  if (kind === 'wall') {
    const index = obstacles.findIndex(wall => wall.id === id);
    if (index < 0) return { error: 'Choose a wall to move.' };
    const wall = obstacles[index];
    obstacles[index] = move(wall, wall.width, wall.depth);
  } else if (kind === 'spawn') {
    if (!Number.isInteger(id) || !spawns[id]) return { error: 'Choose a spawn to move.' };
    spawns[id] = move(spawns[id]);
  } else if (kind === 'chest') {
    const index = treasures.findIndex(gem => gem.id === id);
    if (index < 0) return { error: 'Choose a chest to move.' };
    treasures[index] = move(treasures[index]);
  } else if (kind === 'exit') {
    exit = move(exit);
  } else {
    return { error: 'Choose a dungeon piece to move.' };
  }

  let next;
  try {
    next = { ...level, ...loadLevel({ ...level, obstacles, spawns }) };
  } catch (error) {
    return { error: error.message.replace(/^level: /, '') };
  }
  const clearance = createNavigation(next, { radius: Math.max(0.5, playerRadius) });
  if (!clearance.isWalkable(exit)) return { error: 'The exit portal needs clear floor.' };
  if (treasures.some(gem => !clearance.isWalkable(gem) || Math.hypot(gem.x - exit.x, gem.z - exit.z) <= exit.radius ||
      treasures.some(other => other !== gem && Math.hypot(gem.x - other.x, gem.z - other.z) < 1.25))) {
    return { error: 'Leave clearance around each chest, away from the exit and other chests.' };
  }
  if (!clearance.isWalkable(layout.release) || (layout.cold && !clearance.isWalkable(layout.cold.site))) {
    return { error: 'Leave the campfire and monster release point clear.' };
  }
  const routes = createNavigation(next, { radius: playerRadius });
  if ([...spawns, ...treasures, ...(layout.cold ? [layout.cold.site] : [])]
    .some(point => !routes.nextWaypoint(point, exit))) {
    return { error: 'Keep an open route between the spawns, chests, and exit.' };
  }
  const { x: treasureX, z: treasureZ } = treasures[0];
  return { level: next, layout: { ...layout, exit, treasures, treasure: { x: treasureX, z: treasureZ } } };
}
