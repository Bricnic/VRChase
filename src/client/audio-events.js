// Derives audio from consecutive snapshots. Pure and side-effect free so the
// mapping from game state to sound is unit-testable; callers rate-limit and
// play through the audio engine.

import { chaseLevelFor, fireLevelFor, HUNTED_ON } from './audio.js';

function carriedBy(treasures, id) {
  return (treasures ?? []).some(treasure => treasure && treasure.carrierId === id);
}

function newlyCarriedBy(previous, next, id) {
  const was = new Set((previous ?? []).filter(item => item && item.carrierId)
    .map(item => `${item.anchor ?? ''}:${item.carrierId}`));
  return (next ?? []).some(item => item && item.carrierId === id &&
    !was.has(`${item.anchor ?? ''}:${item.carrierId}`));
}

function droppedBy(previous, next, id) {
  return carriedBy(previous, id) && !carriedBy(next, id);
}

function newlyListed(previous, next, id) {
  return Array.isArray(next) && next.includes(id) &&
    !(Array.isArray(previous) && previous.includes(id));
}

export function deriveSnapshotAudio(previous, snapshot, ownId = null) {
  const chase = snapshot?.chase ?? null;
  const prevChase = previous?.chase ?? null;
  const players = Array.isArray(snapshot?.players) ? snapshot.players : [];
  const prevPlayers = Array.isArray(previous?.players) ? previous.players : [];
  const own = ownId == null ? null : players.find(player => player?.id === ownId) ?? null;
  const prevOwn = ownId == null ? null : prevPlayers.find(player => player?.id === ownId) ?? null;
  const events = [];

  if (prevChase && chase) {
    const phase = chase.round?.phase;
    const prevPhase = prevChase.round?.phase;
    if (phase !== prevPhase) {
      if (phase === 'setup') events.push({ name: 'roundstart' });
      else if (phase === 'live') events.push({ name: 'begin' });
      else if (phase === 'results') {
        events.push({ name: chase.round?.winner === 'hunters' ? 'win' : 'lose' });
      }
    }
    if (Number.isFinite(chase.round?.banked) && Number.isFinite(prevChase.round?.banked) &&
        chase.round.banked > prevChase.round.banked) {
      events.push({ name: 'bank' });
    }
    if (prevChase.cold?.fire?.mode !== 'lit' && chase.cold?.fire?.mode === 'lit') {
      events.push({ name: 'ignite' });
    }
    if (ownId != null && own) {
      if (newlyCarriedBy(prevChase.treasures, chase.treasures, ownId)) events.push({ name: 'pickup' });
      if (droppedBy(prevChase.treasures, chase.treasures, ownId)) events.push({ name: 'drop' });
      if (newlyListed(prevChase.respawning, chase.respawning, ownId) ||
          newlyListed(prevChase.cold?.collapsed, chase.cold?.collapsed, ownId)) {
        events.push({ name: 'caught' });
      }
      const hits = chase.injuries?.[ownId] ?? 0;
      const prevHits = prevChase.injuries?.[ownId] ?? 0;
      if (Number.isFinite(hits) && hits > prevHits) events.push({ name: 'hit' });
      for (const player of players) {
        if (!player || player.id === ownId) continue;
        if (newlyCarriedBy(prevChase.treasures, chase.treasures, player.id)) {
          events.push({ name: 'pickup', gain: 0.5 });
        }
        if (newlyListed(prevChase.respawning, chase.respawning, player.id)) {
          events.push({ name: 'caught', gain: 0.45 });
        }
      }
    }
    const before = new Set(prevPlayers.map(player => player?.id).filter(id => id != null));
    for (const player of players) {
      if (player?.id != null && player.id !== ownId && !before.has(player.id)) {
        events.push({ name: 'confirm', gain: 0.5 });
      }
    }
  }

  // Continuous beds. The host follows the hottest pursuit across hunters.
  const subjects = ownId == null ? players : own ? [own] : [];
  const prevSubjects = ownId == null ? prevPlayers : prevOwn ? [prevOwn] : [];
  let level = 0;
  let prevLevel = 0;
  for (const subject of subjects) {
    level = Math.max(level, chaseLevelFor(chase?.monsters, subject));
  }
  for (const subject of prevSubjects) {
    prevLevel = Math.max(prevLevel, chaseLevelFor(prevChase?.monsters, subject));
  }
  return {
    events,
    chase: { level, newlyHunted: level > HUNTED_ON && prevLevel <= HUNTED_ON },
    fire: fireLevelFor(chase?.cold?.fire, own),
  };
}
