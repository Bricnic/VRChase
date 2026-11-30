export const PROTOCOL_VERSION = 3;

export function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// A positive forward axis drives movement along the hunter's facing direction.
// Yaw is in radians, with zero facing negative Z and positive yaw turning left.
export function parseMove(value) {
  if (!isRecord(value) || !Number.isSafeInteger(value.seq) || value.seq < 1 ||
      !Number.isFinite(value.strafe) || !Number.isFinite(value.forward) ||
      !Number.isFinite(value.yaw) || Math.abs(value.yaw) > Math.PI) return null;
  const scale = Math.max(1, Math.hypot(value.strafe, value.forward));
  if (!Number.isFinite(scale)) return null;
  return {
    seq: value.seq,
    strafe: value.strafe / scale,
    forward: value.forward / scale,
    yaw: value.yaw,
  };
}
