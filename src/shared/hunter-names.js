export const MAX_HUNTER_NAME_LENGTH = 24;

export function uniqueHunterName(value, existing) {
  if (typeof value !== 'string') return '';
  const clean = value.normalize('NFC').replace(/\p{Cc}/gu, '').trim().replace(/\s+/gu, ' ');
  const base = [...clean].slice(0, MAX_HUNTER_NAME_LENGTH).join('');
  if (!base) return '';
  const taken = new Set(existing.filter(Boolean).map(name => name.toLowerCase()));
  let candidate = base;
  for (let suffix = 1; taken.has(candidate.toLowerCase()); suffix++) {
    candidate = `${base} (${suffix})`;
  }
  return candidate;
}

export function hunterLabel({ id, name }) {
  if (!id) return '';
  const label = /^\d+$/.test(id) ? `Player ${id}` : String(id);
  return name ? `${label} · ${name}` : label;
}
