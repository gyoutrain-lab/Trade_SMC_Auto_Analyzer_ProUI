#!/usr/bin/env node
/* SMC Auto Analyzer - MT5 Bridge (tanpa dependensi, hanya Node.js 16+)
 *
 *   MT5 (EA SMC_Bridge.mq5) --POST /ingest--> bridge --HTTP + WebSocket--> aplikasi SMC (browser)
 *
 * Data harga + data akun HANYA BACA (tambahan untuk Capital Plan, dari EA SMC_Account.mq5). Tidak ada endpoint order.
 *   EA akun --POST /ingest-account--> bridge <--GET /account-- Capital Plan (index.html)
 *
 * Jalankan:   node mt5-bridge.js
 * r14: bridge juga menyajikan aplikasi: taruh file aplikasi (index.html atau *.html) di folder ini lalu buka http://127.0.0.1:8765/
 * Opsi env:   PORT=8765  HOST=127.0.0.1  (HOST=0.0.0.0 untuk akses dari HP lewat Wi-Fi, lihat README)
 */
'use strict';
const http = require('http'), crypto = require('crypto'), fs = require('fs'), path = require('path'), os = require('os');

const PORT = +process.env.PORT || 8765;
const HOST = process.env.HOST || '127.0.0.1';
const LOOPBACK = HOST === '127.0.0.1' || HOST === 'localhost' || HOST === '::1';
const MAXBARS = 1000, MAXBODY = 25 * 1024 * 1024;
const TFMS = { M1: 6e4, M5: 3e5, M15: 9e5, H1: 36e5, H4: 144e5, D1: 864e5 };
const TFALIAS = { '1m': 'M1', '5m': 'M5', '15m': 'M15', '1h': 'H1', '4h': 'H4', '1d': 'D1', m1: 'M1', m5: 'M5', m15: 'M15', h1: 'H1', h4: 'H4', d1: 'D1' };
const normTf = t => { t = String(t || ''); return TFMS[t.toUpperCase()] ? t.toUpperCase() : (TFALIAS[t.toLowerCase()] || null); };

/* ---------- kunci (ingest wajib; read hanya bila HOST bukan loopback) ---------- */
const KEYFILE = path.join(__dirname, 'bridge-keys.json');
let KEYS;
try { KEYS = JSON.parse(fs.readFileSync(KEYFILE, 'utf8')); } catch (e) { KEYS = null; }
if (!KEYS || !KEYS.ingest || !KEYS.read) {
  KEYS = { ingest: crypto.randomBytes(12).toString('hex'), read: crypto.randomBytes(12).toString('hex') };
  fs.writeFileSync(KEYFILE, JSON.stringify(KEYS, null, 2));
}
const safeEq = (a, b) => { a = Buffer.from(String(a || '')); b = Buffer.from(String(b || '')); return a.length === b.length && crypto.timingSafeEqual(a, b); };

/* ---------- state ---------- */
const SYM = new Map();          // nama MT5 -> {bid,ask,t,at,tf:{M1:[[t,o,h,l,c,v]...]}}
const STAT = { off: null, skew: [], lastIngest: 0, ticks: 0, needSync: true };
const clients = new Set();

/* ---------- akun (dari SMC_Account.mq5, hanya baca) ---------- */
let ACC = null, accAt = 0, accUp = false;
const num = (v, d) => { v = +v; return Number.isFinite(v) ? v : (d || 0); };
const str = (v, n) => String(v == null ? '' : v).slice(0, n || 80);
function ingestAccount(b) {
  if (!b || !b.account) throw new Error('account kosong');
  const off = Math.round(num(b.off) / 900) * 900, U = t => (num(t) - off) * 1000, a = b.account;
  const A = { bal: num(a.bal), eq: num(a.eq), cur: str(a.cur, 8), mode: str(a.mode, 10), server: str(a.server, 60), ml: num(a.ml) };
  const positions = (Array.isArray(b.positions) ? b.positions : []).slice(0, 100)
    .map(p => ({ s: str(p && p.s, 40), d: num(p && p.d), v: num(p && p.v), pl: num(p && p.pl) }));
  const deals = (Array.isArray(b.deals) ? b.deals : []).slice(0, 500)
    .map(d => ({ t: U(d && d.t), s: str(d && d.s, 40), net: num(d && d.net) }));
  const symbols = (Array.isArray(b.symbols) ? b.symbols : []).slice(0, 200)
    .map(x => x ? ({ s: str(x.s, 40), cm: str(x.cm, 40), ts: num(x.ts), tv: num(x.tv), vmin: num(x.vmin), vstep: num(x.vstep), mg1: num(x.mg1), exp: num(x.exp) > 0 ? num(x.exp) - off : 0 }) : null)
    .filter(x => x && x.s);
  ACC = { account: A, positions, deals, dayStart: U(b.dayStart), symbols };
  accAt = Date.now();
}

function entry(s) {
  let e = SYM.get(s);
  if (!e) { e = { s, bid: 0, ask: 0, t: 0, at: 0, tf: {} }; SYM.set(s, e); }
  return e;
}
function applyTick(e, b, a, t) {
  e.bid = b; e.ask = a; e.t = t; e.at = Date.now();
  for (const tf in e.tf) {
    const arr = e.tf[tf], per = TFMS[tf], last = arr[arr.length - 1];
    if (!last) continue;
    if (t >= last[0] + per) {
      const k = Math.floor((t - last[0]) / per);
      arr.push([last[0] + k * per, b, b, b, b, 1]);
      if (arr.length > MAXBARS) arr.shift();
    } else if (t >= last[0]) {
      if (b > last[2]) last[2] = b;
      if (b < last[3]) last[3] = b;
      last[4] = b; last[5] += 1;
    }
  }
}

/* ---------- HTTP ---------- */
const STATIC = new Set(['index.html', 'sw.js', 'manifest.json', 'favicon.ico', 'favicon-32.png', 'favicon-64.png', 'icon-192.png', 'icon-512.png', 'og-smc-live.gif']);
const HTMLRE = /^[\w.-]+\.html$/;
function pickApp() { try { if (fs.existsSync(path.join(__dirname, 'index.html'))) return 'index.html'; const l = fs.readdirSync(__dirname).filter(n => HTMLRE.test(n)); return l.find(n => /^(Trade_)?SMC/i.test(n)) || l[0] || 'index.html'; } catch (e) { return 'index.html'; } }
const MIME = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', json: 'application/json', png: 'image/png', ico: 'image/x-icon', gif: 'image/gif' };

/* Origin: hanya GitHub Pages aplikasi ini, localhost, origin yang sama dengan bridge (mode LAN), atau ALLOW_ORIGINS=a,b */
const ORIGINS = ['https://gyoutrain-lab.github.io'].concat((process.env.ALLOW_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean));
function originOk(req) {
  const o = req.headers.origin; if (!o) return true;            // EA, curl, aplikasi non-browser
  if (ORIGINS.includes(o)) return true;
  try { const x = new URL(o); return x.hostname === 'localhost' || x.hostname === '127.0.0.1' || x.hostname === '[::1]' || x.host === req.headers.host; } catch (e) { return false; }
}
function cors(res) {
  const req = res.req, o = req && req.headers.origin;
  if (o && originOk(req)) { res.setHeader('Access-Control-Allow-Origin', o); res.setHeader('Vary', 'Origin'); res.setHeader('Access-Control-Allow-Private-Network', 'true'); }
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Bridge-Key, X-Key, X-Read-Key');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Cache-Control', 'no-store');
}
function send(res, code, obj) { cors(res); res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); }
function readAllowed(u, req) { return originOk(req) && (LOOPBACK || safeEq(u.searchParams.get('k'), KEYS.read)); }

const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  if (req.method === 'OPTIONS') { cors(res); res.writeHead(204); return res.end(); }

  if ((u.pathname === '/ingest' || u.pathname === '/ingest-account') && req.method === 'POST') {
    if (!safeEq(req.headers['x-bridge-key'] || req.headers['x-key'], KEYS.ingest)) return send(res, 401, { ok: false, err: 'kunci ingest salah' });
    let n = 0; const chunks = [];
    let big = false;
    req.on('data', c => { if (big) return; n += c.length; if (n > MAXBODY) { big = true; chunks.length = 0; send(res, 413, { ok: false, err: 'payload terlalu besar' }); } else chunks.push(c); });
    req.on('end', () => {
      if (big) return;
      let j; try { j = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch (e) { return send(res, 400, { ok: false, err: 'JSON rusak' }); }
      try { if (u.pathname === '/ingest-account') ingestAccount(j); else ingest(j); } catch (e) { return send(res, 400, { ok: false, err: String(e.message) }); }
      send(res, 200, { ok: true, resync: STAT.needSync });
    });
    return;
  }

  if (req.method === 'GET' && (u.pathname === '/health' || u.pathname === '/symbols' || u.pathname === '/candles' || u.pathname === '/tick' || u.pathname === '/account')) {
    if (!readAllowed(u, req)) return send(res, 401, { ok: false, err: originOk(req) ? 'read key salah (kunci baca = 24 karakter dari konsol bridge; bukan kunci Twelve Data / BridgeKey EA)' : 'origin ditolak: ' + req.headers.origin + ' (buka aplikasi dari alamat bridge, atau jalankan dengan ALLOW_ORIGINS)' });
    const now = Date.now();
    if (u.pathname === '/account') {
      if (!ACC) return send(res, 200, { ok: true, account: null, err: 'EA SMC_Account belum mengirim data' });
      return send(res, 200, Object.assign({ ok: true, ageMs: now - accAt }, ACC));
    }
    if (u.pathname === '/health') {
      const sk = STAT.skew.length ? STAT.skew.slice().sort((a, b) => a - b)[STAT.skew.length >> 1] : null;
      return send(res, 200, { ok: true, ver: 1, symbols: SYM.size, ingestAgeMs: STAT.lastIngest ? now - STAT.lastIngest : null, offsetSec: STAT.off, clockSkewMs: sk, clients: clients.size, account: true, accountAgeMs: accAt ? now - accAt : null });
    }
    if (u.pathname === '/symbols') {
      return send(res, 200, { ok: true, symbols: [...SYM.values()].map(e => ({ s: e.s, bid: e.bid, ask: e.ask, t: e.t, ageMs: e.at ? now - e.at : null, tfs: Object.keys(e.tf) })) });
    }
    const e = SYM.get(u.searchParams.get('symbol') || '');
    if (!e) return send(res, 404, { ok: false, err: 'simbol tidak ada: ' + u.searchParams.get('symbol') });
    if (u.pathname === '/tick') return send(res, 200, { ok: true, s: e.s, b: e.bid, a: e.ask, t: e.t, ageMs: e.at ? now - e.at : null });
    const tf = normTf(u.searchParams.get('tf'));
    if (!tf) return send(res, 400, { ok: false, err: 'tf tidak dikenal' });
    const arr = e.tf[tf];
    if (!arr || !arr.length) return send(res, 404, { ok: false, err: 'candle ' + tf + ' belum diterima dari MT5 untuk ' + e.s });
    const nn = Math.max(1, Math.min(MAXBARS, +u.searchParams.get('n') || 500));
    return send(res, 200, { ok: true, s: e.s, tf, bars: arr.slice(-nn), bid: e.bid, ask: e.ask, t: e.t, ageMs: e.at ? now - e.at : null });
  }

  if (req.method === 'GET') {            // sajikan aplikasi (opsional, untuk HP lewat Wi-Fi)
    let f = u.pathname === '/' ? pickApp() : u.pathname.slice(1);
    if (STATIC.has(f) || HTMLRE.test(f)) {
      fs.readFile(path.join(__dirname, f), (err, buf) => {
        if (err) { res.writeHead(404); return res.end('tidak ada: ' + f); }
        res.writeHead(200, { 'Content-Type': MIME[f.split('.').pop()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
        res.end(buf);
      });
      return;
    }
  }
  res.writeHead(404); res.end('not found');
});

function ingest(j) {
  const now = Date.now();
  if (typeof j.off === 'number') STAT.off = j.off;
  STAT.lastIngest = now;
  if ((j.candles || []).length) STAT.needSync = false;   // sebelum ada candle, EA diminta kirim ulang penuh (resync)
  for (const c of (j.candles || [])) {
    const tf = normTf(c.tf); if (!tf || !c.s || !Array.isArray(c.bars)) continue;
    const bars = c.bars.filter(b => Array.isArray(b) && b.length >= 5 && b.slice(0, 5).every(Number.isFinite));
    if (bars.length) entry(String(c.s)).tf[tf] = bars.slice(-MAXBARS).map(b => [b[0], b[1], b[2], b[3], b[4], b[5] || 0]);
  }
  for (const k of (j.ticks || [])) {
    if (!k || !k.s || !(k.b > 0)) continue;
    const e = entry(String(k.s)); applyTick(e, +k.b, +k.a || +k.b, +k.t); STAT.ticks++;
    const d = now - k.t; STAT.skew.push(d); if (STAT.skew.length > 50) STAT.skew.shift();
    broadcast(JSON.stringify({ type: 'tick', s: e.s, b: +k.b, a: +k.a || +k.b, t: +k.t }));
  }
}

/* ---------- WebSocket minimal (RFC 6455, hanya teks keluar) ---------- */
const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
function frame(str, op) {
  const p = Buffer.from(str || '', 'utf8'), n = p.length; let h;
  if (n < 126) h = Buffer.from([0x80 | (op || 1), n]);
  else if (n < 65536) { h = Buffer.alloc(4); h[0] = 0x80 | (op || 1); h[1] = 126; h.writeUInt16BE(n, 2); }
  else { h = Buffer.alloc(10); h[0] = 0x80 | (op || 1); h[1] = 127; h.writeBigUInt64BE(BigInt(n), 2); }
  return Buffer.concat([h, p]);
}
function broadcast(msg) { if (!clients.size) return; const f = frame(msg); for (const s of clients) { try { s.write(f); } catch (e) { clients.delete(s); } } }

server.on('upgrade', (req, socket) => {
  const u = new URL(req.url, 'http://x');
  const key = req.headers['sec-websocket-key'];
  if (u.pathname !== '/ws' || !key || !readAllowed(u, req)) { socket.write('HTTP/1.1 400 Bad Request\r\n\r\n'); return socket.destroy(); }
  const acc = crypto.createHash('sha1').update(key + GUID).digest('base64');
  socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + acc + '\r\n\r\n');
  socket.setNoDelay(true); clients.add(socket);
  socket.write(frame(JSON.stringify({ type: 'hello', symbols: [...SYM.keys()] })));
  let buf = Buffer.alloc(0);
  socket.on('data', d => {
    buf = Buffer.concat([buf, d]);
    while (buf.length >= 2) {
      const op = buf[0] & 15; let len = buf[1] & 127, off = 2;
      if (len === 126) { if (buf.length < 4) return; len = buf.readUInt16BE(2); off = 4; }
      else if (len === 127) { if (buf.length < 10) return; len = Number(buf.readBigUInt64BE(2)); off = 10; }
      const masked = !!(buf[1] & 128); if (masked) off += 4;
      if (buf.length < off + len) return;
      const pl = buf.slice(off, off + len);
      if (masked) { const m = buf.slice(off - 4, off); for (let i = 0; i < pl.length; i++) pl[i] ^= m[i & 3]; }
      buf = buf.slice(off + len);
      if (op === 8) { try { socket.end(frame('', 8)); } catch (e) {} return; }
      if (op === 9) socket.write(frame(pl.toString('utf8'), 10));
    }
  });
  const drop = () => clients.delete(socket);
  socket.on('close', drop); socket.on('error', drop);
});
setInterval(() => broadcast(JSON.stringify({ type: 'ping', t: Date.now() })), 15000);

setInterval(() => {
  const aa = accAt ? Date.now() - accAt : null;
  if (!accUp && aa != null && aa < 10000) { accUp = true; console.log('[OK] EA akun (SMC_Account) terhubung. Capital Plan bisa membaca akun.'); }
  else if (accUp && (aa == null || aa > 30000)) { accUp = false; console.log('[!] EA akun berhenti mengirim data (' + Math.round(aa / 1000) + ' dtk). Cek EA SMC_Account di MT5.'); }
}, 5000);

/* peringatan jam: offset server salah => candle bergeser */
setInterval(() => {
  if (STAT.skew.length < 10) return;
  const m = STAT.skew.slice().sort((a, b) => a - b)[STAT.skew.length >> 1];
  if (Math.abs(m) > 5 * 60 * 1000 && Date.now() - STAT.lastIngest < 5000)
    console.log('[PERINGATAN] waktu tick berbeda ' + Math.round(m / 60000) + ' menit dari jam PC. Cek zona waktu Windows dan jam PC (offset server MT5 bisa salah).');
}, 30000);

server.listen(PORT, HOST, () => {
  const ips = Object.values(os.networkInterfaces()).flat().filter(i => i && i.family === 'IPv4' && !i.internal).map(i => i.address);
  console.log('SMC MT5 Bridge aktif di http://' + HOST + ':' + PORT);
  console.log('Buka aplikasi di PC ini: http://' + (LOOPBACK ? HOST : '127.0.0.1') + ':' + PORT + '/   (taruh file aplikasi di folder ini sebagai index.html)');
  console.log('Kunci EA (BridgeKey) : ' + KEYS.ingest);
  if (!LOOPBACK) console.log('Kunci baca (HP/LAN)  : ' + KEYS.read + '   -> http://' + (ips[0] || 'IP-PC') + ':' + PORT + '/?k=' + KEYS.read);
  console.log('Data akun (baca saja): EA SMC_Account -> /ingest-account, dibaca Capital Plan lewat /account (kunci EA sama)');
  console.log('Menunggu data dari EA SMC_Bridge di MT5...');
});
