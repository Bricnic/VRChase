import { FIRST_CHASE_LAYOUT } from '../shared/chase-layout.js';
import { COLD_MINES_LAYOUT, COLD_MINES_LEVEL } from '../shared/cold-mines-level.js';
import { loadLevel } from '../shared/level.js';

export function scenario(name = 'cold-mines') {
  if (name === 'first-chase') return { level: loadLevel(), chaseLayout: FIRST_CHASE_LAYOUT };
  if (name === 'cold-mines') {
    const level = { ...loadLevel(COLD_MINES_LEVEL), outdoors: COLD_MINES_LAYOUT.cold.outdoors };
    return { level, chaseLayout: COLD_MINES_LAYOUT };
  }
  throw new Error('VR_LEVEL must be either cold-mines or first-chase.');
}
