import { spawnSync } from 'node:child_process';
import { X509Certificate } from 'node:crypto';
import { mkdir, readFile } from 'node:fs/promises';
import { isIPv4 } from 'node:net';
import { networkInterfaces } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createGameServer } from '../src/host/server.js';
import { scenario } from '../src/host/scenarios.js';

const [address, portArgument = '4173'] = process.argv.slice(2);
const port = Number(portArgument);
const interfaceAddresses = Object.values(networkInterfaces()).flat().filter(item => !item.internal);
if (!isIPv4(address ?? '') || !interfaceAddresses.some(item => item.address === address)) {
  throw new Error('Pass the desktop Wi-Fi IPv4 address to npm run quest.');
}
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid test port.');

try {
  await readFile(new URL('../dist/index.html', import.meta.url));
} catch {
  throw new Error('Run npm ci and npm run build before starting the Quest test.');
}

const directory = fileURLToPath(new URL('../certs/', import.meta.url));
const cert = join(directory, `quest-${address}.crt`);
const key = join(directory, `quest-${address}.key`);

async function readCurrentCertificate() {
  try {
    const [certificate, privateKey] = await Promise.all([readFile(cert), readFile(key)]);
    const parsed = new X509Certificate(certificate);
    if (parsed.checkIP(address) && Date.parse(parsed.validTo) > Date.now()) {
      return { cert: certificate, key: privateKey };
    }
  } catch {
    // Missing or expired development certificates are replaced as needed.
  }
  return null;
}

let tls = await readCurrentCertificate();
if (!tls) {
  const candidates = ['openssl'];
  if (process.platform === 'win32' && process.env.ProgramFiles) {
    candidates.push(join(process.env.ProgramFiles, 'Git', 'usr', 'bin', 'openssl.exe'));
  }
  const executable = candidates.find(candidate => spawnSync(candidate, ['version']).status === 0);
  if (!executable) throw new Error('OpenSSL is required. Git for Windows includes a copy.');
  await mkdir(directory, { recursive: true });
  const result = spawnSync(executable, [
    'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-sha256', '-days', '14',
    '-subj', '/CN=VR-Chase-M0', '-addext', `subjectAltName=IP:${address}`,
    '-keyout', key, '-out', cert,
  ], { stdio: ['ignore', 'ignore', 'pipe'] });
  if (result.status !== 0) throw new Error(`OpenSSL could not create the test certificate. ${result.stderr}`);
  tls = await readCurrentCertificate();
  if (!tls) throw new Error('Unable to load the development certificate.');
}

const server = createGameServer({ tls, ...scenario(process.env.VR_LEVEL) });
server.listen(port, address, () => {
  console.log(`Open https://${address}:${port} on desktop and Quest. Press Ctrl+C to stop.`);
});
