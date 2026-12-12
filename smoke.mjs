import fs from 'node:fs';import vm from 'node:vm';
const h=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');let n=0;
for(const m of h.matchAll(/<script>([\s\S]*?)<\/script>/g)){new vm.Script(m[1]);n++}
const must=['Credibility Gate','__elog','cg:lock','A+ Rule-complete','__cgExtra','bar.querySelector(\'#layPw\')'];
for(const k of must)if(!h.includes(k))throw new Error('hilang: '+k);
if(/TIINGO_DEFAULT_KEY\s*=\s*'[^']+'/.test(h))throw new Error('API key tertanam di source');
console.log('OK',n,'script, sintaks valid');
