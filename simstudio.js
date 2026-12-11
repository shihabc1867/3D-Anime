/* Physics & VFX: scene integration, bake/cache, UI. Maths lives in physics.js and vfx.js (tested in Node);
   everything that draws needs a real GPU, so it is marked "pending device test". */
(function(){
'use strict';
const $=s=>document.querySelector(s),Ph=window.Physics,Vf=window.Vfx,core=()=>window.StudioCore;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),HEX=/^#[0-9a-f]{6}$/i;
const settings={gravity:-9.81,groundY:0,show:true};
let cache=null,baking=false,cancel=false,sprite=null,shared={scale:{value:300},ortho:{value:0}};
const num=(v,a,b,d)=>Number.isFinite(Number(v))&&v!==null&&v!==''?clamp(Number(v),a,b):d;
const vec=(v,d)=>Array.isArray(v)&&v.length===3&&v.every(x=>Number.isFinite(Number(x)))?v.map(x=>clamp(Number(x),-500,500)):d;
/* ---------- validation ---------- */
const cleanSim=s=>{if(!s||typeof s!=='object'||!['rigid','static'].includes(s.role))return undefined;return{role:s.role,mass:num(s.mass,.01,1000,1),e:num(s.e,0,1,.3),mu:num(s.mu,0,2,.6),vel:vec(s.vel,[0,0,0]).map(x=>clamp(x,-50,50))}};
function cleanSys(s){
 if(!s||typeof s!=='object')return undefined;const p=s.p||{},k=s.kind;
 if(k==='rope')return{kind:k,p:{a:vec(p.a,[0,3,0]),b:vec(p.b,[3,3,0]),segments:Math.round(num(p.segments,6,60,24)),slack:num(p.slack,0,3,.5),pinA:p.pinA===0?0:1,pinB:p.pinB===0?0:1,radius:num(p.radius,.01,.3,.04)}};
 if(k==='cloth')return{kind:k,p:{origin:vec(p.origin,[0,3,0]),sx:num(p.sx,.5,8,3),sz:num(p.sz,.5,8,3),nx:Math.round(num(p.nx,4,30,16)),nz:Math.round(num(p.nz,4,30,16)),pin:['top','corners','four','none'].includes(p.pin)?p.pin:'top',wind:num(p.wind,0,8,0)}};
 if(k==='soft')return{kind:k,p:{center:vec(p.center,[0,3,0]),r:num(p.r,.2,3,.7),detail:Math.round(num(p.detail,1,3,2)),pressure:num(p.pressure,.7,1.8,1.15)}};
 if(k==='fluid')return{kind:k,p:{box:{min:vec(p.box&&p.box.min,[-1.5,0,-1.5]),max:vec(p.box&&p.box.max,[1.5,6,1.5])},count:Math.round(num(p.count,50,800,300)),h:num(p.h,.25,.6,.34)}};
 return undefined}
/* ---------- drawing helpers ---------- */
function spriteTex(){
 if(sprite)return sprite;const c=document.createElement('canvas');c.width=c.height=64;const x=c.getContext('2d'),g=x.createRadialGradient(32,32,0,32,32,32);
 g.addColorStop(0,'rgba(255,255,255,1)');g.addColorStop(.4,'rgba(255,255,255,.55)');g.addColorStop(1,'rgba(255,255,255,0)');x.fillStyle=g;x.fillRect(0,0,64,64);
 return sprite=new THREE.CanvasTexture(c)}
const VS='attribute float size;attribute float alpha;attribute vec3 pcolor;uniform float scale;uniform float ortho;varying float vA;varying vec3 vC;'
 +'void main(){vA=alpha;vC=pcolor;vec4 mv=modelViewMatrix*vec4(position,1.0);gl_PointSize=ortho>0.5?size*scale:size*scale/(-mv.z);gl_Position=projectionMatrix*mv;}';
const FS='uniform sampler2D map;varying float vA;varying vec3 vC;void main(){vec4 t=texture2D(map,gl_PointCoord);gl_FragColor=vec4(vC,vA*t.a);}';
function pointsLayer(n,blend){
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(new Float32Array(n*3),3));g.setAttribute('size',new THREE.BufferAttribute(new Float32Array(n),1));
 g.setAttribute('alpha',new THREE.BufferAttribute(new Float32Array(n),1));g.setAttribute('pcolor',new THREE.BufferAttribute(new Float32Array(n*3),3));
 const m=new THREE.ShaderMaterial({uniforms:{map:{value:spriteTex()},scale:shared.scale,ortho:shared.ortho},vertexShader:VS,fragmentShader:FS,transparent:true,depthWrite:false,blending:blend==='add'?THREE.AdditiveBlending:THREE.NormalBlending});
 const p=new THREE.Points(g,m);p.frustumCulled=false;return p}
function clearRT(m){const rt=m.userData.rt;if(!rt)return;(rt.points||[]).forEach(p=>{m.remove(p);p.geometry.dispose();p.material.dispose()});m.userData.rt=null}
function markerLook(m){m.geometry.dispose();m.geometry=new THREE.OctahedronGeometry(.2);m.material=new THREE.MeshBasicMaterial({color:'#ffa53d',wireframe:true})}
function buildEffect(m){
 clearRT(m);markerLook(m);const spec=m.userData.vfx,layers=Vf.layersFor(spec);
 m.userData.rt={kind:'fx',key:JSON.stringify(spec),layers,points:layers.map(l=>{const p=pointsLayer(l.count,l.blend);m.add(p);return p})}}
function tubeIndex(n,sides){const f=[];for(let i=0;i<n-1;i++)for(let s=0;s<sides;s++){const a=i*sides+s,b=i*sides+(s+1)%sides,c=a+sides,d=b+sides;f.push(a,c,b,b,c,d)}return f}
function tubeFill(arr,pts,r,sides){
 const n=pts.length;
 for(let i=0;i<n;i++){const a=pts[Math.max(0,i-1)],b=pts[Math.min(n-1,i+1)];let d=[b[0]-a[0],b[1]-a[1],b[2]-a[2]];const l=Math.hypot(...d)||1;d=d.map(x=>x/l);
  const u=Math.abs(d[1])<.9?[0,1,0]:[1,0,0];let n1=[d[1]*u[2]-d[2]*u[1],d[2]*u[0]-d[0]*u[2],d[0]*u[1]-d[1]*u[0]];const l1=Math.hypot(...n1)||1;n1=n1.map(x=>x/l1);
  const n2=[d[1]*n1[2]-d[2]*n1[1],d[2]*n1[0]-d[0]*n1[2],d[0]*n1[1]-d[1]*n1[0]];
  for(let s=0;s<sides;s++){const an=s/sides*Math.PI*2,c=Math.cos(an)*r,sn=Math.sin(an)*r,o=(i*sides+s)*3,p=pts[i];arr[o]=p[0]+n1[0]*c+n2[0]*sn;arr[o+1]=p[1]+n1[1]*c+n2[1]*sn;arr[o+2]=p[2]+n1[2]*c+n2[2]*sn}}}
function initialSys(sys,id){const spec=sysSpec(sys,id);const w=Ph.World(spec);return w.sys[0]}
function sysSpec(sys,id){const p=sys.p;
 if(sys.kind==='rope')return{ropes:[{id,a:p.a,b:p.b,segments:p.segments,slack:p.slack,pinA:!!p.pinA,pinB:!!p.pinB}]};
 if(sys.kind==='cloth')return{cloths:[{id,origin:p.origin,sx:p.sx,sz:p.sz,nx:p.nx,nz:p.nz,pin:p.pin,wind:p.wind}]};
 if(sys.kind==='soft')return{softs:[{id,center:p.center,r:p.r,detail:p.detail,pressure:p.pressure}]};
 return{fluids:[{id,box:p.box,count:p.count,h:p.h}]}}
function buildSys(m){
 clearRT(m);const sys=m.userData.sys,s0=initialSys(sys,m.userData.id),n=s0.p.length;let geo=null,pts=null;
 if(sys.kind==='fluid'){m.geometry.dispose();m.geometry=new THREE.BufferGeometry();m.material=new THREE.MeshBasicMaterial({visible:false});
  const p=pointsLayer(n,'normal'),a=p.geometry.attributes;for(let i=0;i<n;i++){a.size.array[i]=sys.p.h*1.05;a.alpha.array[i]=.9;a.pcolor.array[i*3]=.25;a.pcolor.array[i*3+1]=.55;a.pcolor.array[i*3+2]=.95}
  a.size.needsUpdate=a.alpha.needsUpdate=a.pcolor.needsUpdate=true;m.add(p);m.userData.rt={kind:'sys',sys:s0,points:[p],count:n};writeSys(m,s0.p.map(q=>q));return}
 geo=new THREE.BufferGeometry();
 if(sys.kind==='rope'){const sides=6;geo.setAttribute('position',new THREE.BufferAttribute(new Float32Array(n*sides*3),3));geo.setIndex(tubeIndex(n,sides))}
 else{geo.setAttribute('position',new THREE.BufferAttribute(new Float32Array(n*3),3));
  if(sys.kind==='cloth'){const nx=sys.p.nx,nz=sys.p.nz,f=[];for(let i=0;i<nx;i++)for(let j=0;j<nz;j++){const a=i*(nz+1)+j,b=a+1,c=a+nz+1,d=c+1;f.push(a,b,c,b,d,c)}geo.setIndex(f)}else geo.setIndex(s0.faces)}
 m.geometry.dispose();m.geometry=geo;m.material.side=THREE.DoubleSide;m.position.set(0,0,0);m.rotation.set(0,0,0);m.scale.set(1,1,1);
 m.userData.rt={kind:'sys',sys:s0,points:[],count:n};writeSys(m,s0.p)}
function writeSys(m,pts){
 const rt=m.userData.rt,sys=m.userData.sys;if(!rt)return;
 if(sys.kind==='fluid'){const a=rt.points[0].geometry.attributes.position;for(let i=0;i<rt.count;i++){const p=pts[i];a.array[i*3]=p[0];a.array[i*3+1]=p[1];a.array[i*3+2]=p[2]}a.needsUpdate=true;return}
 const a=m.geometry.attributes.position;
 if(sys.kind==='rope')tubeFill(a.array,pts,sys.p.radius,6);else for(let i=0;i<pts.length;i++){a.array[i*3]=pts[i][0];a.array[i*3+1]=pts[i][1];a.array[i*3+2]=pts[i][2]}
 a.needsUpdate=true;m.geometry.computeVertexNormals();m.geometry.computeBoundingSphere()}
/* ---------- scene hooks ---------- */
function attach(m,d){
 if(d.sim)m.userData.sim=cleanSim(d.sim);
 if(d.vfx){m.userData.vfx=Vf.validateEffect(d.vfx);try{buildEffect(m)}catch(e){console.error('Sim.buildEffect',e)}}
 else if(d.sys){m.userData.sys=cleanSys(d.sys);if(m.userData.sys)try{buildSys(m)}catch(e){console.error('Sim.buildSys',e)}}}
function frameIndex(T){if(!cache)return 0;return clamp(Math.round((T-cache.start)*cache.fps),0,cache.frames-1)}
function update(T,cam){
 const c=core();if(!c)return;
 const R=c.renderer,h=R.domElement.height||1;
 if(cam&&cam.isOrthographicCamera){shared.ortho.value=1;shared.scale.value=h/Math.max(1e-3,cam.top-cam.bottom)}
 else if(cam){shared.ortho.value=0;shared.scale.value=h/(2*Math.tan((cam.fov||50)*Math.PI/360))}
 const f=frameIndex(T);
 c.items().forEach(m=>{
  const u=m.userData;
  if(u.vfx&&u.rt&&u.rt.kind==='fx'){
   const key=JSON.stringify(u.vfx);if(key!==u.rt.key)buildEffect(m);
   const out=Vf.evaluate(u.vfx,T);
   u.rt.points.forEach((p,i)=>{const L=out.layers[i],g=p.geometry.attributes;g.position.array.set(out.pos.subarray(L.start*3,(L.start+L.count)*3));g.size.array.set(out.size.subarray(L.start,L.start+L.count));g.alpha.array.set(out.alpha.subarray(L.start,L.start+L.count));g.pcolor.array.set(out.col.subarray(L.start*3,(L.start+L.count)*3));g.position.needsUpdate=g.size.needsUpdate=g.alpha.needsUpdate=g.pcolor.needsUpdate=true});return}
  if(!cache||!settings.show)return;
  if(u.sim&&u.sim.role==='rigid'&&cache.bodies[u.id]){const a=cache.bodies[u.id],o=f*6;m.position.set(a[o],a[o+1],a[o+2]);m.rotation.set(a[o+3],a[o+4],a[o+5])}
  else if(u.sys&&u.rt&&u.rt.kind==='sys'&&cache.systems[u.id]){const a=cache.systems[u.id],n=u.rt.count,pts=new Array(n);for(let i=0;i<n;i++){const o=(f*n+i)*3;pts[i]=[a[o],a[o+1],a[o+2]]}writeSys(m,pts)}})}
/* ---------- bake ---------- */
function buildSpec(){
 const c=core(),spec={gravity:[0,settings.gravity,0],groundY:settings.groundY,bodies:[],statics:[],ropes:[],cloths:[],softs:[],fluids:[],rng:null},ids=[];
 const q=new THREE.Quaternion(),pos=new THREE.Vector3();
 c.items().forEach(m=>{
  const u=m.userData;
  if(u.sim){m.updateWorldMatrix(true,false);m.geometry.computeBoundingBox();const bb=m.geometry.boundingBox,sc=m.scale;
   const half=[Math.abs((bb.max.x-bb.min.x)/2*sc.x),Math.abs((bb.max.y-bb.min.y)/2*sc.y),Math.abs((bb.max.z-bb.min.z)/2*sc.z)];
   m.getWorldPosition(pos);m.getWorldQuaternion(q);
   const b={id:u.id,shape:u.t==='sphere'?'sphere':'box',r:Math.max(...half),half,pos:[pos.x,pos.y,pos.z],q:[q.x,q.y,q.z,q.w],mass:u.sim.mass,restitution:u.sim.e,friction:u.sim.mu,vel:u.sim.vel,static:u.sim.role==='static'};
   (b.static?spec.statics:spec.bodies).push(b);if(!b.static)ids.push(u.id)}
  if(u.sys){const s=sysSpec(u.sys,u.id),k=u.sys.kind;(k==='rope'?spec.ropes:k==='cloth'?spec.cloths:k==='soft'?spec.softs:spec.fluids).push(...Object.values(s)[0]);ids.push(u.id)}});
 return{spec,ids}}
const hashOf=spec=>{const s=JSON.stringify({...spec,rng:undefined});let h=2166136261;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619)}return(h>>>0).toString(16)};
async function bake(onProgress){
 if(baking)return;const api=StudioAPI,fps=api.fps(),[rs,re]=api.range(),frames=Math.round((re-rs)*fps)+1;
 const{spec,ids}=buildSpec();
 if(!ids.length&&!spec.statics.length)throw new Error('Nothing to simulate. Give an object a physics role or add a rope, cloth, soft ball or fluid.');
 if(frames>900)throw new Error('The animation range has '+frames+' frames; baking is limited to 900. Shorten the range.');
 const floats=frames*(spec.bodies.length*6+[...spec.ropes,...spec.cloths,...spec.softs,...spec.fluids].reduce((s,o)=>s+3*(o.count||(o.segments||24)+1||300),0));
 if(floats*4>45e6)throw new Error('This simulation is too large to cache on a phone. Use fewer frames, fluid particles or cloth resolution.');
 spec.rng=makeMath().rng(7);
 const it=Ph.bake(spec,fps,frames);baking=true;cancel=false;let t0=performance.now();
 try{
  while(it.step()){
   if(cancel)throw new Error('Cancelled');
   if(performance.now()-t0>12){onProgress&&onProgress(it.frame,frames);await new Promise(r=>setTimeout(r));t0=performance.now()}}
 }finally{baking=false}
 cache={pid:Foundation.projectId(),fps,start:rs,frames,hash:hashOf(spec),bodies:it.cache.bodies,systems:it.cache.systems,at:Date.now()};
 await saveCache();settings.show=true;return cache}
async function saveCache(){
 const e={fps:cache.fps,start:cache.start,frames:cache.frames,hash:cache.hash,at:cache.at,bodies:{},systems:{}};
 Object.entries(cache.bodies).forEach(([k,a])=>e.bodies[k]=Ph.enc(a));Object.entries(cache.systems).forEach(([k,a])=>e.systems[k]=Ph.enc(a));
 await Foundation.metaPut('simcache:'+cache.pid,e)}
async function loadCache(){
 try{const pid=Foundation.projectId();if(cache&&cache.pid===pid)return;
  const e=await Foundation.metaGet('simcache:'+pid);if(!e||!e.frames){cache=null;return}
  const c={pid,fps:e.fps,start:e.start,frames:e.frames,hash:e.hash,at:e.at,bodies:{},systems:{}};
  Object.entries(e.bodies||{}).forEach(([k,s])=>c.bodies[k]=Ph.dec(s));Object.entries(e.systems||{}).forEach(([k,s])=>c.systems[k]=Ph.dec(s));cache=c}
 catch(_){cache=null}}
async function clearCache(){if(!cache)return;const pid=cache.pid;cache=null;try{await Foundation.metaPut('simcache:'+pid,null)}catch(_){}}
/* ---------- UI ---------- */
const el=(t,c,x)=>{const e=document.createElement(t);if(c)e.className=c;if(x!==undefined)e.textContent=x;return e};
let editing=false;const begin=()=>{if(!editing){core().remember();editing=true}},end=()=>{editing=false;core().save()};
function field(box,label,input,out){const l=el('label','lk');l.append(label+' ',input);if(out)l.append(out);box.appendChild(l);return input}
function slider(box,label,val,min,max,step,on){const i=el('input');i.type='range';i.min=min;i.max=max;i.step=step;i.value=val;const o=el('output','',(+val).toFixed(2));
 i.oninput=()=>{o.textContent=(+i.value).toFixed(2)};i.onchange=()=>{on(+i.value)};return field(box,label,i,o)}
function select(box,label,opts,val,on){const s=el('select');opts.forEach(o=>{const x=el('option','',Array.isArray(o)?o[1]:o);x.value=Array.isArray(o)?o[0]:o;s.appendChild(x)});s.value=val;s.onchange=()=>on(s.value);return field(box,label,s)}
function check(box,label,val,on){const i=el('input');i.type='checkbox';i.checked=val;i.onchange=()=>on(i.checked);return field(box,label,i)}
const msg=(t,bad)=>{const m=$('#smmsg');m.textContent=t;m.className=bad?'bad':'dim'};
const target=()=>{const t=StudioAPI.cameraState().target;return[t[0],t[1],t[2]]};
const newItem=(d)=>{const m=core().make({t:'box',c:'#9fb3d6',p:[0,0,0],r:[0,0,0],s:[1,1,1],...d});core().select(m);core().outliner();return m};
const draft={rope:{len:3,slack:.5,segments:24,pin:1},cloth:{size:3,res:16,pin:'top',wind:0},soft:{r:.7,pressure:1.15},fluid:{count:300,width:3,height:5},fx:{preset:'fire',scale:1,intensity:1,seed:1,start:0,opacity:1,blend:'auto'},shatter:{n:8,seed:1,force:3}};
function build(){
 const box=$('#smbody');box.textContent='';const c=core(),sel=c.sel();
 /* physics on selected */
 const a=el('details');a.open=true;a.appendChild(el('summary','','Physics on the selected object'));box.appendChild(a);
 if(sel&&sel.geometry&&!sel.userData.cam&&!sel.userData.light&&!sel.userData.vfx&&!sel.userData.sys){
  const sim=sel.userData.sim||{role:'none',mass:1,e:.3,mu:.6,vel:[0,0,0]};
  const set=(k,v)=>{begin();const s=sel.userData.sim=cleanSim({...(sel.userData.sim||{role:'rigid'}),[k]:v});if(!s)sel.userData.sim=undefined;end();build()};
  select(a,'Role',[['none','None (not simulated)'],['rigid','Rigid body (falls and collides)'],['static','Static collider (fixed obstacle)']],sim.role||'none',v=>{begin();sel.userData.sim=v==='none'?undefined:cleanSim({...sim,role:v});end();build()});
  if(sel.userData.sim){slider(a,'Mass',sim.mass,.01,50,.01,v=>set('mass',v));slider(a,'Bounciness',sim.e,0,1,.01,v=>set('e',v));slider(a,'Friction',sim.mu,0,2,.01,v=>set('mu',v));
   if(sim.role==='rigid')['x','y','z'].forEach((ax,i)=>slider(a,'Start speed '+ax,sim.vel[i],-20,20,.1,v=>{const vel=sim.vel.slice();vel[i]=v;set('vel',vel)}))}
  a.appendChild(el('div','dim','Shape: spheres collide as spheres, everything else as a box around it (a rough preview shape).'))}
 else a.appendChild(el('div','dim','Select a mesh object to give it physics.'));
 /* soft / cloth / rope / fluid */
 const b=el('details');b.open=true;b.appendChild(el('summary','','Rope, cloth, soft ball, fluid'));box.appendChild(b);
 const kinds=el('div','cbar');
 const addSys=(kind,p,label)=>{core().remember();const m=newItem({label,sys:{kind,p},mass:undefined});core().save();msg('Added '+label+'. Press Bake simulation to see it move.');build()};
 const[tx,ty,tz]=target();
 [['Rope',()=>addSys('rope',{a:[tx-draft.rope.len/2,ty+3,tz],b:[tx+draft.rope.len/2,ty+3,tz],segments:draft.rope.segments,slack:draft.rope.slack,pinA:1,pinB:draft.rope.pin},'Rope')],
  ['Cloth',()=>addSys('cloth',{origin:[tx,ty+3,tz],sx:draft.cloth.size,sz:draft.cloth.size,nx:draft.cloth.res,nz:draft.cloth.res,pin:draft.cloth.pin,wind:draft.cloth.wind},'Cloth')],
  ['Soft ball',()=>addSys('soft',{center:[tx,ty+3,tz],r:draft.soft.r,detail:2,pressure:draft.soft.pressure},'Soft ball')],
  ['Fluid block',()=>{const w=draft.fluid.width;addSys('fluid',{box:{min:[tx-w/2,0,tz-w/2],max:[tx+w/2,draft.fluid.height,tz+w/2]},count:draft.fluid.count,h:.34},'Fluid')}]].forEach(([n,f])=>{const x=el('button','','+ '+n);x.onclick=f;kinds.appendChild(x)});
 b.appendChild(kinds);
 slider(b,'Rope length',draft.rope.len,1,8,.1,v=>draft.rope.len=v);slider(b,'Rope slack',draft.rope.slack,0,2,.05,v=>draft.rope.slack=v);
 check(b,'Rope: far end pinned',!!draft.rope.pin,v=>draft.rope.pin=v?1:0);
 slider(b,'Cloth size',draft.cloth.size,1,6,.1,v=>draft.cloth.size=v);slider(b,'Cloth detail',draft.cloth.res,8,30,1,v=>draft.cloth.res=v);
 select(b,'Cloth pinned',[['top','Top edge'],['corners','Two corners'],['four','Four corners'],['none','Nothing (falls)']],draft.cloth.pin,v=>draft.cloth.pin=v);slider(b,'Wind',draft.cloth.wind,0,8,.1,v=>draft.cloth.wind=v);
 slider(b,'Soft ball radius',draft.soft.r,.2,2,.05,v=>draft.soft.r=v);slider(b,'Soft ball pressure',draft.soft.pressure,.8,1.6,.01,v=>draft.soft.pressure=v);
 slider(b,'Fluid particles',draft.fluid.count,100,800,10,v=>draft.fluid.count=v);slider(b,'Fluid block width',draft.fluid.width,1,4,.1,v=>draft.fluid.width=v);slider(b,'Fluid block height',draft.fluid.height,2,6,.1,v=>draft.fluid.height=v);
 b.appendChild(el('div','dim','Fluid is a low-quality local preview (up to 800 particles). For high-quality water or smoke use the external export below.'));
 /* effects */
 const e=el('details');e.open=true;e.appendChild(el('summary','','Effects (fire, smoke, explosion…)'));box.appendChild(e);
 const sf=sel&&sel.userData.vfx,spec=sf?sel.userData.vfx:draft.fx;
 const chg=(k,v)=>{if(sf){begin();sel.userData.vfx=Vf.validateEffect({...sel.userData.vfx,[k]:v});end()}else draft.fx=Vf.validateEffect({...draft.fx,[k]:v})};
 select(e,'Effect',Object.entries(Vf.PRESETS).map(([k,p])=>[k,p.label]),spec.preset,v=>{chg('preset',v)});
 slider(e,'Size',spec.scale,.1,6,.05,v=>chg('scale',v));slider(e,'Amount',spec.intensity,.2,2,.05,v=>chg('intensity',v));
 slider(e,'Start time (s)',spec.start,0,30,.05,v=>chg('start',v));slider(e,'Opacity',spec.opacity,0,1,.01,v=>chg('opacity',v));
 select(e,'Blend (compositing)',[['auto','Preset default'],['normal','Normal'],['add','Additive (glow)']],spec.blend,v=>chg('blend',v));
 const sd=el('input');sd.type='number';sd.min=0;sd.max=99999;sd.value=spec.seed;sd.onchange=()=>chg('seed',Math.round(+sd.value||0));field(e,'Seed',sd);
 if(!sf){const add=el('button','','Add effect at the view centre');add.onclick=()=>{core().remember();newItem({label:Vf.PRESETS[draft.fx.preset].label,vfx:draft.fx,p:[tx,ty,tz]});core().save();msg('Effect added. Scrub or play the timeline to see it.');build()};e.appendChild(add)}
 else e.appendChild(el('div','dim','Editing the selected effect. Select something else to add a new one.'));
 e.appendChild(el('div','dim','Effects are exact functions of time, so scrubbing, playing and video export always match. Use Glow (Materials & Lighting) for bloom on top.'));
 /* destruction */
 const d=el('details');d.appendChild(el('summary','','Destruction (shatter)'));box.appendChild(d);
 slider(d,'Pieces',draft.shatter.n,3,16,1,v=>draft.shatter.n=v);slider(d,'Outward push',draft.shatter.force,0,10,.1,v=>draft.shatter.force=v);
 const dsd=el('input');dsd.type='number';dsd.value=draft.shatter.seed;dsd.onchange=()=>draft.shatter.seed=Math.round(+dsd.value||0);field(d,'Seed',dsd);
 const sh=el('button','','Shatter selected mesh');sh.onclick=shatterSel;d.appendChild(sh);
 d.appendChild(el('div','dim','Pieces become rigid bodies you can bake. Collision shapes are boxes around each piece (a rough preview).'));
 /* simulation */
 const s=el('details');s.open=true;s.appendChild(el('summary','','Simulation'));box.appendChild(s);
 slider(s,'Gravity',settings.gravity,-30,0,.1,v=>{begin();settings.gravity=v;end()});slider(s,'Ground height',settings.groundY,-5,5,.05,v=>{begin();settings.groundY=v;end()});
 check(s,'Show baked simulation',settings.show,v=>{settings.show=v});
 const prog=el('progress');prog.max=1;prog.value=0;prog.id='smprog';s.appendChild(prog);
 const row=el('div','cbar');
 const bb=el('button','','Bake simulation');bb.onclick=async()=>{bb.disabled=true;cb.hidden=false;try{await bake((f,n)=>{prog.value=f/n;msg('Baking frame '+f+' / '+n)});msg('Baked '+cache.frames+' frames. Press Play to watch it.');build()}catch(err){msg(err.message,true)}bb.disabled=false;cb.hidden=true};
 const cb=el('button','','Cancel');cb.hidden=true;cb.onclick=()=>{cancel=true};
 const cl=el('button','','Clear cache');cl.onclick=async()=>{await clearCache();msg('Cache cleared.');build()};
 const kf=el('button','','Convert rigid bodies to keyframes');kf.onclick=toKeys;
 const ex=el('button','','Export for external tools');ex.onclick=exportExternal;
 row.append(bb,cb,cl,kf,ex);s.appendChild(row);
 const info=el('div','dim');
 if(cache){const{spec:sp}=buildSpec();info.textContent='Cache: '+cache.frames+' frames at '+cache.fps+' fps from '+cache.start+' s'+(hashOf(sp)!==cache.hash?'. The scene changed since this bake: bake again.':'. Up to date.')}
 else info.textContent='No cache yet.';s.appendChild(info);
 box.appendChild(el('div','dim','Honest notes: bodies are spheres and boxes; cloth, rope, soft body and fluid are position-based and tuned for a phone. Fluids and destruction are preview quality. Nothing here is a production solver.'))}
function shatterSel(){
 const c=core(),sel=c.sel();if(!sel||!sel.geometry||sel.userData.cam||sel.userData.light||sel.userData.vfx||sel.userData.sys)return msg('Select a mesh object first.',true);
 try{
  const g=sel.geometry,m0=sel.userData.mesh||MeshTools.weld(g.attributes.position.array,g.index&&g.index.array),sc=sel.scale,v=m0.v.slice();
  for(let i=0;i<v.length;i+=3){v[i]*=sc.x;v[i+1]*=sc.y;v[i+2]*=sc.z}
  const rng=makeMath().rng(draft.shatter.seed),parts=Ph.shatter({v,f:m0.f},draft.shatter.n,rng);
  if(parts.length<2)throw new Error('The object could not be split. Try another seed or more pieces.');
  c.remember();const q=sel.quaternion,col='#'+sel.material.color.getHexString(),base=sel.userData.label||'Piece',p0=sel.position.clone();
  const qq=new THREE.Quaternion();
  parts.forEach((pt,i)=>{const cen=new THREE.Vector3(...pt.center).applyQuaternion(q).add(p0),dir=new THREE.Vector3(...pt.center).applyQuaternion(q).normalize(),f=draft.shatter.force*(.5+rng()*.8);
   newItem({label:base+' piece '+(i+1),mesh:pt.mesh,c:col,p:[cen.x,cen.y,cen.z],r:[sel.rotation.x,sel.rotation.y,sel.rotation.z],sim:{role:'rigid',mass:Math.max(.05,pt.half[0]*pt.half[1]*pt.half[2]*8),e:.2,mu:.6,vel:[dir.x*f,dir.y*f+f*.3,dir.z*f]}})});
  c.remove(sel);c.save();msg('Shattered into '+parts.length+' pieces. Bake the simulation to see them fall (Undo restores the original).');build()
 }catch(err){msg(err.message,true)}}
async function toKeys(){
 if(!cache)return msg('Bake first.',true);
 const c=core(),bodies=c.items().filter(m=>m.userData.sim&&m.userData.sim.role==='rigid'&&cache.bodies[m.userData.id]);
 if(!bodies.length)return msg('No baked rigid bodies.',true);
 if(!confirm('Write '+bodies.length+' object(s) × '+cache.frames+' frames as keyframes and stop simulating them? You can Undo.'))return;
 c.remember();
 bodies.forEach(m=>{const a=cache.bodies[m.userData.id];m.userData.keys.length=0;for(let f=0;f<cache.frames;f++){const o=f*6;StudioAPI.keyPose(m.userData.id,cache.start+f/cache.fps,[a[o],a[o+1],a[o+2]],[a[o+3],a[o+4],a[o+5]])}m.userData.sim=undefined});
 c.save();msg('Converted to keyframes. The objects now animate with the normal timeline.');build()}
function exportExternal(){
 if(!cache)return msg('Bake first, then export.',true);
 const e={format:'studio3d-sim',v:1,notes:'Frames are sampled at fps starting at start (seconds). bodies[id]: base64 Float32 array, frames x 6 numbers (x,y,z, rotation x,y,z in radians, Euler XYZ). systems[id]: base64 Float32 array, frames x points x 3 (x,y,z of every rope point, cloth vertex (row-major i*(nz+1)+j), soft-ball vertex or fluid particle). Y is up, units are metres. Rebuilding meshes (faces) needs your own script; this file only carries the simulated motion.',
  fps:cache.fps,start:cache.start,frames:cache.frames,gravity:settings.gravity,groundY:settings.groundY,bodies:{},systems:{}};
 Object.entries(cache.bodies).forEach(([k,a])=>e.bodies[k]=Ph.enc(a));Object.entries(cache.systems).forEach(([k,a])=>e.systems[k]=Ph.enc(a));
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(e)],{type:'application/json'}));a.download='simulation.studio-sim.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);msg('Exported the baked motion.')}
window.Sim={attach,update,getSettings:()=>({...settings}),setSettings(o){o=o&&typeof o==='object'?o:{};settings.gravity=num(o.gravity,-30,0,-9.81);settings.groundY=num(o.groundY,-5,5,0);settings.show=o.show!==false},loadCache,cleanSim,cleanSys,buildSpec,hashOf,bake,getCache:()=>cache,frameIndex};
$('#psim').onclick=async()=>{await loadCache();build();$('#simDlg').showModal()};
$('#smclose').onclick=()=>$('#simDlg').close();
})();
