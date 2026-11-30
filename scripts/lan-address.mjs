import { networkInterfaces } from 'node:os';
import { pathToFileURL } from 'node:url';

// Candidates mirror the serve-quest.mjs filter exactly (IPv4, not internal),
// so any address printed here is one the Quest server will accept.
export function lanCandidates(interfaces = networkInterfaces()) {
  return Object.values(interfaces)
    .flat()
    .filter(item => item?.family === 'IPv4' && item?.internal === false && typeof item?.address === 'string')
    .map(item => item.address);
}

function rank(address) {
  if (address.startsWith('192.168.')) return 0;
  if (address.startsWith('10.')) return 1;
  const zone = /^172\.(\d+)\./.exec(address);
  if (zone && Number(zone[1]) >= 16 && Number(zone[1]) <= 31) return 2;
  return 3;
}

export function rankLanAddresses(candidates = lanCandidates()) {
  const unique = [...new Set(candidates)];
  unique.sort((a, b) => rank(a) - rank(b) || (a < b ? -1 : a > b ? 1 : 0));
  return unique;
}

export function pickLanAddress(candidates = lanCandidates()) {
  return rankLanAddresses(candidates)[0] ?? '';
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [wanted] = process.argv.slice(2);
  const ranked = rankLanAddresses();
  if (wanted === undefined) {
    if (ranked.length === 0) process.exitCode = 1;
    else console.log(ranked[0]);
  } else if (!ranked.includes(wanted)) {
    for (const candidate of ranked) console.log(candidate);
    process.exitCode = 1;
  }
}
