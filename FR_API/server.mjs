#!/usr/bin/env node
// Kleiner lokaler Server für die Lookup-Webseite. Keine Abhängigkeiten.
// Lauscht nur auf 127.0.0.1.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, extname } from 'node:path';
import { ROOT, loadConfig, saveToken } from './lib/config.mjs';
import { API_BASE } from './lib/lookup.mjs';

const config = await loadConfig();
const origin = `http://localhost:${config.port}`;

const FILES = {
  '/': 'web/index.html',
  '/callback': 'web/index.html',
  '/app.js': 'web/app.js',
  '/style.css': 'web/style.css',
  '/lib/lookup.mjs': 'lib/lookup.mjs',
};
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
};

function send(res, status, body, type = 'text/plain; charset=utf-8') {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(body);
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url, origin);

  if (req.method === 'GET' && url.pathname === '/config.json') {
    return send(res, 200, JSON.stringify({
      clientId: config.clientId,
      redirectUri: `${origin}/callback`,
    }), 'application/json');
  }

  // Die Webseite reicht den Token nach dem Login hierher, damit die CLI ihn
  // mitbenutzen kann. Nur von der eigenen Seite angenommen.
  if (req.method === 'POST' && url.pathname === '/token') {
    if (req.headers.origin !== origin) return send(res, 403, 'forbidden');
    let body = '';
    for await (const chunk of req) {
      body += chunk;
      if (body.length > 10_000) return send(res, 413, 'too large');
    }
    try {
      const { token } = JSON.parse(body);
      if (typeof token !== 'string' || !token.trim()) return send(res, 400, 'no token');
      await saveToken(token);
      return send(res, 204, '');
    } catch (e) {
      return send(res, 500, String(e.message));
    }
  }

  // Durchreiche zur API, damit der Browser kein CORS braucht. Nur /rescues.
  if (req.method === 'GET' && url.pathname === '/api/rescues') {
    try {
      const upstream = await fetch(`${API_BASE}/rescues${url.search}`, {
        headers: {
          Accept: 'application/json',
          ...(req.headers.authorization ? { Authorization: req.headers.authorization } : {}),
        },
      });
      return send(res, upstream.status, Buffer.from(await upstream.arrayBuffer()),
        upstream.headers.get('content-type') ?? 'application/json');
    } catch (e) {
      return send(res, 502, `API nicht erreichbar: ${e?.cause?.code ?? e.message}`);
    }
  }

  const file = req.method === 'GET' && FILES[url.pathname];
  if (!file) return send(res, 404, 'not found');
  try {
    send(res, 200, await readFile(join(ROOT, file)), TYPES[extname(file)] ?? 'application/octet-stream');
  } catch {
    send(res, 404, 'not found');
  }
});

server.listen(config.port, '127.0.0.1', () => {
  console.log(`CMDR-Lookup läuft auf ${origin}`);
  if (!config.clientId) {
    console.log('Hinweis: keine clientId in config.json. Login geht dann nur per eingefügtem Token.');
  }
});
