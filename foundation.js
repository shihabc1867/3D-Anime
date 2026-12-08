(function(){
'use strict';
let db,api,cur,timer,ready=false,locked=false,lastVer=0,chain=Promise.resolve();
const config={quality:2,minutes:5,keep:20};
const $=s=>document.querySelector(s);
const req=r=>new Promise((ok,no)=>{r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
const st=(n,m)=>db.transaction(n,m).objectStore(n);
const get=(n,k)=>req(st(n).get(k)),all=n=>req(st(n).getAll());
function write(n,fn){return new Promise((ok,no)=>{const t=db.transaction(n,'readwrite'),r=fn(t.objectStore(n));t.oncomplete=()=>ok(r.result);t.onabort=t.onerror=()=>no(t.error)})}
const put=(n,v)=>write(n,s=>s.put(v)),del=(n,k)=>write(n,s=>s.delete(k));
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,7);
const note=m=>{$('#status').textContent=m};
const fail=e=>{console.error(e);note('⚠ সমস্যা: '+((e&&e.message)||e)+' — এখনই ব্যাকআপ নিন')};
const nums=(a,n)=>Array.isArray(a)&&a.length===n&&a.every(Number.isFinite);
const poseOk=p=>p&&nums(p.p,3)&&nums(p.r,3)&&nums(p.s,3)&&typeof p.c==='string';
function check(s){
 const o=JSON.parse(s);
 if(!o||!Array.isArray(o.list)||!o.list.every(m=>poseOk(m)&&api.types.includes(m.t)&&(m.k||[]).every(k=>poseOk(k)&&Number.isFinite(k.t)))
  ||!(o.camKeys||[]).every(k=>nums(k.g,3)&&[k.t,k.a,k.b,k.d].every(Number.isFinite)))throw new Error('প্রজেক্ট ডেটা সঠিক নয়');
 return s}
const empty=()=>JSON.stringify({count:0,dur:5,camKeys:[],sel:-1,list:[]});
const addVersion=(pid,data)=>put('versions',{id:uid(),pid,data,at:Date.now()});
async function trim(pid){const v=(await all('versions')).filter(x=>x.pid===pid).sort((a,b)=>b.at-a.at);for(const x of v.slice(config.keep))await del('versions',x.id)}
function flush(){
 clearTimeout(timer);timer=null;
 if(!ready||locked||!cur)return chain;
 const p=cur,data=api.snap();
 chain=chain.then(async()=>{
  if(data===p.data)return;
  p.data=data;p.updated=Date.now();await put('projects',p);
  if(Date.now()-lastVer>config.minutes*60000){lastVer=Date.now();await addVersion(p.id,data);await trim(p.id)}
  note(p.name+' · সংরক্ষিত')}).catch(e=>{p.data=null;fail(e)});
 return chain}
function changed(){if(!ready||locked)return;note('সংরক্ষণ বাকি…');clearTimeout(timer);timer=setTimeout(flush,500)}
function show(p){
 cur=p;lastVer=0;put('meta',{id:'last',value:p.id}).catch(fail);
 try{api.load(check(p.data));locked=false;note(p.name)}
 catch(e){locked=true;api.load(empty());note('⚠ '+p.name+' খোলা যায়নি। আসল ডেটা অক্ষত আছে; অন্য ভার্সন ফেরান।')}
 api.clearHistory()}
async function create(name,data){const p={id:uid(),name,data,updated:Date.now()};await put('projects',p);show(p)}
function row(label,actions){
 const d=document.createElement('div');d.className='row';
 const s=document.createElement('span');s.textContent=label;d.appendChild(s);
 actions.forEach(([t,fn])=>{const b=document.createElement('button');b.textContent=t;b.onclick=()=>Promise.resolve(fn()).catch(fail);d.appendChild(b)});
 $('#list').appendChild(d)}
function open(){$('#list').textContent='';if(!$('#panel').open)$('#panel').showModal()}
async function projects(){
 await flush();const l=(await all('projects')).sort((a,b)=>b.updated-a.updated);open();
 l.forEach(p=>row((p.id===cur.id?'● ':'')+p.name,[
  ['খুলুন',async()=>{await flush();show(await get('projects',p.id));$('#panel').close()}],
  ['নাম',async()=>{const n=prompt('নতুন নাম',p.name);if(!n)return;await flush();const x=p.id===cur.id?cur:p;x.name=n;await put('projects',x);await projects()}],
  ['মুছুন',async()=>{
   if(p.id===cur.id)return alert('খোলা প্রজেক্ট মোছা যাবে না।');
   if(!confirm('"'+p.name+'" ও তার সব ভার্সন স্থায়ীভাবে মুছবেন?'))return;
   await del('projects',p.id);for(const v of await all('versions'))if(v.pid===p.id)await del('versions',v.id);await projects()}]]))}
async function versions(){
 await flush();const l=(await all('versions')).filter(v=>v.pid===cur.id).sort((a,b)=>b.at-a.at);open();
 if(!l.length)row('কোনো ভার্সন নেই',[]);
 l.forEach(v=>row(new Date(v.at).toLocaleString('bn-BD'),[['ফেরান',async()=>{
  check(v.data);await flush();
  await addVersion(cur.id,locked?cur.data:api.snap());
  cur.data=v.data;cur.updated=Date.now();await put('projects',cur);show(cur);$('#panel').close()}]]))}
function backup(){
 const data=locked?cur.data:api.snap(),a=document.createElement('a');
 a.href=URL.createObjectURL(new Blob([JSON.stringify({format:'studio3d',v:1,name:cur.name,data})],{type:'application/json'}));
 a.download=cur.name+'.studio.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),10000)}
async function restore(file){
 const o=JSON.parse(await file.text());if(o.format!=='studio3d')throw new Error('এটি স্টুডিও ব্যাকআপ নয়');
 check(o.data);await flush();await create(String(o.name||'ইমপোর্ট')+' (ইমপোর্ট)',o.data)}
async function init(a){
 api=a;
 try{
  const o=indexedDB.open('studio3d',1);
  o.onupgradeneeded=()=>['projects','versions','meta'].forEach(n=>o.result.createObjectStore(n,{keyPath:'id'}));
  db=await req(o);
  const last=await get('meta','last'),list=await all('projects');
  const p=list.find(x=>last&&x.id===last.value)||list[0];
  Object.assign(config,((await get('meta','config'))||{}).value);api.quality(config.quality);
  ready=true;
  if(p)show(p);else{
   const old=localStorage.getItem('studio-scene-v2')||localStorage.getItem('studio-scene-v1');
   await create('আমার প্রজেক্ট',old||api.snap())}
  if(navigator.storage&&navigator.storage.persist)navigator.storage.persist();
  const bind=(id,fn)=>$(id).onclick=()=>Promise.resolve(fn()).catch(fail);
  bind('#pnew',async()=>{const n=prompt('প্রজেক্টের নাম');if(!n)return;await flush();await create(n,empty())});
  bind('#popen',projects);bind('#pver',versions);bind('#pexp',backup);
  bind('#psave',async()=>{if(locked)return;await flush();await addVersion(cur.id,api.snap());await trim(cur.id);note(cur.name+' · ভার্সন রাখা হলো')});
  bind('#pimp',()=>$('#file').click());bind('#pclose',()=>$('#panel').close());
  $('#file').onchange=e=>{const f=e.target.files[0];e.target.value='';if(f)restore(f).catch(fail)};
  Extras.bind();
  document.addEventListener('visibilitychange',()=>{if(document.hidden)flush()});
 }catch(e){fail(e)}}
addEventListener('error',e=>{if($('#status'))fail(e.message)});
addEventListener('unhandledrejection',e=>fail(e.reason));
window.Foundation={init,changed,config,
 get api(){return api},
 metaGet:async k=>((await get('meta',k))||{}).value,
 metaPut:(k,value)=>put('meta',{id:k,value}),
 pack:()=>JSON.stringify({format:'studio3d',v:1,name:cur.name,data:locked?cur.data:api.snap()}),
 restore:text=>restore({text:async()=>text})};
})();
