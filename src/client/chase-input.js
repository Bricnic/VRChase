// Hunter interaction and first-person cue text for the M1 first chase.
//
// createChaseInput wires desktop keys (E pick up, Q drop) and XR session
// events (select pick up, squeeze drop) to host callbacks. chaseCue derives
// short gameplay-only cue copy from replicated chase state.

const INTERACT_CODE = 'KeyE';
const DROP_CODE = 'KeyQ';

function isEditableTarget(target) {
  if (!target || typeof target !== 'object') return false;
  if (target.isContentEditable === true) return true;
  const tag = typeof target.tagName === 'string' ? target.tagName.toUpperCase() : '';
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (typeof target.getAttribute === 'function') {
    try {
      if (target.getAttribute('contenteditable') === 'true') return true;
    } catch {
      // Ignore attribute probes on hostile targets and fall through.
    }
  }
  if (typeof target.closest === 'function') {
    try {
      if (target.closest('input,textarea,select,[contenteditable="true"]')) return true;
    } catch {
      // Ignore selector failures and treat the target as non-editable.
    }
  }
  return false;
}

function isInteractKey(event) {
  if (event.code === INTERACT_CODE) return true;
  return typeof event.key === 'string' && event.key.toLowerCase() === 'e';
}

function isDropKey(event) {
  if (event.code === DROP_CODE) return true;
  return typeof event.key === 'string' && event.key.toLowerCase() === 'q';
}

function canListen(target) {
  return Boolean(target) &&
    typeof target.addEventListener === 'function' &&
    typeof target.removeEventListener === 'function';
}

export function createChaseInput({ onInteract, onDrop, keyboardTarget } = {}) {
  const target = keyboardTarget === undefined ? globalThis.window : keyboardTarget;
  const interact = (...args) => {
    if (typeof onInteract === 'function') onInteract(...args);
  };
  const drop = (...args) => {
    if (typeof onDrop === 'function') onDrop(...args);
  };

  let session = null;
  let destroyed = false;

  const keyDown = (event) => {
    if (!event || event.repeat === true) return;
    if (isEditableTarget(event.target)) return;
    if (isInteractKey(event)) {
      interact();
      return;
    }
    if (isDropKey(event)) {
      drop();
    }
  };

  const handleSelect = event => {
    const hand = event?.inputSource?.handedness;
    if (hand) interact(hand);
    else interact();
  };
  const handleSqueeze = () => {
    drop();
  };
  const handleEnd = () => {
    // The session object is dead after 'end'; drop the reference so a later
    // setSession with a fresh session rebinds cleanly.
    const ended = session;
    if (ended && canListen(ended)) {
      ended.removeEventListener('select', handleSelect);
      ended.removeEventListener('squeeze', handleSqueeze);
      ended.removeEventListener('end', handleEnd);
    }
    session = null;
  };

  function detach(current) {
    if (!current || !canListen(current)) return;
    current.removeEventListener('select', handleSelect);
    current.removeEventListener('squeeze', handleSqueeze);
    current.removeEventListener('end', handleEnd);
  }

  if (canListen(target)) {
    target.addEventListener('keydown', keyDown);
  }

  return {
    setSession(next) {
      if (destroyed) return;
      if (next === session) return;
      detach(session);
      session = null;
      if (!next || !canListen(next)) return;
      session = next;
      session.addEventListener('select', handleSelect);
      session.addEventListener('squeeze', handleSqueeze);
      session.addEventListener('end', handleEnd);
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      if (canListen(target)) {
        target.removeEventListener('keydown', keyDown);
      }
      detach(session);
      session = null;
    },
  };
}

function isRespawning(chase, playerId) {
  return Array.isArray(chase?.respawning) && chase.respawning.includes(playerId);
}

// Short first-person prompts. Gameplay actions and round outcome only: no
// ticks, positions, timers, or player IDs beyond the caught check.
export function chaseCue(chase, playerId) {
  const phase = chase?.round?.phase;
  if (phase === 'lobby') {
    return 'Waiting in the lobby — the Dungeon Master will start the round.';
  }
  if (phase === 'results') {
    const winner = chase.round.winner;
    const reason = chase.round.reason;
    if (winner === 'hunters') {
      return 'Round over — hunters banked the treasure. Hunters win!';
    }
    if (winner === 'dm') {
      if (reason === 'timeout') {
        return 'Round over — time expired. Dungeon Master wins.';
      }
      return 'Round over — Dungeon Master wins.';
    }
    return 'Round over.';
  }
  if (phase === 'live') {
    if (isRespawning(chase, playerId)) {
      return 'Caught! You are respawning…';
    }
    const treasure = chase.treasure;
    if (treasure?.mode === 'carried') {
      if (treasure.carrierId === playerId) {
        return 'Bank the treasure at the exit! Press Q or squeeze to drop.';
      }
      return 'Your teammate has the treasure — escort them to the exit!';
    }
    if (treasure?.mode === 'banked') {
      return 'Treasure banked!';
    }
    return 'Pick up the treasure! Press E or pull the trigger.';
  }
  return '';
}
