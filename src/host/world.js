import { advancePosition } from '../shared/movement.js';
import { parseMove } from '../shared/protocol.js';
import { createChase } from './chase.js';
import { moveDungeonPiece } from './dungeon.js';

export function createWorld(level, tuning, chaseLayout) {
  const players = new Map();
  const stepSeconds = 1 / tuning.tickHz;
  const timeoutTicks = Math.max(1, Math.ceil(tuning.inputTimeoutMs * tuning.tickHz / 1000));
  let tick = 0;
  let chase = chaseLayout && createChase(level, tuning, chaseLayout, players, resetPlayer);
  let layoutRevision = 0;

  function resetPlayer(player) {
    player.position = { ...level.spawns[player.slot % level.spawns.length] };
    player.move = null;
    player.receivedTick = tick;
  }

  function addPlayer(id, name = '', avatar = 'male') {
    if (players.has(id) || players.size >= tuning.maxHunters) return false;
    const used = new Set([...players.values()].map(player => player.slot));
    let slot = 0;
    while (used.has(slot)) slot++;
    const spawn = level.spawns[slot % level.spawns.length];
    players.set(id, { slot, name, avatar, position: { ...spawn }, ackSeq: 0, newestSeq: 0, move: null, receivedTick: 0 });
    return true;
  }

  function queueMove(id, value) {
    const player = players.get(id);
    const move = parseMove(value);
    if (!player || !move || move.seq <= player.newestSeq || chase?.canMove(id) === false) return false;
    player.move = move;
    player.newestSeq = move.seq;
    player.receivedTick = tick;
    return true;
  }

  function step() {
    tick++;
    for (const [id, player] of players) {
      if (!player.move || tick - player.receivedTick > timeoutTicks || chase?.canMove(id) === false) continue;
      const speedFactor = chase?.speedFactor(id) ?? 1;
      player.position = advancePosition(player.position, player.move, level, tuning, stepSeconds * speedFactor);
      player.ackSeq = player.move.seq;
    }
    chase?.step(tick);
  }

  function snapshot() {
    return {
      tick,
      ...(layoutRevision ? { level, layoutRevision } : {}),
      players: Array.from(players, ([id, player]) => {
        const speedFactor = chase?.speedFactor(id) ?? 1;
        return { id, ...player.position, ackSeq: player.ackSeq, ...(player.name ? { name: player.name } : {}),
          ...(player.avatar === 'female' ? { avatar: player.avatar } : {}),
          ...(speedFactor === 1 ? {} : { speedFactor }) };
      }),
      ...(chase ? { chase: chase.snapshot() } : {}),
    };
  }

  function removePlayer(id) {
    chase?.remove(id);
    return players.delete(id);
  }

  function editDungeon(move) {
    if (chase?.snapshot().round.phase !== 'lobby') return 'The dungeon can only be edited before the first round.';
    const result = moveDungeonPiece(level, chaseLayout, move, tuning.playerRadius);
    if (result.error) return result.error;
    level = result.level;
    chaseLayout = result.layout;
    layoutRevision++;
    chase = createChase(level, tuning, chaseLayout, players, resetPlayer, tick);
    if (move.kind === 'spawn') {
      for (const player of players.values()) {
        if (player.slot % level.spawns.length === move.id) resetPlayer(player);
      }
    } else if (move.kind === 'wall') {
      const wall = level.obstacles.find(obstacle => obstacle.id === move.id);
      for (const player of players.values()) {
        const { x, z } = player.position;
        if (Math.abs(x - wall.x) < wall.width / 2 + tuning.playerRadius &&
            Math.abs(z - wall.z) < wall.depth / 2 + tuning.playerRadius) resetPlayer(player);
      }
    }
    return null;
  }

  return {
    addPlayer, removePlayer, queueMove, step, snapshot, editDungeon,
    get chase() { return chase; },
    get level() { return level; },
    get layoutRevision() { return layoutRevision; },
  };
}
