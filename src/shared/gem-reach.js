export const CHEST_GEM_HEIGHT = 0.95;

export function isGemInChest(gem) {
  return gem.mode === 'ground' && Math.hypot(gem.x - gem.anchor.x, gem.z - gem.anchor.z) <= 0.04;
}

export function handTouchesGem(from, to, gem) {
  const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z;
  const pathLength = dx * dx + dy * dy + dz * dz;
  const x = gem.x - from.x, y = CHEST_GEM_HEIGHT - from.y, z = gem.z - from.z;
  const along = pathLength ? Math.max(0, Math.min(1, (x * dx + y * dy + z * dz) / pathLength)) : 0;
  return Math.hypot(x - dx * along, y - dy * along, z - dz * along) <= 0.27;
}
