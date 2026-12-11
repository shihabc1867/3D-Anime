/* Phase 11: plugin API with sandboxing.
   A plugin is a small script that runs inside a Web Worker (no DOM, no network, no storage).
   It can only call the functions listed in its permissions, through a broker on the main thread that validates every argument.
   A script that runs longer than the time limit is killed. This protects the project from mistakes and from casual misuse;
   it is not a guarantee against a determined attacker, so only install plugins you trust. */
(function(g){
'use strict';
const PERMS={read:'Read objects (names, positions, colours)',write:'Move, rotate, scale and recolour existing objects',create:'Create new objects (at most 200 per run)'};
const fin=Number.isFinite,TYPES=['box','sphere','cylinder','cone','torus','plane','point','sun','camera'];
const num3=a=>Array.isArray(a)&&a.length===3&&a.every(fin);
function validate(p){
 if(!p||typeof p!=='object')throw new Error('Plugin data is missing.');
 if(!/^[a-z0-9][a-z0-9-]{2,31}$/.test(p.id||''))throw new Error('Plugin id must be 3–32 lowercase letters, digits or dashes.');
 if(typeof p.name!=='string'||!p.name.trim()||p.name.length>40)throw new Error('Plugin needs a name (up to 40 characters).');
 if(!/^\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(p.version||''))throw new Error('Version must look like 1.0.0.');
 const perms=Array.isArray(p.perms)?p.perms:[];if(perms.some(x=>!PERMS[x]))throw new Error('Unknown permission. Allowed: '+Object.keys(PERMS).join(', '));
 if(typeof p.code!=='string'||!p.code.trim()||p.code.length>50000)throw new Error('Plugin code must be 1–50000 characters.');
 try{new Function('studio','"use strict";return (async()=>{'+p.code+'\n})()')}catch(e){throw new Error('Plugin code has a syntax error: '+e.message)}
 return{id:p.id,name:p.name.trim(),version:p.version,perms:[...new Set(perms)],code:p.code,about:typeof p.about==='string'?p.about.slice(0,200):''}}
function poseOk(q){
 if(!q||typeof q!=='object')throw new Error('Pose must be an object like {p:[x,y,z]}.');
 const o={};if('p' in q){if(!num3(q.p))throw new Error('p must be three numbers.');o.p=q.p.slice()}
 if('r' in q){if(!num3(q.r))throw new Error('r must be three numbers.');o.r=q.r.slice()}
 if('s' in q){if(!num3(q.s)||q.s.some(v=>v<=0))throw new Error('s must be three positive numbers.');o.s=q.s.slice()}
 if('c' in q){if(!/^#[0-9a-f]{6}$/i.test(q.c))throw new Error('c must look like #ffa53d.');o.c=q.c}
 if(Object.keys(o).length===0)throw new Error('The pose is empty.');return o}
/* api: {objs(), create(type,name), apply(changes)} */
function broker(plugin,api,limits){
 limits=limits||{};const maxCalls=limits.maxCalls||2000,maxCreate=limits.maxCreate||200;let calls=0,created=0;const logs=[];
 const need=p=>{if(!plugin.perms.includes(p))throw new Error('This plugin does not have the "'+p+'" permission.')};
 const name=n=>{if(typeof n!=='string'||!n||n.length>40)throw new Error('Object name must be 1–40 characters.');return n};
 const fns={
  list(){need('read');return Object.keys(api.objs())},
  get(a){need('read');const o=api.objs()[name(a[0])];if(!o)throw new Error('No object named "'+a[0]+'".');return JSON.parse(JSON.stringify(o))},
  set(a){need('write');const n=name(a[0]),cur=api.objs()[n];if(!cur)throw new Error('No object named "'+n+'".');const q=poseOk(a[1]);api.apply({[n]:{p:q.p||cur.p,r:q.r||cur.r,s:q.s||cur.s,c:q.c||cur.c,o:cur.o}});return true},
  add(a){need('create');if(created>=maxCreate)throw new Error('Plugin created too many objects (limit '+maxCreate+').');
   if(!TYPES.includes(a[0]))throw new Error('Unknown shape "'+a[0]+'". Use: '+TYPES.join(', '));const n=name(a[1]);if(api.objs()[n])throw new Error('An object named "'+n+'" already exists.');
   api.create(a[0],n);created++;if(!api.objs()[n])throw new Error('The object could not be created (object limit reached?).');
   if(a[2]!==undefined&&a[2]!==null){const q=poseOk(a[2]),cur=api.objs()[n];api.apply({[n]:{p:q.p||cur.p,r:q.r||cur.r,s:q.s||cur.s,c:q.c||cur.c,o:cur.o}})}return true},
  log(a){if(logs.length<100)logs.push(String(a[0]).slice(0,200));return true}};
 return{logs,call(fn,args){
  if(++calls>maxCalls)throw new Error('Plugin made too many calls (limit '+maxCalls+').');
  if(!Object.prototype.hasOwnProperty.call(fns,fn))throw new Error('Unknown plugin function "'+fn+'".');
  return fns[fn](Array.isArray(args)?args:[])},get calls(){return calls}}}
function workerMain(){
 'use strict';
 const post=self.postMessage.bind(self);
 ['fetch','XMLHttpRequest','WebSocket','EventSource','importScripts','indexedDB','caches','Worker','SharedWorker','BroadcastChannel','navigator','location','localStorage','sessionStorage','MessageChannel','FileReader','URL','crypto','close'].forEach(n=>{
  for(let o=self;o;o=Object.getPrototypeOf(o)){try{Object.defineProperty(o,n,{value:undefined,writable:false,configurable:false})}catch(_){}}});
 const pending=new Map();let id=0;
 const call=(fn,args)=>new Promise((res,rej)=>{const i=++id;pending.set(i,[res,rej]);post({t:'call',i,fn,args})});
 const studio=Object.freeze({list:()=>call('list'),get:n=>call('get',[n]),set:(n,q)=>call('set',[n,q]),add:(ty,n,q)=>call('add',[ty,n,q]),log:(...a)=>call('log',[a.map(x=>typeof x==='string'?x:(()=>{try{return JSON.stringify(x)}catch(_){return String(x)}})()).join(' ')]),M:Math});
 self.onmessage=async e=>{const m=e.data;
  if(m.t==='ret'){const p=pending.get(m.i);pending.delete(m.i);if(p)m.err?p[1](new Error(m.err)):p[0](m.v)}
  else if(m.t==='run'){try{await new Function('studio','"use strict";return (async()=>{'+m.code+'\n})()')(studio);post({t:'done'})}catch(err){post({t:'error',message:String(err&&err.message||err).slice(0,300)})}}};
}
const SOURCE='('+workerMain.toString()+')()';
/* Runs the plugin. Resolves {ok, logs, error, calls}. */
function run(plugin,api,opt){
 opt=opt||{};const timeout=opt.timeoutMs||4000,p=validate(plugin),b=broker(p,api,opt);
 return new Promise(resolve=>{
  let w,url,timer,finished=false;
  const end=(r)=>{if(finished)return;finished=true;clearTimeout(timer);try{w&&w.terminate()}catch(_){}try{url&&URL.revokeObjectURL(url)}catch(_){}resolve({ok:!r.error,logs:b.logs,error:r.error||null,calls:b.calls})};
  try{url=URL.createObjectURL(new Blob([SOURCE],{type:'application/javascript'}));w=new Worker(url)}catch(e){return end({error:'This browser cannot start a plugin sandbox: '+e.message})}
  timer=setTimeout(()=>end({error:'Plugin stopped: it ran longer than '+timeout/1000+' seconds.'}),timeout);
  w.onerror=e=>end({error:'Plugin error: '+(e.message||'unknown')});
  w.onmessage=ev=>{const m=ev.data;if(!m||finished)return;
   if(m.t==='call'){let out;try{out={t:'ret',i:m.i,v:b.call(m.fn,m.args)}}catch(e){out={t:'ret',i:m.i,err:String(e.message).slice(0,200)}}try{w.postMessage(out)}catch(_){}}
   else if(m.t==='done')end({});else if(m.t==='error')end({error:m.message})};
  w.postMessage({t:'run',code:p.code})})}
const Plugins={PERMS,validate,broker,run,SOURCE,EXAMPLE:{id:'rainbow-row',name:'Rainbow row',version:'1.0.0',perms:['create'],about:'Adds a row of coloured cubes.',
 code:"const cols=['#ff6b6b','#ffa53d','#f2d95c','#7bd66f','#5aa9ff','#c79bff'];\nfor(let i=0;i<cols.length;i++){await studio.add('box','Rainbow '+(i+1),{p:[i*1.2-3,0.5,-3],c:cols[i]});}\nstudio.log('Added '+cols.length+' cubes');"}};
g.Plugins=Plugins;if(typeof module!=='undefined')module.exports=Plugins;
})(typeof window!=='undefined'?window:globalThis);
