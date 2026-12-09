// Local dev server: static files + the /api server code with in-memory storage. node tests/devserver.mjs 8766
import http from 'node:http'; import { readFile } from 'node:fs/promises'; import { extname, join, normalize } from 'node:path';
import { handle } from '../server/api.mjs';
import { memoryKV } from '../server/kv.mjs';
const env = { KV: memoryKV() };
const T = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.mp3': 'audio/mpeg', '.webmanifest': 'application/manifest+json', '.wasm': 'application/wasm', '.task': 'application/octet-stream', '.mp4': 'video/mp4' };
const root = new URL('..', import.meta.url).pathname;
http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://localhost');
  if (u.pathname.startsWith('/api/')) {
    const body = await new Promise(r => { const b = []; req.on('data', d => b.push(d)); req.on('end', () => r(Buffer.concat(b))); });
    const out = await handle(new Request(u.href, { method: req.method, headers: req.headers, body: ['GET', 'DELETE'].includes(req.method) && !body.length ? undefined : body }), env);
    res.writeHead(out.status, Object.fromEntries(out.headers)); return res.end(Buffer.from(await out.arrayBuffer()));
  }
  try { const p = normalize(join(root, u.pathname === '/' ? 'index.html' : u.pathname)); if (!p.startsWith(root)) throw 0; const d = await readFile(p), type = T[extname(p)] || 'application/octet-stream';
    // byte ranges, as Cloudflare serves them: Safari only plays video that it can fetch in ranges
    const m = /bytes=(\d*)-(\d*)/.exec(req.headers.range || '');
    if (m) { const a = m[1] ? +m[1] : d.length - +m[2], z = m[1] && m[2] ? Math.min(+m[2], d.length - 1) : d.length - 1;
      res.writeHead(206, { 'content-type': type, 'accept-ranges': 'bytes', 'content-range': `bytes ${a}-${z}/${d.length}`, 'content-length': z - a + 1 }); return res.end(d.subarray(a, z + 1)); }
    res.writeHead(200, { 'content-type': type, 'accept-ranges': 'bytes' }); res.end(d); }
  catch { res.writeHead(404); res.end('not found'); }
}).listen(+process.argv[2] || 8766);
