const fs=require('fs'),vm=require('vm');
const file=process.argv[2];const html=fs.readFileSync(file,'utf8');
const blocks=[...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map(m=>m[1]);
const mk=()=>{const t=function(){};const h={get(o,k){if(k===Symbol.toPrimitive)return()=>'';if(k==='length')return 0;if(k==='value'||k==='textContent'||k==='innerHTML'||k==='id'||k==='className')return o['_'+k]||'';if(k==='checked')return o._checked!==undefined?o._checked:true;if(k==='style'||k==='classList'||k==='dataset'||k==='children')return new Proxy(function(){},h);if(k==='then')return undefined;if(k==='getContext')return()=>new Proxy(function(){},h);return new Proxy(function(){},h)},set(o,k,v){o['_'+k]=v;return true},apply(){return new Proxy(function(){},h)},construct(){return new Proxy(function(){},h)}};return new Proxy(t,h)};
const el=mk();
const store={};
const sb={console:{log(){},warn(){},error(){}},document:new Proxy({},{get:(o,k)=>k==='querySelector'||k==='getElementById'?()=>mk():k==='querySelectorAll'?()=>[]:k==='createElement'?()=>mk():mk()}),
 localStorage:{getItem:k=>store[k]??null,setItem:(k,v)=>store[k]=String(v),removeItem:k=>delete store[k]},
 navigator:{userAgent:'node',serviceWorker:undefined,onLine:true},location:{hash:'',search:'',href:'',protocol:'https:',host:'x'},
 setTimeout:(f)=>{Promise.resolve().then(()=>{try{f()}catch(e){}});return 0},setInterval:()=>0,clearTimeout(){},clearInterval(){},requestAnimationFrame:()=>0,fetch:()=>Promise.reject(new Error('offline')),
 addEventListener(){},matchMedia:()=>({matches:false,addEventListener(){}}),Intl,Date,Math,JSON,Promise,performance:{now:()=>Date.now()},innerWidth:1200,innerHeight:800,devicePixelRatio:1,
 WebSocket:function(){this.close=()=>{}},AbortController,URL,URLSearchParams,TextDecoder,TextEncoder,Image:function(){},Notification:function(){},CanvasRenderingContext2D:function(){},atob,btoa};
Object.assign(sb,{scrollTo(){},scroll(){},open(){},alert(){},confirm:()=>false,prompt:()=>null,getComputedStyle:()=>mk(),print(){},removeEventListener(){},dispatchEvent(){},postMessage(){},caches:undefined,indexedDB:undefined,visualViewport:undefined,screen:{width:1200,height:800},history:{pushState(){},replaceState(){}},CustomEvent:function(){},Event:function(){},MutationObserver:function(){this.observe=()=>{}},ResizeObserver:function(){this.observe=()=>{}},IntersectionObserver:function(){this.observe=()=>{}},Worker:function(){},Blob:function(){},FileReader:function(){},Audio:function(){this.play=()=>Promise.resolve()},AudioContext:function(){},Path2D:function(){},structuredClone:x=>JSON.parse(JSON.stringify(x))});sb.window=sb;sb.self=sb;sb.globalThis=sb;
const ctx=vm.createContext(sb);
let code=blocks[1];
// expose internals
code+=`\n;globalThis.cleanBars=typeof cleanBars!=="undefined"?cleanBars:null;globalThis.__T={analyze,buildSignal,runBT,S,stats,edgeStat};if(typeof btFunnel!=='undefined'){__T.btFunnel=btFunnel;__T.btWF=btWF}`;
try{vm.runInContext(code,ctx,{timeout:20000})}catch(e){console.log('LOAD ERR',e.message.slice(0,200));}
const T=sb.__T;if(!T){console.log('no exports');process.exit(1)}
// synthetic XAU 15m: trending legs + pullbacks + noise (NOT real data)
function gen(n,seed){let x=seed,r=()=>{x=(x*1664525+1013904223)%4294967296;return x/4294967296};let p=2650,t=Date.UTC(2026,10,2,0,0),out=[],dr=0;
 for(let i=0;i<n;i++){if(i%60===0)dr=(r()-.5)*1.2;const o=p,mv=dr+(r()-.5)*3.2,c=o+mv,h=Math.max(o,c)+r()*1.6,l=Math.min(o,c)-r()*1.6;out.push({t,o,h,l,c,v:100+r()*200});p=c;t+=9e5}return out}
(async()=>{
 for(const seed of [7,21,99]){
  const c=gen(900,seed);T.S.sym='XAU/USD';T.S.cur='XAU/USD';
  let R;try{R=await T.runBT(c,5,'15m','XAU/USD')}catch(e){console.log('runBT ERR',e.stack.slice(0,300));continue}
  if(!R){console.log('seed',seed,'R null');continue}
  const F=R.F||{n:0,cand:0,ver:0,tb:0,fill:0,fail:{}},st=T.stats(R.V);
  console.log('seed',seed,'fills(A+B+C)',R.A.length+R.B.length+R.C.length,'tierA/verified',R.V.length,'tierB',(R.TB||[]).length,'pts',F.n,'cand',F.cand,'A',F.ver,'B',F.tb,'fill',F.fill,'trades',st.n,'exp',st.m.toFixed(2),'| topfail',Object.entries(F.fail).sort((a,b)=>b[1]-a[1]).slice(0,3).map(e=>e[0]+':'+e[1]).join(','));
  try{if(!T.btFunnel)throw new Error("n/a in orig");const h=T.btFunnel(F,c.length)+T.btWF(R.V);console.log(' html ok',h.length)}catch(e){console.log(' html ERR',e.message)}
 }
})();
(async()=>{const cb=vm.runInContext('typeof cleanBars==="function"?cleanBars:null',ctx);if(!cb)return;
 const mkc=(spike)=>{let p=174.3,t=Date.UTC(2026,11,5),o=[],x=5;const r=()=>{x=(x*1664525+1013904223)%4294967296;return x/4294967296};
  for(let i=0;i<300;i++){const op=p,c=op+(r()-.5)*.3,h=Math.max(op,c)+r()*.12,l=Math.min(op,c)-r()*.12;o.push({t,o:op,h,l,c,v:1});p=c;t+=36e5}
  if(spike){const k=o[o.length-1];k.l=171.64;k.h=176.6;k.c=176.3}return o};
 const a=cb(mkc(false),'EUR/JPY','1h'),b=cb(mkc(true),'EUR/JPY','1h');
 console.log('TAIL normal ->',JSON.stringify(a.tailSus),'| spike ->',JSON.stringify(b.tailSus),'| registry',JSON.stringify(cb.sus));
})();
(async()=>{const cb=vm.runInContext('typeof cleanBars==="function"?cleanBars:null',ctx);if(!cb||!cb.repair){return}
 const mkc=m=>{let p=174.3,t=Date.UTC(2026,11,5),o=[],x=5;const r=()=>{x=(x*1664525+1013904223)%4294967296;return x/4294967296};
  for(let i=0;i<300;i++){const op=p,c=op+(r()-.5)*.3,h=Math.max(op,c)+r()*.12,l=Math.min(op,c)-r()*.12;o.push({t,o:op,h,l,c,v:1});p=c;t+=36e5}
  const k=o[o.length-1];if(m==='wick'){k.l=171.64}if(m==='close'){k.l=171.64;k.h=176.6;k.c=176.3}o.px=k.c;return o};
 for(const m of ['none','wick','close']){const d=mkc(m);cb(d,'EUR/JPY','1h');const before=d.tailSus,px0=d.px;if(before)cb.repair(d,'EUR/JPY','1h');const k=d[d.length-1];
  console.log('REPAIR',m,'| flagged:',JSON.stringify(before),'| after:',JSON.stringify(d.tailSus),'| last h/l/c',k.h.toFixed(2),k.l.toFixed(2),k.c.toFixed(2),'| px',px0.toFixed(2),'->',d.px.toFixed(2))}
})();
(async()=>{const g=vm.runInContext('typeof evCard==="function"?evCard:null',ctx);if(!g)return;
 const rows=[];let x=3;const r=()=>{x=(x*1664525+1013904223)%4294967296;return x/4294967296};
 for(let i=0;i<120;i++){const win=r()<.45;rows.push({id:'t'+i,tier:i%3?'A':'B',sym:'XAU/USD',tf:'15m',dir:1,seen:i,ct:i+1,r:win?1.6:-1,st:win?'tp2':'sl',soft:i%4===0?['Value / AMD']:[],mt5:i%2===0})}
 vm.runInContext('store("fwlog",'+JSON.stringify(JSON.stringify(rows))+')',ctx);
 const h=g();console.log('EVCARD',h.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').slice(0,330))})();
