// Формат для приватного импорта из кабинета преподавателя.
import fs from 'node:fs';
import path from 'node:path';
import {gzipSync} from 'node:zlib';
import {randomUUID} from 'node:crypto';
const source = path.resolve(process.argv[2] || '../infocode');
const dest = path.resolve(process.argv[3] || '../trainer-upload');
if (fs.existsSync(dest)) throw Error('Выберите новую папку для сборки');
const raw = fs.readFileSync(path.join(source,'tasks.js'),'utf8');
const tasks = JSON.parse(raw.slice(raw.indexOf('['),raw.lastIndexOf(']')+1));
fs.mkdirSync(dest);
const version = randomUUID();
const write = (name,data)=>fs.writeFileSync(path.join(dest,name),data);
const asset = name=>{
 if(path.basename(name)!==name) throw Error(name);
 return fs.readFileSync(path.join(source,'assets',name));
};
const images={}, files={}, keys=[], chunk=4*1024*1024;
let size=0, part=0, buffer=Buffer.alloc(chunk);
for (const t of tasks){
 keys.push({id:t.id,exam:t.exam,num:t.taskNumber,topic:t.topic,code:t.code,points:t.primaryScore,
 keys:t.type==='extended'?null:t.accepted||[String(t.correctAnswer)]});
 for(const [,name] of (t.html||'').matchAll(/src="assets\/([^"]+)"/g)){
  const ext=name.split('.').pop().toLowerCase().replace(/^jpg$/,'jpeg').replace(/^svg$/,'svg+xml');
  images[name]??='data:image/'+ext+';base64,'+asset(decodeURIComponent(name)).toString('base64');
 }
 for(const [name] of t.attachments||[]){
  if(Object.hasOwn(files,name)) continue;
  const data=asset(name);
  files[name]=[size,data.length];
  let pos=0;
  while(pos<data.length){
   const count=data.copy(buffer,size%chunk,pos);
   size+=count; pos+=count;
   if(size%chunk===0) write((part++)+'.bin',buffer);
  }
 }
}
if(size%chunk) write((part++)+'.bin',buffer.subarray(0,size%chunk));
const bank=gzipSync(JSON.stringify({tasks,images,files,chunk}));
write('bank.gz',bank);
write('manifest.json',JSON.stringify({version,keys,part}));
console.log({version,part,size,bank:bank.length,images:Object.keys(images).length,files:Object.keys(files).length,tasks:tasks.length});
