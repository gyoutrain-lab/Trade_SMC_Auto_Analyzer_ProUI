// Rakit src/template.html.tpl + src/modules/*.js menjadi index.html. Pakai --check di CI agar index.html selalu sinkron dengan src/.
import fs from 'node:fs';
const d=new URL('./',import.meta.url),mods=fs.readdirSync(new URL('src/modules/',d)).filter(f=>f.endsWith('.js')).sort();
const main=mods.map(f=>fs.readFileSync(new URL('src/modules/'+f,d),'utf8')).join('\n');
const out=fs.readFileSync(new URL('src/template.html.tpl',d),'utf8').replace('/*@@MAIN@@*/',()=>main);
const tgt=new URL('index.html',d);
if(process.argv.includes('--check')){if(fs.readFileSync(tgt,'utf8')!==out){console.error('index.html TIDAK sinkron dengan src/. Jalankan: node build.mjs');process.exit(1)}console.log('build sinkron ('+mods.length+' modul)')}
else{fs.writeFileSync(tgt,out);console.log('index.html dibangun dari',mods.length,'modul')}
