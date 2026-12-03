// Small JSON store on Cloudflare KV, one prefix per collection. Tests pass a Map-backed fake with the same shape.
export function store(kv, name) {
  const p = name + ':';
  return {
    async get(key) { const v = await kv.get(p + key); return v == null ? null : JSON.parse(v); },
    async set(key, value) { await kv.put(p + key, JSON.stringify(value)); },
    async delete(key) { await kv.delete(p + key); },
    async keys() { const out = []; let cursor; do { const r = await kv.list({ prefix: p, cursor }); out.push(...r.keys.map(k => k.name.slice(p.length))); cursor = r.list_complete ? null : r.cursor; } while (cursor); return out; },
  };
}
// In-memory stand-in for KV (tests and local runs without Cloudflare).
export function memoryKV() {
  const m = new Map();
  return { m, async get(k) { return m.has(k) ? m.get(k) : null; }, async put(k, v, _opts) { m.set(k, String(v)); }, async delete(k) { m.delete(k); },
    async list({ prefix = '' } = {}) { return { keys: [...m.keys()].filter(k => k.startsWith(prefix)).map(name => ({ name })), list_complete: true }; } };
}
