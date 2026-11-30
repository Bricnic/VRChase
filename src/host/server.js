import { createReadStream } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { createServer as createHttpServer } from 'node:http';
import { createServer as createHttpsServer } from 'node:https';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { WebSocketServer } from 'ws';
import { FIRST_CHASE_LAYOUT } from '../shared/chase-layout.js';
import { GRAYBOX_LEVEL, loadLevel } from '../shared/level.js';
import { validateTuning } from '../shared/tuning.js';
import { attachSessions } from './session.js';
import { scenario } from './scenarios.js';

const defaultDist = fileURLToPath(new URL('../../dist/', import.meta.url));
const contentTypes = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.ogg': 'audio/ogg', '.mp3': 'audio/mpeg', '.wav': 'audio/wav' };

export function createGameServer({ tls, directory = defaultDist, level = loadLevel(), tuning = validateTuning(),
  chaseLayout = level.id === GRAYBOX_LEVEL.id ? FIRST_CHASE_LAYOUT : undefined } = {}) {
  const root = resolve(directory);
  const requestHandler = async (request, response) => {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      response.writeHead(405, { Allow: 'GET, HEAD' }).end();
      return;
    }
    const pathname = request.url.split('?')[0];
    if (pathname === '/health') {
      response.writeHead(200, { 'Content-Type': 'text/plain' }).end('ok');
      return;
    }
    if (pathname !== '/' && !/^\/assets\/[A-Za-z0-9/_.-]+$/.test(pathname)) {
      response.writeHead(404).end();
      return;
    }
    const file = resolve(root, pathname === '/' ? 'index.html' : pathname.slice(1));
    if (!file.startsWith(root + sep)) {
      response.writeHead(404).end();
      return;
    }
    try {
      const info = await stat(file);
      if (!info.isFile()) {
        response.writeHead(404).end();
        return;
      }
      response.writeHead(200, {
        'Content-Type': contentTypes[extname(file)] ?? 'application/octet-stream',
        'Content-Length': info.size,
        'Cache-Control': pathname === '/' ? 'no-cache' : 'public, max-age=31536000, immutable',
      });
      if (request.method === 'HEAD') response.end();
      else createReadStream(file).on('error', () => response.destroy()).pipe(response);
    } catch {
      response.writeHead(pathname === '/' ? 503 : 404).end(pathname === '/' ? 'Run npm run build first.' : undefined);
    }
  };

  const server = tls ? createHttpsServer(tls, requestHandler) : createHttpServer(requestHandler);
  const sockets = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 });
  server.on('upgrade', (request, socket, head) => {
    let validOrigin = true;
    if (request.headers.origin) {
      try {
        const origin = new URL(request.headers.origin);
        validOrigin = origin.host === request.headers.host && origin.protocol === (tls ? 'https:' : 'http:');
      } catch { validOrigin = false; }
    }
    if (request.url !== '/session' || !validOrigin) {
      socket.destroy();
      return;
    }
    sockets.handleUpgrade(request, socket, head, ws => sockets.emit('connection', ws));
  });
  const stop = attachSessions(sockets, { level, tuning, chaseLayout });
  server.closeSessions = stop;
  server.on('close', stop);
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { VR_TLS_CERT, VR_TLS_KEY, VR_HOST = '127.0.0.1', VR_PORT = '4173' } = process.env;
  if (!!VR_TLS_CERT !== !!VR_TLS_KEY) throw new Error('Set both VR_TLS_CERT and VR_TLS_KEY for HTTPS.');
  const tls = VR_TLS_CERT ? { cert: await readFile(VR_TLS_CERT), key: await readFile(VR_TLS_KEY) } : undefined;
  const port = Number(VR_PORT);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('VR_PORT must be a valid port.');
  const server = createGameServer({ tls, ...scenario(process.env.VR_LEVEL) });
  server.listen(port, VR_HOST, () => {
    console.log(`VR Chase listening on ${tls ? 'https' : 'http'}://${VR_HOST}:${port}`);
  });
}
