// Cloudflare Worker entry: /api/* goes to the server code, everything else is the static app.
import { handle, remind } from '../server/api.mjs';
export default {
  async fetch(req, env) {
    const u = new URL(req.url);
    if (u.pathname.startsWith('/api/')) return handle(req, env);
    return env.ASSETS.fetch(req);
  },
  async scheduled(event, env, ctx) { ctx.waitUntil(remind(env.KV, env).then(n => console.log(`reminders sent: ${n}`))); },
};
