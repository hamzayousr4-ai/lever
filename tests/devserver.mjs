// Local dev server: static files + the sync function (with in-memory blob storage). node --import ./tests/stubs/register.mjs tests/devserver.mjs 8766
import http from 'node:http'; import { readFile } from 'node:fs/promises'; import { extname, join, normalize } from 'node:path';
const { default: sync } = await import('../netlify/functions/sync.mjs');
const T = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.mp3': 'audio/mpeg', '.webmanifest': 'application/manifest+json', '.wasm': 'application/wasm', '.task': 'application/octet-stream' };
const root = new URL('..', import.meta.url).pathname;
http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://localhost');
  if (u.pathname === '/.netlify/functions/sync') {
    const body = await new Promise(r => { const b = []; req.on('data', d => b.push(d)); req.on('end', () => r(Buffer.concat(b))); });
    const out = await sync(new Request(u.href, { method: req.method, headers: req.headers, body: ['GET', 'DELETE'].includes(req.method) ? undefined : body }));
    res.writeHead(out.status, Object.fromEntries(out.headers)); return res.end(Buffer.from(await out.arrayBuffer()));
  }
  try { const p = normalize(join(root, u.pathname === '/' ? 'index.html' : u.pathname)); if (!p.startsWith(root)) throw 0; const d = await readFile(p); res.writeHead(200, { 'content-type': T[extname(p)] || 'application/octet-stream' }); res.end(d); }
  catch { res.writeHead(404); res.end('not found'); }
}).listen(+process.argv[2] || 8766);
