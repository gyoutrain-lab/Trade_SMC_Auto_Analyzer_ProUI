/* SMC Guide Watch: menjalankan index.html (mesin yang SAMA dengan aplikasi) di browser headless,
   dengan Live auto-scan + Alerts aktif dan topik ntfy terisi, supaya Guide Picks (AKTIF / POTENSIAL)
   terkirim ke HP walau aplikasi tidak dibuka. Dipanggil oleh .github/workflows/guide-watch.yml (atau `node guide-watch.js` di server sendiri).
   Env: NTFY_TOPIC (wajib), PAGE_URL (opsional, default file index.html lokal), RUN_MIN (default 6), TD_KEY (opsional), SENT_FILE (default .gp-sent.json) */
const fs=require('fs'),path=require('path'),{chromium}=require('playwright');
const topic=(process.env.NTFY_TOPIC||'').trim(),runMin=Math.max(.2,+process.env.RUN_MIN||6),sentFile=process.env.SENT_FILE||'.gp-sent.json',
  url=process.env.PAGE_URL||('file://'+path.resolve(__dirname,'index.html')),tdKey=(process.env.TD_KEY||'').trim();
if(!topic){console.error('NTFY_TOPIC belum diisi');process.exit(1)}
let sent='{}';try{sent=fs.readFileSync(sentFile,'utf8')}catch(e){}
(async()=>{
  const b=await chromium.launch({args:['--disable-web-security','--no-sandbox']}),ctx=await b.newContext({viewport:{width:1280,height:900}}),p=await ctx.newPage();
  await ctx.addInitScript(({topic,sent,tdKey})=>{try{
    localStorage.setItem('adNt',topic);localStorage.setItem('alerts','1');localStorage.setItem('asc','1');localStorage.setItem('gpSent',sent);
    if(tdKey)localStorage.setItem('tdkey',tdKey)}catch(e){}},{topic,sent,tdKey});
  p.on('pageerror',e=>console.log('pageerror',e.message));
  await p.goto(url,{waitUntil:'load'});
  const end=Date.now()+runMin*6e4;let last='';
  while(Date.now()<end){
    await p.waitForTimeout(15000);
    try{const st=await p.evaluate(()=>({prog:(document.querySelector('#prog')||{}).textContent||'',picks:(typeof gpList==='function'?gpList().map(x=>x.r.sym+':'+x.g.cat):[])}));
      const line=JSON.stringify(st);if(line!==last){console.log(new Date().toISOString(),line);last=line}}catch(e){}
  }
  try{fs.writeFileSync(sentFile,await p.evaluate(()=>localStorage.getItem('gpSent')||'{}'))}catch(e){console.log('simpan sent gagal',e.message)}
  await b.close();
})().catch(e=>{console.error(e);process.exit(1)});
