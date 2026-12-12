// Golden test mesin SMC: dataset sintetis deterministik -> hasil harus sama persis dengan snapshot.
// Ubah snapshot hanya sengaja: node tests/golden.mjs --update (lalu review diff di PR).
import fs from 'node:fs';import vm from 'node:vm';
const root=new URL('../',import.meta.url),dir=new URL('src/modules/',root),src=fs.readdirSync(dir).sort().map(f=>fs.readFileSync(new URL(f,dir),'utf8')).join('\n');
function grab(re){const m=re.exec(src);if(!m)throw new Error('tidak ketemu: '+re);let i=src.indexOf('{',m.index),d=0,j=i;for(;j<src.length;j++){if(src[j]==='{')d++;else if(src[j]==='}'&&--d===0)break}return src.slice(m.index,j+1)}
function rng(s){return()=>(s=(s*1664525+1013904223)%4294967296)/4294967296}
function series(seed,n){const r=rng(seed);let p=2000,t=1.7e12;const o=[];for(let i=0;i<n;i++){const tr=Math.sin(i/55)*0.9,op=p,cl=op+tr+(r()-.5)*5,h=Math.max(op,cl)+r()*2.5,l=Math.min(op,cl)-r()*2.5;o.push({t:t+i*9e5,o:+op.toFixed(2),h:+h.toFixed(2),l:+l.toFixed(2),c:+cl.toFixed(2),v:Math.round(100+r()*900)});p=cl}return o}
const parts=[grab(/function findSwings\(/),grab(/function analyze\(/),src.match(/const agg=\(c,k\)=>\{[^\n]*\n/)[0],grab(/function walk\(/)];
function dep(n){let m=new RegExp('(?:async )?function '+n+'\\(').exec(src);if(m)return grab(new RegExp('(?:async )?function '+n+'\\('));m=new RegExp('^const '+n+'=[^\\n]*\\n','m').exec(src);if(m)return m[0];throw new Error('dependensi tidak ketemu: '+n)}
const names=['findSwings','analyze','agg','walk'];let ctx,X;const have=new Set();
for(let k=0;k<40;k++){try{ctx=vm.createContext({Math,Number,Array,Object,JSON,Date,console,isFinite,parseFloat,Infinity});vm.runInContext(parts.join('\n')+'\nglobalThis.__X={'+names.join(',')+'};',ctx);X=ctx.__X;
 const c=series(1,600);X.analyze(c,5);X.findSwings(c,5);X.agg(c,4);break}catch(e){const m=/(\w+) is not defined/.exec(e.message);if(!m||have.has(m[1]))throw e;have.add(m[1]);parts.unshift(dep(m[1]))}}
const out={};for(const seed of [1,7,42]){const c=series(seed,600),A=X.analyze(c,5),sw=X.findSwings(c,5);
 out['seed'+seed]={swings:Array.isArray(sw)?sw.length:Object.keys(sw).length,analyzeKeys:Object.keys(A).sort(),obs:(A.obs||[]).length,fvgs:(A.fvgs||[]).length,trend:A.trend??A.bias??null,
  aggLen:X.agg(c,4).length,aggLast:X.agg(c,4).slice(-1)[0]}}
// Tes walk: SL didahulukan, TP diabaikan di bar fill, gap melewati SL = rugi > 1R, timeout 60 bar.
{const mk=(o,h,l,c)=>({o,h,l,c}),eq=(n,g,e)=>{if(JSON.stringify(g)!==JSON.stringify(e)){console.error('WALK GAGAL '+n+': dapat '+JSON.stringify(g)+' harap '+JSON.stringify(e));process.exit(1)}},w=(...a)=>{const x=X.walk(...a);return x&&{r:+x.r.toFixed(6),k:x.k}};
 eq('TP tercapai, TP bar fill diabaikan',w([mk(100,103,99.5,101),mk(100,101,99.5,100.5),mk(100.5,102.5,100.2,102)],0,1,99,102,100,1,true),{r:2,k:2});
 eq('SL & TP satu bar = SL',w([mk(100,100.5,99.5,100),mk(100,103,98.5,102)],0,1,99,102,100,1,true),{r:-1,k:1});
 eq('gap melewati SL > 1R',w([mk(100,100.5,99.5,100),mk(98,98.5,97.5,98)],0,1,99,102,100,1,true),{r:-2,k:1});
 eq('SL di bar fill = -1R',w([mk(100,100.5,98.5,99)],0,1,99,102,100,1,true),{r:-1,k:0});
 eq('short TP',w([mk(100,100.5,99.5,100),mk(100,100.5,97.5,98)],0,-1,101,98,100,1,true),{r:2,k:1});
 eq('short gap melewati SL',w([mk(100,100.5,99.5,100),mk(102,102.5,101.5,102)],0,-1,101,98,100,1,true),{r:-2,k:1});
 eq('timeout 60 bar',w(Array.from({length:70},()=>mk(100,100.5,99.5,100.4)),0,1,99,102,100,1,true),{r:0.4,k:60});
 console.log('walk OK (7 kasus)')}
// Uji sifat anti-lookahead: swing yang terkonfirmasi pada data terpotong harus sama dengan swing pada data penuh.
{const c=series(3,700),full=X.findSwings(c,5),arr=Array.isArray(full)?full:null;
 if(arr&&arr[0]&&arr[0].conf!==undefined){for(const L of [300,450,600]){const part=X.findSwings(c.slice(0,L),5),exp=arr.filter(x=>x.conf<L);
  if(JSON.stringify(part)!==JSON.stringify(exp)){console.error('LOOKAHEAD TERDETEKSI pada L='+L+': swing berubah setelah data masa depan ditambahkan');process.exit(1)}}console.log('anti-lookahead OK (swing)')}
 else console.log('PERINGATAN: struktur swing tidak punya conf; uji anti-lookahead dilewati')}
const snap=new URL('golden/analyze.json',import.meta.url);
if(process.argv.includes('--update')){fs.mkdirSync(new URL('golden/',import.meta.url),{recursive:true});fs.writeFileSync(snap,JSON.stringify(out,null,1));console.log('snapshot diperbarui')}
else{const exp=JSON.parse(fs.readFileSync(snap,'utf8'));if(JSON.stringify(exp)!==JSON.stringify(out)){console.error('GOLDEN GAGAL: perilaku mesin berubah.\nharapan:',JSON.stringify(exp).slice(0,300),'\ndapat  :',JSON.stringify(out).slice(0,300));process.exit(1)}console.log('golden OK',Object.keys(out).length,'dataset')}
