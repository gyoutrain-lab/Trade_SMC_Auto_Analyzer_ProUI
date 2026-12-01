#!/usr/bin/env node
/*
 * mt5-bridge.js  -  SMC Auto Analyzer <-> MetaTrader 5 (DATA HARGA SAJA)
 *
 * Jalankan:   node mt5-bridge.js
 * Dari HP:    set HOST=0.0.0.0&&node mt5-bridge.js      (Windows cmd)
 *             HOST=0.0.0.0 node mt5-bridge.js           (Linux/macOS)
 *
 * Tanpa dependensi (hanya modul bawaan Node.js 16+).
 *
 *   EA SMC_Bridge.mq5  --POST /ingest (X-Key: BridgeKey)-->  bridge  <--GET/WS--  SMC Analyzer (browser)
 *
 * Endpoint baca (dipanggil aplikasi):
 *   GET /health                              -> {ok, ingestAgeMs, clockSkewMs, ...}
 *   GET /symbols                             -> {ok, symbols:[{s, tfs:["M1",...]}]}
 *   GET /candles?symbol=X&tf=M5&n=500        -> {ok, bars:[[t,o,h,l,c,v],...], bid, ask, ageMs}
 *   GET /tick?symbol=X                       -> {ok, b, a, t, ageMs}
 *   WS  /ws                                  -> {"type":"tick","s":..,"b":..,"a":..,"t":..}
 *   GET /                                    -> menyajikan aplikasi (index.html di folder yang sama)
 * Endpoint tulis (hanya EA):
 *   POST /ingest                             -> {ok:true}
 *
 * Environment (opsional): PORT, HOST, BRIDGE_KEY, READ_KEY, ALLOW_ORIGINS (pisah koma), APP_FILE
 */
'use strict';

const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');

/* ------------------------------------------------------------------ config */
const PORT = parseInt(process.env.PORT, 10) || 8765;
const HOST = process.env.HOST || '127.0.0.1';
const DIR = __dirname;
const KEYFILE = path.join(DIR, 'mt5-bridge.keys.json');
const MAX_BARS = 3000;          // per simbol/TF yang disimpan
const MAX_BODY = 4 * 1024 * 1024;
const TFS = ['M1', 'M5', 'M15', 'H1', 'H4', 'D1'];
const ALLOW_ORIGINS = (process.env.ALLOW_ORIGINS || 'https://gyoutrain-lab.github.io')
  .split(',').map(s => s.trim().replace(/\/+$/, '').toLowerCase()).filter(Boolean);

const rnd = () => crypto.randomBytes(8).toString('hex');
function loadKeys() {
  let k = {};
  try { k = JSON.parse(fs.readFileSync(KEYFILE, 'utf8')) || {}; } catch (e) { /* baru */ }
  let dirty = false;
  if (!k.bridgeKey) { k.bridgeKey = rnd(); dirty = true; }
  if (!k.readKey) { k.readKey = rnd(); dirty = true; }
  if (dirty) { try { fs.writeFileSync(KEYFILE, JSON.stringify(k, null, 2)); } catch (e) { /* folder read-only: kunci berganti tiap start */ } }
  return k;
}
const saved = loadKeys();
const BRIDGE_KEY = (process.env.BRIDGE_KEY || saved.bridgeKey).trim();
const READ_KEY = (process.env.READ_KEY || saved.readKey).trim();

/* ------------------------------------------------------------------- state */
const series = new Map();   // "SYM|TF" -> array bar [t,o,h,l,c,v] terurut naik
const ticks = new Map();    // SYM -> {s,b,a,t,at}
const known = new Map();    // SYM -> Set(TF)
const st = { lastIngestAt: 0, lastTickAt: 0, skew: null, off: null, ingests: 0, eaSeen: false, eaWarned: false };

const sha = s => crypto.createHash('sha256').update(String(s)).digest();
const keyEq = (a, b) => !!a && !!b && crypto.timingSafeEqual(sha(a), sha(b));

function isLocalAddr(a) {
  if (!a) return false;
  a = a.replace(/^::ffff:/, '');
  if (a === '127.0.0.1' || a === '::1') return true;
  const ifs = os.networkInterfaces();
  for (const n in ifs) for (const i of ifs[n]) if (i.address === a) return true;
  return false;
}
function lanAddrs() {
  const out = [], ifs = os.networkInterfaces();
  for (const n in ifs) for (const i of ifs[n]) if (i.family === 'IPv4' && !i.internal) out.push(i.address);
  return out;
}

/* --------------------------------------------------------------- bar store */
function upsert(arr, bar) {
  let lo = 0, hi = arr.length - 1;
  if (hi >= 0 && bar[0] > arr[hi][0]) { arr.push(bar); return; }
  while (lo <= hi) {
    const mid = (lo + hi) >> 1, t = arr[mid][0];
    if (t === bar[0]) { arr[mid] = bar; return; }
    if (t < bar[0]) lo = mid + 1; else hi = mid - 1;
  }
  arr.splice(lo, 0, bar);
}
const num = x => (typeof x === 'number' && isFinite(x)) ? x : NaN;
function cleanBar(d) {
  if (!Array.isArray(d) || d.length < 5) return null;
  const b = [num(d[0]), num(d[1]), num(d[2]), num(d[3]), num(d[4]), num(d[5]) || 0];
  if (b.slice(0, 5).some(isNaN) || b[0] <= 0) return null;
  return b;
}
const symOk = s => typeof s === 'string' && /^[\w.#@&$!%+\-]{1,40}$/.test(s);

function ingest(p) {
  const now = Date.now();
  let resync = false;
  st.lastIngestAt = now; st.ingests++;
  let sk = null;
  if (num(p.gmt) === p.gmt && p.gmt > 0) sk = now - p.gmt;          // jam PC bridge vs jam EA (UTC)
  if (num(p.skew) === p.skew && (sk === null || Math.abs(p.skew) > Math.abs(sk))) sk = p.skew;   // sisa pembulatan offset server
  if (sk !== null) st.skew = sk;
  if (num(p.off) === p.off) st.off = p.off;

  for (const b of (Array.isArray(p.bars) ? p.bars : [])) {
    if (!b || !symOk(b.s) || TFS.indexOf(b.tf) < 0 || !Array.isArray(b.d)) continue;
    const key = b.s + '|' + b.tf;
    if (!b.full && !series.has(key)) resync = true;                 // bridge baru restart: minta EA kirim riwayat penuh
    let arr = b.full ? [] : (series.get(key) || []);
    for (const d of b.d) { const c = cleanBar(d); if (c) upsert(arr, c); }
    if (arr.length > MAX_BARS) arr.splice(0, arr.length - MAX_BARS);
    if (arr.length) {
      series.set(key, arr);
      if (!known.has(b.s)) known.set(b.s, new Set());
      known.get(b.s).add(b.tf);
    }
  }
  for (const t of (Array.isArray(p.ticks) ? p.ticks : [])) {
    if (!t || !symOk(t.s)) continue;
    const bid = num(t.b), ask = num(t.a), tm = num(t.t);
    if (!(bid > 0) || !(tm > 0)) continue;
    const rec = { s: t.s, b: bid, a: ask > 0 ? ask : bid, t: tm, at: now };
    ticks.set(t.s, rec);
    st.lastTickAt = now;
    if (!known.has(t.s)) known.set(t.s, new Set());
    broadcast(rec);
  }
  return resync;
}

/* --------------------------------------------------------- minimal WebSocket */
const clients = new Set();
const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
function frame(op, payload) {
  const p = Buffer.isBuffer(payload) ? payload : Buffer.from(payload || '');
  const n = p.length;
  let h;
  if (n < 126) h = Buffer.from([0x80 | op, n]);
  else if (n < 65536) { h = Buffer.alloc(4); h[0] = 0x80 | op; h[1] = 126; h.writeUInt16BE(n, 2); }
  else { h = Buffer.alloc(10); h[0] = 0x80 | op; h[1] = 127; h.writeUInt32BE(0, 2); h.writeUInt32BE(n, 6); }
  return Buffer.concat([h, p]);
}
function wsSend(sock, buf) {
  if (sock.destroyed || !sock.writable) return;
  if (sock.writableLength > 1024 * 1024) return;          // klien lambat: lewati, jangan menumpuk memori
  try { sock.write(buf); } catch (e) { /* ignore */ }
}
function broadcast(r) {
  if (!clients.size) return;
  const f = frame(1, JSON.stringify({ type: 'tick', s: r.s, b: r.b, a: r.a, t: r.t }));
  for (const c of clients) wsSend(c, f);
}
function wsParse(sock, chunk) {
  sock._buf = sock._buf ? Buffer.concat([sock._buf, chunk]) : chunk;
  for (;;) {
    const b = sock._buf;
    if (b.length < 2) return;
    const op = b[0] & 0x0f, masked = (b[1] & 0x80) !== 0;
    let len = b[1] & 0x7f, off = 2;
    if (len === 126) { if (b.length < 4) return; len = b.readUInt16BE(2); off = 4; }
    else if (len === 127) { if (b.length < 10) return; len = b.readUInt32BE(6); off = 10; }
    if (len > 65536) { sock.destroy(); return; }
    const need = off + (masked ? 4 : 0) + len;
    if (b.length < need) return;
    let pl = b.subarray(off + (masked ? 4 : 0), need);
    if (masked) { const m = b.subarray(off, off + 4); pl = Buffer.from(pl); for (let i = 0; i < pl.length; i++) pl[i] ^= m[i & 3]; }
    sock._buf = b.subarray(need);
    if (op === 8) { try { sock.end(frame(8, pl.subarray(0, 2))); } catch (e) { /* */ } return; }
    if (op === 9) wsSend(sock, frame(10, pl));
    if (op === 10) sock._alive = true;
  }
}
setInterval(() => {
  for (const c of clients) {
    if (c._alive === false) { c.destroy(); continue; }
    c._alive = false;
    wsSend(c, frame(9, ''));
  }
}, 25000).unref();

/* -------------------------------------------------------------- http helpers */
function hostOk(req) {                                    // anti DNS-rebinding
  const h = String(req.headers.host || '').toLowerCase().replace(/:\d+$/, '').replace(/^\[|\]$/g, '');
  return h === 'localhost' || /^\d{1,3}(\.\d{1,3}){3}$/.test(h) || h.indexOf(':') >= 0;
}
function originOk(req) {
  const o = req.headers.origin;
  if (!o || o === 'null') return true;                    // fetch langsung / file://
  let u; try { u = new URL(o); } catch (e) { return false; }
  const h = u.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (h === 'localhost' || h === '127.0.0.1' || h === '::1') return true;
  if (ALLOW_ORIGINS.indexOf(o.toLowerCase().replace(/\/+$/, '')) >= 0) return true;
  return u.host.toLowerCase() === String(req.headers.host || '').toLowerCase();
}
function authRead(req, url) {
  const k = url.searchParams.get('k') || req.headers['x-key'] || '';
  if (keyEq(k, READ_KEY)) return true;
  return isLocalAddr(req.socket.remoteAddress) && hostOk(req) && originOk(req);
}
function cors(req, res) {
  const o = req.headers.origin;
  if (o) { res.setHeader('Access-Control-Allow-Origin', o); res.setHeader('Vary', 'Origin'); }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Key');
  res.setHeader('Access-Control-Allow-Private-Network', 'true');   // Chrome: https -> localhost/LAN
  res.setHeader('Access-Control-Max-Age', '600');
}
function send(req, res, code, obj, type) {
  cors(req, res);
  res.statusCode = code;
  res.setHeader('Cache-Control', 'no-store');
  if (type) { res.setHeader('Content-Type', type); res.end(obj); return; }
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(obj));
}
const fail = (req, res, code, err) => send(req, res, code, { ok: false, err });

/* ------------------------------------------------------------- static / app */
const MIME = { '.html': 'text/html; charset=utf-8', '.png': 'image/png', '.ico': 'image/x-icon', '.gif': 'image/gif', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.css': 'text/css' };
function findApp() {
  const c = [process.env.APP_FILE, 'index.html', 'Trade_SMC_MT5_Bridge.html', 'Trade_SMC_MT5_Bridge.txt', 'Trade_SMC_Auto_Analyzer_ProUI.html'].filter(Boolean);
  for (const n of c) { const p = path.resolve(DIR, n); if (fs.existsSync(p) && fs.statSync(p).isFile()) return p; }
  try {
    for (const n of fs.readdirSync(DIR)) {
      if (!/\.html?$/i.test(n)) continue;
      const p = path.join(DIR, n);
      if (fs.readFileSync(p, 'utf8').indexOf('SMC Auto Analyzer') >= 0) return p;
    }
  } catch (e) { /* */ }
  return null;
}
function serveStatic(req, res, pathname) {
  let file = null, type = MIME['.html'];
  if (pathname === '/' || pathname === '/index.html') file = findApp();
  else {
    const rel = decodeURIComponent(pathname).replace(/^\/+/, '');
    const ext = path.extname(rel).toLowerCase();
    const p = path.resolve(DIR, rel);
    if (rel && !rel.startsWith('.') && p.startsWith(DIR + path.sep) && MIME[ext] && ext !== '.html' &&
        !/^mt5-bridge/i.test(path.basename(rel)) && fs.existsSync(p) && fs.statSync(p).isFile()) { file = p; type = MIME[ext]; }
  }
  if (!file) {
    if (pathname !== '/') return fail(req, res, 404, 'tidak ditemukan');
    return send(req, res, 200,
      '<!doctype html><meta charset="utf-8"><title>MT5 Bridge</title><body style="font:14px system-ui;background:#0b0f17;color:#d6deeb;padding:24px">' +
      '<h3>MT5 Bridge berjalan</h3><p>File aplikasi belum ditemukan. Simpan aplikasi sebagai <code>index.html</code> di folder yang sama dengan <code>mt5-bridge.js</code> lalu muat ulang.</p>' +
      '<p><a style="color:#4f8cff" href="/health">/health</a> · <a style="color:#4f8cff" href="/symbols">/symbols</a></p>', 'text/html; charset=utf-8');
  }
  fs.readFile(file, (err, buf) => err ? fail(req, res, 500, 'gagal membaca file') : send(req, res, 200, buf, type));
}

/* ------------------------------------------------------------------- routes */
function handle(req, res) {
  let url;
  try { url = new URL(req.url, 'http://x'); } catch (e) { return fail(req, res, 400, 'URL salah'); }
  const p = url.pathname.replace(/\/+$/, '') || '/';

  if (req.method === 'OPTIONS') { cors(req, res); res.statusCode = 204; return res.end(); }

  if (p === '/ingest') {
    if (req.method !== 'POST') return fail(req, res, 405, 'gunakan POST');
    const k = req.headers['x-key'] || url.searchParams.get('key') || '';
    if (!keyEq(k, BRIDGE_KEY)) {
      if (Date.now() - (st.badKeyAt || 0) > 10000) { st.badKeyAt = Date.now(); console.log('[!] EA ditolak: BridgeKey salah (401). Salin kunci di atas ke input EA.'); }
      return fail(req, res, 401, 'BridgeKey salah (401)');
    }
    const chunks = []; let size = 0, dead = false;
    req.on('data', c => { size += c.length; if (size > MAX_BODY) { dead = true; fail(req, res, 413, 'terlalu besar'); req.destroy(); } else chunks.push(c); });
    req.on('end', () => {
      if (dead) return;
      let j; try { j = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch (e) { return fail(req, res, 400, 'JSON tidak valid'); }
      if (!j || typeof j !== 'object') return fail(req, res, 400, 'body kosong');
      let rs = false;
      try { rs = ingest(j); } catch (e) { return fail(req, res, 500, 'ingest gagal: ' + e.message); }
      if (!st.eaSeen) { st.eaSeen = true; console.log('[+] EA terhubung: ' + known.size + ' simbol'); }
      send(req, res, 200, rs ? { ok: true, resync: true } : { ok: true });
    });
    return;
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') return fail(req, res, 405, 'metode tidak didukung');
  if (!authRead(req, url)) return fail(req, res, 401, 'read key salah atau origin ditolak (401)');

  if (p === '/health') {
    const now = Date.now(), ref = st.lastTickAt || st.lastIngestAt;
    return send(req, res, 200, {
      ok: true, name: 'smc-mt5-bridge', v: 2, now,
      ingestAgeMs: ref ? now - ref : null,
      eaAgeMs: st.lastIngestAt ? now - st.lastIngestAt : null,
      clockSkewMs: st.skew, serverOffsetSec: st.off,
      symbols: known.size, clients: clients.size
    });
  }
  if (p === '/symbols') {
    const out = [];
    for (const [s, set] of known) out.push({ s, tfs: TFS.filter(t => set.has(t)) });
    out.sort((a, b) => a.s.localeCompare(b.s));
    return send(req, res, 200, { ok: true, symbols: out });
  }
  if (p === '/tick') {
    const s = url.searchParams.get('symbol') || '', r = ticks.get(s);
    if (!r) return fail(req, res, 404, 'tick ' + s + ' belum ada');
    return send(req, res, 200, { ok: true, s: r.s, b: r.b, a: r.a, t: r.t, ageMs: Date.now() - r.at });
  }
  if (p === '/candles') {
    const s = url.searchParams.get('symbol') || '', tf = (url.searchParams.get('tf') || '').toUpperCase();
    const n = Math.max(1, Math.min(MAX_BARS, parseInt(url.searchParams.get('n'), 10) || 500));
    if (TFS.indexOf(tf) < 0) return fail(req, res, 400, 'tf tidak didukung: ' + tf);
    const arr = series.get(s + '|' + tf);
    if (!arr || !arr.length) return fail(req, res, 404, 'candle ' + s + ' ' + tf + ' belum ada (EA masih memuat riwayat?)');
    const r = ticks.get(s);
    return send(req, res, 200, {
      ok: true, s, tf, bars: arr.slice(-n),
      bid: r ? r.b : 0, ask: r ? r.a : 0,
      ageMs: r ? Date.now() - r.at : null
    });
  }
  if (p === '/ws') return fail(req, res, 426, 'gunakan WebSocket');

  if (p === '/' || p === '/index.html' || /\.[a-z0-9]+$/i.test(p)) return serveStatic(req, res, p);
  return fail(req, res, 404, 'tidak ditemukan');
}

/* ------------------------------------------------------------------- server */
const server = http.createServer((req, res) => {
  try { handle(req, res); } catch (e) { try { fail(req, res, 500, 'error internal'); } catch (x) { /* */ } console.log('[!] ' + e.message); }
});
server.on('upgrade', (req, sock) => {
  let url;
  try { url = new URL(req.url, 'http://x'); } catch (e) { return sock.destroy(); }
  const reject = (code, msg) => { try { sock.end('HTTP/1.1 ' + code + ' ' + msg + '\r\nConnection: close\r\n\r\n'); } catch (e) { /* */ } };
  if (url.pathname.replace(/\/+$/, '') !== '/ws') return reject(404, 'Not Found');
  if (!authRead(req, url)) return reject(401, 'Unauthorized');
  const key = req.headers['sec-websocket-key'];
  if (!key || String(req.headers.upgrade).toLowerCase() !== 'websocket') return reject(400, 'Bad Request');
  const accept = crypto.createHash('sha1').update(key + GUID).digest('base64');
  sock.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + accept + '\r\n\r\n');
  sock.setNoDelay(true); sock._alive = true; sock._buf = null;
  clients.add(sock);
  sock.on('data', c => { try { wsParse(sock, c); } catch (e) { sock.destroy(); } });
  sock.on('close', () => clients.delete(sock));
  sock.on('error', () => { clients.delete(sock); });
  for (const r of ticks.values()) wsSend(sock, frame(1, JSON.stringify({ type: 'tick', s: r.s, b: r.b, a: r.a, t: r.t })));   // snapshot awal
});
server.on('clientError', (e, s) => { try { s.destroy(); } catch (x) { /* */ } });
server.on('error', e => {
  if (e.code === 'EADDRINUSE') console.log('\n[X] Port ' + PORT + ' sudah dipakai (bridge lain masih terbuka?). Tutup jendela lama, atau jalankan dengan PORT lain\n    dan ubah URL di daftar WebRequest MT5 serta kolom MT5 Bridge URL di aplikasi.');
  else console.log('\n[X] ' + e.message);
  process.exit(1);
});
process.on('uncaughtException', e => console.log('[!] ' + (e && e.message)));

server.listen(PORT, HOST, () => {
  const line = '='.repeat(64);
  console.log(line);
  console.log(' SMC MT5 Bridge  (data harga saja)  ·  http://' + (HOST === '0.0.0.0' ? '127.0.0.1' : HOST) + ':' + PORT);
  console.log(line);
  console.log(' Kunci EA (BridgeKey) : ' + BRIDGE_KEY);
  console.log('   -> tempel di input EA "BridgeKey" (tab Inputs)');
  if (HOST === '0.0.0.0' || HOST === '::') {
    console.log(' Akses dari HP (satu Wi-Fi), buka salah satu alamat ini di browser HP:');
    for (const ip of lanAddrs()) console.log('   http://' + ip + ':' + PORT + '/?k=' + READ_KEY);
    console.log(' (izinkan Node.js di Windows Firewall bila diminta)');
  } else {
    console.log(' Read key (hanya untuk akses HP/LAN): ' + READ_KEY);
    console.log(' Untuk HP: tutup, lalu jalankan  set HOST=0.0.0.0&&node mt5-bridge.js');
  }
  console.log(' Aplikasi: ' + (findApp() ? 'http://127.0.0.1:' + PORT + '/' : 'simpan aplikasi sebagai index.html di folder ini (opsional)'));
  console.log(' Kunci tersimpan di mt5-bridge.keys.json (tetap sama tiap dijalankan).');
  console.log(line);
  console.log(' Menunggu EA... JANGAN tutup jendela ini selama dipakai.');
});

let wasLive = false;
setInterval(() => {
  const live = st.lastIngestAt && Date.now() - st.lastIngestAt < 15000;
  if (live && !wasLive && st.eaSeen) console.log('[+] EA aktif · ' + known.size + ' simbol · klien: ' + clients.size);
  if (!live && wasLive) console.log('[!] EA berhenti mengirim data (>15 dtk). Cek MT5 / tab Experts.');
  wasLive = !!live;
}, 5000).unref();
