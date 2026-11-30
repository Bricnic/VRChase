export function advancePosition(position, move, level, tuning, seconds) {
  const { yaw, strafe, forward } = move;
  const distance = tuning.walkSpeed * seconds;
  const cosine = Math.cos(yaw);
  const sine = Math.sin(yaw);
  const dx = (strafe * cosine - forward * sine) * distance;
  const dz = (-strafe * sine - forward * cosine) * distance;
  const radius = tuning.playerRadius;
  const { bounds, obstacles } = level;
  let x = Math.min(bounds.maxX - radius, Math.max(bounds.minX + radius, position.x + dx));
  for (const box of obstacles) {
    if (Math.abs(position.z - box.z) >= box.depth / 2 + radius) continue;
    const left = box.x - box.width / 2 - radius;
    const right = box.x + box.width / 2 + radius;
    if (dx > 0 && position.x <= left && x > left) x = left;
    if (dx < 0 && position.x >= right && x < right) x = right;
  }
  let z = Math.min(bounds.maxZ - radius, Math.max(bounds.minZ + radius, position.z + dz));
  for (const box of obstacles) {
    if (Math.abs(x - box.x) >= box.width / 2 + radius) continue;
    const near = box.z - box.depth / 2 - radius;
    const far = box.z + box.depth / 2 + radius;
    if (dz > 0 && position.z <= near && z > near) z = near;
    if (dz < 0 && position.z >= far && z < far) z = far;
  }
  return { x, z, yaw };
}
