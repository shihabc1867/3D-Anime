(function(){
'use strict';
const $=s=>document.querySelector(s);
const KW=['const','let','var','function','return','if','else','for','while','break','continue','new','true','false','null','undefined','of','in','typeof','class','throw','try','catch'];
const API=[...new Set([...ApiManifest.completions(),'Math'])];
const EXAMPLES={
 'Orbit':'const ball=add("sphere",{name:"Orbiter",color:"#ffa53d"});\nonFrame((t)=>{\n  const r=param("radius",3,1,6),w=param("speed",1,0,4);\n  ball.position.set(r*Math.cos(w*t),1,r*Math.sin(w*t));\n});\n',
 'Wave surface':'onFrame((t)=>{\n  mesh("Wave",M.geometry.surface((u,v)=>[(u-.5)*6,Math.sin(u*10+t*2)*0.3*Math.cos(v*8),(v-.5)*6],30,30));\n});\n',
 'Pendulum':'const bob=add("sphere",{name:"Bob",color:"#5aa9ff"});\nonFrame((t)=>{\n  const L=param("length",2,0.5,4),a=M.physics.pendulum(param("angle",1.0,0.1,2.5),L,t);\n  bob.position.set(L*Math.sin(a),L+1-L*Math.cos(a),0);\n});\n',
 'Spring':'const box=add("box",{name:"Weight",color:"#6bdc8b"});\nonFrame((t)=>{\n  box.position.set(0,2+M.physics.spring(1.5,param("stiffness",20,2,60),1,param("damping",0.4,0,3),t),0);\n});\n',
 'Projectile':'const shot=add("sphere",{name:"Shot",color:"#ff6b6b"});\nonFrame((t)=>{\n  const p=M.physics.projectile(param("speed",12,4,20),param("angle",50,10,80),t%3);\n  shot.position.set(p[0]-6,Math.max(0.2,p[1]),0);\n});\n',
 'Lissajous':'const dot=add("sphere",{name:"Dot",color:"#c678dd"});\nonFrame((t)=>{\n  const a=param("a",3,1,6),b=param("b",2,1,6);\n  dot.position.set(3*Math.sin(a*t),2+2*Math.sin(b*t+1),0);\n});\n',
 'Particle fountain':'seed(7);\nparticles(120,{origin:[0,0,0],speed:4,life:2.2,gravity:-7,size:0.1,color:"#5aa9ff"});\n',
 'Camera orbit':'add("box",{name:"Centre",color:"#ffa53d"});\nonFrame((t)=>{\n  camera.set({theta:t*0.5,phi:1.0,dist:param("distance",9,4,20),target:[0,0.5,0]});\n});\n',
 'Parametric curve + surface':'const pts=[];\nfor(let i=0;i<=300;i++){const u=i/300*Math.PI*8;pts.push([2*Math.cos(u),u/6,2*Math.sin(u)]);}\ncurve("Helix",pts,{radius:0.06});\nmesh("Saddle",M.geometry.surface((u,v)=>[(u-.5)*4+6,((u-.5)**2-(v-.5)**2)*3,(v-.5)*4],24,24));\n',
 'Simple ODE':'// dx/dt = y, dy/dt = -x - 0.1*y, solved with RK4\nconst path=M.calculus.ode((t,s)=>[s[1],-s[0]-0.1*s[1]],[2,0],0,20,400).map(s=>[s[0],1+s[1],0]);\ncurve("Damped oscillation",path,{radius:0.05});\nconst b=add("sphere",{name:"Tracer",color:"#ffa53d"});\nonFrame((t,dt,f)=>{const p=path[Math.min(path.length-1,f%path.length)];b.position.set(p[0],p[1],p[2]);});\n'};
const EXPLAIN=[
 [/is not defined/,'A name is used that does not exist. Check the spelling, or create it first with let/const. Helpers: M, param, add, onFrame, scene, mesh, curve, particles, camera, random, log, watch.'],
 [/Cannot read properties of (undefined|null)/,'You used a value that does not exist yet. Check the object name (scene.names()) and that arrays have the index you use.'],
 [/is not a function/,'You called something that is not a function. Check the name and the dots, for example M.vec.add(a,b).'],
 [/Unexpected token|Unexpected end|missing \)|Invalid or unexpected|Unexpected identifier/,'The code has a typing mistake such as a missing bracket, quote or comma. Look at the marked line.'],
 [/Maximum call stack/,'A function keeps calling itself without stopping. Add a condition that ends the recursion.'],
 [/No object named/,'The script asked for an object that is not in the scene. Names are shown in the Outliner.'],
 [/Unknown shape/,'add() only accepts: box, sphere, cylinder, cone, torus, plane, point, sun, camera.'],
 [/took too long/,'The script ran for too long (maybe an endless loop) and was stopped. Make sure every loop ends.']];
const explain=m=>(EXPLAIN.find(([r])=>r.test(m))||[0,'Read the message above; it says what went wrong and where.'])[1];
const MAX_FRAMES=36000;
let data=null,cur='main.js',worker=null,running=false,paused=false,busy=false,callId=0,pending=new Map(),t0=0,frameNo=0,lastPlayed=-1,baking=false,params={},defsKey='',timer=null,checkTimer=null,errLines={},ustack=[],uidx=0,font=13;
const key=()=>'code:'+Foundation.projectId();
const html=s=>s.replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]));
const clone=x=>JSON.parse(JSON.stringify(x));
async function loadData(){
 const d=await Foundation.metaGet(key());
 if(d&&Array.isArray(d.files)){data=d;if(!data.hist)data.hist={};if(!data.runs)data.runs=[];data.v=2}
 else data={v:2,files:[{name:'main.js',code:EXAMPLES['Orbit']}],hist:{},runs:[]};
 if(!data.files.some(f=>f.name===cur))cur=data.files[0].name}
const persist=()=>Foundation.metaPut(key(),data).catch(e=>status('Could not save code: '+e.message,true));
const file=()=>data.files.find(f=>f.name===cur);
function snapshot(f){const h=data.hist[f.name]=data.hist[f.name]||[];if(!h.length||h[h.length-1].code!==f.code){h.push({at:Date.now(),code:f.code});if(h.length>30)h.shift()}}
function status(m,bad){const s=$('#cstatus');s.textContent=m;s.className=bad?'bad':''}
function askText(label,value){return new Promise(res=>{
 const d=$('#askDlg');$('#asklabel').textContent=label;const i=$('#askinput');i.value=value||'';
 const done=v=>{d.close();$('#askok').onclick=$('#askno').onclick=null;res(v)};
 $('#askok').onclick=()=>done(i.value.trim());$('#askno').onclick=()=>done(null);i.onkeydown=e=>{if(e.key==='Enter')done(i.value.trim())};d.showModal();i.focus()})}
/* ---------- editor ---------- */
function highlight(code){
 const re=/(\/\/.*|\/\*[\s\S]*?\*\/)|("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`)|\b(\d+\.?\d*)\b|\b([A-Za-z_]\w*)\b/g;
 let out='',last=0,m;
 while((m=re.exec(code))){out+=html(code.slice(last,m.index));last=re.lastIndex;const t=html(m[0]);
  out+=m[1]?'<i class="c">'+t+'</i>':m[2]?'<i class="s">'+t+'</i>':m[3]?'<i class="n">'+t+'</i>':KW.includes(m[4])?'<i class="k">'+t+'</i>':API.includes(m[4])?'<i class="a">'+t+'</i>':t}
 return out+html(code.slice(last))+'\n'}
function paint(){
 const v=$('#ctext').value;$('#chl').innerHTML=highlight(v);
 $('#cgut').innerHTML=v.split('\n').map((_,i)=>errLines[i+1]?'<b class="err" title="'+html(errLines[i+1])+'">'+(i+1)+'</b>':(i+1)).join('\n')}
const syncScroll=()=>{const t=$('#ctext');$('#chl').style.transform=$('#cgut').style.transform='translate(0,'+(-t.scrollTop)+'px)';$('#chl').scrollLeft=t.scrollLeft};
function setFont(d){font=Math.max(10,Math.min(26,font+d));$('#codeDlg').style.setProperty('--cf',font+'px');syncScroll()}
function tabs(){
 const c=$('#ctabs');c.textContent='';
 data.files.forEach(f=>{const b=document.createElement('button');b.textContent=f.name;b.className=f.name===cur?'on':'';b.onclick=()=>{store();cur=f.name;show()};c.appendChild(b)})}
function show(){tabs();errLines={};$('#ctext').value=file().code;ustack=[file().code];uidx=0;paint();complete();queueCheck()}
function store(){const f=file();if(f&&f.code!==$('#ctext').value){f.code=$('#ctext').value;return persist()}return Promise.resolve()}
function pushUndo(){const v=$('#ctext').value;if(v!==ustack[uidx]){ustack=ustack.slice(0,uidx+1);ustack.push(v);if(ustack.length>200)ustack.shift();uidx=ustack.length-1}}
function undoRedo(d){pushUndo();const i=uidx+d;if(i<0||i>=ustack.length)return;uidx=i;$('#ctext').value=ustack[i];onEdit(true)}
function words(){const w=new Set([...KW,...API]);data.files.forEach(f=>(f.code.match(/[A-Za-z_]\w{2,}/g)||[]).forEach(x=>w.add(x)));return[...w]}
function complete(){
 const t=$('#ctext'),before=t.value.slice(0,t.selectionStart),m=/[A-Za-z_][\w.]*$/.exec(before),box=$('#cac');box.textContent='';
 if(!m||m[0].length<2)return;
 const p=m[0].toLowerCase();
 words().filter(w=>w.toLowerCase().startsWith(p)&&w!==m[0]).sort().slice(0,8).forEach(w=>{
  const b=document.createElement('button');b.textContent=w;b.onmousedown=e=>e.preventDefault();
  b.onclick=()=>{t.setRangeText(w,t.selectionStart-m[0].length,t.selectionStart,'end');t.focus();onEdit()};box.appendChild(b)})}
let undoT=null;
function onEdit(skip){file().code=$('#ctext').value;paint();complete();clearTimeout(timer);timer=setTimeout(store,800);
 if(!skip){clearTimeout(undoT);undoT=setTimeout(pushUndo,350)}queueCheck()}
function insertText(s){const t=$('#ctext');pushUndo();t.setRangeText(s,t.selectionStart,t.selectionEnd,'end');onEdit();pushUndo()}
/* find / replace */
function findNext(){
 const t=$('#ctext'),q=$('#cfind').value;if(!q)return;
 let i=t.value.indexOf(q,t.selectionEnd);if(i<0)i=t.value.indexOf(q);
 if(i<0)return status('Not found: '+q,true);
 t.focus();t.setSelectionRange(i,i+q.length);status('Found "'+q+'" ('+(t.value.split(q).length-1)+' matches)')}
function replaceOne(){const t=$('#ctext'),q=$('#cfind').value;if(!q)return;
 if(t.value.slice(t.selectionStart,t.selectionEnd)===q){pushUndo();t.setRangeText($('#crepl').value,t.selectionStart,t.selectionEnd,'end');onEdit();pushUndo()}findNext()}
function replaceAll(){const t=$('#ctext'),q=$('#cfind').value;if(!q)return;const n=t.value.split(q).length-1;if(!n)return status('Not found: '+q,true);
 if(!confirm('Replace '+n+' matches?'))return;pushUndo();t.value=t.value.split(q).join($('#crepl').value);onEdit();pushUndo();status('Replaced '+n)}
/* ---------- sandbox plumbing ---------- */
function spawn(){
 if(worker)return;
 const url=URL.createObjectURL(new Blob([window.SandboxSource],{type:'text/javascript'}));
 worker=new Worker(url);URL.revokeObjectURL(url);
 worker.onmessage=e=>{const p=pending.get(e.data.id);if(p){pending.delete(e.data.id);clearTimeout(p.t);p.res(e.data)}};
 worker.onerror=e=>{e.preventDefault();kill('The script engine stopped: '+(e.message||'unknown error'))}}
function kill(reason){
 if(worker){worker.terminate();worker=null}
 pending.forEach(p=>{clearTimeout(p.t);p.rej(new Error(reason||'Stopped'))});pending.clear()}
function call(msg,limit){
 spawn();
 return new Promise((res,rej)=>{const id=++callId;
  const t=setTimeout(()=>{pending.delete(id);kill('Script took too long (over '+limit+' ms) and was stopped.');rej(new Error('Script took too long (over '+limit+' ms) and was stopped.'))},limit);
  pending.set(id,{res,rej,t});worker.postMessage({id,...msg})})}
function queueCheck(){
 clearTimeout(checkTimer);checkTimer=setTimeout(async()=>{
  if(running||baking)return;
  try{const r=await call({type:'check',files:data.files},1500);errLines={};
   r.errors.filter(e=>e.file===cur&&e.line).forEach(e=>errLines[e.line]=e.message);paint();
   status(r.errors.length?r.errors.map(e=>e.file+(e.line?' near line '+e.line:'')+': '+e.message).join('  |  '):'No errors found',!!r.errors.length)}catch(e){}},700)}
/* ---------- running ---------- */
const scene0=()=>({objs:StudioAPI.objs(),cam:StudioAPI.cameraState(),params,fps:StudioAPI.fps()});
function validate(r){
 const num=a=>Array.isArray(a)&&a.length===3&&a.every(x=>Number.isFinite(x)&&Math.abs(x)<1e4);
 const clean={};
 Object.entries(r.changes||{}).slice(0,600).forEach(([n,c])=>{if(num(c.p)&&num(c.r)&&num(c.s)&&/^#[0-9a-f]{6}$/i.test(c.c)&&Number.isFinite(c.o)&&c.o>=0&&c.o<=1)clean[n]=c});
 return{changes:clean,creates:(r.creates||[]).slice(0,600),meshes:(r.meshes||[]).filter(m=>Array.isArray(m.v)&&Array.isArray(m.f)&&m.v.length%3===0&&m.v.length<=90000&&m.f.length<=60000&&m.v.every(Number.isFinite)&&m.f.every(i=>Number.isInteger(i)&&i>=0&&i<m.v.length/3)),camera:r.camera}}
function apply(r){
 const v=validate(r);
 v.creates.forEach(c=>StudioAPI.create(c.type,c.name,true));
 v.meshes.forEach(m=>StudioAPI.mesh(m.name,{v:m.v,f:m.f},true));
 StudioAPI.apply(v.changes);if(v.camera)StudioAPI.setCamera(v.camera);
 const log=$('#clog');if(r.logs&&r.logs.length){log.textContent=(log.textContent+r.logs.join('\n')+'\n').split('\n').slice(-300).join('\n');log.scrollTop=1e9}
 $('#cwatch').textContent=Object.entries(r.watches||{}).map(([k,x])=>k+' = '+x).join('\n');
 sliders(r.params||{});return Object.keys(v.changes)}
function sliders(defs){
 const k=JSON.stringify(Object.entries(defs).map(([n,d])=>[n,d.min,d.max]));if(k===defsKey)return;defsKey=k;
 const box=$('#cparams');box.textContent='';
 Object.entries(defs).forEach(([n,d])=>{
  if(!(n in params))params[n]=d.v;
  const l=document.createElement('label'),i=document.createElement('input'),o=document.createElement('output');
  i.type='range';i.min=d.min;i.max=d.max;i.step=(d.max-d.min)/200||.01;i.value=params[n];o.textContent=(+params[n]).toFixed(2);
  i.oninput=()=>{params[n]=Number(i.value);o.textContent=(+i.value).toFixed(2)};
  l.append(n+' ',i,o);box.appendChild(l)})}
const run={rec:null};
function endRun(result,message){
 if(!run.rec)return;run.rec.result=result;run.rec.message=message||'';run.rec.frames=frameNo;run.rec=null;
 data.runs=(data.runs||[]).slice(-29);persist()}
function fail(e,line){
 const msg=(e.message||String(e))+(line?' (line '+line+')':'');
 if(line){errLines={};errLines[line]=e.message;paint()}
 status(msg+'  —  '+explain(e.message||''),true);endRun('error',msg)}
async function start(){
 stop(true);store();data.files.forEach(snapshot);persist();
 $('#clog').textContent='';defsKey='';errLines={};paint();
 StudioAPI.clearScript();
 run.rec={at:Date.now(),result:'running'};data.runs=(data.runs||[]).concat(run.rec);
 StudioAPI.remember();frameNo=0;lastPlayed=-1;t0=performance.now();paused=false;$('#cpause').textContent='Pause';
 try{
  const r=await call({type:'load',files:data.files,t:0,frame:0,...scene0()},3000);
  if(r.type==='error'){fail(r,r.line);return}
  apply(r);running=true;status(r.hasUpdate?'Running (frame '+MAX_FRAMES+' limit)':'Ran once (no onFrame or update function found)');
  if(!r.hasUpdate){endRun('ok','');running=false;StudioAPI.commit()}}
 catch(e){fail(e)}}
async function runFrame(i,limit){
 const fps=StudioAPI.fps(),r=await call({type:'frame',t:i/fps,dt:1/fps,frame:i,...scene0()},limit);
 if(r.type==='error'){fail(r,r.line);stop(true);return null}
 frameNo=i+1;return apply(r)}
async function loop(){
 if(running&&!paused&&!busy&&!baking){
  busy=true;
  try{const fps=StudioAPI.fps(),now=performance.now();
   if(StudioAPI.playing()){const f=Math.round(StudioAPI.time()*fps);if(f!==lastPlayed){lastPlayed=f;await runFrame(f,1000)}}
   else{const want=Math.floor((now-t0)/1000*fps);let n=0;while(frameNo<=want&&n<3&&running){await runFrame(frameNo,1000);n++}
    if(frameNo>want+fps){t0=now-frameNo/fps*1000}}
   if(frameNo>MAX_FRAMES){stop(true);status('Stopped: frame limit reached',true)}}
  catch(e){if(running)fail(e);stop(true)}
  busy=false}
 requestAnimationFrame(loop)}
function stop(quiet){
 const was=running||baking;running=false;baking=false;paused=false;busy=false;kill('Stopped');
 if(run.rec)endRun('stopped','');
 if(was){StudioAPI.commit();if(!quiet)status('Stopped')}}
$('#cstep').onclick=async()=>{
 if(!running){await start();if(!running)return}
 paused=true;$('#cpause').textContent='Resume';await new Promise(r=>setTimeout(r,60));
 try{busy=true;await runFrame(frameNo,1000);status('Stepped to frame '+frameNo+' (t = '+((frameNo-1)/StudioAPI.fps()).toFixed(3)+' s)')}catch(e){fail(e)}busy=false};
$('#cpause').onclick=()=>{if(running){paused=!paused;$('#cpause').textContent=paused?'Resume':'Pause';if(!paused)t0=performance.now()-frameNo/StudioAPI.fps()*1000}};
async function bake(){
 const[rs,re]=StudioAPI.range(),fps=StudioAPI.fps();
 if(!confirm('Bake runs the script for every frame from '+rs+' s to '+re+' s and adds or overwrites keyframes on the objects it changes. You can Undo. Continue?'))return;
 stop(true);store();StudioAPI.clearScript();StudioAPI.remember();baking=true;defsKey='';$('#clog').textContent='';
 const rec={at:Date.now(),result:'baking'};data.runs=(data.runs||[]).concat(rec);run.rec=rec;
 try{
  const r=await call({type:'load',files:data.files,t:0,frame:0,...scene0()},3000);
  if(r.type==='error'){fail(r,r.line);baking=false;return}
  apply(r);if(!r.hasUpdate){status('This script has no onFrame function, nothing to bake.',true);baking=false;endRun('error','no onFrame');return}
  const a=Math.round(rs*fps),b=Math.round(re*fps),touched=new Set();
  for(let i=0;i<a&&baking;i++)if((await runFrame(i,3000))===null)return;
  for(let i=a;i<=b&&baking;i++){
   const names=await runFrame(i,3000);if(names===null)return;
   names.forEach(n=>touched.add(n));StudioAPI.keyFrame(names,i/fps);status('Baking frame '+(i-a+1)+' / '+(b-a+1))}
  if(baking){StudioAPI.release([...touched]);StudioAPI.seek(rs);status('Baked '+(b-a+1)+' frames to keyframes. Baked objects are now normal objects. Press Play to see them.');endRun('baked','')}
 }catch(e){fail(e)}
 baking=false;kill('Done');StudioAPI.commit()}
/* used by the video exporter: same frames, same order, same results as the preview */
window.CodeRunner={
 async begin(startFrame){
  stop(true);await loadData();StudioAPI.clearScript();defsKey='';params={};
  const r=await call({type:'load',files:data.files,t:0,frame:0,...scene0()},3000);
  if(r.type==='error')throw new Error(r.message+(r.line?' (line '+r.line+')':''));
  apply(r);if(!r.hasUpdate)return{hasUpdate:false};
  for(let i=0;i<startFrame;i++){const x=await call({type:'frame',t:i/StudioAPI.fps(),dt:1/StudioAPI.fps(),frame:i,...scene0()},3000);if(x.type==='error')throw new Error(x.message);apply(x)}
  return{hasUpdate:true}},
 async frame(i){const fps=StudioAPI.fps(),x=await call({type:'frame',t:i/fps,dt:1/fps,frame:i,...scene0()},3000);if(x.type==='error')throw new Error(x.message+(x.line?' (line '+x.line+')':''));apply(x)},
 end(){kill('Done')},
 async hasScript(){await loadData();return data.runs.some(r=>r.result==='ok'||r.result==='running'||r.result==='baked')}};
/* used by the AI bridge: read project scripts, apply an approved import, roll it back */
async function ensure(){if($('#codeDlg').open)await store();await loadData()}
window.CodeAccess={
 async state(){await ensure();return{files:data.files.map(f=>({name:f.name,code:f.code})),current:cur,hist:Object.fromEntries(Object.entries(data.hist).map(([k,v])=>[k,v.map(()=>1)])),runs:(data.runs||[]).slice(-10),lastImport:(data.imports||[]).slice(-1)[0]||null}},
 async apply(files,label){
  await ensure();const rec={at:Date.now(),label,files:[]};
  files.forEach(f=>{const old=data.files.find(x=>x.name===f.name);
   if(old){snapshot(old);rec.files.push({name:f.name,old:old.code,new:f.code});old.code=f.code;snapshot(old)}
   else{data.files.push({name:f.name,code:f.code});rec.files.push({name:f.name,old:null,new:f.code});snapshot(data.files[data.files.length-1])}});
  data.imports=(data.imports||[]).concat(rec).slice(-10);await persist();if($('#codeDlg').open)show();return rec},
 async rollback(){
  await ensure();const rec=(data.imports||[]).pop();if(!rec)return null;
  rec.files.forEach(f=>{const i=data.files.findIndex(x=>x.name===f.name);
   if(f.old===null){if(i>=0&&data.files.length>1)data.files.splice(i,1)}else if(i>=0){snapshot(data.files[i]);data.files[i].code=f.old;snapshot(data.files[i])}else data.files.push({name:f.name,code:f.old})});
  if(!data.files.some(f=>f.name===cur))cur=data.files[0].name;
  await persist();if($('#codeDlg').open)show();return rec}};
/* ---------- history, runs, files ---------- */
function panelRow(label,buttons){
 const d=document.createElement('div');d.className='row';const s=document.createElement('span');s.textContent=label;d.appendChild(s);
 buttons.forEach(([t,f])=>{const b=document.createElement('button');b.textContent=t;b.onclick=f;d.appendChild(b)});$('#clist').appendChild(d)}
function listDialog(title,fill){$('#clist').textContent='';$('#clisttitle').textContent=title;fill();$('#clistdlg').showModal()}
$('#chist').onclick=()=>listDialog('Version history: '+cur,()=>{
 const h=(data.hist[cur]||[]).slice().reverse();if(!h.length)panelRow('No saved versions yet. A version is saved on every Run and Save.',[]);
 h.forEach(v=>panelRow(new Date(v.at).toLocaleString()+'  ('+v.code.split('\n').length+' lines)',[['Restore',()=>{store();snapshot(file());file().code=v.code;persist();$('#clistdlg').close();show()}]]))});
$('#cexec').onclick=()=>listDialog('Execution history',()=>{
 const r=(data.runs||[]).slice().reverse();if(!r.length)panelRow('No runs yet.',[]);
 r.forEach(x=>panelRow(new Date(x.at).toLocaleTimeString()+'  '+x.result+(x.frames?'  ('+x.frames+' frames)':'')+(x.message?'  '+x.message:''),[]))});
$('#cclosel').onclick=()=>$('#clistdlg').close();
const ex=$('#csnip');Object.keys(EXAMPLES).forEach(k=>{const o=document.createElement('option');o.textContent=k;ex.appendChild(o)});
ex.onchange=()=>{const name=ex.value;ex.selectedIndex=0;if(!name)return;store();
 let n='example-'+name.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')+'.js',k=1,base=n.slice(0,-3);
 while(data.files.some(f=>f.name===n))n=base+'-'+(++k)+'.js';
 data.files.push({name:n,code:EXAMPLES[name]});cur=n;persist();show();status('Example added as a new file. Press Run (main.js runs first; set this file as main by renaming it to main.js).')};
$('#cnew').onclick=async()=>{const n=await askText('New file name (for example helpers.js)','');
 if(!n)return;if(!/^[\w-]{1,30}\.js$/.test(n))return alert('Use letters, numbers, - or _ and end with .js');
 if(data.files.some(f=>f.name===n))return alert('A file with this name already exists.');
 store();data.files.push({name:n,code:'// '+n+'\nexports.example=x=>x;\n'});cur=n;persist();show()};
$('#cren').onclick=async()=>{const n=await askText('New name',cur);if(!n||n===cur)return;
 if(!/^[\w-]{1,30}\.js$/.test(n)||data.files.some(f=>f.name===n))return alert('Invalid or duplicate name.');
 store();data.hist[n]=data.hist[cur];delete data.hist[cur];file().name=n;cur=n;persist();show()};
$('#cdel').onclick=()=>{if(data.files.length<2)return alert('You need at least one file.');
 if(!confirm('Delete "'+cur+'"? Its saved versions are deleted too.'))return;
 data.files=data.files.filter(f=>f.name!==cur);delete data.hist[cur];cur=data.files[0].name;persist();show()};
$('#csave').onclick=()=>{store();snapshot(file());persist();status('Saved')};
/* ---------- equations (no code needed) ---------- */
const EQ={
 curve:{label:'Curve  y = f(x)',fields:[['rhs','y =','sin(x)*2'],['a','x from','-6.28'],['b','x to','6.28']]},
 parametric:{label:'Parametric  x(t), y(t), z(t)',fields:[['ex','x(t) =','3*cos(t)'],['ey','y(t) =','t/3'],['ez','z(t) =','3*sin(t)'],['a','t from','0'],['b','t to','12.56']]},
 surface:{label:'Surface  z = f(x, y)',fields:[['rhs','z =','sin(x)*cos(y)'],['x0','x from','-3'],['x1','x to','3'],['y0','y from','-3'],['y1','y to','3']]},
 ode:{label:'ODE system  dx/dt = …',fields:[['sys','One equation per line: dNAME/dt = expression | start value','dx/dt = 10*(y-x) | 1\ndy/dt = x*(28-z)-y | 1\ndz/dt = x*y-8/3*z | 1'],['out','Position x, y, z (optional, use the variable names)','x*0.2, z*0.2, y*0.2'],['t0','t from','0'],['t1','t to','25'],['dt','step','0.005']],area:'sys'},
 template:{label:'Physics template',fields:[['tpl','Template','projectile'],['params','Numbers, comma separated','12, 50']]}};
const TPL_HINT={projectile:'speed, angle in degrees  (12, 50)',pendulum:'length, start angle in radians  (2, 1.2)',spring:'stiffness, damping, start offset  (20, 0.4, 1.5)',orbit:'start radius, start speed  (3, 0.55)'};
const TPL_DEF={projectile:'12, 50',pendulum:'2, 1.2',spring:'20, 0.4, 1.5',orbit:'3, 0.55'};
function eqFields(){
 const k=$('#eqkind').value,box=$('#eqfields');box.textContent='';
 EQ[k].fields.forEach(([id,label,def])=>{
  const l=document.createElement('label');l.textContent=label+' ';
  let i;
  if(id==='tpl'){i=document.createElement('select');Object.keys(Equations.TEMPLATES).forEach(n=>{const o=document.createElement('option');o.value=n;o.textContent=Equations.TEMPLATES[n].label;i.appendChild(o)});
   i.onchange=()=>{$('#eq_params').value=TPL_DEF[i.value];$('#eqhint').textContent=TPL_HINT[i.value]}}
  else if(EQ[k].area===id){i=document.createElement('textarea');i.rows=3;i.value=def}
  else{i=document.createElement('input');i.value=def}
  i.id='eq_'+id;i.setAttribute('autocapitalize','off');i.spellcheck=false;l.appendChild(i);box.appendChild(l)});
 $('#eqhint').textContent=k==='template'?TPL_HINT.projectile:''}
const eqVal=id=>$('#eq_'+id).value;
function eqSpec(){
 const k=$('#eqkind').value;
 if(k==='curve')return{kind:'curve',rhs:eqVal('rhs').replace(/^\s*y\s*=/,''),a:eqVal('a'),b:eqVal('b')};
 if(k==='parametric')return{kind:'parametric',ex:eqVal('ex'),ey:eqVal('ey'),ez:eqVal('ez'),a:eqVal('a'),b:eqVal('b')};
 if(k==='surface')return{kind:'surface',rhs:eqVal('rhs').replace(/^\s*z\s*=/,''),x0:eqVal('x0'),x1:eqVal('x1'),y0:eqVal('y0'),y1:eqVal('y1')};
 if(k==='ode'){
  const vars=eqVal('sys').split('\n').map(s=>s.trim()).filter(Boolean).map(line=>{const m=/^d(\w+)\/dt\s*=\s*(.+?)\s*\|\s*(.+)$/.exec(line);if(!m)throw new Error('Line not understood: "'+line+'". Write it like: dx/dt = -y | 1');return{name:m[1],eq:m[2],init:m[3]}});
  const out=eqVal('out').split(',').map(s=>s.trim()||null);
  return{kind:'ode',vars,out:out.length?out:[],t0:eqVal('t0'),t1:eqVal('t1'),dt:eqVal('dt')}}
 return{kind:'template',name:eqVal('tpl'),params:eqVal('params').split(',').map(s=>s.trim()).filter(Boolean)}}
function eqMake(mover){
 const st=$('#eqstatus');st.className='';
 try{
  const spec=eqSpec(),r=Equations.build(spec),label='Eq: '+$('#eqkind').selectedOptions[0].textContent.split('  ')[0]+(spec.name?' '+spec.name:'');
  StudioAPI.remember();
  if(r.type==='surface')StudioAPI.mesh(label,r.mesh);
  else StudioAPI.mesh(label,Equations.tube(r.points,.05,6));
  if(mover&&r.type==='curve'){
   const[rs,re]=StudioAPI.range(),fps=StudioAPI.fps(),a=Math.round(rs*fps),b=Math.round(re*fps),name=label+' mover';
   const s0=Math.max(.05,Number($('#eqs0')&&$('#eqs0').value)||.35),s1=Math.max(.05,Number($('#eqs1')&&$('#eqs1').value)||s0),col=($('#eqcol')&&$('#eqcol').value)||'#ffa53d';
   StudioAPI.create('sphere',name);StudioAPI.clearKeys(name);
   for(let i=a;i<=b;i++){const u=(i-a)/Math.max(1,b-a),p=r.points[Math.round(u*(r.points.length-1))],sv=s0+(s1-s0)*u;
    StudioAPI.apply({[name]:{p,r:[0,0,0],s:[sv,sv,sv],c:col,o:1}});StudioAPI.keyFrame([name],i/fps)}
   StudioAPI.seek(rs)}
  StudioAPI.commit();st.textContent=r.type==='surface'?'Surface created.':(mover?'Curve and moving object created. Press Play.':'Curve created.')
 }catch(e){st.className='bad';st.textContent=e.message}}
$('#eqkind').onchange=eqFields;$('#eqmake').onclick=()=>eqMake(false);$('#eqmove').onclick=()=>eqMake(true);
$('#eqclose').onclick=()=>$('#eqDlg').close();
$('#peq').onclick=()=>{if(!$('#eqkind').options.length)Object.entries(EQ).forEach(([k,v])=>{const o=document.createElement('option');o.value=k;o.textContent=v.label;$('#eqkind').appendChild(o)});eqFields();$('#eqDlg').showModal()};
/* quick calculator / plot */
const cv=$('#cplotcv');
async function equation(type){
 const expr=$('#ceq').value.trim();if(!expr)return;
 try{
  if(type==='calc'){const r=await call({type:'calc',expr,x:Number($('#ca').value)},1500);status(r.type==='error'?r.message:'f('+$('#ca').value+') = '+r.value,r.type==='error');return}
  const a=Number($('#ca').value),b=Number($('#cb').value);if(!(b>a))return status('The end value must be larger than the start value.',true);
  const r=await call({type:'plot',expr,a,b,n:300},1500);if(r.type==='error')return status(r.message+'  —  '+explain(r.message),true);
  const c=cv.getContext('2d'),w=cv.width=cv.clientWidth*2,h=cv.height=cv.clientHeight*2;c.clearRect(0,0,w,h);
  const ok=r.ys.filter(y=>y!==null);if(!ok.length)return status('The expression gave no numeric values in this range.',true);
  const lo=Math.min(...ok),hi=Math.max(...ok),span=(hi-lo)||1;
  c.strokeStyle='#5aa9ff';c.lineWidth=3;c.beginPath();let pen=false;
  r.ys.forEach((y,i)=>{if(y===null){pen=false;return}const px=i/(r.ys.length-1)*w,py=h-10-(y-lo)/span*(h-20);if(pen)c.lineTo(px,py);else c.moveTo(px,py);pen=true});c.stroke();
  c.fillStyle='#8a93a3';c.font='22px sans-serif';c.fillText('min '+lo.toFixed(3)+'   max '+hi.toFixed(3),8,24);status('Plotted')
 }catch(e){status(e.message,true)}}
$('#cplot').onclick=()=>equation('plot');$('#ccalc').onclick=()=>equation('calc');
/* ---------- wiring ---------- */
$('#crun').onclick=start;$('#cstop').onclick=()=>stop();$('#cbake').onclick=()=>bake().catch(e=>{fail(e);baking=false});
$('#cclose').onclick=()=>{store();$('#codeDlg').close()};
$('#cundo').onclick=()=>undoRedo(-1);$('#credo').onclick=()=>undoRedo(1);$('#cfm').onclick=()=>setFont(-1);$('#cfp').onclick=()=>setFont(1);
$('#cnext').onclick=findNext;$('#crep').onclick=replaceOne;$('#crepall').onclick=replaceAll;
const sym=$('#csym');['(',')','{','}','[',']',';','=','+','-','*','/','^',',','.','"',"'",'<','>',':','!','&','|','  '].forEach(s=>{
 const b=document.createElement('button');b.textContent=s.trim()||'Tab';b.onmousedown=e=>e.preventDefault();b.onclick=()=>insertText(s);sym.appendChild(b)});
const ta=$('#ctext');ta.addEventListener('input',()=>onEdit());ta.addEventListener('scroll',syncScroll);ta.addEventListener('click',complete);ta.addEventListener('keyup',e=>{if(e.key.startsWith('Arrow'))complete()});
ta.addEventListener('keydown',e=>{if(e.key==='Tab'){e.preventDefault();insertText('  ')}});
$('#pcode').onclick=async()=>{try{await loadData();show();$('#codeDlg').showModal();status('Ready')}catch(e){alert('Could not open the code editor: '+e.message)}};
requestAnimationFrame(loop);
})();
