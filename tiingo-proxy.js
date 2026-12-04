// Cloudflare Worker: proxy Tiingo untuk SMC Auto Analyzer (menambah header CORS).
// Deploy: dash.cloudflare.com > Workers & Pages > Create > Hello World > Edit code > tempel ini > Deploy.
// Opsional tapi disarankan: Settings > Variables and Secrets > tambah secret TIINGO_KEY = token Tiingo Anda
// (maka token tidak perlu ada di file HTML). Lalu tempel URL worker ke kolom "proxy Tiingo" di aplikasi.
export default {
  async fetch(req, env) {
    const cors = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET,OPTIONS',
      'Access-Control-Allow-Headers': '*',
      'Access-Control-Max-Age': '86400',
    };
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (req.method !== 'GET') return new Response('GET only', { status: 405, headers: cors });
    const u = new URL(req.url);
    if (!/^\/(tiingo\/(fx|crypto|daily)|iex|api\/test)(\/|$)/.test(u.pathname))
      return new Response('path not allowed', { status: 403, headers: cors });
    const t = new URL('https://api.tiingo.com' + u.pathname + u.search);
    if (env.TIINGO_KEY) t.searchParams.set('token', env.TIINGO_KEY);
    const r = await fetch(t.toString(), { headers: { 'Content-Type': 'application/json' }, cf: { cacheTtl: 60, cacheEverything: true } });
    return new Response(r.body, {
      status: r.status,
      headers: { ...cors, 'Content-Type': r.headers.get('Content-Type') || 'application/json' },
    });
  },
};
