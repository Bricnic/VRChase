import './mine-controls.css';
import { hunterLabel } from '../shared/hunter-names.js';

const PHASES = new Set(['lobby', 'setup', 'live', 'results']);
const TRAP_KINDS = ['alarm', 'snare'];
const FIRE_MODES = new Set(['unlit', 'lighting', 'lit', 'cooldown']);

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

function setHidden(el, hidden) {
  if (!el) return;
  if (hidden) el.setAttribute('hidden', '');
  else if (typeof el.removeAttribute === 'function') el.removeAttribute('hidden');
  el.hidden = Boolean(hidden);
}

function trapLabel(kind) {
  if (kind === 'alarm') return 'Alarm';
  if (kind === 'snare') return 'Snare';
  return String(kind);
}

function buildInstructions(ctx, selected) {
  if (!ctx.hasCold) return '';
  if (!ctx.isSetup && !ctx.isLive) {
    return 'Cold Mines tools idle. Traps can be placed during setup or live play.';
  }
  if (selected && !ctx.used.has(selected)) {
    const label = trapLabel(selected);
    if (ctx.isSetup) return `Placing ${label}: click the map inside a trap zone, then press Begin chase.`;
    return `Placing ${label}: click the map inside a trap zone to place it live.`;
  }
  const remaining = TRAP_KINDS.filter((kind) => !ctx.used.has(kind));
  if (remaining.length === 0) {
    return ctx.isSetup ? 'Both traps placed. Press Begin chase when ready.' : 'Both traps placed.';
  }
  if (remaining.length === 1) {
    const label = trapLabel(remaining[0]);
    if (ctx.isSetup) return `Place the ${label} trap: select it, then click the map. Press Begin chase when ready.`;
    return `Select ${label} to place it live, then click the map.`;
  }
  if (ctx.isSetup) return 'Select Alarm or Snare, then click the map to place it. Press Begin chase when ready.';
  return 'Select Alarm or Snare, then click the map to place it live.';
}

function fireModeOf(fire) {
  return fire && FIRE_MODES.has(fire.mode) ? fire.mode : 'unknown';
}

function fireTextOf(fire) {
  if (!fire || typeof fire !== 'object') return 'Fire: unknown';
  const mode = fireModeOf(fire);
  let text = `Fire: ${mode}`;
  if (mode === 'lighting' && Number.isFinite(fire.progress)) {
    const pct = Math.max(0, Math.min(100, Math.round(fire.progress * 100)));
    text += ` ${pct}%`;
  }
  if (fire.beacon === true) text += ' \u00b7 beacon';
  return text;
}

function heatEntriesOf(cold) {
  const heat = cold && typeof cold === 'object' ? cold.heat : null;
  if (!heat || typeof heat !== 'object' || Array.isArray(heat)) return [];
  return Object.entries(heat).sort(([a], [b]) => Number(a) - Number(b) || a.localeCompare(b));
}

export function mountMineControls(container, handlers = {}) {
  if (!container) throw new Error('mountMineControls requires a container element');
  const doc = getDocument(container);
  if (!doc) throw new Error('mountMineControls requires a DOM document');
  const { onBegin, onTrapKind } = handlers ?? {};

  container.innerHTML = '';

  const root = doc.createElement('section');
  root.className = 'mine-controls';
  root.setAttribute('data-phase', 'unknown');

  const title = doc.createElement('h2');
  title.className = 'mine-controls__title';
  title.textContent = 'Mine controls';

  const beginButton = doc.createElement('button');
  beginButton.className = 'mine-controls__button mine-controls__begin';
  beginButton.type = 'button';
  beginButton.textContent = 'Begin chase';

  const traps = doc.createElement('div');
  traps.className = 'mine-controls__traps';

  const trapButtons = new Map();
  for (const kind of TRAP_KINDS) {
    const button = doc.createElement('button');
    button.className = `mine-controls__button mine-controls__trap mine-controls__trap--${kind}`;
    button.type = 'button';
    button.textContent = trapLabel(kind);
    button.setAttribute('data-kind', kind);
    button.setAttribute('data-used', 'false');
    button.setAttribute('aria-pressed', 'false');
    traps.appendChild(button);
    trapButtons.set(kind, button);
  }

  const instructionsEl = doc.createElement('p');
  instructionsEl.className = 'mine-controls__instructions';
  instructionsEl.setAttribute('role', 'status');
  instructionsEl.setAttribute('aria-live', 'polite');

  const fireEl = doc.createElement('p');
  fireEl.className = 'mine-controls__fire';
  fireEl.setAttribute('data-mode', 'unknown');

  const heatWrap = doc.createElement('div');
  heatWrap.className = 'mine-controls__heat';

  const heatTitle = doc.createElement('h3');
  heatTitle.className = 'mine-controls__heat-title';
  heatTitle.textContent = 'Hunter heat';

  const heatList = doc.createElement('ul');
  heatList.className = 'mine-controls__heat-list';

  heatWrap.appendChild(heatTitle);
  heatWrap.appendChild(heatList);

  root.appendChild(title);
  root.appendChild(beginButton);
  root.appendChild(traps);
  root.appendChild(instructionsEl);
  root.appendChild(fireEl);
  root.appendChild(heatWrap);
  container.appendChild(root);

  let destroyed = false;
  let selected = null;
  let ctx = { hasCold: false, phase: 'unknown', isSetup: false, isLive: false, used: new Set() };

  function renderTraps() {
    for (const [kind, button] of trapButtons) {
      const available = ctx.hasCold && (ctx.isSetup || ctx.isLive) && !ctx.used.has(kind);
      setDisabled(button, !available);
      button.setAttribute('data-used', ctx.used.has(kind) ? 'true' : 'false');
      button.setAttribute('aria-pressed', selected === kind ? 'true' : 'false');
    }
  }

  function renderInstructions() {
    instructionsEl.textContent = buildInstructions(ctx, selected);
  }

  function renderFire(cold) {
    const fire = cold && typeof cold === 'object' && cold.fire && typeof cold.fire === 'object'
      ? cold.fire
      : null;
    fireEl.setAttribute('data-mode', fireModeOf(fire));
    fireEl.textContent = fireTextOf(fire);
  }

  function renderHeat(cold, players) {
    heatList.innerHTML = '';
    const entries = heatEntriesOf(cold);
    if (entries.length === 0) {
      const empty = doc.createElement('li');
      empty.className = 'mine-controls__heat-item mine-controls__heat-item--empty';
      empty.textContent = 'No hunter heat yet.';
      heatList.appendChild(empty);
      return;
    }
    for (const [id, value] of entries) {
      const label = hunterLabel(players.find(player => player.id === id) ?? { id });
      const item = doc.createElement('li');
      const low = Number.isFinite(value) && value < 25;
      item.className = low
        ? 'mine-controls__heat-item mine-controls__heat-item--low'
        : 'mine-controls__heat-item';
      item.textContent = Number.isFinite(value)
        ? `${label}: ${Math.round(value)}%${low ? ' \u00b7 low' : ''}`
        : `${label}: \u2014`;
      heatList.appendChild(item);
    }
  }

  beginButton.addEventListener('click', () => {
    if (destroyed || beginButton.disabled) return;
    if (typeof onBegin === 'function') onBegin();
  });

  for (const [kind, button] of trapButtons) {
    button.addEventListener('click', () => {
      if (destroyed || button.disabled) return;
      selected = selected === kind ? null : kind;
      renderTraps();
      renderInstructions();
      if (typeof onTrapKind === 'function') onTrapKind(selected);
    });
  }

  function update(snapshot) {
    if (destroyed) return;
    const data = snapshot && typeof snapshot === 'object' ? snapshot : null;
    const chase = data && data.chase && typeof data.chase === 'object' ? data.chase : null;
    const round = chase && chase.round && typeof chase.round === 'object' ? chase.round : null;
    const phase = round && PHASES.has(round.phase) ? round.phase : 'unknown';
    const hasCold = Boolean(chase && chase.cold);
    const cold = chase && chase.cold && typeof chase.cold === 'object' ? chase.cold : null;
    const used = new Set();
    const trapList = chase && Array.isArray(chase.traps) ? chase.traps : [];
    for (const trap of trapList) {
      if (trap && (trap.kind === 'alarm' || trap.kind === 'snare')) used.add(trap.kind);
    }

    const isSetup = phase === 'setup';
    const isLive = phase === 'live';
    ctx = { hasCold, phase, isSetup, isLive, used };

    // A selected kind that is no longer placeable clears silently; the manager
    // already observes traps and phase, so no extra onTrapKind(null) is sent.
    if (selected && (!hasCold || (!isSetup && !isLive) || used.has(selected))) selected = null;

    setHidden(root, !hasCold);
    root.setAttribute('data-phase', phase);
    setDisabled(beginButton, !(hasCold && isSetup));
    renderTraps();
    renderFire(cold);
    renderHeat(cold, Array.isArray(snapshot?.players) ? snapshot.players : []);
    renderInstructions();
  }

  function destroy() {
    if (destroyed) return;
    destroyed = true;
    selected = null;
    if (typeof root.remove === 'function') {
      try { root.remove(); } catch { /* already detached */ }
    } else if (typeof container.removeChild === 'function') {
      try { container.removeChild(root); } catch { /* already detached */ }
    }
  }

  update(null);

  return { update, destroy, clearSelection() {
    selected = null;
    renderTraps();
    renderInstructions();
  } };
}
