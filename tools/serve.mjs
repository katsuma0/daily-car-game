#!/usr/bin/env node
// A tiny static server for playing the game on your own machine. No dependencies.
//
//   npm start                      http://localhost:8080/
//   npm start -- --port 3000
//   npm start -- --base /daily-car-game/     serve under a sub-path, the way GitHub Pages does

import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
};

function option(name, fallback) {
  const index = process.argv.indexOf(`--${name}`);
  return index !== -1 && process.argv[index + 1] ? process.argv[index + 1] : fallback;
}

const port = Number(option('port', process.env.PORT || 8080));
const host = option('host', '127.0.0.1');
let base = option('base', '/');
if (!base.startsWith('/')) base = `/${base}`;
if (!base.endsWith('/')) base = `${base}/`;

/** The file a request path points at, or null if it tries to leave the project folder. */
function resolveFile(urlPath) {
  let relative;
  try {
    relative = decodeURIComponent(urlPath.slice(base.length));
  } catch {
    return null;
  }
  const file = normalize(join(ROOT, relative));
  if (file !== ROOT.replace(/[\\/]$/, '') && !file.startsWith(ROOT.endsWith(sep) ? ROOT : ROOT + sep)) return null;
  // Nothing hidden is served: no .git, no .cache.
  if (relative.split(/[\\/]/).some((part) => part.startsWith('.') && part !== '.nojekyll')) return null;
  return file;
}

const server = createServer(async (request, response) => {
  const send = (status, body, headers = {}) => {
    response.writeHead(status, { 'Cache-Control': 'no-cache', ...headers });
    response.end(request.method === 'HEAD' ? undefined : body);
  };

  if (request.method !== 'GET' && request.method !== 'HEAD') {
    send(405, 'Method not allowed', { 'Content-Type': 'text/plain; charset=utf-8' });
    return;
  }

  let pathname;
  try {
    ({ pathname } = new URL(request.url, 'http://localhost'));
  } catch {
    // "GET //" and friends: not an address this server can make sense of.
    send(400, 'Bad request', { 'Content-Type': 'text/plain; charset=utf-8' });
    return;
  }
  if (base !== '/' && pathname === base.slice(0, -1)) {
    send(301, '', { Location: base });
    return;
  }
  if (!pathname.startsWith(base)) {
    send(404, `Nothing here. The game is at ${base}`, { 'Content-Type': 'text/plain; charset=utf-8' });
    return;
  }

  let file = resolveFile(pathname);
  try {
    if (!file) throw new Error('outside the project');
    if ((await stat(file)).isDirectory()) file = join(file, 'index.html');
    const body = await readFile(file);
    send(200, body, { 'Content-Type': TYPES[extname(file).toLowerCase()] || 'application/octet-stream' });
  } catch {
    send(404, 'Not found', { 'Content-Type': 'text/plain; charset=utf-8' });
  }
});

server.listen(port, host, () => {
  console.log(`Daily Car Game is at http://${host === '127.0.0.1' ? 'localhost' : host}:${port}${base}`);
  console.log('Ctrl+C to stop.');
});
