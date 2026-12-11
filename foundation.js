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
const fail=e=>{console.error(e);note('⚠ Error: '+((e&&e.message)||e)+' — back up now')};
const nums=(a,n)=>Array.isArray(a)&&a.length===n&&a.every(Number.isFinite);
const poseOk=p=>p&&nums(p.p,3)&&nums(p.r,3)&&nums(p.s,3)&&typeof p.c==='string';
const skinOk=k=>Array.isArray(k.b)&&k.b.length<=64&&k.b.every(x=>typeof x==='string')&&Array.isArray(k.i)&&k.i.length===k.b.length&&k.i.every(a=>Array.isArray(a)&&a.length===16&&a.every(Number.isFinite))&&Array.isArray(k.m)&&k.m.length===16&&k.m.every(Number.isFinite);
function check(s){
 const o=JSON.parse(s);
 if(!o||!Array.isArray(o.list)||!o.list.every(m=>poseOk(m)&&api.types.includes(m.t)&&(!m.mesh||Array.isArray(m.mesh.v)&&m.mesh.v.length%3===0&&m.mesh.v.every(Number.isFinite)&&Array.isArray(m.mesh.f)&&m.mesh.f.every(i=>Number.isInteger(i)&&i>=0&&i<m.mesh.v.length/3))&&(m.k||[]).every(k=>poseOk(k)&&Number.isFinite(k.t)))
  ||!(o.camKeys||[]).every(k=>nums(k.g,3)&&[k.t,k.a,k.b,k.d].every(Number.isFinite))
  ||!(o.markers||[]).every(m=>m&&Number.isFinite(m.t)&&typeof m.name==='string')
  ||!(o.layers||[]).every(l=>l&&typeof l.id==='string'&&typeof l.name==='string'&&Number.isFinite(l.wt)&&['override','add'].includes(l.mode))
  ||!o.list.every(m=>(m.len===undefined||Number.isFinite(m.len))&&(!m.skin||skinOk(m.skin))&&(!m.bone||typeof m.bone.g==='string'&&typeof m.bone.tpl==='string'&&typeof m.bone.name==='string')&&(!m.face||m.face&&typeof m.face.part==='string'))
  ||!o.list.every(m=>Object.values(m.lk||{}).every(a=>Array.isArray(a)&&a.every(k=>poseOk(k)&&Number.isFinite(k.t)))))throw new Error('Invalid project data');
 return s}
const empty=()=>JSON.stringify({count:0,dur:5,camKeys:[],sel:-1,list:[]});
const addVersion=(pid,data)=>put('versions',{id:uid(),pid,sid:sid(),data,at:Date.now()});
const scenesOf=p=>p.scenes||(p.active=0,p.scenes=[{id:'main',name:'Scene 1',data:p.data}]);
const sid=()=>scenesOf(cur)[cur.active].id;
async function useScene(i){scenesOf(cur)[cur.active].data=cur.data;cur.active=i;cur.data=cur.scenes[i].data;await put('projects',cur);show(cur)}
async function moveScene(i,d){
 const j=i+d,l=scenesOf(cur);if(j<0||j>=l.length)return;
 l[cur.active].data=cur.data;const act=l[cur.active];[l[i],l[j]]=[l[j],l[i]];cur.active=l.indexOf(act);
 await put('projects',cur);await scenes()}
async function scenes(){
 await flush();open();
 row('Scenes',[['New scene',async()=>{const n=prompt('Scene name');if(!n)return;scenesOf(cur).push({id:uid(),name:n,data:empty()});await useScene(cur.scenes.length-1);await scenes()}]]);
 scenesOf(cur).forEach((c,i)=>row((i===cur.active?'● ':'')+c.name,[
  ['Open',async()=>{await flush();await useScene(i);$('#panel').close()}],
  ['Up',()=>moveScene(i,-1)],['Down',()=>moveScene(i,1)],
  ['Rename',async()=>{const n=prompt('New name',c.name);if(!n)return;c.name=n;await put('projects',cur);await scenes()}],
  ['Delete',async()=>{if(i===cur.active)return alert('The open scene cannot be deleted.');if(!confirm('Permanently delete scene "'+c.name+'"?'))return;cur.scenes.splice(i,1);if(i<cur.active)cur.active--;await put('projects',cur);await scenes()}]]))}
async function pack(){
 const data=locked?cur.data:api.snap(),list=scenesOf(cur).map((c,i)=>i===cur.active?{...c,data}:c),code=(await get('meta','code:'+cur.id)||{}).value;
 return JSON.stringify({format:'studio3d',v:1,name:cur.name,data,scenes:list,active:cur.active,code})}
async function trim(pid){const v=(await all('versions')).filter(x=>x.pid===pid&&(x.sid||'main')===sid()).sort((a,b)=>b.at-a.at);for(const x of v.slice(config.keep))await del('versions',x.id)}
function flush(){
 clearTimeout(timer);timer=null;
 if(!ready||locked||!cur)return chain;
 const p=cur,data=api.snap();
 chain=chain.then(async()=>{
  if(data===p.data)return;
  p.data=data;p.updated=Date.now();await put('projects',p);
  if(Date.now()-lastVer>config.minutes*60000){lastVer=Date.now();await addVersion(p.id,data);await trim(p.id)}
  note(p.name+' · Saved')}).catch(e=>{p.data=null;fail(e)});
 return chain}
function changed(){if(!ready||locked)return;note('Saving…');clearTimeout(timer);timer=setTimeout(flush,500)}
function show(p){
 cur=p;lastVer=0;put('meta',{id:'last',value:p.id}).catch(fail);
 try{api.load(check(p.data));locked=false;note(p.name)}
 catch(e){locked=true;api.load(empty());note('⚠ '+p.name+' could not open. Original data is intact; restore a version.')}
 api.clearHistory()}
async function create(name,data,extra){const p={id:uid(),name,data,updated:Date.now(),...extra};await put('projects',p);show(p)}
function row(label,actions){
 const d=document.createElement('div');d.className='row';
 const s=document.createElement('span');s.textContent=label;d.appendChild(s);
 actions.forEach(([t,fn])=>{const b=document.createElement('button');b.textContent=t;b.onclick=()=>Promise.resolve(fn()).catch(fail);d.appendChild(b)});
 $('#list').appendChild(d)}
function open(){$('#list').textContent='';if(!$('#panel').open)$('#panel').showModal()}
async function projects(){
 await flush();const l=(await all('projects')).sort((a,b)=>b.updated-a.updated);open();
 l.forEach(p=>row((p.id===cur.id?'● ':'')+p.name,[
  ['Open',async()=>{await flush();show(await get('projects',p.id));$('#panel').close()}],
  ['Rename',async()=>{const n=prompt('New name',p.name);if(!n)return;await flush();const x=p.id===cur.id?cur:p;x.name=n;await put('projects',x);await projects()}],
  ['Delete',async()=>{
   if(p.id===cur.id)return alert('The open project cannot be deleted.');
   if(!confirm('"'+p.name+'" and all its versions will be permanently deleted. Continue?'))return;
   await del('projects',p.id);await del('meta','code:'+p.id);for(const v of await all('versions'))if(v.pid===p.id)await del('versions',v.id);await projects()}]]))}
async function versions(){
 await flush();const l=(await all('versions')).filter(v=>v.pid===cur.id&&(v.sid||'main')===sid()).sort((a,b)=>b.at-a.at);open();
 if(!l.length)row('No versions',[]);
 l.forEach(v=>row(new Date(v.at).toLocaleString('en-US'),[['Restore',async()=>{
  check(v.data);await flush();
  await addVersion(cur.id,locked?cur.data:api.snap());
  cur.data=v.data;cur.updated=Date.now();await put('projects',cur);show(cur);$('#panel').close()}]]))}
async function backup(){
 const a=document.createElement('a');
 a.href=URL.createObjectURL(new Blob([await pack()],{type:'application/json'}));
 a.download=cur.name+'.studio.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),10000)}
async function restore(file){
 const o=JSON.parse(await file.text());if(o.format!=='studio3d')throw new Error('Not a studio backup');
 check(o.data);let extra;
 if(o.scenes){o.scenes.forEach(c=>check(c.data));if(!o.scenes[o.active]||o.scenes[o.active].data!==o.data)throw new Error('Invalid scene list');extra={scenes:o.scenes,active:o.active}}
 await flush();await create(String(o.name||'Import')+' (imported)',o.data,extra);
 const c=o.code;
 if(c&&Array.isArray(c.files)&&c.files.length<=50&&c.files.every(f=>f&&typeof f.name==='string'&&/^[\w-]{1,30}\.js$/.test(f.name)&&typeof f.code==='string'&&f.code.length<500000))
  await put('meta',{id:'code:'+cur.id,value:{v:2,files:c.files.map(f=>({name:f.name,code:f.code})),hist:{},runs:[]}})}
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
   await create('My project',old||api.snap())}
  if(navigator.storage&&navigator.storage.persist)navigator.storage.persist();
  const bind=(id,fn)=>$(id).onclick=()=>Promise.resolve(fn()).catch(fail);
  bind('#pnew',async()=>{const n=prompt('Project name');if(!n)return;await flush();await create(n,empty())});
  bind('#popen',projects);bind('#pscene',scenes);bind('#pver',versions);bind('#pexp',backup);
  bind('#psave',async()=>{if(locked)return;await flush();await addVersion(cur.id,api.snap());await trim(cur.id);note(cur.name+' · Version saved')});
  bind('#pimp',()=>$('#file').click());bind('#pclose',()=>$('#panel').close());
  $('#file').onchange=e=>{const f=e.target.files[0];e.target.value='';if(f)restore(f).catch(fail)};
  Extras.bind();
  document.addEventListener('visibilitychange',()=>{if(document.hidden)flush()});
 }catch(e){fail(e)}}
addEventListener('error',e=>{if($('#status'))fail(e.message)});
addEventListener('unhandledrejection',e=>fail(e.reason));
window.Foundation={init,changed,config,check,
 sceneCount:async()=>{await flush();return scenesOf(cur).length},
 openScene:async i=>{await flush();if(i!==cur.active)await useScene(i)},
 get api(){return api},
 metaGet:async k=>((await get('meta',k))||{}).value,
 metaPut:(k,value)=>put('meta',{id:k,value}),
 pack,projectId:()=>cur.id,projectName:()=>(cur&&cur.name)||'Project',
 restore:text=>restore({text:async()=>text})};
})();
