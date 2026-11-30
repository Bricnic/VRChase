import './chase-controls.css';
import { MIN_HUNTERS } from '../shared/chase-layout.js';

const PHASES = new Set(['lobby', 'setup', 'live', 'results']);
const DEFAULT_TICK_HZ = 20;

function getDocument(container) {
  if (container?.ownerDocument) return container.ownerDocument;
  if (typeof document !== 'undefined') return document;
  return null;
}

function setDisabled(el, disabled) {
  if (!el) return;
  el.disabled = Boolean(disabled);
  if (disabled) el.setAttribute('disabled', '');
  else if (typeof el.removeAttribute === 'function') el.removeAttribute('disabled');
}

function formatTime(ticksRemaining, tickHz) {
  if (!Number.isFinite(ticksRemaining) || !Number.isFinite(tickHz) || tickHz <= 0) return '--:--';
  const totalSeconds = Math.max(0, Math.ceil(Math.max(0, Math.floor(ticksRemaining)) / tickHz));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

function outcomeText(winner, reason) {
  if (winner === 'hunters') {
    if (reason === 'banked') return 'Hunters win \u2013 treasure banked.';
    if (reason === 'timeout') return 'Hunters win \u2013 time expired.';
    return 'Hunters win.';
  }
  if (winner === 'dm') {
    if (reason === 'timeout') return 'Dungeon Master wins \u2013 time expired.';
    if (reason === 'banked') return 'Dungeon Master wins \u2013 treasure banked.';
    return 'Dungeon Master wins.';
  }
  if (reason === 'banked') return 'Treasure banked.';
  if (reason === 'timeout') return 'Time expired.';
  return 'Round over.';
}

export function mountChaseControls(container, handlers = {}) {
  if (!container) throw new Error('mountChaseControls requires a container element');
  const doc = getDocument(container);
  if (!doc) throw new Error('mountChaseControls requires a DOM document');
  const { onStart, onSpawn, onMonsterKind } = handlers ?? {};

  container.innerHTML = '';

  const root = doc.createElement('section');
  root.className = 'chase-controls';
  root.setAttribute('data-phase', 'unknown');

  const title = doc.createElement('h2');
  title.className = 'chase-controls__title';
  title.textContent = 'Dungeon Master controls';

  const statusEl = doc.createElement('p');
  statusEl.className = 'chase-controls__status';

  const timerEl = doc.createElement('p');
  timerEl.className = 'chase-controls__timer';

  const resultEl = doc.createElement('p');
  resultEl.className = 'chase-controls__result';
  resultEl.setAttribute('role', 'status');
  resultEl.setAttribute('aria-live', 'polite');

  const actions = doc.createElement('div');
  actions.className = 'chase-controls__actions';

  const startButton = doc.createElement('button');
  startButton.className = 'chase-controls__button chase-controls__start';
  startButton.type = 'button';
  startButton.textContent = 'Start round';

  const spawnButton = doc.createElement('button');
  spawnButton.className = 'chase-controls__button chase-controls__spawn';
  spawnButton.type = 'button';
  spawnButton.textContent = onMonsterKind ? 'Place monster' : 'Release brute';
  const monster = doc.createElement('select');
  monster.className = 'chase-controls__species';
  monster.setAttribute('aria-label', 'Monster type');
  for (const [kind, name] of [['brute', 'Brute'], ['dog', 'Frost hound'], ['skeleton', 'Skeleton']]) {
    const option = doc.createElement('option');
    option.value = kind;
    option.textContent = name;
    monster.appendChild(option);
  }
  monster.value = 'brute';

  actions.appendChild(startButton);
  actions.appendChild(spawnButton);

  root.appendChild(title);
  root.appendChild(statusEl);
  root.appendChild(timerEl);
  root.appendChild(resultEl);
  if (onMonsterKind) root.appendChild(monster);
  root.appendChild(actions);
  container.appendChild(root);

  let destroyed = false;
  let placing = false;

  function setMonsterPlacement(active) {
    placing = active;
    if (!onMonsterKind) return;
    spawnButton.setAttribute('aria-pressed', String(active));
    spawnButton.textContent = active ? 'Cancel placement' : 'Place monster';
  }

  startButton.addEventListener('click', () => {
    if (destroyed || startButton.disabled) return;
    if (typeof onStart === 'function') onStart();
  });

  spawnButton.addEventListener('click', () => {
    if (destroyed || spawnButton.disabled) return;
    if (onMonsterKind) {
      setMonsterPlacement(!placing);
      onMonsterKind(placing ? monster.value : null);
    } else if (typeof onSpawn === 'function') onSpawn();
  });
  monster.addEventListener('change', () => { if (placing) onMonsterKind(monster.value); });

  function update(snapshot) {
    if (destroyed) return;
    const data = snapshot && typeof snapshot === 'object' ? snapshot : null;
    const players = data && Array.isArray(data.players) ? data.players : [];
    const hunterCount = players.length;
    const chase = data && data.chase && typeof data.chase === 'object' ? data.chase : null;
    const round = chase && chase.round && typeof chase.round === 'object' ? chase.round : null;
    const phase = round && PHASES.has(round.phase) ? round.phase : 'unknown';
    const brute = chase ? (chase.brute ?? null) : null;
    const spawned = brute !== null && brute !== undefined;
    const tickHz = chase && Number.isFinite(chase.tickHz) && chase.tickHz > 0
      ? chase.tickHz
      : DEFAULT_TICK_HZ;
    const ticksRemaining = round && Number.isFinite(round.ticksRemaining)
      ? Math.max(0, Math.floor(round.ticksRemaining))
      : null;
    const banked = round && Number.isFinite(round.banked) ? round.banked : 0;
    const catches = round && Number.isFinite(round.catches) ? round.catches : 0;
    const roundId = round && (Number.isFinite(round.id) || typeof round.id === 'string')
      ? round.id
      : null;

    const canStart = (phase === 'lobby' || phase === 'results') && hunterCount >= MIN_HUNTERS;
    const placedCount = chase?.monsters?.length ?? 0;
    const canSpawn = onMonsterKind ? (phase === 'setup' || phase === 'live') && placedCount < chase?.monsterLimit
      : phase === 'live' && !spawned;

    root.setAttribute('data-phase', phase);
    startButton.textContent = phase === 'results' ? 'Play again' : 'Start round';
    setDisabled(startButton, !canStart);
    setDisabled(spawnButton, !canSpawn);
    setDisabled(monster, !canSpawn);

    const hunterText = hunterCount === 0
      ? 'No hunters connected'
      : hunterCount === 1
        ? '1 hunter connected'
        : `${hunterCount} hunters connected`;
    statusEl.textContent = onMonsterKind && chase ? `${hunterText} · Monsters ${placedCount}/${chase.monsterLimit}`
      : `${hunterText} \u00b7 ${spawned ? 'Brute released' : 'Brute waiting'}`;
    timerEl.textContent = `Time remaining: ${formatTime(ticksRemaining, tickHz)}`;

    if (phase === 'lobby') {
      resultEl.textContent = canStart
        ? 'Ready to start.'
        : 'Waiting for a hunter.';
    } else if (phase === 'setup') {
      resultEl.textContent = placing ? 'Click clear floor on the map.' : 'Place monsters and traps before the hunt begins.';
    } else if (phase === 'live') {
      const prefix = roundId !== null ? `Round ${roundId} live.` : 'Round live.';
      const detail = onMonsterKind ? (placing ? ' Click clear floor on the map.' : '') :
        (spawned ? ' Brute released.' : ' Brute waiting to release.');
      resultEl.textContent = `${prefix}${detail} Banked: ${banked}${chase?.bankTarget > 1 ? '/' + chase.bankTarget : ''} · Catches: ${catches}.`;
    } else if (phase === 'results') {
      const prefix = roundId !== null ? `Round ${roundId}: ` : '';
      resultEl.textContent = `${prefix}${outcomeText(round?.winner ?? null, round?.reason ?? null)} Banked: ${banked} \u00b7 Catches: ${catches}.`;
    } else {
      resultEl.textContent = 'Waiting for round data.';
    }
  }

  function destroy() {
    if (destroyed) return;
    destroyed = true;
    if (typeof root.remove === 'function') {
      try { root.remove(); } catch { /* already detached */ }
    } else if (typeof container.removeChild === 'function') {
      try { container.removeChild(root); } catch { /* already detached */ }
    }
  }

  update(null);

  return { update, setMonsterPlacement, destroy };
}
