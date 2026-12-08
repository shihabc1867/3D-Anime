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
scene.add(new THREE.GridHelper(20,20,0x5a6478,0x333a46));scene.add(new THREE.AxesHelper(3));
const outline=new THREE.BoxHelper(new THREE.Object3D(),0xffa53d);outline.visible=false;scene.add(outline);
const TYPES={
 box:['Cube',()=>new THREE.BoxGeometry(1,1,1),.5],
 sphere:['Sphere',()=>new THREE.SphereGeometry(.6,32,20),.6],
 cylinder:['Cylinder',()=>new THREE.CylinderGeometry(.5,.5,1.2,32),.6],
 cone:['Cone',()=>new THREE.ConeGeometry(.6,1.2,32),.6],
 torus:['Torus',()=>new THREE.TorusGeometry(.6,.2,16,48),.8],
 plane:['Floor',()=>new THREE.BoxGeometry(4,.05,4),.025]
};
const KEY='studio-scene-v2';
let items=[],sel=null,mode='position',history=[],future=[],count=0;
let T=0,dur=5,playing=false,camKeys=[],camFollow=true,auto=true,loop=true;
const target=new THREE.Vector3();let theta,phi,dist;

/* ---- scene data ---- */
function make(d){
 const m=new THREE.Mesh(TYPES[d.t][1](),new THREE.MeshStandardMaterial({color:d.c,roughness:.55}));
 m.position.fromArray(d.p);m.rotation.set(d.r[0],d.r[1],d.r[2]);m.scale.fromArray(d.s);
 m.userData={t:d.t,n:d.n,keys:d.k||[]};scene.add(m);items.push(m);return m}
const pose=m=>({p:m.position.toArray(),r:[m.rotation.x,m.rotation.y,m.rotation.z],s:m.scale.toArray(),c:'#'+m.material.color.getHexString()});
const data=m=>Object.assign({t:m.userData.t,n:m.userData.n,k:m.userData.keys},pose(m));
const camPose=()=>({g:target.toArray(),a:theta,b:phi,d:dist});
const snap=()=>JSON.stringify({count,dur,camKeys,sel:items.indexOf(sel),list:items.map(data)});
function save(){Foundation.changed()}
function remember(){const s=snap();future=[];$('#redo').disabled=true;if(history[history.length-1]!==s){history.push(s);if(history.length>50)history.shift()}$('#undo').disabled=false}
function load(s){
 items.forEach(m=>{scene.remove(m);m.geometry.dispose();m.material.dispose()});items=[];
 const o=JSON.parse(s);count=o.count||0;dur=o.dur||5;camKeys=o.camKeys||[];
 o.list.forEach(make);$('#dur').value=dur;T=Math.min(T,dur);select(items[o.sel]||null)}

/* ---- keyframes ---- */
const ease=x=>x*x*(3-2*x);
const tk=()=>Math.round(T*10)/10;
function sample(k,t){
 if(t<=k[0].t)return[k[0],k[0],0];
 for(let i=1;i<k.length;i++)if(t<=k[i].t){const a=k[i-1],b=k[i];return[a,b,ease((t-a.t)/((b.t-a.t)||1))]}
 const l=k[k.length-1];return[l,l,0]}
const mix=(a,b,f)=>a.map((v,i)=>v+(b[i]-v)*f);
const cb=new THREE.Color();
function apply(){
 items.forEach(m=>{const k=m.userData.keys;if(!k.length)return;const[a,b,f]=sample(k,T);
  m.position.fromArray(mix(a.p,b.p,f));const r=mix(a.r,b.r,f);m.rotation.set(r[0],r[1],r[2]);
  m.scale.fromArray(mix(a.s,b.s,f));m.material.color.set(a.c).lerp(cb.set(b.c),f)});
 if(camFollow&&camKeys.length){const[a,b,f]=sample(camKeys,T);target.fromArray(mix(a.g,b.g,f));[theta,phi,dist]=mix([a.a,a.b,a.d],[b.a,b.b,b.d],f);cam()}
 if(sel)outline.setFromObject(sel)}
function setKey(k,v){const t=tk(),i=k.findIndex(x=>Math.abs(x.t-t)<.05);v.t=t;if(i>=0)k[i]=v;else{k.push(v);k.sort((a,b)=>a.t-b.t)}}
function delKey(k){const i=k.findIndex(x=>Math.abs(x.t-T)<.05);if(i>=0){k.splice(i,1);return true}return false}
function touched(){if(sel&&auto&&sel.userData.keys.length)setKey(sel.userData.keys,pose(sel));save();drawTrack()}

/* ---- timeline UI ---- */
const track=$('#track'),head=$('#head');
function drawTrack(){
 track.querySelectorAll('.k').forEach(e=>e.remove());
 const add=(t,c)=>{const d=document.createElement('div');d.className='k'+c;d.style.left=(t/dur*100)+'%';track.appendChild(d)};
 if(sel)sel.userData.keys.forEach(k=>add(k.t,''));camKeys.forEach(k=>add(k.t,' c'));moveHead()}
function moveHead(){head.style.left=(T/dur*100)+'%';$('#time').textContent=T.toFixed(1)+' / '+dur+' s'}
function seek(t){T=Math.max(0,Math.min(dur,t));apply();moveHead();refresh()}
let scrub=false;
const tPos=e=>{const r=track.getBoundingClientRect();return Math.round((e.clientX-r.left)/r.width*dur*10)/10};
track.addEventListener('pointerdown',e=>{scrub=true;setPlay(false);try{track.setPointerCapture(e.pointerId)}catch(_){}seek(tPos(e))});
track.addEventListener('pointermove',e=>{if(scrub)seek(tPos(e))});
track.addEventListener('pointerup',()=>scrub=false);track.addEventListener('pointercancel',()=>scrub=false);
function setPlay(p){
 if(p&&T>=dur)T=0;playing=p;$('#play').textContent=p?'⏸ Pause':'▶ Play';
 if(!p){T=tk();apply();moveHead();refresh()}}
$('#play').onclick=()=>setPlay(!playing);
$('#key').onclick=()=>{if(!sel)return;remember();setKey(sel.userData.keys,pose(sel));save();drawTrack()};
$('#unkey').onclick=()=>{if(!sel)return;remember();if(delKey(sel.userData.keys)){save();drawTrack()}};
$('#ckey').onclick=()=>{remember();setKey(camKeys,camPose());save();drawTrack()};
$('#cunkey').onclick=()=>{remember();if(delKey(camKeys)){save();drawTrack()}};
const tog=(id,fn)=>$(id).onclick=e=>e.currentTarget.classList.toggle('on',fn());
tog('#camfollow',()=>camFollow=!camFollow);tog('#auto',()=>auto=!auto);tog('#loop',()=>loop=!loop);
$('#dur').onchange=e=>{const v=Math.round(+e.target.value);if(v>=1&&v<=120){remember();dur=v;save()}e.target.value=dur;seek(Math.min(T,dur));drawTrack()};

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
 ['#color','#dup','#del','#key','#unkey'].forEach(s=>$(s).disabled=!sel);
 if(sel){$('#color').value='#'+sel.material.color.getHexString();outline.setFromObject(sel)}
 outline.visible=!!sel;
 info.innerHTML=sel?`Selected: <b>${TYPES[sel.userData.t][0]} ${sel.userData.n}</b> · Keyframes: ${sel.userData.keys.length}`:'Tap an object to select it. Pick a time, pose it, then press ◆ Keyframe.'}
function select(m){sel=m;refresh();drawTrack();outliner()}
function outliner(){const o=$('#outliner');o.textContent='';items.forEach(m=>{const b=document.createElement('button');b.textContent=TYPES[m.userData.t][0]+' '+m.userData.n;b.className=m===sel?'on':'';b.onclick=()=>select(m);o.appendChild(b)})}
document.querySelectorAll('[data-toggle]').forEach(b=>b.onclick=()=>{const e=$('#'+b.dataset.toggle);e.hidden=!e.hidden;b.classList.toggle('on',!e.hidden)});
const COLORS=['#ffa53d','#5aa9ff','#7bd66f','#ff6b6b','#c79bff','#f2d95c'];
for(const t in TYPES){
 const b=document.createElement('button');b.textContent='+ '+TYPES[t][0];
 b.onclick=()=>{remember();count++;const sh=(items.length%5)*.6;
  select(make({t,n:count,c:t==='plane'?'#6b7280':COLORS[count%COLORS.length],p:[target.x+sh,TYPES[t][2],target.z+sh],r:[0,0,0],s:[1,1,1]}));save()};
 $('#adds').appendChild(b)}
document.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>{mode=b.dataset.mode;document.querySelectorAll('[data-mode]').forEach(x=>x.classList.toggle('on',x===b));refresh()});
let picking=false;
$('#color').oninput=e=>{if(!sel)return;if(!picking){remember();picking=true}sel.material.color.set(e.target.value)};
$('#color').onchange=()=>{picking=false;touched()};
$('#dup').onclick=()=>{if(!sel)return;remember();const d=data(sel);d.n=++count;d.p[0]+=1.2;d.k=d.k.map(k=>Object.assign({},k,{p:[k.p[0]+1.2,k.p[1],k.p[2]]}));select(make(d));save()};
$('#del').onclick=()=>{if(!sel)return;remember();scene.remove(sel);sel.geometry.dispose();sel.material.dispose();items.splice(items.indexOf(sel),1);select(null);save()};
function step(from,to){const s=from.pop();if(s){to.push(snap());load(s);apply();save()}$('#undo').disabled=!history.length;$('#redo').disabled=!future.length}
$('#undo').onclick=()=>step(history,future);$('#redo').onclick=()=>step(future,history);
$('#clear').onclick=()=>{if(!confirm('Remove all objects and keyframes from this scene?'))return;remember();load(JSON.stringify({count:0,dur,camKeys:[],sel:-1,list:[]}));seek(0);save()};

/* ---- camera ---- */
function home(){target.set(0,.5,0);theta=.7;phi=1.05;dist=9;cam()}
function cam(){camera.position.set(target.x+dist*Math.sin(phi)*Math.sin(theta),target.y+dist*Math.cos(phi),target.z+dist*Math.sin(phi)*Math.cos(theta));camera.lookAt(target);
 if(camera===ortho){const h=dist*Math.tan(25*Math.PI/180),w=h*(view.clientWidth/view.clientHeight||1);ortho.left=-w;ortho.right=w;ortho.top=h;ortho.bottom=-h;ortho.updateProjectionMatrix()}}
const VIEWS={front:[0,Math.PI/2],side:[Math.PI/2,Math.PI/2],top:[0,.001]};
document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>{[theta,phi]=VIEWS[b.dataset.view];cam()});
$('#proj').onclick=e=>{camera=camera===persp?ortho:persp;e.currentTarget.textContent=camera===persp?'Perspective':'Orthographic';cam()};
$('#focus').onclick=()=>{if(!sel)return;const box=new THREE.Box3().setFromObject(sel);box.getCenter(target);dist=Math.min(60,Math.max(2,box.getSize(new THREE.Vector3()).length()*2));cam()};
$('#home').onclick=home;
const el=renderer.domElement,ray=new THREE.Raycaster(),pts=new Map();
let drag=null,moved=0,pinch=null;
const setRay=e=>{const r=el.getBoundingClientRect();ray.setFromCamera({x:(e.clientX-r.left)/r.width*2-1,y:-(e.clientY-r.top)/r.height*2+1},camera)};
const hit=e=>{setRay(e);const h=ray.intersectObjects(items)[0];return h?h.object:null};
const two=()=>{const[a,b]=[...pts.values()];return{d:Math.hypot(a.x-b.x,a.y-b.y),x:(a.x+b.x)/2,y:(a.y+b.y)/2}};
el.addEventListener('pointerdown',e=>{
 try{el.setPointerCapture(e.pointerId)}catch(_){}
 pts.set(e.pointerId,{x:e.clientX,y:e.clientY});
 if(pts.size===1){moved=0;const o=hit(e);drag={obj:!!o&&o===sel,saved:false};
  if(drag.obj){drag.plane=new THREE.Plane(new THREE.Vector3(0,1,0),-sel.position.y);const p=ray.ray.intersectPlane(drag.plane,new THREE.Vector3());drag.off=p?sel.position.clone().sub(p):null}}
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
 if(drag.obj){
  if(!drag.saved){remember();drag.saved=true}
  if(mode==='position'){setRay(e);const p=ray.ray.intersectPlane(drag.plane,new THREE.Vector3());
   if(p&&drag.off){const v=p.add(drag.off);sel.position.x=Math.max(-50,Math.min(50,v.x));sel.position.z=Math.max(-50,Math.min(50,v.z))}}
  else if(mode==='rotation'){sel.rotation.y+=dx*.012;sel.rotation.x+=dy*.012}
  else sel.scale.multiplyScalar(Math.max(.5,1-dy*.008));
  refresh()}
 else{theta-=dx*.008;phi=Math.min(3,Math.max(.12,phi-dy*.008));cam()}});
function end(e){
 if(!pts.has(e.pointerId))return;
 if(e.type==='pointerup'&&pts.size===1&&drag&&moved<6)select(hit(e));
 if(drag&&drag.saved)touched();
 pts.delete(e.pointerId);drag=null;pinch=null}
el.addEventListener('pointerup',end);el.addEventListener('pointercancel',end);
el.addEventListener('wheel',e=>{e.preventDefault();dist=Math.min(60,Math.max(2,dist*(e.deltaY>0?1.1:.9)));cam()},{passive:false});

/* ---- start ---- */
function size(){const w=view.clientWidth,h=view.clientHeight;if(!w||!h)return;renderer.setSize(w,h);persp.aspect=w/h;persp.updateProjectionMatrix();cam()}
new ResizeObserver(size).observe(view);
home();size();$('#undo').disabled=true;$('#dur').value=dur;
count=2;make({t:'box',n:1,c:'#5aa9ff',p:[-1.2,.5,0],r:[0,.4,0],s:[1,1,1]});select(make({t:'sphere',n:2,c:'#ffa53d',p:[1,.6,.5],r:[0,0,0],s:[1,1,1]}));
apply();drawTrack();
Foundation.init({snap,types:Object.keys(TYPES),
 selected:()=>sel&&JSON.parse(JSON.stringify(data(sel))),
 add:o=>{if(!TYPES[o.t])return;remember();const d=JSON.parse(JSON.stringify(o));d.n=++count;d.k=[];select(make(d));save()},
 quality:q=>{renderer.setPixelRatio(Math.min(devicePixelRatio,q));size()},
 load:d=>{setPlay(false);T=0;load(d);apply();drawTrack()},
 clearHistory:()=>{history=[];future=[];$('#undo').disabled=$('#redo').disabled=true}});
let last=performance.now();
(function frame(now){requestAnimationFrame(frame);
 if(playing){T+=(now-last)/1000;if(T>=dur){if(loop)T%=dur;else{T=dur;setPlay(false)}}apply();moveHead()}
 last=now;renderer.render(scene,camera)})(last);
})();
