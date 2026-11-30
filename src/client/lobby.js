import './lobby.css';
import { MAX_HUNTER_NAME_LENGTH } from '../shared/hunter-names.js';

const CODE_PATTERN = /^[A-Z]{4}$/;
const EMPTY_CODE_MESSAGE = 'Enter a 4-letter room code.';
const MALFORMED_CODE_MESSAGE = 'Room codes are 4 letters (A-Z).';
const ROLES = new Set(['idle', 'host', 'hunter']);

const ROLE_LABELS = {
  idle: 'Not in a room',
  host: 'Hosting',
  hunter: 'Joined as hunter',
};

function normalizeCode(value) {
  return String(value ?? '').trim().toUpperCase();
}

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

export function mountLobby(container, handlers = {}) {
  if (!container) throw new Error('mountLobby requires a container element');
  const doc = getDocument(container);
  if (!doc) throw new Error('mountLobby requires a DOM document');
  const { onHost, onJoin, onEnterVr } = handlers ?? {};

  const state = {
    role: 'idle',
    code: '',
    attemptedCode: '',
    browserVersion: null,
    hostVersion: null,
    hunterLabel: '',
    message: '',
    canEnterVr: false,
    connecting: false,
  };

  container.innerHTML = '';

  const root = doc.createElement('div');
  root.className = 'vr-lobby';
  root.setAttribute('data-role', 'idle');

  const title = doc.createElement('h2');
  title.className = 'vr-lobby__title';
  title.textContent = 'VR Chase';

  const subtitle = doc.createElement('p');
  subtitle.className = 'vr-lobby__subtitle';
  subtitle.textContent = 'Host a room on desktop or join with a 4-letter code.';

  const roleBadge = doc.createElement('p');
  roleBadge.className = 'vr-lobby__role';
  roleBadge.textContent = ROLE_LABELS.idle;

  const actions = doc.createElement('div');
  actions.className = 'vr-lobby__actions';

  const hostButton = doc.createElement('button');
  hostButton.className = 'vr-lobby__button vr-lobby__host';
  hostButton.type = 'button';
  hostButton.textContent = 'Host game';

  const form = doc.createElement('form');
  form.className = 'vr-lobby__join';
  form.setAttribute('novalidate', '');

  const label = doc.createElement('label');
  label.className = 'vr-lobby__label';
  label.textContent = 'Room code ';

  const input = doc.createElement('input');
  input.className = 'vr-lobby__input';
  input.type = 'text';
  input.name = 'code';
  input.placeholder = 'ABCD';
  input.maxLength = 4;
  input.autocomplete = 'off';
  input.spellcheck = false;
  input.setAttribute('autocapitalize', 'characters');
  input.setAttribute('aria-label', 'Room code');
  label.appendChild(input);

  const nameLabel = doc.createElement('label');
  nameLabel.className = 'vr-lobby__label';
  nameLabel.textContent = 'Name (optional)';
  const nameInput = doc.createElement('input');
  nameInput.type = 'text';
  nameInput.name = 'name';
  nameInput.className = 'vr-lobby__input vr-lobby__name';
  nameInput.maxLength = MAX_HUNTER_NAME_LENGTH;
  nameInput.autocomplete = 'nickname';
  nameInput.setAttribute('aria-label', 'Name (optional)');
  nameLabel.appendChild(nameInput);

  const characterLabel = doc.createElement('label');
  characterLabel.className = 'vr-lobby__label vr-lobby__character-label';
  characterLabel.textContent = 'Character';
  const character = doc.createElement('select');
  character.className = 'vr-lobby__input vr-lobby__name vr-lobby__character';
  character.setAttribute('aria-label', 'Character');
  for (const [value, label] of [['male', 'Male hunter'], ['female', 'Female hunter']]) {
    const option = doc.createElement('option');
    option.value = value;
    option.textContent = label;
    character.appendChild(option);
  }
  character.value = 'male';
  characterLabel.appendChild(character);

  const joinButton = doc.createElement('button');
  joinButton.className = 'vr-lobby__button vr-lobby__join-button';
  joinButton.type = 'submit';
  joinButton.textContent = 'Join';

  form.appendChild(label);
  form.appendChild(nameLabel);
  form.appendChild(characterLabel);
  form.appendChild(joinButton);
  actions.appendChild(form);
  actions.appendChild(hostButton);

  const share = doc.createElement('div');
  share.className = 'vr-lobby__share';
  setHidden(share, true);

  const shareLabel = doc.createElement('span');
  shareLabel.className = 'vr-lobby__share-label';
  shareLabel.textContent = 'Room code: ';

  const shareCode = doc.createElement('strong');
  shareCode.className = 'vr-lobby__code';
  shareCode.textContent = '';

  share.appendChild(shareLabel);
  share.appendChild(shareCode);

  const messageEl = doc.createElement('p');
  messageEl.className = 'vr-lobby__message';
  messageEl.setAttribute('role', 'status');
  messageEl.setAttribute('aria-live', 'polite');
  messageEl.textContent = '';

  const versions = doc.createElement('div');
  versions.className = 'vr-lobby__versions';
  const browserVersion = doc.createElement('div');
  browserVersion.className = 'vr-lobby__browser-version';
  const hostVersion = doc.createElement('div');
  hostVersion.className = 'vr-lobby__host-version';
  versions.appendChild(browserVersion);
  versions.appendChild(hostVersion);

  const vrButton = doc.createElement('button');
  vrButton.className = 'vr-lobby__button vr-lobby__vr';
  vrButton.type = 'button';
  vrButton.textContent = 'Enter VR';
  setDisabled(vrButton, true);

  root.appendChild(title);
  root.appendChild(subtitle);
  root.appendChild(roleBadge);
  root.appendChild(actions);
  root.appendChild(share);
  root.appendChild(messageEl);
  root.appendChild(versions);
  root.appendChild(vrButton);
  container.appendChild(root);

  function showInline(text) {
    messageEl.textContent = text;
    messageEl.dataset.inline = 'true';
    if (messageEl.classList) messageEl.classList.add('vr-lobby__message--error');
  }

  function clearInline() {
    if (messageEl.dataset.inline !== 'true') return;
    messageEl.textContent = '';
    messageEl.dataset.inline = 'false';
    if (messageEl.classList) messageEl.classList.remove('vr-lobby__message--error');
  }

  hostButton.addEventListener('click', () => {
    if (state.connecting) return;
    if (typeof onHost === 'function') onHost();
  });

  form.addEventListener('submit', (event) => {
    if (event && typeof event.preventDefault === 'function') event.preventDefault();
    if (state.connecting) return;
    const code = normalizeCode(input.value);
    if (!code) {
      showInline(EMPTY_CODE_MESSAGE);
      return;
    }
    if (!CODE_PATTERN.test(code)) {
      showInline(MALFORMED_CODE_MESSAGE);
      return;
    }
    clearInline();
    if (typeof onJoin === 'function') onJoin(code, nameInput.value.trim(), character.value);
  });

  input.addEventListener('input', () => {
    clearInline();
  });

  vrButton.addEventListener('click', () => {
    if (vrButton.disabled) return;
    if (typeof onEnterVr === 'function') onEnterVr();
  });

  function update(next = {}) {
    if (next && ROLES.has(next.role)) state.role = next.role;
    if (next && next.code !== undefined) state.code = normalizeCode(next.code);
    if (next && next.attemptedCode !== undefined) state.attemptedCode = normalizeCode(next.attemptedCode);
    if (next && next.browserVersion !== undefined) state.browserVersion = next.browserVersion;
    if (next && next.hostVersion !== undefined) state.hostVersion = next.hostVersion;
    if (next && next.hunterLabel !== undefined) state.hunterLabel = next.hunterLabel;
    if (next && next.message !== undefined) state.message = String(next.message ?? '');
    if (next && next.canEnterVr !== undefined) state.canEnterVr = Boolean(next.canEnterVr);
    if (next && next.connecting !== undefined) state.connecting = Boolean(next.connecting);

    root.setAttribute('data-role', state.role);
    if (state.connecting) root.setAttribute('aria-busy', 'true');
    else if (typeof root.removeAttribute === 'function') root.removeAttribute('aria-busy');

    roleBadge.textContent = state.role === 'hunter' && state.hunterLabel
      ? state.hunterLabel : ROLE_LABELS[state.role] ?? ROLE_LABELS.idle;

    shareCode.textContent = state.code;
    setHidden(share, state.code.length === 0);

    const versionCode = state.code || state.attemptedCode;
    const hostLabel = versionCode ? `Host protocol (room code ${versionCode})` : 'Host protocol';
    const hostValue = state.hostVersion ?? (state.connecting ? 'Checking…' : 'Unavailable');
    browserVersion.textContent = `Browser client protocol · ${state.browserVersion ?? 'Unavailable'}`;
    hostVersion.textContent = `${hostLabel} · ${hostValue}`;

    // Server-driven message replaces any inline validation text.
    // Never touch the join input here so typed codes survive failed lookups.
    messageEl.textContent = state.message;
    messageEl.dataset.inline = 'false';
    if (messageEl.classList) messageEl.classList.remove('vr-lobby__message--error');

    setDisabled(hostButton, state.connecting);
    setDisabled(joinButton, state.connecting);
    setDisabled(input, state.connecting);
    setDisabled(nameInput, state.connecting);
    setDisabled(character, state.connecting);
    setDisabled(vrButton, !state.canEnterVr || state.connecting);
  }

  update({});

  return { update };
}
