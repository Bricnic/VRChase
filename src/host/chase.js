import { createNavigation } from './navigation.js';
import { createRound } from './round.js';
import { createStash } from './stash.js';
import { createMonsters, MONSTER_LIMIT } from './monsters.js';
import { createColdSystem } from './cold.js';
import { createTrapSystem } from './traps.js';

const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export function createChase(level, tuning, layout, players, resetPlayer, initialTick = 0) {
  const { tickHz } = tuning;
  const treasure = createStash(layout);
  const bankTarget = treasure.count;
  const round = createRound({ durationTicks: Math.round(
    (layout.durationSeconds + Math.max(0, bankTarget - 1) * 60) * tickHz), bankTarget });
  const monsters = createMonsters(level, layout, tickHz);
  const navigation = createNavigation(level, { radius: layout.bruteRadius });
  const sight = createNavigation(level, { radius: 0 });
  const respawning = new Map();
  const protectedUntil = new Map();
  const injuries = new Map();
  const actions = new Map();
  const collapsed = new Set();
  const trapEvents = [];
  let revision = 0;
  let tick = initialTick;
  let setupUntil = null;
  let alert = null;
  const cold = layout.cold && createColdSystem(layout.cold, { tickHz });
  const traps = layout.trapZones && createTrapSystem(layout.trapZones, { tickHz, isClear: clearTrapPoint });

  function activePlayers() {
    return Array.from(players, ([id, { position }]) => ({ id, ...position, active: !respawning.has(id) }));
  }

  function isLive() {
    return setupUntil === null && round.snapshot().phase === 'live';
  }

  function clearTrapPoint(point) {
    if (!navigation.isWalkable(point)) return false;
    if (level.spawns.some(spawn => distance(point, spawn) < 1.6)) return false;
    if (distance(point, layout.exit) < layout.exit.radius || distance(point, layout.release) < 1.1) return false;
    if (layout.cold && distance(point, layout.cold.site) < 1.05) return false;
    return setupUntil !== null || activePlayers().every(player => distance(point, player) >= 1.1);
  }

  function start() {
    if (!round.start(players.size)) return false;
    treasure.reset();
    respawning.clear();
    protectedUntil.clear();
    injuries.clear();
    actions.clear();
    collapsed.clear();
    trapEvents.length = 0;
    cold?.reset();
    traps?.reset();
    monsters.reset();
    alert = null;
    for (const player of players.values()) resetPlayer(player);
    setupUntil = layout.trapZones ? tick + Math.ceil((layout.setupSeconds ?? 25) * tickHz) : null;
    revision++;
    return true;
  }

  function begin() {
    if (setupUntil === null) return false;
    setupUntil = null;
    revision++;
    return true;
  }

  function placeTrap(kind, point) {
    if (!traps || (setupUntil === null && !isLive()) || !traps.place(kind, point)) return false;
    revision++;
    return true;
  }

  function release() {
    if (!isLive() || monsters.snapshot().some(monster => monster.kind === 'brute')) return false;
    return placeMonster('brute', layout.release);
  }

  function placeMonster(kind, point) {
    if ((!isLive() && setupUntil === null) || !Number.isFinite(point?.x) || !Number.isFinite(point?.z)) return false;
    if (distance(point, layout.exit) < layout.exit.radius ||
        level.spawns.some(spawn => distance(spawn, point) < 1.8) ||
        activePlayers().some(player => player.active && distance(player, point) < 1.8)) return false;
    if (!monsters.place(kind, point)) return false;
    revision++;
    return true;
  }

  function queueAction(id, action) {
    if (!isLive() || respawning.has(id) || !players.has(id)) return false;
    actions.set(id, action);
    return true;
  }

  function remove(id) {
    const player = players.get(id);
    if (player && treasure.drop(id, player.position)) revision++;
    if (cold) revision++;
    cold?.remove(id);
    collapsed.delete(id);
    respawning.delete(id);
    protectedUntil.delete(id);
    injuries.delete(id);
    actions.delete(id);
  }

  function returnHunters() {
    for (const [id, deadline] of respawning) {
      if (tick < deadline) continue;
      respawning.delete(id);
      const player = players.get(id);
      if (!player) continue;
      resetPlayer(player);
      if (collapsed.delete(id)) cold?.restore(id);
      protectedUntil.set(id, tick + Math.ceil(layout.graceSeconds * tickHz));
      revision++;
    }
  }

  function applyActions() {
    // Stable player order resolves simultaneous attempts at the same item.
    for (const [id, { position }] of players) {
      const action = actions.get(id);
      if (action === 'interact') {
        const pickedUp = treasure.pickUp(id, position);
        if (pickedUp || cold?.tryLight(id, activePlayers())) revision++;
      }
      if (action === 'drop-treasure' && treasure.drop(id, position)) revision++;
      if (action === 'flail' && monsters.flail({ id, ...position }, tick)) revision++;
    }
    actions.clear();
  }

  function touchGem(id, { gemId, from, to }) {
    const player = players.get(id);
    if (!player || !isLive() || respawning.has(id) || typeof gemId !== 'string') return false;
    const valid = point => point && [point.x, point.y, point.z].every(Number.isFinite) &&
      point.y >= 0 && point.y <= 2.6 && distance(point, player.position) <= 1.9 &&
      sight.canSee(player.position, point);
    if (!valid(from) || !valid(to) || Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z) > 0.9) return false;
    if (!treasure.touch(id, { gemId, from, to })) return false;
    revision++;
    return true;
  }

  function downHunter(id, position) {
    treasure.drop(id, position);
    injuries.delete(id);
    respawning.set(id, tick + Math.ceil(layout.respawnSeconds * tickHz));
    revision++;
  }

  function updateMonsters() {
    const fire = cold?.snapshot().fire;
    const participants = activePlayers().map(player => ({
      ...player, protected: (protectedUntil.get(player.id) ?? 0) > tick,
    }));
    const hits = monsters.step(tick, participants, alert?.point, fire?.beacon ? fire : null);
    if (monsters.bark()?.tick === tick) revision++;
    for (const { id, kind } of hits) {
      if (respawning.has(id)) continue;
      if (kind === 'skeleton') {
        const damage = (injuries.get(id) ?? 0) + 1;
        if (damage < 3) {
          injuries.set(id, damage);
          revision++;
          continue;
        }
      }
      if (round.recordCatch()) downHunter(id, players.get(id).position);
    }
  }

  function updateCold() {
    if (!cold) return;
    const fire = cold.snapshot().fire;
    for (const id of cold.step(activePlayers())) {
      const player = players.get(id);
      if (!player || respawning.has(id)) continue;
      collapsed.add(id);
      downHunter(id, player.position);
    }
    const changed = cold.snapshot().fire;
    if (changed.mode !== fire.mode || changed.beacon !== fire.beacon) revision++;
  }

  function updateTraps() {
    if (alert && tick >= alert.expires) {
      alert = null;
      revision++;
    }
    if (!traps) return;
    for (const event of traps.step(activePlayers())) {
      trapEvents.push({ ...event, tick });
      if (event.kind === 'alarm') {
        const hunter = players.get(event.playerId);
        alert = { point: { ...(hunter?.position ?? event) }, expires: tick + Math.ceil(8 * tickHz) };
      }
      revision++;
    }
  }

  function step(nextTick) {
    tick = nextTick;
    if (setupUntil !== null && tick >= setupUntil) begin();
    // Finish pending respawns even if another hunter just ended the round.
    returnHunters();
    if (!isLive()) return;
    applyActions();
    updateTraps();
    updateMonsters();
    updateCold();
    for (const [id, { position }] of players) {
      if (!respawning.has(id) && treasure.bank(id, position)) {
        round.recordBank();
        revision++;
        if (round.snapshot().phase === 'results') return;
      }
    }
    round.step();
    if (round.snapshot().phase === 'results') revision++;
  }

  function snapshot() {
    const treasures = treasure.snapshot(players);
    const { anchor, x, z, mode, carrierId } = treasures[0];
    const creatures = monsters.snapshot();
    return {
      round: setupUntil !== null
        ? { ...round.snapshot(), phase: 'setup', ticksRemaining: Math.max(0, setupUntil - tick) }
        : round.snapshot(),
      treasure: { x, z, mode, carrierId },
      brute: creatures.find(monster => monster.kind === 'brute') ?? null,
      monsters: creatures,
      monsterLimit: MONSTER_LIMIT,
      bark: monsters.bark(),
      injuries: Object.fromEntries(injuries),
      treasures,
      bankTarget,
      exit: { ...layout.exit },
      treasureAnchor: anchor,
      respawning: [...respawning.keys()],
      tickHz,
      revision,
      ...(cold ? { cold: { ...cold.snapshot(), collapsed: [...collapsed] } } : {}),
      ...(traps ? { traps: traps.snapshot(), trapZones: layout.trapZones, trapEvents: [...trapEvents] } : {}),
      ...(alert ? { alert: { x: alert.point.x, z: alert.point.z } } : {}),
    };
  }

  const speedFactor = id => isLive() ? (traps?.speedFactor(id) ?? 1) : 1;
  return {
    start, begin, release, placeTrap, placeMonster, queueAction, touchGem, remove, step, snapshot, speedFactor,
    canMove: id => setupUntil === null && !respawning.has(id),
    joiningLocked: () => round.snapshot().phase === 'live',
  };
}
