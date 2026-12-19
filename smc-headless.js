/* SMC Analyzer · runner headless: menjalankan dashboard yang SAMA di latar belakang PC agar alert ntfy tetap terkirim
   walau tab/browser Anda tertutup. PC harus menyala. Cara pakai:
     npm i puppeteer-core
     (Windows)  set NTFY_TOPIC=smc-xxxxxxxx&& set MT_KEY=kunci-bridge&& set WATCHLIST=XAU/USD,EUR/USD&& node smc-headless.js
   Opsional: SMC_FILE (default MT5_DEMO_FOOTPRINT_EVA3.html), MT_URL (default http://127.0.0.1:8765), CHROME (path chrome/edge), PORT. */
const http=require('http'),fs=require('fs'),path=require('path'),puppeteer=require('puppeteer-core');
const FILE=path.resolve(process.env.SMC_FILE||'MT5_DEMO_FOOTPRINT_EVA3.html'),PORT=+process.env.PORT||8780;
const CHROME=process.env.CHROME||['C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe','C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe','/usr/bin/google-chrome','/usr/bin/chromium','/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(p=>fs.existsSync(p));
if(!CHROME){console.error('Chrome/Edge tidak ditemukan. Set CHROME=path');process.exit(1)}
if(!process.env.NTFY_TOPIC){console.error('Set NTFY_TOPIC (topik acak panjang) dan berlangganan di aplikasi ntfy HP.');process.exit(1)}
const LS={adNt:process.env.NTFY_TOPIC,alerts:'1',asc:'1',keepkeys:'1',mtu:process.env.MT_URL||'http://127.0.0.1:8765'};
if(process.env.MT_KEY)LS.mtk=process.env.MT_KEY;if(process.env.WATCHLIST)LS.wl=process.env.WATCHLIST;
http.createServer((q,r)=>{r.setHeader('Content-Type','text/html; charset=utf-8');fs.createReadStream(FILE).on('error',()=>{r.statusCode=404;r.end()}).pipe(r)}).listen(PORT,'127.0.0.1');
const log=m=>console.log(new Date().toISOString().slice(11,19),m);
async function once(){
 const br=await puppeteer.launch({executablePath:CHROME,headless:'new',args:['--no-sandbox','--autoplay-policy=no-user-gesture-required','--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows']});
 const pg=await br.newPage();await pg.setViewport({width:1280,height:900});
 pg.on('pageerror',e=>log('pageerror '+String(e).slice(0,160)));
 await pg.evaluateOnNewDocument(o=>{for(const k in o)try{localStorage.setItem(k,o[k])}catch(e){}},LS);
 await pg.goto('http://127.0.0.1:'+PORT+'/',{waitUntil:'domcontentloaded'});log('dashboard berjalan (headless) · topik ntfy: '+LS.adNt);
 const t0=Date.now();
 while(br.isConnected()){await new Promise(r=>setTimeout(r,6e4));
  try{const h=await pg.evaluate(()=>({n:(window.S&&S.scan&&S.scan.length)||0,p:(document.querySelector('#prog')||{}).textContent||''}));log('scan '+h.n+' simbol · '+h.p.slice(0,70))}catch(e){log('halaman tidak merespons, restart');break}
  if(Date.now()-t0>6*36e5){log('restart berkala 6 jam');break}}
 await br.close().catch(()=>{});}
(async()=>{for(;;){try{await once()}catch(e){log('error: '+e.message)}await new Promise(r=>setTimeout(r,5e3))}})();
