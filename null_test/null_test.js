/* NULL TEST: jalankan backtest bawaan aplikasi pada data acak (tanpa edge). Hasil yang sehat: expektansi ≈ -biaya, CI 95% mencakup 0.
   Pakai: cd folder berisi node_modules/jsdom; node null_test.js path/ke/index.html   (butuh: npm i jsdom)
   Catatan: data sintetis (random walk Gaussian, EUR/USD, parameter bawaan), hanya menguji mesin evaluasi, bukan pasar nyata. */
const {JSDOM,VirtualConsole}=require('jsdom');const fs=require('fs');
const html=fs.readFileSync((process.argv[2]||'index.html'),'utf8');
const vc=new VirtualConsole();const errs=[];vc.on('jsdomError',e=>errs.push(String(e.message).slice(0,120)));
const dom=new JSDOM(html,{runScripts:'dangerously',pretendToBeVisual:true,url:'https://example.test/',virtualConsole:vc,beforeParse(w){
 w.HTMLCanvasElement.prototype.getContext=function(){return new Proxy({},{get:(t,k)=>k==='measureText'?()=>({width:40}):k==='createLinearGradient'?()=>({addColorStop(){}}):()=>{},set:()=>true})};
 w.fetch=()=>Promise.reject(new TypeError('offline'));w.WebSocket=function(){this.readyState=3;this.close=()=>{}};w.ResizeObserver=class{observe(){}disconnect(){}};w.matchMedia=w.matchMedia||(()=>({matches:false,addListener(){},addEventListener(){}}));
 w.Notification=function(){};w.Notification.permission='denied';w.scrollTo=()=>{};w.alert=()=>{};w.confirm=()=>false;w.prompt=()=>null;w.URL.createObjectURL=()=>'blob:x';
}});
const w=dom.window;
setTimeout(async()=>{
 console.log('loaded; esc defined:',typeof w.eval('typeof esc')==='string'&&w.eval('typeof esc'),'| runBT:',w.eval('typeof runBT'),'| load errors:',errs.length,errs.slice(0,3));
 w.eval(`window.__gen=function(seed,N,vol){let s=seed,p=100;const r=()=>{s=(s*16807)%2147483647;return s/2147483647},g=()=>{let u=0;for(let i=0;i<6;i++)u+=r();return (u-3)/Math.sqrt(.5)};const t0=Date.UTC(2026,0,5,0,0,0),a=[];for(let i=0;i<N;i++){const o=p,mv=g()*vol,c0=o*(1+mv);let h=Math.max(o,c0),l=Math.min(o,c0);h*=1+Math.abs(g())*vol*.4;l*=1-Math.abs(g())*vol*.4;a.push({t:t0+i*900000,o,h,l,c:c0,v:0});p=c0}return a}`);
 const T0=Date.now();
 const run=async(tf,N,S0,K)=>JSON.parse(await w.eval(`(async()=>{const res=[];for(let k=1;k<=${K};k++){const c=__gen(${S0}+k*131,${N},0.0006);let R=null;try{R=await runBT(c,5,'${tf}','EUR/USD')}catch(e){continue}if(R)res.push({V:R.V,VL:R.VL,A:R.A,B:R.B,C:R.C,cand:R.F.cand,fill:R.F.fill})}return JSON.stringify(res)})()`));
 const st=a=>{const n=a.length;if(n<2)return{n};const m=a.reduce((p,x)=>p+x,0)/n,sd=Math.sqrt(a.reduce((p,x)=>p+(x-m)**2,0)/(n-1)),w=a.filter(x=>x>0).reduce((p,x)=>p+x,0),l=-a.filter(x=>x<0).reduce((p,x)=>p+x,0);return{n,mean:+m.toFixed(3),lo95:+(m-1.96*sd/Math.sqrt(n)).toFixed(3),hi95:+(m+1.96*sd/Math.sqrt(n)).toFixed(3),pf:+(l?w/l:9.99).toFixed(2),win:Math.round(a.filter(x=>x>0).length/n*100)+'%'}};
 for(const [tf,N,K] of [['15m',3000,120],['1h',3000,120]]){const res=await run(tf,N,5000,K);const cat=k=>res.flatMap(r=>r[k]);
  console.log('== TF',tf,'| series',res.length,'x',N,'bars | candidates',res.reduce((p,r)=>p+r.cand,0),'fills',res.reduce((p,r)=>p+r.fill,0),'| s',((Date.now()-T0)/1000).toFixed(0));
  for(const k of ['V','VL','A','B','C'])console.log('  ',k.padEnd(2),JSON.stringify(st(cat(k))));0}
 process.exit(0)},1500);
