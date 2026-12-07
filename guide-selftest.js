/* Tes otomatis aturan Guide (gdEval / skor / korelasi / alarm / BATAL). Jalankan: node guide-selftest.js (butuh playwright).
   Memakai data demo + sinyal sintetis; tidak membutuhkan internet. Exit code 1 bila ada yang gagal. */
const path=require('path'),{chromium}=require('playwright');
(async()=>{
  const b=await chromium.launch({args:['--no-sandbox']}),p=await b.newPage(),errs=[];
  p.on('pageerror',e=>errs.push(e.message));
  await p.goto('file://'+path.resolve(__dirname,'index.html'));await p.waitForTimeout(1500);
  const res=await p.evaluate(async()=>{
    const T=[],ok=(n,c,x)=>T.push({n,ok:!!c,x:c?'':String(x==null?'':x)});
    $('#asc').checked=false;$('#alerts').checked=true;S.D=S.D||{};store('adNt','tes');store('gpSent','{}');store('gpDay','{}');for(const k in GPS)delete GPS[k];
    const calls=[];const of=window.fetch;window.fetch=(u,o)=>{if(/ntfy/.test(u)){calls.push(o&&o.headers&&o.headers.Title);return Promise.resolve({ok:true})}return of(u,o)};
    const mk=(sym,o={},pct=.38,dir=1)=>{const d=demo('15m');S.D[sym]=d;const r=sbuild(sym,null,'15m',5),px=d[d.length-1].c;
      r.h=dir;r.A.trend=dir;r.A.pd.pct=pct;
      r.sg=Object.assign({},r.sg,{dir,entry:px,sl:px-dir,tp1:px+dir*4,tp2:px+dir*8,verified:true,inZone:true,tapped:true,react:true,dist:0,chk:[{ok:true},{ok:true},{ok:true},{ok:true}],rr:8,rr1:4,cost:.01,cr:.01,tp1src:'2R',score:9,max:12,status:'LONG SETUP',sub:'x',why:[],grade:'A'},o);return r};
    const E=r=>gdEval(r);
    let r=mk('BTC/USD');ok('AKTIF terkonfirmasi lolos',E(r).pick&&E(r).pick.cat==='AKTIF'&&E(r).pick.conf,JSON.stringify(E(r)));
    ok('skor 0-100',E(r).pick.score>0&&E(r).pick.score<=100,E(r).pick.score);
    r=mk('BTC/USD');r.h=-1;ok('bias TF atas berlawanan ditolak',!E(r).pick&&/bias/.test(E(r).why),E(r).why);
    r=mk('BTC/USD',{},.8);ok('beli di premium ditolak',!E(r).pick&&/55%/.test(E(r).why),E(r).why);
    r=mk('BTC/USD',{},.62,-1);ok('jual di premium 62% lolos (mendekati 50%)',E(r).pick&&E(r).pick.dir<0,E(r).why);
    r=mk('BTC/USD',{},.3,-1);ok('jual di diskon ditolak',!E(r).pick,E(r).why);
    r=mk('BTC/USD');{const px=S.D['BTC/USD'][S.D['BTC/USD'].length-1].c;r.sg.sl=px+1}ok('harga menembus SL ditolak',!E(r).pick&&/SL/.test(E(r).why),E(r).why);
    r=mk('BTC/USD');{const px=S.D['BTC/USD'][S.D['BTC/USD'].length-1].c;r.sg.entry=px-3;r.sg.tp1=px+1;r.sg.sl=px-6}ok('sudah >50% ke TP1 ditolak',!E(r).pick&&/50%/.test(E(r).why),E(r).why);
    r=mk('BTC/USD');S.D['BTC/USD'][S.D['BTC/USD'].length-1].t=Date.now()-36e5*5;ok('candle basi ditolak',!E(r).pick&&/basi/.test(E(r).why),E(r).why);
    r=mk('BTC/USD');S.D['BTC/USD'].stale=true;ok('data cache ditolak',!E(r).pick&&/cache/.test(E(r).why),E(r).why);
    r=mk('BTC/USD',{inZone:false,tapped:false,react:false,dist:1});ok('POTENSIAL saat belum di zona',E(r).pick&&E(r).pick.cat==='POTENSIAL',E(r).why);
    r=mk('BTC/USD',{inZone:false,tapped:false,dist:5});ok('terlalu jauh (>3 ATR) ditolak',!E(r).pick,E(r).why);
    r=mk('BTC/USD',{verified:false,chk:[{ok:true},{ok:false},{ok:false},{ok:true}],inZone:false,tapped:false,dist:1});ok('dua gate gagal ditolak',!E(r).pick,E(r).why);
    const a=mk('BTC/USD',{},.15),c2=mk('BTC/USD',{},.5);ok('diskon lebih dalam = skor lebih tinggi',E(a).pick.score>E(c2).pick.score,E(a).pick.score+' vs '+E(c2).pick.score);
    ok('kluster USD: EUR/USD buy vs USD/JPY buy beda eksposur',gdCluster('EUR/USD',1)!==gdCluster('USD/JPY',1)&&gdCluster('EUR/USD',1)===gdCluster('GBP/USD',1)&&gdCluster('USD/JPY',1)===gdCluster('USD/CHF',1));
    ok('kluster logam / kripto / saham',gdCluster('XAU/USD',1)===gdCluster('GLD',1)&&gdCluster('BTC/USD',1)===gdCluster('ETH/USD',1)&&gdCluster('SPY',1)===gdCluster('NVDA',1));
    /* korelasi + alarm */
    calls.length=0;const B=mk('BTC/USD',{},.2),Et=mk('ETH/USD',{},.45);S.scan=[B,Et];
    const L=gpList();ok('hanya satu wakil per kluster',L.filter(x=>!x.g.corr).length===1&&L.find(x=>!x.g.corr).r.sym==='BTC/USD',JSON.stringify(L.map(x=>[x.r.sym,x.g.corr])));
    B._gp=gdPick(B);Et._gp=gdPick(Et);gpAlarm(Et);ok('alarm ticker korelasi ditekan',calls.length===0,calls);
    gpAlarm(B);gpAlarm(B);ok('alarm wakil terkirim sekali (dedupe)',calls.length===1&&/AKTIF BTC/.test(calls[0]),calls);
    gpCancel('BTC/USD',1,'tes');ok('BATAL terkirim sekali',calls.length===2&&/BATAL/.test(calls[1]),calls);
    gpCancel('BTC/USD',1,'tes');ok('BATAL tidak diulang',calls.length===2,calls);
    calls.length=0;const W=mk('SOL/USD',{react:false,conf:false,inZone:false,tapped:false,dist:2,rr1:0.2,cr:.1},.55);W._gp=gdPick(W);S.scan=[W];
    ok('skor rendah tidak memicu alarm',W._gp&&W._gp.score<GP_MIN,W._gp&&W._gp.score);gpAlarm(W);ok('alarm skor rendah ditekan',calls.length===0,calls);
    /* Entry Guide: Pro Desk yang belum menghitung simbol tidak boleh memblokir langkah 7 */
    S.sym='EUR/USD';$('#tf').value='15m';{const d=demo('15m');S.candles=d;S.A=analyze(d,5);S.htfTrend=S.A.trend||1;S.vp=vprofile(d,LB['15m']);S.amd=amd(d,S.A,S.vp);S.sig=buildSignal(d,S.A,S.htfTrend,d[d.length-1].c,{sym:'EUR/USD'})}
    PRO.cur=null;renderGuide();{const t=document.querySelector('#gdOut').innerText;ok('langkah 7 tanpa data desk = tidak memblokir',/tidak memblokir/.test(t)&&/\/6 lolos|ENTRY|JANGAN/.test(t)&&!/✗\s*\n7 ·/.test(t),t.slice(0,400))}
    ok('langkah 2 menjelaskan zona terdekat',/ATR|Tidak ada order block|Belum ada kandidat|lolos semua gate|terverifikasi|berlawanan/.test(document.querySelector('#gdOut').innerText));
    return T});
  let bad=0;res.forEach(t=>{console.log((t.ok?'PASS ':'FAIL ')+t.n+(t.ok?'':'  → '+t.x));if(!t.ok)bad++});
  if(errs.length){console.log('PAGE ERRORS',errs);bad++}
  console.log(bad?`\n${bad} GAGAL`:`\nSemua ${res.length} tes lolos`);await b.close();process.exit(bad?1:0)
})().catch(e=>{console.error(e);process.exit(1)});
