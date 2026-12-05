// Cloudflare Worker untuk SMC Auto Analyzer: menambah header CORS dan meneruskan ke Tiingo, Kraken, Yahoo.
// SATU worker ini cukup: tempel URL-nya ke kolom "Feed Worker URL" (dan boleh juga ke "proxy Tiingo").
// Deploy: dash.cloudflare.com > Workers & Pages > Create > Hello World > Edit code > tempel ini > Deploy.
// Disarankan: Settings > Variables and Secrets > tambah secret TIINGO_KEY = token Tiingo (token tidak perlu ada di file HTML).
const HOSTS = new Set([
  'api.tiingo.com', 'api.kraken.com', 'query1.finance.yahoo.com', 'query2.finance.yahoo.com',
  'fapi.binance.com', 'data-api.binance.vision', 'api.bybit.com', 'www.okx.com', 'api.gateio.ws', 'api.bitget.com',
]);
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
    let t;
    const p = u.searchParams.get('url'); // mode ?url=<alamat-lengkap> (format Feed Worker)
    if (p) {
      try { t = new URL(p); } catch (e) { return new Response('bad url', { status: 400, headers: cors }); }
      if (t.protocol !== 'https:' || !HOSTS.has(t.hostname)) return new Response('host not allowed', { status: 403, headers: cors });
    } else { // mode path langsung: /tiingo/fx/eurusd/prices?... (kolom proxy Tiingo)
      if (!/^\/(tiingo\/(fx|crypto|daily)|iex|api\/test)(\/|$)/.test(u.pathname)) return new Response('path not allowed', { status: 403, headers: cors });
      t = new URL('https://api.tiingo.com' + u.pathname + u.search);
    }
    if (t.hostname === 'api.tiingo.com' && env.TIINGO_KEY) t.searchParams.set('token', env.TIINGO_KEY);
    const r = await fetch(t.toString(), {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; smc-proxy)', Accept: 'application/json', 'Content-Type': 'application/json' },
      cf: { cacheTtl: 60, cacheEverything: true },
    });
    return new Response(r.body, { status: r.status, headers: { ...cors, 'Content-Type': r.headers.get('Content-Type') || 'application/json' } });
  },
};
