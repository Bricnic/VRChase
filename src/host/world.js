import { advancePosition } from '../shared/movement.js';
import { parseMove } from '../shared/protocol.js';

export function createWorld(level, tuning) {
  const players = new Map();
  const stepSeconds = 1 / tuning.tickHz;
  const timeoutTicks = Math.max(1, Math.ceil(tuning.inputTimeoutMs * tuning.tickHz / 1000));
  let tick = 0;

  function addPlayer(id) {
    if (players.has(id) || players.size >= tuning.maxHunters) return false;
    const used = new Set([...players.values()].map(player => player.slot));
    let slot = 0;
    while (used.has(slot)) slot++;
    const spawn = level.spawns[slot % level.spawns.length];
    players.set(id, { slot, position: { ...spawn }, ackSeq: 0, move: null, receivedTick: 0 });
    return true;
  }

  function queueMove(id, value) {
    const player = players.get(id);
    const move = parseMove(value);
    if (!player || !move || move.seq <= (player.move?.seq ?? 0)) return false;
    player.move = move;
    player.receivedTick = tick;
    return true;
  }

  function step() {
    tick++;
    for (const player of players.values()) {
      if (!player.move || tick - player.receivedTick > timeoutTicks) continue;
      player.position = advancePosition(player.position, player.move, level, tuning, stepSeconds);
      player.ackSeq = player.move.seq;
    }
  }

  function snapshot() {
    return {
      tick,
      players: Array.from(players, ([id, player]) => ({
        id, ...player.position, ackSeq: player.ackSeq,
      })),
    };
  }

  return { addPlayer, removePlayer: id => players.delete(id), queueMove, step, snapshot };
}
