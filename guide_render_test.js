const fs=require('fs'),vm=require('vm');
const html=fs.readFileSync(process.argv[2],'utf8'),blocks=[...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map(m=>m[1]);
let OUT={};const vals={'#tf':'15m','#bal':'10','#lev':'500','#scStyle':'15m','#risk':'1','#news':'','#src':'MT5 · test'};
const mk=(key)=>{const t=function(){};const h={get(o,k){if(k===Symbol.toPrimitive)return()=>'';if(k==='length')return 0;if(k==='value')return vals[key]!==undefined?vals[key]:'';if(k==='textContent')return vals[key]!==undefined?vals[key]:'';if(k==='innerHTML')return OUT[key]||'';if(k==='checked')return key==='#mt5Req'?false:true;if(k==='then')return undefined;return new Proxy(function(){},h)},set(o,k,v){if(k==='innerHTML')OUT[key]=v;return true},apply(){return new Proxy(function(){},h)}};return new Proxy(t,h)};
const els={},q=s=>els[s]||(els[s]=mk(s));
const store={};
const sb={console:{log(){},warn(){},error(){}},document:new Proxy({},{get:(o,k)=>k==='querySelector'||k==='getElementById'?q:k==='querySelectorAll'?()=>[]:k==='createElement'?()=>mk('x'):mk('d')}),
localStorage:{getItem:k=>store[k]??null,setItem:(k,v)=>store[k]=String(v),removeItem:k=>delete store[k]},navigator:{userAgent:'node',onLine:true},location:{hash:'',search:'',href:'',protocol:'https:',host:'x'},
setTimeout:(f)=>{Promise.resolve().then(()=>{try{f()}catch(e){}});return 0},setInterval:()=>0,clearTimeout(){},clearInterval(){},requestAnimationFrame:()=>0,fetch:()=>Promise.reject(new Error('offline')),addEventListener(){},matchMedia:()=>({matches:false,addEventListener(){}}),Intl,Date,Math,JSON,Promise,performance:{now:()=>Date.now()},innerWidth:1200,innerHeight:800,devicePixelRatio:1,WebSocket:function(){},AbortController,URL,URLSearchParams,scrollTo(){},scroll(){},open(){},alert(){},confirm:()=>false,prompt:()=>null,getComputedStyle:()=>mk('x'),Event:function(){},CustomEvent:function(){},MutationObserver:function(){this.observe=()=>{}},ResizeObserver:function(){this.observe=()=>{}},Blob:function(){},FileReader:function(){},Audio:function(){},AudioContext:function(){},structuredClone:x=>JSON.parse(JSON.stringify(x)),history:{pushState(){},replaceState(){}},screen:{}};
sb.window=sb;sb.self=sb;sb.globalThis=sb;const ctx=vm.createContext(sb);
blocks.forEach((b,i)=>{try{vm.runInContext(b,ctx,{timeout:20000})}catch(e){console.log('LOAD',i,e.message.slice(0,120))}});
try{vm.runInContext('globalThis.__T={analyze,buildSignal,renderGuide,S}',ctx)}catch(e){console.log('EXP',e.message)}
const T=sb.__T;let x=11;const r=()=>{x=(x*1664525+1013904223)%4294967296;return x/4294967296};
let p=1.0850,t=Date.UTC(2026,11,7),c=[];for(let i=0;i<600;i++){const o=p,cl=o+(r()-.48)*.0006,h=Math.max(o,cl)+r()*.0002,l=Math.min(o,cl)-r()*.0002;c.push({t,o,h,l,c:cl,v:100});p=cl;t+=9e5}
T.S.sym='EUR/USD';T.S.cur='EUR/USD';T.S.candles=c;T.S.demo=false;T.S.mode='live';T.S.A=T.analyze(c);
try{T.S.sig=T.buildSignal(c,T.S.A,null,c[c.length-1].c,{})}catch(e){console.log('BS ERR',e.message)}
try{T.renderGuide();const h=(OUT['#gdOut']||'');console.log(h?h.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').slice(0,700):'EMPTY')}catch(e){console.log('RG ERR',e.stack.split('\n').slice(0,3).join(' | '))}
