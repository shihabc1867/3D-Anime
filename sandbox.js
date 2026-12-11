/* Script runtime. workerMain is serialised into a Web Worker: no DOM, network, storage.
   It only returns scene commands; the main thread validates and applies them. */
function workerMain(makeMath){
 'use strict';
 const post=self.postMessage.bind(self);
 ['fetch','XMLHttpRequest','WebSocket','EventSource','importScripts','indexedDB','caches','Worker','SharedWorker','BroadcastChannel','navigator','location','localStorage','sessionStorage','MessageChannel','FileReader','URL','crypto','close'].forEach(n=>{
  for(let o=self;o;o=Object.getPrototypeOf(o)){try{Object.defineProperty(o,n,{value:undefined,writable:false,configurable:false})}catch(_){}}});
 const M=makeMath();
 let rnd=M.rng(1);
 const fmt=x=>{try{return typeof x==='string'?x:JSON.stringify(x)}catch(_){return String(x)}};
 const V=(x,y,z)=>({x,y,z,set(a,b,c){this.x=a;this.y=b;this.z=c;return this}});
 let files=[],mods={},frameFns=[],state={},handles={},defs={},vals={},logs=[],watches={},creates=[],meshes=[],camCmd=null,camState=null,nCreate=0,info={fps:24,frame:0,t:0},nameN=0,pcount=0;
 const arr=h=>[h.position.x,h.position.y,h.position.z,h.rotation.x,h.rotation.y,h.rotation.z,h.scale.x,h.scale.y,h.scale.z];
 const snap=h=>fmt([arr(h),h.color,h.opacity,h.pos,h.rot]);
 const mk=(name,s)=>{
  const h={name,position:V(...s.p),rotation:V(...s.r),scale:V(...s.s),color:s.c,opacity:s.o===undefined?1:s.o,pos:s.p.slice(),rot:s.r.slice()};
  h._o=snap(h);h._pos=fmt(h.pos);h._rot=fmt(h.rot);return h};
 const handle=n=>{if(!state[n])throw new Error('No object named "'+n+'". Available: '+Object.keys(state).slice(0,8).join(', '));return handles[n]||(handles[n]=mk(n,state[n]))};
 const rebase=h=>{h._o=snap(h);h._pos=fmt(h.pos);h._rot=fmt(h.rot)};
 const sync=()=>{for(const n in handles){const s=state[n],h=handles[n];if(!s)continue;
  h.position.set(...s.p);h.rotation.set(...s.r);h.scale.set(...s.s);h.color=s.c;h.opacity=s.o===undefined?1:s.o;h.pos=s.p.slice();h.rot=s.r.slice();rebase(h)}};
 const TYPES=['box','sphere','cylinder','cone','torus','plane','point','sun','camera'];
 const add=(type,opts={})=>{
  if(!TYPES.includes(type))throw new Error('Unknown shape "'+type+'". Use one of: '+TYPES.join(', '));
  if(++nCreate>600)throw new Error('Too many objects created (limit 600)');
  const name=String(opts.name||('Script '+type+' '+(++nameN))).slice(0,40);
  creates.push({type,name});
  const col=typeof opts.color==='string'&&/^#[0-9a-f]{6}$/i.test(opts.color)?opts.color:'#8ab4ff';
  state[name]=state[name]||{p:[0,0,0],r:[0,0,0],s:[1,1,1],c:col,o:1};state[name].c=col;
  const h=handles[name]=mk(name,state[name]);h.color=col;h._o=snap(h);
  if(opts.position)h.position.set(...opts.position);if(opts.scale)h.scale.set(...(Array.isArray(opts.scale)?opts.scale:[opts.scale,opts.scale,opts.scale]));
  return h};
 const api={
  M,
  param:(name,def,min=0,max=1)=>{defs[name]={v:def,min,max};return vals[name]!==undefined?vals[name]:def},
  log:(...a)=>{if(logs.length<200)logs.push(a.map(fmt).join(' '))},
  watch:(name,v)=>{watches[String(name).slice(0,40)]=fmt(v).slice(0,200)},
  random:()=>rnd(),seed:n=>{rnd=M.rng(Number(n)||1)},
  fps:()=>info.fps,frame:()=>info.frame,time:()=>info.t,
  onFrame:fn=>{if(typeof fn!=='function')throw new Error('onFrame needs a function: onFrame((t, dt, frame) => { ... })');frameFns.push(fn)},
  add,
  scene:{names:()=>Object.keys(state),get:handle},
  mesh:(name,data)=>{if(meshes.length<10&&data&&data.v&&data.f)meshes.push({name:String(name).slice(0,40),v:data.v,f:data.f})},
  curve:(name,points,opts={})=>{const r=Number(opts.radius)||.05;api.mesh(name,tube(points,r,6))},
  particles:(count,opts={})=>{
   count=Math.max(1,Math.min(300,count|0));const id=++pcount,list=[],life=opts.life||2,speed=opts.speed||3,g=opts.gravity===undefined?-6:opts.gravity,size=opts.size||.08;
   const seeds=Array.from({length:count},()=>({a:rnd()*Math.PI*2,e:.5+rnd()*.9,k:.6+rnd()*.8,o:rnd()}));
   seeds.forEach((s,i)=>{const h=add('sphere',{name:'particle'+id+'_'+i,color:opts.color||'#ffa53d'});h.scale.set(size,size,size);list.push(h)});
   const origin=opts.origin||[0,0,0];
   frameFns.push(t=>{list.forEach((h,i)=>{const s=seeds[i],age=((t/life)+s.o)%1*life,v=speed*s.k;
    h.position.set(origin[0]+Math.cos(s.a)*Math.cos(s.e)*v*age*.5,origin[1]+Math.sin(s.e)*v*age+.5*g*age*age,origin[2]+Math.sin(s.a)*Math.cos(s.e)*v*age*.5);
    const f=Math.max(0,1-age/life);h.scale.set(size*f+.001,size*f+.001,size*f+.001)})});
   return list},
  camera:{get:()=>camState,set:c=>{camCmd=c}}
 };
 function tube(points,radius,sides){
  const step=Math.max(1,Math.ceil(points.length/1500)),P=points.filter((_,i)=>i%step===0||i===points.length-1),v=[],f=[];
  P.forEach((p,i)=>{const a=P[Math.max(0,i-1)],b=P[Math.min(P.length-1,i+1)];let d=[b[0]-a[0],b[1]-a[1],b[2]-a[2]];const l=Math.hypot(...d)||1;d=d.map(x=>x/l);
   const u=Math.abs(d[1])<.9?[0,1,0]:[1,0,0];let n1=[d[1]*u[2]-d[2]*u[1],d[2]*u[0]-d[0]*u[2],d[0]*u[1]-d[1]*u[0]];const l1=Math.hypot(...n1)||1;n1=n1.map(x=>x/l1);
   const n2=[d[1]*n1[2]-d[2]*n1[1],d[2]*n1[0]-d[0]*n1[2],d[0]*n1[1]-d[1]*n1[0]];
   for(let s=0;s<sides;s++){const an=s/sides*Math.PI*2,c=Math.cos(an)*radius,sn=Math.sin(an)*radius;v.push(p[0]+n1[0]*c+n2[0]*sn,p[1]+n1[1]*c+n2[1]*sn,p[2]+n1[2]*c+n2[2]*sn)}});
  for(let i=0;i<P.length-1;i++)for(let s=0;s<sides;s++){const a=i*sides+s,b=i*sides+(s+1)%sides,c=a+sides,d=b+sides;f.push(a,c,b,b,c,d)}
  return{v,f}}
 const names=Object.keys(api);
 const build=(f,extra)=>new Function('require','exports','module',...names,"'use strict';"+f.code+extra);
 const load=name=>{
  if(mods[name])return mods[name].exports;
  const f=files.find(x=>x.name===name);if(!f)throw new Error('File not found: '+name);
  const mod=mods[name]={exports:{}};
  const u=build(f,'\n;return typeof update==="function"?update:null')(load,mod.exports,mod,...names.map(n=>api[n]));
  if(u)frameFns.push(u);return mod.exports};
 const collect=()=>{
  const changes={};
  for(const n in handles){const h=handles[n];if(snap(h)===h._o)continue;
   const a=arr(h),p=fmt(h.pos)!==h._pos?h.pos:a.slice(0,3),r=fmt(h.rot)!==h._rot?h.rot:a.slice(3,6);
   changes[n]={p,r,s:a.slice(6,9),c:h.color,o:h.opacity}}
  const out={changes,creates,meshes,camera:camCmd,logs,watches,params:defs};
  creates=[];meshes=[];camCmd=null;logs=[];watches={};for(const n in handles)rebase(handles[n]);return out};
 const lineOf=e=>{const m=/<anonymous>:(\d+):(\d+)/.exec(e.stack||'');return m?Math.max(1,+m[1]-2):null};
 const syntaxLine=code=>{ // Chrome gives no line for SyntaxError, so find the first prefix that fails for a reason other than "unfinished"
  const lines=code.split('\n');
  for(let n=1;n<=lines.length;n++){try{new Function("'use strict';"+lines.slice(0,n).join('\n'))}catch(e){if(!/end of input|Unexpected end|missing \)|Unterminated|Invalid or unexpected token/.test(e.message)||n===lines.length)return n}}
  return lines.length};
 self.onmessage=ev=>{
  const m=ev.data;
  try{
   if(m.type==='check'){const errs=[];m.files.forEach(f=>{try{new Function('require','exports','module',...names,"'use strict';"+f.code)}catch(e){errs.push({file:f.name,message:e.message,line:syntaxLine(f.code)})}});post({id:m.id,type:'checked',errors:errs});return}
   if(m.type==='describe'){const tree=o=>Object.fromEntries(Object.keys(o).map(k=>[k,typeof o[k]==='function'?'fn':tree(o[k])]));
    post({id:m.id,type:'described',globals:Object.keys(api),scene:Object.keys(api.scene),camera:Object.keys(api.camera),M:tree(M)});return}
   if(m.type==='plot'||m.type==='calc'){
    const f=new Function('M','x','"use strict";return ('+m.expr+')');
    if(m.type==='calc'){post({id:m.id,type:'calced',value:fmt(f(M,Number(m.x)||0))});return}
    const n=Math.min(1000,m.n||200),ys=[];for(let i=0;i<=n;i++){const y=f(M,m.a+(m.b-m.a)*i/n);ys.push(Number.isFinite(y)?y:null)}
    post({id:m.id,type:'plotted',ys});return}
   state=m.objs||{};vals=m.params||{};camState=m.cam||null;info={fps:m.fps||24,frame:m.frame||0,t:m.t||0};
   if(m.type==='frame')sync();
   if(m.type==='load'){files=m.files;mods={};frameFns=[];defs={};nCreate=0;nameN=0;pcount=0;rnd=M.rng(1);handles={};
    const entry=files.find(x=>x.name==='main.js')||files[0];if(!entry)throw new Error('No file to run');
    load(entry.name);post({id:m.id,type:'loaded',hasUpdate:frameFns.length>0,...collect()});return}
   if(m.type==='frame'){frameFns.forEach(fn=>fn(m.t,m.dt,m.frame));post({id:m.id,type:'frame',...collect()});return}
  }catch(e){post({id:m.id,type:'error',name:e.name,message:String(e.message).slice(0,300),line:lineOf(e)})}};
}
window.SandboxSource='('+workerMain.toString()+')('+makeMath.toString()+')';
