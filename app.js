if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js').catch(()=>{});
(function(){
const $=s=>document.querySelector(s),info=$('#info');
if(!window.THREE){info.textContent='3D library did not load. Go online for the first launch.';return}
let renderer;try{renderer=new THREE.WebGLRenderer({antialias:true})}catch(e){info.textContent='3D is not available in this browser. Try Chrome.';return}
const view=$('#view');renderer.setPixelRatio(Math.min(devicePixelRatio,2));view.appendChild(renderer.domElement);
const scene=new THREE.Scene();scene.background=new THREE.Color(0x1b1e24);
const persp=new THREE.PerspectiveCamera(50,1,.1,500),ortho=new THREE.OrthographicCamera(-1,1,1,-1,.1,500);
let camera=persp;
scene.add(new THREE.HemisphereLight(0xdfe8ff,0x30261c,.8));
const sun=new THREE.DirectionalLight(0xffffff,.7);sun.position.set(5,10,6);scene.add(sun);
const gridH=new THREE.GridHelper(20,20,0x5a6478,0x333a46),axesH=new THREE.AxesHelper(3);scene.add(gridH);scene.add(axesH);
const outline=new THREE.BoxHelper(new THREE.Object3D(),0xffa53d);outline.visible=false;scene.add(outline);
const TYPES={
 box:['Cube',()=>new THREE.BoxGeometry(1,1,1),.5],
 sphere:['Sphere',()=>new THREE.SphereGeometry(.6,32,20),.6],
 cylinder:['Cylinder',()=>new THREE.CylinderGeometry(.5,.5,1.2,32),.6],
 cone:['Cone',()=>new THREE.ConeGeometry(.6,1.2,32),.6],
 torus:['Torus',()=>new THREE.TorusGeometry(.6,.2,16,48),.8],
 plane:['Floor',()=>new THREE.BoxGeometry(4,.05,4),.025],
 point:['Point light',()=>new THREE.SphereGeometry(.15,12,8),3],
 sun:['Sun light',()=>new THREE.OctahedronGeometry(.25),4],
 camera:['Camera',()=>new THREE.ConeGeometry(.25,.5,4).rotateX(Math.PI/2),1],
 spot:['Spot light',()=>new THREE.ConeGeometry(.2,.4,12).rotateX(Math.PI),3],
 hemi:['Hemisphere light',()=>new THREE.OctahedronGeometry(.22),4],
 ambient:['Ambient light',()=>new THREE.IcosahedronGeometry(.2),4]
};
const LIGHTS=['point','sun','spot','hemi','ambient'];
const KEY='studio-scene-v2';
let items=[],sel=null,mode='position',viewCam=null,sym=false,ed=null,marks=new Set(),pp=[0,0,0],prev=null,history=[],future=[],count=0,gizmo=null,lock='All',snapOn=false,pivot='Object',start=null;
let exporting=false,exportAspect=0,speed=1,dir=1,pingpong=false,clip=null,gch=0,T=0,dur=5,fps=24,rs=0,re=5,playing=false,camKeys=[],camFollow=true,auto=true,loop=true;
const target=new THREE.Vector3();let theta,phi,dist;

/* ---- scene data ---- */
function make(d){
 const m=new THREE.Mesh(d.mesh?build(d.mesh):TYPES[d.t][1](),new THREE.MeshStandardMaterial({color:d.c,roughness:.55}));
 m.position.fromArray(d.p);m.rotation.set(d.r[0],d.r[1],d.r[2]);m.scale.fromArray(d.s);
 if(d.o!==undefined){m.material.opacity=d.o;m.material.transparent=d.o<1}if(d.ro!==undefined)m.material.roughness=d.ro;
 m.userData={gen:d.gen&&typeof d.gen.gid==='string'&&d.gen.spec&&JSON.stringify(d.gen).length<40000?d.gen:undefined,script:d.script,proc:d.proc,sim:d.sim,vfx:d.vfx,sys:d.sys,mesh:d.mesh,t:d.t,n:d.n,keys:d.k||[],id:d.id||Date.now().toString(36)+Math.random().toString(36).slice(2,7),pid:d.pid||null,label:d.label||''};if(d.t==='camera'||LIGHTS.includes(d.t)){
  m.material.dispose();m.material=new THREE.MeshBasicMaterial({color:d.c,wireframe:true});
  if(d.t==='camera'){m.userData.cam=new THREE.PerspectiveCamera(50,1,.1,500);m.add(m.userData.cam)}
  else{const L={point:()=>new THREE.PointLight(d.c,1,30),sun:()=>new THREE.DirectionalLight(d.c,1),spot:()=>new THREE.SpotLight(d.c,1,40,.6,.3),hemi:()=>new THREE.HemisphereLight(d.c,'#30261c',1),ambient:()=>new THREE.AmbientLight(d.c,.5)},l=L[d.t]();l.position.set(0,0,0);m.add(l);
   if(l.target){l.target.position.set(0,-1,0);m.add(l.target)}
   m.userData.light=l;m.userData.lp=Mat.validateLight(d.lp,d.t);m.userData.power=l.intensity=Number.isFinite(d.power)?d.power:(d.t==='ambient'?.5:1)}}
 else m.userData.mat=Mat.validateMat(d.mat);
 if(d.mesh)m.material.side=THREE.DoubleSide;
 scene.add(m);items.push(m);if(window.Look){Look.applyMat(m);Look.applyLight(m)}return m}
const pose=m=>({p:m.position.toArray(),r:[m.rotation.x,m.rotation.y,m.rotation.z],s:m.scale.toArray(),c:'#'+m.material.color.getHexString(),o:m.material.opacity,ro:m.material.roughness,w:m.userData.light?m.userData.power:undefined});
const data=m=>Object.assign({mesh:m.userData.mesh,t:m.userData.t,n:m.userData.n,k:m.userData.keys,id:m.userData.id,pid:m.userData.pid,label:m.userData.label,power:m.userData.power,proc:m.userData.proc,sim:m.userData.sim||undefined,vfx:m.userData.vfx||undefined,sys:m.userData.sys||undefined,script:m.userData.script||undefined,mat:m.userData.mat,lp:m.userData.lp,gen:m.userData.gen},pose(m));
const camPose=()=>({g:target.toArray(),a:theta,b:phi,d:dist});
const snap=()=>JSON.stringify({count,dur,fps,rs,re,camKeys,env:window.Look?Look.getEnv():undefined,sim:window.Sim&&Sim.getSettings?Sim.getSettings():undefined,sel:items.indexOf(sel),list:items.map(data)});
function save(){Foundation.changed()}
function remember(){const s=snap();future=[];$('#redo').disabled=true;if(history[history.length-1]!==s){history.push(s);if(history.length>50)history.shift()}$('#undo').disabled=false}
function load(s){
 items.forEach(m=>{m.parent&&m.parent.remove(m);m.geometry.dispose();m.material.dispose()});items=[];
 const o=JSON.parse(s);count=o.count||0;dur=o.dur||5;fps=o.fps||24;rs=o.rs||0;re=Math.min(o.re||dur,dur);$('#fps').value=fps;$('#rs').value=rs;$('#re').value=re;camKeys=o.camKeys||[];
 o.list.forEach(make);items.forEach(link);$('#dur').value=dur;T=Math.min(T,dur);if(window.Look)Look.setEnv(o.env);if(window.Sim){if(Sim.reset)Sim.reset();if(o.sim&&Sim.setSettings)Sim.setSettings(o.sim);}select(items[o.sel]||null)}

const byId=id=>items.find(m=>m.userData.id===id);
const nm=m=>(m.userData.script?'⚙ ':'')+(m.userData.label||TYPES[m.userData.t][0]+' '+m.userData.n);
const under=(m,a)=>{for(let i=0;m&&i<=items.length;i++){if(m===a)return true;m=byId(m.userData.pid)}return false};
const depth=m=>{let d=0;while((m=byId(m.userData.pid))&&d<items.length)d++;return d};
function link(m){const p=byId(m.userData.pid);if(p&&!under(p,m))p.add(m);else m.userData.pid=null}
const locked=list=>{const k=list.some(m=>m.userData.keys.length);if(k)alert('Delete the child object\'s keyframes first. Changing its parent would break its animation.');return k};

function build(d){
 if(d.s){const i=new THREE.BufferGeometry();i.setAttribute('position',new THREE.Float32BufferAttribute(d.v,3));i.setIndex(d.f);i.computeVertexNormals();const g=i.toNonIndexed(),pos=g.attributes.position.array;i.dispose();g.setAttribute('uv',new THREE.Float32BufferAttribute(Mat.projectUV(pos),2));return g}
 const g=new THREE.BufferGeometry(),pos=MeshTools.flat(d);g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(Mat.projectUV(pos),2));g.computeVertexNormals();return g}
function drawParts(){
 const pts=a=>{const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(a,3));return g};
 ed.dots.geometry.dispose();ed.dots.geometry=pts(ed.ids.flatMap(i=>MeshTools.point(ed.data,i)));
 ed.wire.geometry.dispose();ed.wire.geometry=new THREE.WireframeGeometry(ed.m.geometry)}
function stopEdit(){
 const{m,dots,wire,old}=ed;ed=null;m.remove(dots,wire);dots.geometry.dispose();wire.geometry.dispose();
 if(old){if(m.userData.mesh)old.dispose();else{m.geometry.dispose();m.geometry=old}}
 $('#editbar').hidden=true;$('#edit').classList.remove('on')}
function startEdit(){
 if(!sel||sel.userData.cam||sel.userData.light)return alert('Select a mesh object first.');
 setPlay(false);const g=sel.geometry,d=sel.userData.mesh||MeshTools.weld(g.attributes.position.array,g.index&&g.index.array);
 ed={m:sel,data:d,ids:[],old:g,kind:'vertex',
  dots:new THREE.Points(new THREE.BufferGeometry(),new THREE.PointsMaterial({color:0xffffff,size:12,sizeAttenuation:false,depthTest:false})),
  wire:new THREE.LineSegments(new THREE.BufferGeometry(),new THREE.LineBasicMaterial({color:0xffa53d}))};
 sel.geometry=build(d);sel.add(ed.dots,ed.wire);drawParts();$('#editbar').hidden=false;$('#edit').classList.add('on');kind('vertex')}
function kind(k){ed.kind=k;ed.ids=[];drawParts();document.querySelectorAll('[data-part]').forEach(b=>b.classList.toggle('on',b.dataset.part===k))}
const BR=['in','out','smooth','flat','pinch'];
function stroke(h,small){
 const p=ed.m.worldToLocal(h.point.clone()).toArray(),k=ed.kind,f=small?.2:1;
 if(k==='in'||k==='out')return{mesh:MeshTools.sculpt(ed.data,p,small?.4:.5,(k==='out'?1:-1)*(small?.02:.1)*f/(small?.2:1),sym),ids:[]};
 const v=MeshTools.brush(ed.data,p,.5,k,sym);return v&&{mesh:v,ids:[]}}
function dab(e){
 setRay(e);const h=ray.intersectObject(ed.m,false)[0];if(!h)return;
 if(!drag.saved){remember();drag.saved=true}
 const r=stroke(h,true);if(!r)return;
 ed.data=ed.m.userData.mesh=r.mesh;
 ed.m.material.side=THREE.DoubleSide;ed.m.geometry.dispose();ed.m.geometry=build(ed.data);drawParts();outline.setFromObject(ed.m);save()}
function pickPart(e){
 setRay(e);const h=ray.intersectObject(ed.m,false)[0];
 if(BR.includes(ed.kind)){if(h)apply3(stroke(h),'Nothing to change here.');return}
 ed.ids=h?MeshTools.pick(ed.data,h.faceIndex,ed.m.worldToLocal(h.point.clone()).toArray(),ed.kind):[];drawParts()}
$('#edit').onclick=()=>ed?stopEdit():startEdit();
document.querySelectorAll('[data-part]').forEach(b=>b.onclick=()=>kind(b.dataset.part));
document.querySelectorAll('[data-move]').forEach(b=>b.onclick=()=>{
 if(!ed||!ed.ids.length)return alert('Tap a vertex, edge or face first.');
 remember();const[axis,sign]=b.dataset.move.split(',').map(Number);
 const twin=sym?MeshTools.mirrored(ed.data,ed.ids):[];
 ed.data=ed.m.userData.mesh=MeshTools.move(MeshTools.move(ed.data,ed.ids,axis,sign*.1),twin,axis,(axis?sign:-sign)*.1);
 ed.m.geometry.dispose();ed.m.geometry=build(ed.data);drawParts();outline.setFromObject(ed.m);save()});

function faceOp(op){
 if(!ed||ed.kind!=='face'||!ed.ids.length)return alert('Choose Face mode and tap a face first.');
 apply3(op(ed.data,ed.ids),'This operation is not possible on this selection.')}
function apply3(r,message){
 if(!r)return alert(message);
 remember();ed.data=ed.m.userData.mesh=r.mesh;ed.ids=r.ids;ed.m.material.side=THREE.DoubleSide;
 ed.m.geometry.dispose();ed.m.geometry=build(ed.data);drawParts();outline.setFromObject(ed.m);save()}
$('#extrude').onclick=()=>faceOp((d,i)=>MeshTools.extrude(d,i,.3));
$('#inset').onclick=()=>faceOp((d,i)=>MeshTools.extrude(d,i,0,.25));
$('#delface').onclick=()=>faceOp(MeshTools.remove);
$('#subdivide').onclick=()=>ed&&apply3(MeshTools.subdivide(ed.data),'Mesh is too dense to subdivide again.');
$('#merge').onclick=()=>ed&&apply3(MeshTools.merge(ed.data,ed.ids),'Select an edge or face to merge.');

$('#bevel').onclick=()=>faceOp((d,i)=>MeshTools.extrude(d,i,.15,.2));
document.querySelectorAll('[data-cut]').forEach(b=>b.onclick=()=>ed&&apply3(MeshTools.cut(ed.data,Number(b.dataset.cut)),'Cannot cut on this axis.'));
$('#loop').onclick=()=>{if(!ed||ed.kind!=='edge')return alert('Choose Edge mode and tap a side edge first.');
 const n=Number(prompt('Number of cuts (1–8)',1));if(!(n>=1&&n<=8))return;
 const at=n===1?Number(prompt('Position along the edge (0.1–0.9)',.5)):0;if(n===1&&!(at>=.1&&at<=.9))return;
 apply3(MeshTools.loopCut(ed.data,ed.ids,Math.floor(n),at),'Tap a side edge (not a diagonal) of a quad surface.')};
$('#ebevel').onclick=()=>ed&&(r=>apply3(r&&{mesh:r,ids:[]},'Choose Edge mode and tap a sharp outer edge.'))(ed.kind==='edge'&&SolidTools.bevelEdge(ed.data,ed.ids,.15,6));
document.querySelectorAll('[data-bool]').forEach(b=>b.onclick=()=>{
 const o=others();if(!sel||o.length!==1||[sel,o[0]].some(m=>m.userData.cam||m.userData.light))return alert('Mark exactly one mesh, then select the other mesh.');
 if(ed)stopEdit();scene.updateMatrixWorld(true);
 const data=m=>m.userData.mesh||MeshTools.weld(m.geometry.attributes.position.array,m.geometry.index&&m.geometry.index.array);
 const d=data(o[0]),v=[],p=new THREE.Vector3();
 for(let i=0;i<d.v.length;i+=3)v.push(...sel.worldToLocal(p.fromArray(d.v,i).applyMatrix4(o[0].matrixWorld)).toArray());
 const r=SolidTools.boolean(data(sel),{v,f:d.f},b.dataset.bool);if(!r)return alert('Boolean failed: empty result or mesh too dense.');
 remember();sel.userData.mesh=r;sel.geometry.dispose();sel.geometry=build(r);sel.material.side=THREE.DoubleSide;outline.setFromObject(sel);save()});
$('#simplify').onclick=()=>ed&&apply3(MeshTools.simplify(ed.data),'This mesh cannot be simplified further.');
$('#fill').onclick=()=>ed&&apply3(MeshTools.fill(ed.data),'No holes found.');
$('#flip').onclick=()=>ed&&apply3(MeshTools.flip(ed.data),'Cannot flip.');
$('#flatten').onclick=()=>faceOp(MeshTools.flatten);
addEventListener('keydown',e=>{
 if(/INPUT|TEXTAREA/.test(e.target.tagName)||$('#panel').open)return;
 const k=e.key.toLowerCase(),id=(e.ctrlKey||e.metaKey)?{z:e.shiftKey?'#redo':'#undo',y:'#redo'}[k]:{tab:'#edit',e:'#extrude',i:'#inset',f:'#focus',x:ed?'#delface':'#del'}[k];
 if(id&&(ed||!['#extrude','#inset'].includes(id))){e.preventDefault();$(id).click()}});
$('#chamfer').onclick=()=>ed&&(r=>apply3(r&&{mesh:r,ids:[]},'Choose Edge mode and tap a sharp outer edge.'))(ed.kind==='edge'&&SolidTools.bevelEdge(ed.data,ed.ids,.15,1));
$('#remesh').onclick=()=>{if(!ed)return;const n=Number(prompt('Detail (4–40, higher keeps more)',12));if(!(n>=4&&n<=40))return;apply3(MeshTools.remesh(ed.data,n),'This mesh cannot be remeshed.')};
$('#xfbx').onclick=()=>exportMesh('fbx',SolidTools.toFBX);
$('#mirror').onclick=()=>ed&&apply3(MeshTools.mirror(ed.data,0),'Mesh is too dense to mirror.');
$('#smooth').onclick=()=>ed&&apply3(MeshTools.smooth(ed.data),'Cannot smooth.');
$('#clean').onclick=()=>ed&&apply3(MeshTools.clean(ed.data),'Cannot clean.');
function worldList(){
 scene.updateMatrixWorld(true);
 const list=items.filter(m=>!m.userData.cam&&!m.userData.light).map(m=>{
  const g=m.geometry,d=m.userData.mesh||MeshTools.weld(g.attributes.position.array,g.index&&g.index.array),v=[],p=new THREE.Vector3();
  for(let i=0;i<d.v.length;i+=3)v.push(...p.fromArray(d.v,i).applyMatrix4(m.matrixWorld).toArray());
  return{name:nm(m),color:m.material.color,mesh:{v,f:d.f}}});
 return list}
function saveFile(data,name){
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([data]));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),10000)}
function exportMesh(ext,write){
 const list=worldList();
 if(!list.length)return alert('No mesh to export.');
 saveFile(write(list),'scene.'+ext)}
$('#sym').onclick=e=>{sym=!sym;e.currentTarget.classList.toggle('on',sym)};
$('#xglb').onclick=()=>{
 if(!THREE.GLTFExporter)return alert('GLB support did not load. Go online and reload.');
 const list=worldList();if(!list.length)return alert('No mesh to export.');
 const group=new THREE.Group();list.forEach(o=>{const m=new THREE.Mesh(build(o.mesh),new THREE.MeshStandardMaterial({color:o.color}));m.name=o.name;group.add(m)});
 new THREE.GLTFExporter().parse(group,out=>saveFile(out,'scene.glb'),{binary:true})};
function addMeshes(list){
 if(!list.length||list.some(o=>!o.mesh||!o.mesh.f.length)||list.reduce((s,o)=>s+o.mesh.f.length/3,0)>20000)return alert('This file has no usable mesh or is too large.');
 remember();list.forEach(o=>select(make({t:'box',n:++count,label:o.name.slice(0,40),mesh:o.mesh,c:'#b0b7c3',p:[0,0,0],r:[0,0,0],s:[1,1,1]})));save()}
$('#imodel').onclick=()=>$('#modelfile').click();
$('#modelfile').onchange=async e=>{const file=e.target.files[0];e.target.value='';if(!file)return;
 if(file.size>1e7)return alert('File is too large.');
 const buf=await file.arrayBuffer(),bad=()=>alert('Could not read this file.');
 if(/\.stl$/i.test(file.name))return addMeshes([{name:file.name,mesh:MeshTools.fromSTL(buf)}]);
 const collect=root=>{const list=[];root.updateMatrixWorld(true);
  root.traverse(m=>{if(!m.isMesh)return;const q=m.geometry.clone().applyMatrix4(m.matrixWorld),p=q.attributes.position,pos=[];
   for(let i=0;i<p.count;i++)pos.push(p.getX(i),p.getY(i),p.getZ(i));
   list.push({name:m.name||file.name,mesh:MeshTools.weld(pos,q.index&&q.index.array)})});
  addMeshes(list)};
 try{
  if(/\.fbx$/i.test(file.name)){if(!THREE.FBXLoader)return alert('FBX support did not load. Go online and reload.');return collect(new THREE.FBXLoader().parse(buf,''))}
  if(!THREE.GLTFLoader)return alert('GLB support did not load. Go online and reload.');
  new THREE.GLTFLoader().parse(buf,'',g=>collect(g.scene),bad)}catch(_){bad()}};
$('#xobj').onclick=()=>exportMesh('obj',MeshTools.toOBJ);
$('#xstl').onclick=()=>exportMesh('stl',MeshTools.toSTL);
$('#iobj').onclick=()=>$('#objfile').click();
$('#objfile').onchange=async e=>{const file=e.target.files[0];e.target.value='';if(!file)return;
 const mesh=file.size<5e6&&MeshTools.fromOBJ(await file.text());if(!mesh)return alert('This OBJ file is invalid or too large.');
 remember();select(make({t:'box',n:++count,label:file.name.slice(0,40),mesh,c:'#b0b7c3',p:[0,0,0],r:[0,0,0],s:[1,1,1]}));save()};

/* ---- keyframes ---- */
const CURVES=['smooth','linear','in','out','step'];
const bez=(b,x)=>{let lo=0,hi=1,t=x;const f=(a,c,s)=>3*a*(1-s)*(1-s)*s+3*c*(1-s)*s*s+s**3;
 for(let i=0;i<30;i++){t=(lo+hi)/2;if(f(b[0],b[2],t)<x)lo=t;else hi=t}return f(b[1],b[3],t)};
const curve=(e,x,b)=>e==='bezier'&&b?bez(b,x):e==='linear'?x:e==='in'?x*x:e==='out'?1-(1-x)*(1-x):e==='step'?0:x*x*(3-2*x);
const tk=()=>Math.round(T*fps)/fps;
function sample(k,t){
 if(t<=k[0].t)return[k[0],k[0],0];
 for(let i=1;i<k.length;i++)if(t<=k[i].t){const a=k[i-1],b=k[i];return[a,b,curve(a.e,(t-a.t)/((b.t-a.t)||1),a.bz)]}
 const l=k[k.length-1];return[l,l,0]}
const mix=(a,b,f)=>a.map((v,i)=>v+(b[i]-v)*f);
const cb=new THREE.Color();
function apply(){
 items.forEach(m=>{const k=m.userData.keys;if(!k.length)return;const[a,b,f]=sample(k,T);
  m.position.fromArray(mix(a.p,b.p,f));const r=mix(a.r,b.r,f);m.rotation.set(r[0],r[1],r[2]);
  m.scale.fromArray(mix(a.s,b.s,f));m.material.color.set(a.c).lerp(cb.set(b.c),f);
  const sc=(n,d)=>{const x=a[n]===undefined?d:a[n],y=b[n]===undefined?d:b[n];return x+(y-x)*f};
  if(a.o!==undefined||b.o!==undefined){m.material.opacity=sc('o',1);m.material.transparent=m.material.opacity<1}
  if(a.ro!==undefined||b.ro!==undefined)m.material.roughness=sc('ro',.55);
  if(m.userData.light&&(a.w!==undefined||b.w!==undefined))m.userData.power=m.userData.light.intensity=sc('w',1)});
 if(camFollow&&camKeys.length){const[a,b,f]=sample(camKeys,T);target.fromArray(mix(a.g,b.g,f));[theta,phi,dist]=mix([a.a,a.b,a.d],[b.a,b.b,b.d],f);cam()}
 if(sel)outline.setFromObject(sel)}
function setKey(k,v){const t=tk(),i=k.findIndex(x=>Math.abs(x.t-t)<.5/fps);v.t=t;if(i>=0)k[i]=v;else{k.push(v);k.sort((a,b)=>a.t-b.t)}}
function delKey(k){const i=k.findIndex(x=>Math.abs(x.t-T)<.5/fps);if(i>=0){k.splice(i,1);return true}return false}
function touched(){if(sel&&auto&&sel.userData.keys.length)setKey(sel.userData.keys,pose(sel));save();drawTrack()}

const AX={x:0,y:1,z:2};
function withMotion(fn){
 const saved=items.filter(m=>m.userData.proc).map(m=>{const s=[m,m.position.clone(),m.rotation.clone(),m.scale.clone()],q=m.userData.proc,i=AX[q.axis];
  if(q.type==='osc')m.position.setComponent(i,m.position.getComponent(i)+q.amp*Math.sin(2*Math.PI*q.freq*T));
  if(q.type==='spin')m.rotation[q.axis]+=2*Math.PI*q.freq*T;
  if(q.type==='pulse')m.scale.multiplyScalar(1+q.amp*Math.sin(2*Math.PI*q.freq*T));return s});
 const simSaved=items.filter(m=>m.userData.sim).map(m=>[m,m.position.clone(),m.rotation.clone(),m.scale.clone()]);
 if(window.Sim&&typeof Sim.update==='function')Sim.update(T,items,scene,fps);
 try{fn()}finally{simSaved.forEach(([m,p,r,s])=>{m.position.copy(p);m.rotation.copy(r);m.scale.copy(s)});saved.forEach(([m,p,r,s])=>{m.position.copy(p);m.rotation.copy(r);m.scale.copy(s)})}}
$('#motion').onclick=()=>{if(!sel)return;
 const v=prompt('Motion: type,axis,amount,speed\nTypes: osc (sway), spin (turn), pulse (grow/shrink)\nExample: osc,y,0.5,1\nType "off" to remove',sel.userData.proc?[sel.userData.proc.type,sel.userData.proc.axis,sel.userData.proc.amp,sel.userData.proc.freq].join():'osc,y,0.5,1');
 if(v===null)return;remember();
 if(v.trim()==='off'){sel.userData.proc=undefined;save();return}
 const[type,axis,amp,freq]=v.split(',').map(x=>x.trim()),a=Number(amp),f=Number(freq);
 if(!['osc','spin','pulse'].includes(type)||!(axis in AX)||!Number.isFinite(a)||!Number.isFinite(f)||Math.abs(a)>20||Math.abs(f)>20){history.pop();return alert('Use: type,axis,amount,speed — for example osc,y,0.5,1')}
 sel.userData.proc={type,axis,amp:a,freq:f};save()};
$('#opacity').onclick=()=>{if(!sel)return;const v=Number(prompt('Opacity (0–1)',sel.material.opacity));if(!(v>=0&&v<=1))return;
 remember();sel.material.opacity=v;sel.material.transparent=v<1;touched()};
$('#rough').onclick=()=>{if(!sel)return;const v=Number(prompt('Roughness (0–1)',sel.material.roughness));if(!(v>=0&&v<=1))return;
 remember();sel.material.roughness=v;touched()};
$('#custom').onclick=()=>{
 const k=(sel&&sel.userData.keys.find(x=>Math.abs(x.t-T)<.5/fps))||camKeys.find(x=>Math.abs(x.t-T)<.5/fps);
 if(!k)return alert('Move the timeline to a keyframe first.');
 const b=(prompt('Custom curve: x1,y1,x2,y2 (x values 0–1)\nExample: 0.4,0,0.2,1',(k.bz||[.4,0,.2,1]).join())||'').split(',').map(Number);
 if(b.length!==4||b.some(x=>!Number.isFinite(x))||b[0]<0||b[0]>1||b[2]<0||b[2]>1||b.some(x=>Math.abs(x)>3))return;
 remember();k.e='bezier';k.bz=b;save();$('#curve').textContent='Curve: custom'};

/* ---- dope sheet & graph editor ---- */
const dope=$('#dope'),graph=$('#graph');
function drawDope(){
 if(dope.hidden)return;dope.textContent='';
 const row=(label,keys,cls,onSel)=>{const r=document.createElement('div');r.className='drow';
  const b=document.createElement('button');b.textContent=label;b.onclick=onSel;r.appendChild(b);
  const t=document.createElement('div');t.className='dtrack';
  keys.forEach(k=>{const d=document.createElement('i');d.style.left=(k.t/dur*100)+'%';d.className=cls;d.onpointerdown=e=>{e.preventDefault();d.setPointerCapture(e.pointerId);const tr=t.getBoundingClientRect();let nt=k.t,moved=false;
   d.onpointermove=ev=>{nt=Math.max(0,Math.min(dur,Math.round((ev.clientX-tr.left)/tr.width*dur*fps)/fps));if(nt!==k.t)moved=true;d.style.left=(nt/dur*100)+'%'};
   d.onpointerup=()=>{d.onpointermove=d.onpointerup=null;
    if(!moved){setPlay(false);onSel();seek(k.t);return}
    remember();for(let i=keys.length-1;i>=0;i--)if(keys[i]!==k&&Math.abs(keys[i].t-nt)<.5/fps)keys.splice(i,1);
    k.t=nt;keys.sort((p,q)=>p.t-q.t);apply();save();drawTrack()}};t.appendChild(d)});
  r.appendChild(t);dope.appendChild(r)};
 row('Camera',camKeys,'c',()=>{});
 items.forEach(m=>row(nm(m),m.userData.keys,m===sel?'s':'',()=>select(m)))}
function drawGraph(){
 if(graph.hidden)return;
 const c=graph.getContext('2d'),w=graph.width=graph.clientWidth*2,h=graph.height=graph.clientHeight*2;c.clearRect(0,0,w,h);
 if(!sel||!sel.userData.keys.length){c.fillStyle='#8a93a3';c.font='24px sans-serif';c.fillText('Select an object with keyframes',20,50);return}
 const k=sel.userData.keys,N=120,F=['p','r','s'][gch],ch=[0,1,2].map(j=>Array.from({length:N+1},(_,i)=>{const[a,b,f]=sample(k,dur*i/N);return a[F][j]+(b[F][j]-a[F][j])*f}));
 const all=ch.flat(),lo=Math.min(...all),hi=Math.max(...all),span=(hi-lo)||1,y=v=>h-12-(v-lo)/span*(h-24);
 ['#ff6b6b','#6bdc8b','#5aa9ff'].forEach((col,j)=>{c.strokeStyle=col;c.lineWidth=3;c.beginPath();ch[j].forEach((v,i)=>i?c.lineTo(i/N*w,y(v)):c.moveTo(0,y(v)));c.stroke()});
 c.fillStyle='#ffa53d';k.forEach(q=>{c.beginPath();c.arc(q.t/dur*w,h/2,7,0,7);c.fill()});
 c.strokeStyle='#fff';c.lineWidth=2;c.beginPath();c.moveTo(T/dur*w,0);c.lineTo(T/dur*w,h);c.stroke()}
$('#opendope').onclick=e=>{dope.hidden=!dope.hidden;e.currentTarget.classList.toggle('on',!dope.hidden);drawDope()};
$('#opengraph').onclick=e=>{graph.hidden=!graph.hidden;e.currentTarget.classList.toggle('on',!graph.hidden);drawGraph()};
graph.addEventListener('pointerdown',e=>{const r=graph.getBoundingClientRect();setPlay(false);seek(Math.round((e.clientX-r.left)/r.width*dur*fps)/fps)});

$('#speed').onchange=e=>{speed=Number(e.target.value)||1};
$('#reverse').onclick=e=>{dir=-dir;e.currentTarget.classList.toggle('on',dir<0)};
$('#pingpong').onclick=e=>{pingpong=!pingpong;e.currentTarget.classList.toggle('on',pingpong)};

/* ---- key copy, paste, move ---- */
const keyAt=k=>k.find(x=>Math.abs(x.t-T)<.5/fps);
const keyList=()=>sel?sel.userData.keys:camKeys;
$('#kcopy').onclick=()=>{const k=keyAt(keyList());if(!k)return alert('Move the timeline to a keyframe first.');clip=JSON.parse(JSON.stringify(k));$('#kpaste').disabled=false};
$('#kpaste').onclick=()=>{if(!clip)return;const list=keyList();if(!!sel!==!clip.p)return alert(sel?'Camera keys can only be pasted on the camera.':'Object keys need an object selected.');
 remember();const k=JSON.parse(JSON.stringify(clip));setKey(list,k);apply();save();drawTrack()};
$('#kmove').onclick=()=>{const list=keyList(),k=keyAt(list);if(!k)return alert('Move the timeline to a keyframe first.');
 const t=Number(prompt('Move this key to time (seconds)',k.t));if(!(t>=0&&t<=dur))return;
 remember();const at=Math.round(t*fps)/fps;
 for(let i=list.length-1;i>=0;i--)if(list[i]!==k&&Math.abs(list[i].t-at)<.5/fps)list.splice(i,1);
 k.t=at;list.sort((a,b)=>a.t-b.t);T=at;apply();save();drawTrack();moveHead()};
$('#kshift').onclick=()=>{const list=keyList();if(!list.length)return;
 const d=Number(prompt('Shift all keys of this track by (seconds, can be negative)',0));if(!Number.isFinite(d)||!d)return;
 if(list.some(k=>k.t+d<0||k.t+d>dur))return alert('Some keys would move outside the animation length.');
 remember();list.forEach(k=>k.t=Math.round((k.t+d)*fps)/fps);apply();save();drawTrack()};
$('#kvalue').onclick=()=>{const k=sel&&keyAt(sel.userData.keys);if(!k)return alert('Select an object and move the timeline to its keyframe.');
 const f=['p','r','s'][gch],deg=gch===1,cur=k[f].map(x=>+(deg?x*180/Math.PI:x).toFixed(3)).join();
 const v=(prompt((['Position','Rotation (degrees)','Scale'][gch])+' x,y,z',cur)||'').split(',').map(Number);
 if(v.length!==3||v.some(x=>!Number.isFinite(x)||Math.abs(x)>1e4))return;
 remember();k[f]=v.map(x=>deg?x*Math.PI/180:x);apply();save();drawTrack()};
$('#gch').onclick=e=>{gch=(gch+1)%3;e.currentTarget.textContent='Graph: '+['position','rotation','scale'][gch];drawGraph()};

/* ---- scene sequencer ---- */
let seqOn=false,onEnd=null;
async function runSequence(){
 if(seqOn){seqOn=false;if(onEnd)onEnd();setPlay(false);return}
 seqOn=true;$('#seq').textContent='Stop scenes';
 const n=await Foundation.sceneCount(),keep=loop;loop=false;
 try{for(let i=0;i<n&&seqOn;i++){await Foundation.openScene(i);T=rs;await new Promise(r=>{onEnd=r;setPlay(true)});onEnd=null}}
 finally{loop=keep;seqOn=false;onEnd=null;$('#seq').textContent='Play all scenes'}}
$('#seq').onclick=()=>runSequence().catch(e=>alert(e.message));

/* ---- timeline UI ---- */
const track=$('#track'),head=$('#head');
function drawTrack(){
 drawDope();drawGraph();
 track.querySelectorAll('.k').forEach(e=>e.remove());
 const add=(t,c)=>{const d=document.createElement('div');d.className='k'+c;d.style.left=(t/dur*100)+'%';track.appendChild(d)};
 if(sel)sel.userData.keys.forEach(k=>add(k.t,''));camKeys.forEach(k=>add(k.t,' c'));moveHead()}
function moveHead(){
 drawGraph();head.style.left=(T/dur*100)+'%';$('#time').textContent=T.toFixed(2)+' s · frame '+Math.round(T*fps)+' / '+Math.round(dur*fps);
 const r=$('#range');r.style.left=(rs/dur*100)+'%';r.style.width=((re-rs)/dur*100)+'%'}
function seek(t){T=Math.max(0,Math.min(dur,t));apply();moveHead();refresh()}
let scrub=false;
const tPos=e=>{const r=track.getBoundingClientRect();return Math.round((e.clientX-r.left)/r.width*dur*fps)/fps};
track.addEventListener('pointerdown',e=>{scrub=true;setPlay(false);try{track.setPointerCapture(e.pointerId)}catch(_){}seek(tPos(e))});
track.addEventListener('pointermove',e=>{if(scrub)seek(tPos(e))});
track.addEventListener('pointerup',()=>scrub=false);track.addEventListener('pointercancel',()=>scrub=false);
function setPlay(p){
 if(p&&(T>=re&&dir>0||T<=rs&&dir<0||T<rs||T>re))T=dir<0?re:rs;playing=p;$('#play').textContent=p?'⏸ Pause':'▶ Play';
 if(!p){T=tk();apply();moveHead();refresh()}}
$('#play').onclick=()=>setPlay(!playing);
$('#key').onclick=()=>{if(!sel)return;remember();setKey(sel.userData.keys,pose(sel));save();drawTrack()};
$('#unkey').onclick=()=>{if(!sel)return;remember();if(delKey(sel.userData.keys)){save();drawTrack()}};
$('#ckey').onclick=()=>{remember();setKey(camKeys,camPose());save();drawTrack()};
$('#cunkey').onclick=()=>{remember();if(delKey(camKeys)){save();drawTrack()}};
$('#fps').onchange=e=>{remember();fps=+e.target.value;T=tk();apply();moveHead();save()};
const setRange=()=>{const a=Number($('#rs').value),b=Number($('#re').value);
 if(a>=0&&b<=dur&&b-a>=.1){remember();rs=a;re=b;moveHead();save()}$('#rs').value=rs;$('#re').value=re};
$('#rs').onchange=$('#re').onchange=setRange;
$('#curve').onclick=()=>{
 const k=(sel&&sel.userData.keys.find(x=>Math.abs(x.t-T)<.5/fps))||camKeys.find(x=>Math.abs(x.t-T)<.5/fps);
 if(!k)return alert('Move the timeline to a keyframe first.');
 remember();k.e=CURVES[(CURVES.indexOf(k.e==='bezier'?'smooth':k.e||'smooth')+1)%CURVES.length];delete k.bz;save();$('#curve').textContent='Curve: '+k.e};
const tog=(id,fn)=>$(id).onclick=e=>e.currentTarget.classList.toggle('on',fn());
tog('#camfollow',()=>camFollow=!camFollow);tog('#auto',()=>auto=!auto);tog('#loop',()=>loop=!loop);
$('#dur').onchange=e=>{const v=Math.round(+e.target.value);if(v>=1&&v<=120){remember();dur=v;save()}re=Math.min(re,dur);rs=Math.min(rs,re);e.target.value=dur;$('#rs').value=rs;$('#re').value=re;seek(Math.min(T,dur));drawTrack()};

/* ---- object editing ---- */
const toUI=v=>mode==='rotation'?v*180/Math.PI:v,fromUI=v=>mode==='rotation'?v*Math.PI/180:v;
const STEP={position:.25,rotation:15,scale:.1},inputs={};
['x','y','z'].forEach(a=>{
 const row=document.createElement('div');row.className='axis';
 row.innerHTML=`<b style="color:var(--${a})">${a.toUpperCase()}</b><button aria-label="${a} decrease">−</button><input type="number" step="any" inputmode="decimal" aria-label="${a} value"><button aria-label="${a} increase">+</button>`;
 const[minus,plus]=row.querySelectorAll('button'),inp=row.querySelector('input');inputs[a]={inp,minus,plus};
 const set=v=>{if(!sel||!isFinite(v))return;remember();if(mode==='scale')v=Math.max(.05,v);sel[mode][a]=fromUI(v);touched();refresh()};
 minus.onclick=()=>sel&&set(toUI(sel[mode][a])-STEP[mode]);
 plus.onclick=()=>sel&&set(toUI(sel[mode][a])+STEP[mode]);
 inp.onchange=()=>{set(parseFloat(inp.value));refresh()};
 $('#axes').appendChild(row)});
function refresh(){
 for(const a in inputs){const r=inputs[a];r.inp.value=sel?+toUI(sel[mode][a]).toFixed(2):'';r.inp.disabled=r.minus.disabled=r.plus.disabled=!sel}
 ['#color','#dup','#del','#key','#unkey','#ren','#par','#unpar'].forEach(s=>$(s).disabled=!sel);
 if(sel){$('#color').value='#'+sel.material.color.getHexString();outline.setFromObject(sel)}
 outline.visible=!!sel;
 if(gizmo){if(sel)gizmo.attach(sel);else gizmo.detach()}
 info.innerHTML=sel?`Selected: <b>${nm(sel).replace(/[&<>]/g,c=>'&#'+c.charCodeAt(0)+';')}</b> · Keyframes: ${sel.userData.keys.length}`:'Tap an object to select it. Pick a time, pose it, then press ◆ Keyframe.'}
function select(m){if(ed&&ed.m!==m)stopEdit();sel=m;refresh();drawTrack();outliner()}
function outliner(){const o=$('#outliner');o.textContent='';items.forEach(m=>{const b=document.createElement('button');b.textContent='· '.repeat(depth(m))+nm(m)+(marks.has(m.userData.id)?' ✓':'');b.className=m===sel?'on':'';b.onclick=()=>select(m);o.appendChild(b)})}
document.querySelectorAll('[data-toggle]').forEach(b=>b.onclick=()=>{const e=$('#'+b.dataset.toggle);e.hidden=!e.hidden;b.classList.toggle('on',!e.hidden)});
const COLORS=['#ffa53d','#5aa9ff','#7bd66f','#ff6b6b','#c79bff','#f2d95c'];
for(const t in TYPES){
 const b=document.createElement('button');b.textContent='+ '+TYPES[t][0];
 b.onclick=()=>{remember();count++;const sh=(items.length%5)*.6;
  select(make({t,n:count,c:LIGHTS.includes(t)?'#ffffff':t==='plane'?'#6b7280':COLORS[count%COLORS.length],p:[target.x+sh,TYPES[t][2],target.z+sh+(t==='camera'?5:0)],r:[0,0,0],s:[1,1,1]}));save()};
 $('#adds').appendChild(b)}
document.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>{mode=b.dataset.mode;document.querySelectorAll('[data-mode]').forEach(x=>x.classList.toggle('on',x===b));refresh();tools()});
let picking=false;
$('#color').oninput=e=>{if(!sel)return;if(!picking){remember();picking=true}sel.material.color.set(e.target.value)};
$('#color').onchange=()=>{picking=false;touched()};
$('#dup').onclick=()=>{if(!sel)return;remember();const d=data(sel);d.n=++count;delete d.id;d.label='';d.p[0]+=1.2;d.k=d.k.map(k=>Object.assign({},k,{p:[k.p[0]+1.2,k.p[1],k.p[2]]}));const c=make(d);link(c);select(c);save()};
$('#del').onclick=()=>{if(!sel)return;const kids=items.filter(m=>m.userData.pid===sel.userData.id);if(locked(kids))return;remember();kids.forEach(m=>{scene.attach(m);m.userData.pid=null});sel.parent.remove(sel);sel.geometry.dispose();sel.material.dispose();items.splice(items.indexOf(sel),1);select(null);save()};
function step(from,to){const s=from.pop();if(s){to.push(snap());load(s);apply();save()}$('#undo').disabled=!history.length;$('#redo').disabled=!future.length}
$('#undo').onclick=()=>step(history,future);$('#redo').onclick=()=>step(future,history);
$('#clear').onclick=()=>{if(!confirm('Remove all objects and keyframes from this scene?'))return;remember();load(JSON.stringify({count:0,dur,camKeys:[],sel:-1,list:[]}));seek(0);save()};

$('#ren').onclick=()=>{if(!sel)return;const n=prompt('Object name',nm(sel));if(!n||!n.trim())return;remember();sel.userData.label=n.trim().slice(0,40);select(sel);save()};
$('#par').onclick=()=>{if(!sel||locked([sel]))return;const l=items.filter(m=>!under(m,sel));if(!l.length)return alert('No other object can be the parent.');
 const p=l[Number(prompt('Parent number:\n'+l.map((m,i)=>(i+1)+'. '+nm(m)).join('\n')))-1];if(!p)return;remember();p.attach(sel);sel.userData.pid=p.userData.id;select(sel);save()};
$('#unpar').onclick=()=>{if(!sel||!sel.userData.pid||locked([sel]))return;remember();scene.attach(sel);sel.userData.pid=null;select(sel);save()};

$('#power').onclick=()=>{if(!sel||!sel.userData.light)return alert('Select a light first.');
 const v=Number(prompt('Light power (0–10)',sel.userData.power));if(!(v>=0&&v<=10))return;remember();sel.userData.power=sel.userData.light.intensity=v;save()};
function look(m){
 if(viewCam){viewCam.parent.material.visible=true}
 viewCam=m?m.userData.cam:null;if(m)m.material.visible=false;
 $('#look').classList.toggle('on',!!m);$('#look').textContent=m?'Exit camera':'Look through'}
$('#look').onclick=()=>{if(viewCam)return look(null);if(!sel||!sel.userData.cam)return alert('Select a camera first.');look(sel)};

const others=()=>items.filter(m=>{if(m===sel||!marks.has(m.userData.id))return false;
 for(let a=byId(m.userData.pid),i=0;a&&i<items.length;a=byId(a.userData.pid),i++)if(a===sel||marks.has(a.userData.id))return false;return true});
function shift(m,d){m.position.copy(m.parent.worldToLocal(m.getWorldPosition(new THREE.Vector3()).add(d)))}
function keyed(m){if(auto&&m.userData.keys.length)setKey(m.userData.keys,pose(m))}
$('#mark').onclick=()=>{if(!sel)return alert('Select an object first.');const id=sel.userData.id;if(!marks.delete(id))marks.add(id);outliner()};
$('#align').onclick=()=>{if(!sel||!others().length)return alert('Mark other objects, then select the target object.');
 const a=(prompt('Align on which axis? x, y or z','x')||'').trim().toLowerCase();if(!['x','y','z'].includes(a))return;
 remember();const to=sel.getWorldPosition(new THREE.Vector3())[a];
 others().forEach(m=>{const d=new THREE.Vector3();d[a]=to-m.getWorldPosition(new THREE.Vector3())[a];shift(m,d);keyed(m)});save();drawTrack()};
$('#reset').onclick=()=>{if(!sel)return;remember();
 if(mode==='position')sel.position.set(0,TYPES[sel.userData.t][2],0);else if(mode==='rotation')sel.rotation.set(0,0,0);else sel.scale.set(1,1,1);
 touched();refresh()};

/* ---- camera ---- */
function home(){target.set(0,.5,0);theta=.7;phi=1.05;dist=9;cam()}
function cam(){camera.position.set(target.x+dist*Math.sin(phi)*Math.sin(theta),target.y+dist*Math.cos(phi),target.z+dist*Math.sin(phi)*Math.cos(theta));camera.lookAt(target);
 if(camera===ortho){const h=dist*Math.tan(25*Math.PI/180),w=h*(exportAspect||view.clientWidth/view.clientHeight||1);ortho.left=-w;ortho.right=w;ortho.top=h;ortho.bottom=-h;ortho.updateProjectionMatrix()}}
const VIEWS={front:[0,Math.PI/2],side:[Math.PI/2,Math.PI/2],top:[0,.001]};
document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>{[theta,phi]=VIEWS[b.dataset.view];cam()});
$('#proj').onclick=e=>{camera=camera===persp?ortho:persp;e.currentTarget.textContent=camera===persp?'Perspective':'Orthographic';cam();tools()};
$('#focus').onclick=()=>{if(!sel)return;const box=new THREE.Box3().setFromObject(sel);box.getCenter(target);dist=Math.min(60,Math.max(2,box.getSize(new THREE.Vector3()).length()*2));cam()};
$('#home').onclick=home;
const el=renderer.domElement,ray=new THREE.Raycaster(),pts=new Map();
let drag=null,moved=0,pinch=null;
if(THREE.TransformControls){
 gizmo=new THREE.TransformControls(camera,el);gizmo.setSize(1.2);gizmo.setSpace('world');scene.add(gizmo);
 gizmo.addEventListener('dragging-changed',e=>{
  if(e.value){setPlay(false);remember();start={p:sel.position.clone(),q:sel.quaternion.clone(),s:sel.scale.clone()};prev=sel.getWorldPosition(new THREE.Vector3())}else{start=null;if(mode==='position')others().forEach(keyed);touched();refresh()}});
 gizmo.addEventListener('objectChange',()=>{
  if(!sel)return;
  if(mode==='scale')['x','y','z'].forEach(a=>sel.scale[a]=Math.max(.05,sel.scale[a]));
  if(start&&mode==='position'){const now=sel.getWorldPosition(new THREE.Vector3()),d=now.clone().sub(prev);others().forEach(m=>shift(m,d));prev=now}
  if(start&&pivot!=='Object'&&sel.parent===scene){const P=new THREE.Vector3().fromArray(pivot==='Custom'?pp:[0,0,0]);
   if(mode==='rotation')sel.position.copy(start.p).sub(P).applyQuaternion(sel.quaternion.clone().multiply(start.q.clone().invert())).add(P);
   if(mode==='scale')sel.position.copy(start.p).sub(P).multiply(sel.scale.clone().divide(start.s)).add(P)}
  outline.setFromObject(sel)})}
const GM={position:'translate',rotation:'rotate',scale:'scale'};
function tools(){
 $('#lock').textContent='Axis: '+lock;$('#pivot').textContent='Pivot: '+pivot;$('#snap').classList.toggle('on',snapOn);
 if(!gizmo)return;gizmo.camera=camera;gizmo.setMode(GM[mode]);
 ['X','Y','Z'].forEach(a=>gizmo['show'+a]=lock==='All'||lock===a);
 gizmo.setTranslationSnap(snapOn?.25:null);gizmo.setRotationSnap(snapOn?Math.PI/12:null);gizmo.setScaleSnap(snapOn?.1:null)}
const next=(l,v)=>l[(l.indexOf(v)+1)%l.length];
$('#lock').onclick=()=>{lock=next(['All','X','Y','Z'],lock);tools()};
$('#snap').onclick=()=>{snapOn=!snapOn;tools()};
$('#pivot').onclick=()=>{pivot=next(['Object','World','Custom'],pivot);
 if(pivot==='Custom'){const v=(prompt('Pivot point x,y,z',pp.join(','))||'').split(',').map(Number);if(v.length===3&&v.every(Number.isFinite))pp=v}tools()};
tools();
const setRay=e=>{const r=el.getBoundingClientRect();ray.setFromCamera({x:(e.clientX-r.left)/r.width*2-1,y:-(e.clientY-r.top)/r.height*2+1},camera)};
const hit=e=>{setRay(e);const h=ray.intersectObjects(items)[0];return h?h.object:null};
const two=()=>{const[a,b]=[...pts.values()];return{d:Math.hypot(a.x-b.x,a.y-b.y),x:(a.x+b.x)/2,y:(a.y+b.y)/2}};
el.addEventListener('pointerdown',e=>{
 if(viewCam||gizmo&&gizmo.dragging)return;
 try{el.setPointerCapture(e.pointerId)}catch(_){}
 pts.set(e.pointerId,{x:e.clientX,y:e.clientY});
 if(pts.size===1){moved=0;const o=hit(e);drag={obj:!!o&&o===sel&&lock==='All'&&!ed,stroke:!!ed&&o===ed.m&&BR.includes(ed.kind),saved:false};
  if(drag.obj){const wp=sel.getWorldPosition(new THREE.Vector3());drag.plane=new THREE.Plane(new THREE.Vector3(0,1,0),-wp.y);const p=ray.ray.intersectPlane(drag.plane,new THREE.Vector3());drag.off=p?wp.sub(p):null}}
 else{drag=null;moved=99;pinch=two()}});
el.addEventListener('pointermove',e=>{
 const prev=pts.get(e.pointerId);if(!prev)return;
 const dx=e.clientX-prev.x,dy=e.clientY-prev.y;pts.set(e.pointerId,{x:e.clientX,y:e.clientY});
 if(pts.size>=2){const n=two();
  if(pinch&&n.d>0){dist=Math.min(60,Math.max(2,dist*pinch.d/n.d));const k=dist*.0016;
   const right=new THREE.Vector3().setFromMatrixColumn(camera.matrix,0),up=new THREE.Vector3().setFromMatrixColumn(camera.matrix,1);
   target.addScaledVector(right,-(n.x-pinch.x)*k).addScaledVector(up,(n.y-pinch.y)*k);cam()}
  pinch=n;return}
 if(!drag)return;moved+=Math.abs(dx)+Math.abs(dy);if(moved<6)return;
 if(drag.stroke&&ed){dab(e);return}
 if(drag.obj){
  if(!drag.saved){remember();drag.saved=true}
  if(mode==='position'){setRay(e);const p=ray.ray.intersectPlane(drag.plane,new THREE.Vector3());
   if(p&&drag.off){const v=p.add(drag.off);v.x=Math.max(-50,Math.min(50,v.x));v.z=Math.max(-50,Math.min(50,v.z));if(snapOn){v.x=Math.round(v.x*4)/4;v.z=Math.round(v.z*4)/4}sel.position.copy(sel.parent.worldToLocal(v))}}
  else if(mode==='rotation'){sel.rotation.y+=dx*.012;sel.rotation.x+=dy*.012}
  else sel.scale.multiplyScalar(Math.max(.5,1-dy*.008));
  refresh()}
 else{theta-=dx*.008;phi=Math.min(3,Math.max(.12,phi-dy*.008));cam()}});
function end(e){
 if(!pts.has(e.pointerId))return;
 if(e.type==='pointerup'&&pts.size===1&&drag&&moved<6){if(ed)pickPart(e);else select(hit(e))}
 if(drag&&drag.saved)touched();
 pts.delete(e.pointerId);drag=null;pinch=null}
el.addEventListener('pointerup',end);el.addEventListener('pointercancel',end);
el.addEventListener('wheel',e=>{e.preventDefault();dist=Math.min(60,Math.max(2,dist*(e.deltaY>0?1.1:.9)));cam()},{passive:false});

/* ---- start ---- */
function renderView(cam){if(window.Look)Look.render(cam);else renderer.render(scene,cam)}
function size(){if(exporting)return;const w=view.clientWidth,h=view.clientHeight;if(!w||!h)return;renderer.setSize(w,h);if(window.Look)Look.resize();persp.aspect=w/h;persp.updateProjectionMatrix();cam()}
new ResizeObserver(size).observe(view);
home();size();$('#undo').disabled=true;$('#dur').value=dur;
count=2;make({t:'box',n:1,c:'#5aa9ff',p:[-1.2,.5,0],r:[0,.4,0],s:[1,1,1]});select(make({t:'sphere',n:2,c:'#ffa53d',p:[1,.6,.5],r:[0,0,0],s:[1,1,1]}));
apply();drawTrack();
const hemiV=new THREE.Vector3();
window.StudioCore={scene,renderer,get camera(){return camera},items:()=>items,make:d=>make(d),select:m=>select(m),outliner:()=>outliner(),sel:()=>sel,remove:m=>{if(!m)return;if(ed&&ed.m===m)stopEdit();m.parent&&m.parent.remove(m);m.geometry&&m.geometry.dispose();m.material&&m.material.dispose();marks.delete(m.userData.id);const i=items.indexOf(m);if(i>=0)items.splice(i,1);if(sel===m)select(items[0]||null);else outliner()},remember:()=>remember(),save:()=>save()};
const PRIM=['box','sphere','cylinder','cone','torus','plane','point','sun','camera'];
const byLabel=()=>{const o={};items.forEach(m=>{let n=m.userData.label||TYPES[m.userData.t][0]+' '+m.userData.n;if(o[n])n+='#'+m.userData.n;o[n]=m});return o};
let savedExport=null;
window.StudioAPI={
 objs(){const o={};Object.entries(byLabel()).slice(0,600).forEach(([n,m])=>o[n]={p:m.position.toArray(),r:[m.rotation.x,m.rotation.y,m.rotation.z],s:m.scale.toArray(),c:'#'+m.material.color.getHexString(),o:m.material.opacity});return o},
 cameraState:()=>({theta,phi,dist,target:target.toArray()}),
 apply(ch){const l=byLabel();Object.entries(ch).forEach(([n,c])=>{const m=l[n];if(!m)return;m.position.fromArray(c.p);m.rotation.set(c.r[0],c.r[1],c.r[2]);m.scale.set(Math.max(.001,c.s[0]),Math.max(.001,c.s[1]),Math.max(.001,c.s[2]));m.material.color.set(c.c);
  if(c.o!==undefined&&!m.userData.light&&!m.userData.cam){m.material.opacity=c.o;m.material.transparent=c.o<1}});outlineRefresh()},
 create(type,name,script){if(!PRIM.includes(type)||items.length>=700||byLabel()[name])return;
  const m=make({t:type,n:++count,label:name,script:!!script||undefined,c:LIGHTS.includes(type)?'#ffffff':'#8ab4ff',p:[0,0,0],r:[0,0,0],s:[1,1,1]});if(!sel)select(m);outliner()},
 mesh(name,d,script){const m=byLabel()[name];
  if(m&&m.userData.mesh){m.userData.mesh={v:d.v,f:d.f};m.geometry.dispose();m.geometry=build(m.userData.mesh);return}
  if(items.length<700){make({t:'box',n:++count,label:name,script:!!script||undefined,mesh:{v:d.v,f:d.f},c:'#9fb3d6',p:[0,0,0],r:[0,0,0],s:[1,1,1]});outliner()}},
 setCamera(c){if(Array.isArray(c.target)&&c.target.length===3&&c.target.every(Number.isFinite))target.fromArray(c.target);
  if(Number.isFinite(c.theta))theta=c.theta;if(Number.isFinite(c.phi))phi=Math.max(.05,Math.min(3.09,c.phi));if(Number.isFinite(c.dist))dist=Math.max(1,Math.min(80,c.dist));cam()},
 keyFrame(names,t){const l=byLabel(),old=T;T=t;names.forEach(n=>{if(l[n])setKey(l[n].userData.keys,pose(l[n]))});T=old;drawTrack()},
 keyPose(name,t,p){const m=typeof name==='string'?(byLabel()[name]||byId(name)):name;if(!m)return;const old=T;T=t;setKey(m.userData.keys,Object.assign(pose(m),p||{}));T=old;drawTrack()},
 summary(){const l=byLabel();return{fps,range:[rs,re],dur,camera:{theta,phi,dist,target:target.toArray()},objects:Object.entries(l).slice(0,300).map(([name,m])=>({name,type:m.userData.light?TYPES[m.userData.t][0].toLowerCase():m.userData.cam?'camera':(m.userData.mesh?'mesh':TYPES[m.userData.t][0]),position:m.position.toArray(),rotation:[m.rotation.x,m.rotation.y,m.rotation.z],scale:m.scale.toArray(),color:'#'+m.material.color.getHexString(),opacity:m.material.opacity,keys:m.userData.keys.length,script:!!m.userData.script}))}},
 addGenerated(parts,gid,spec,label,at){remember();const made=[];
  parts.forEach(pt=>made.push(make({t:'box',n:++count,label:label+' · '+pt.name,mesh:{v:pt.v,f:pt.f,s:pt.s},c:pt.color,o:pt.opacity,mat:{emis:pt.emis,emisI:pt.emisI},gen:{gid,spec},p:(at||[target.x,0,target.z]).slice(),r:[0,0,0],s:[1,1,1]})));
  if(made[0])select(made[0]);outliner();save();return made.length},
 replaceGenerated(gid,parts,spec,label){const old=items.filter(m=>m.userData.gen&&m.userData.gen.gid===gid),at=old[0]?old[0].position.toArray():null,rot=old[0]?[old[0].rotation.x,old[0].rotation.y,old[0].rotation.z]:null,scl=old[0]?old[0].scale.toArray():null;
  remember();old.forEach(m=>{if(ed&&ed.m===m)stopEdit();m.parent&&m.parent.remove(m);m.geometry.dispose();marks.delete(m.userData.id);items.splice(items.indexOf(m),1)});
  const made=[];parts.forEach(pt=>made.push(make({t:'box',n:++count,label:label+' · '+pt.name,mesh:{v:pt.v,f:pt.f,s:pt.s},c:pt.color,o:pt.opacity,mat:{emis:pt.emis,emisI:pt.emisI},gen:{gid,spec},p:at||[target.x,0,target.z],r:rot||[0,0,0],s:scl||[1,1,1]})));
  select(made[0]||null);outliner();save();return made.length},
 clearKeys(n){const m=byLabel()[n];if(m)m.userData.keys.length=0},
 clearScript(){const gone=items.filter(m=>m.userData.script);if(!gone.length)return;
  gone.forEach(m=>{if(ed&&ed.m===m)stopEdit();m.parent&&m.parent.remove(m);m.geometry.dispose();marks.delete(m.userData.id);items.splice(items.indexOf(m),1)});
  if(sel&&gone.includes(sel))select(items[0]||null);else outliner()},
 release(names){const l=byLabel();names.forEach(n=>{if(l[n])l[n].userData.script=undefined});outliner()},
 setTime(t){T=t;apply();moveHead()},
 beginExport(w,h,f){setPlay(false);if(ed)stopEdit();
  savedExport={pr:renderer.getPixelRatio(),fps,vis:[gridH.visible,axesH.visible,outline.visible,gizmo?gizmo.visible:false],T,marks:items.filter(m=>m.userData.cam||m.userData.light).map(m=>[m,m.material.visible])};
  exporting=true;exportAspect=w/h;fps=f;gridH.visible=axesH.visible=outline.visible=false;if(gizmo)gizmo.visible=gizmo.enabled=false;
  savedExport.marks.forEach(([m])=>m.material.visible=false);
  renderer.setPixelRatio(1);renderer.setSize(w,h,false);if(window.Look)Look.resize();persp.aspect=w/h;persp.updateProjectionMatrix();cam()},
 renderFrame(){scene.updateMatrixWorld(true);withMotion(()=>renderView(viewCam||camera));return renderer.domElement},
 endExport(){if(!savedExport)return;const s=savedExport;savedExport=null;exporting=false;exportAspect=0;fps=s.fps;
  [gridH.visible,axesH.visible,outline.visible]=s.vis;if(gizmo)gizmo.enabled=true;s.marks.forEach(([m,v])=>m.material.visible=v);
  renderer.setPixelRatio(s.pr);T=s.T;size();apply();moveHead();refresh()},
 remember:()=>remember(),commit:()=>{refresh();save()},playing:()=>playing,time:()=>T,fps:()=>fps,range:()=>[rs,re],seek:t=>{seek(t)}};
function outlineRefresh(){if(sel)outline.setFromObject(sel)}
Foundation.init({snap,types:Object.keys(TYPES),
 selected:()=>sel&&JSON.parse(JSON.stringify(data(sel))),
 add:o=>{if(!TYPES[o.t])return;remember();const d=JSON.parse(JSON.stringify(o));d.n=++count;d.k=[];delete d.id;delete d.pid;select(make(d));save()},
 quality:q=>{renderer.setPixelRatio(Math.min(devicePixelRatio,q));size()},
 load:d=>{setPlay(false);T=0;load(d);apply();drawTrack()},
 clearHistory:()=>{history=[];future=[];$('#undo').disabled=$('#redo').disabled=true}});
let last=performance.now();
(function frame(now){requestAnimationFrame(frame);
 if(playing){T+=(now-last)/1000*speed*dir;
  if(T>=re||T<=rs){const end=T>=re,span=(re-rs)||1;
   if(pingpong){T=end?re:rs;dir=-dir}
   else if(loop)T=end?rs+(T-rs)%span:re-(rs-T)%span;
   else{T=end?re:rs;setPlay(false);if(onEnd)onEnd()}}
  apply();moveHead()}
 last=now;
 if(viewCam&&!items.includes(viewCam.parent))look(null);
 items.forEach(m=>{const l=m.userData.light;if(!l)return;l.color.copy(m.material.color);if(m.userData.t==='hemi'){m.updateWorldMatrix(true,false);l.position.copy(m.worldToLocal(hemiV.set(0,1,0)))}});
 if(viewCam){viewCam.aspect=view.clientWidth/view.clientHeight||1;viewCam.updateProjectionMatrix()}
 outline.visible=!!sel&&!viewCam;if(gizmo){gizmo.visible=gizmo.enabled=!!sel&&!viewCam&&!ed}
 if(!exporting)withMotion(()=>renderView(viewCam||camera))})(last);
})();
