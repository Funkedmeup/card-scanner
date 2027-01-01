// Shared price helper for the Frostyy scanner. It holds the PokeInvest key so no phone has to, and remembers answers so one card costs one lookup a day.
const SITE = 'https://funkedmeup.github.io', DAY = 864e5, PATH = /^\/(prices|price-history)\/(\d{1,9})$/;
export default {
  async fetch(req, env, ctx) {
    const head = { 'access-control-allow-origin': SITE, 'vary': 'Origin', 'content-type': 'application/json' }, say = (status, body) => new Response(body, { status, headers: head });
    if (req.method === 'OPTIONS') return say(204, null);
    const m = new URL(req.url).pathname.match(PATH); if (req.method === 'GET' && new URL(req.url).pathname === '/') return say(200, JSON.stringify({ helper: 'running', key: !!env.PI_KEY, memory: !!env.CACHE }));
    if (req.method !== 'GET' || !m) return say(404, '{}');
    if (req.headers.get('origin') !== SITE) return say(403, '{}'); // only the app itself; keeps other sites from using up the lookups
    const key = m[1] + '/' + m[2], had = await env.CACHE?.get(key, 'json').catch(() => null); if (had && Date.now() - had.at < DAY) return say(had.status, had.body);
    if (!env.PI_KEY) return say(503, '{"error":"PI_KEY is not set"}');
    const r = await fetch('https://www.pokeinvest.io/api/' + key, { headers: { 'X-API-Key': env.PI_KEY } }).catch(() => null);
    if (r?.ok || r?.status === 404) { const body = r.ok ? await r.text() : '{}'; if (env.CACHE) ctx.waitUntil(env.CACHE.put(key, JSON.stringify({ at: Date.now(), status: r.status, body }), { expirationTtl: 2592000 }).catch(() => {})); return say(r.status, body); }
    return had ? say(had.status, had.body) : say(r?.status === 429 ? 429 : 502, '{}'); // out of lookups or feed down: an older answer beats none
  }
};
