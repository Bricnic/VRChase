export function createDelta(base, current) {
  const previous = new Map(base.players.map(player => [player.id, player]));
  const players = current.players.filter(player => {
    const old = previous.get(player.id);
    previous.delete(player.id);
    return !old || player.x !== old.x || player.z !== old.z ||
      player.yaw !== old.yaw || player.ackSeq !== old.ackSeq || player.speedFactor !== old.speedFactor ||
      player.name !== old.name || player.avatar !== old.avatar;
  });
  return { type: 'delta', baseTick: base.tick, tick: current.tick, players, removed: [...previous.keys()],
    ...(current.chase ? { chase: current.chase } : {}),
  };
}

export function projectForHunter(message) {
  const snapshot = message.type === 'snapshot' ? message.snapshot : null;
  const chase = snapshot?.chase ?? message.chase;
  if (!chase?.traps) return message;
  const { trapZones, alert, ...visible } = chase;
  return snapshot ? { ...message, snapshot: { ...snapshot, chase: visible } } : { ...message, chase: visible };
}

// Deltas refer to the last complete checkpoint. Losing one delta cannot corrupt subsequent deltas.
export function createSnapshotReceiver() {
  let base = null;
  let latestTick = -1;
  return function receive(message) {
    if (message.type === 'snapshot') {
      const data = message.snapshot;
      if (data.tick < latestTick) return null;
      base = data;
      latestTick = data.tick;
      return data;
    }
    if (message.type !== 'delta' || !base || message.baseTick !== base.tick || message.tick <= latestTick) {
      return null;
    }
    const players = new Map(base.players.map(player => [player.id, player]));
    for (const id of message.removed) players.delete(id);
    for (const player of message.players) players.set(player.id, player);
    latestTick = message.tick;
    return {
      tick: message.tick, players: [...players.values()],
      ...(base.level ? { level: base.level, layoutRevision: base.layoutRevision } : {}),
      ...(message.chase ? { chase: message.chase } : {}),
    };
  };
}
