/* Phase 8: Character & creature animation (glue + dialog).
   Bones are ordinary scene items of type "bone", so the keyframes, layers, dope sheet and undo of earlier phases work on them unchanged.
   All maths lives in rig.js and face.js (tested in Node). This file only moves scene items around and builds the dialog.
   It talks to the app through a small "host" object (see StudioHost in app.js), so it can be tested with a fake host.
   Not tested on a real GPU or on a phone: that is what the on-device checklist in the README is for. */
(function(g){
'use strict';
const Rig=g.Rig||(typeof require!=='undefined'?require('./rig.js'):null);
const Face=g.Face||(typeof require!=='undefined'?require('./face.js'):null);
let host=null;
const MAX_VERTS=30000,MAX_BONES=64,MAX_FRAMES=1500,MAX_AUDIO_S=60;
const state={boneVisible:true};
const TAU=Math.PI*2;
const say=m=>{if(host&&host.say)host.say(m)};
const items=()=>host.items();
const isBone=m=>!!(m&&m.userData&&m.userData.t==='bone'&&m.userData.bone);
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,8);

/* ---------- own world transforms (independent of three.js matrices, so they can be tested) ---------- */
const eulerQ=m=>Rig.qEuler(m.rotation.x,m.rotation.y,m.rotation.z);
function compose(P,pos,q,s){
 if(!P)return{pos:pos.slice(),q:q.slice(),s:s.slice()};
 const r=Rig.qRot(P.q,[P.s[0]*pos[0],P.s[1]*pos[1],P.s[2]*pos[2]]);
 return{pos:Rig.vAdd(P.pos,r),q:Rig.qMul(P.q,q),s:[P.s[0]*s[0],P.s[1]*s[1],P.s[2]*s[2]]}}
function worldOf(m,memo){
 memo=memo||new Map();let w=memo.get(m);if(w)return w;
 const p=m.userData.pid?host.byId(m.userData.pid):null;
 w=compose(p?worldOf(p,memo):null,m.position.toArray(),eulerQ(m),m.scale.toArray());memo.set(m,w);return w}
const matOf=w=>Rig.mFromTRS(w.pos,w.q,w.s);
function setLocal(m,pos,q){
 m.position.fromArray(pos);
 const e=Rig.qToEuler(q),r=m.rotation,uw=(a,ref)=>{while(a-ref>Math.PI)a-=TAU;while(a-ref<-Math.PI)a+=TAU;return a};
 m.rotation.set(uw(e[0],r.x),uw(e[1],r.y),uw(e[2],r.z))}

/* ---------- rigs found in the scene ---------- */
function rigs(){
 const by=new Map();
 items().forEach(m=>{if(!isBone(m))return;const b=m.userData.bone;let r=by.get(b.g);
  if(!r){r={id:b.g,tpl:b.tpl,sc:b.sc||1,o:b.o||[0,0,0],n:b.n,name:b.rn,found:[]};by.set(b.g,r)}r.found.push(m)});
 const out=[];
 by.forEach(r=>{
  if(!Rig.TEMPLATES[r.tpl])return;
  let built;try{built=Rig.build(r.tpl,{scale:r.sc,origin:r.o,segments:r.tpl==='chain'?r.n:undefined})}catch(e){return}
  r.built=built;r.items=built.bones.map(b=>r.found.find(m=>m.userData.bone.name===b.name)||null);out.push(r)});
 return out}
const rigOf=m=>{if(!isBone(m))return null;return rigs().find(r=>r.id===m.userData.bone.g)||null};
const rigById=id=>rigs().find(r=>r.id===id)||null;
const SIDE={L:'#5aa9ff',R:'#ff6b6b'};
function addRig(tpl,opt){
 opt=opt||{};if(!Rig.TEMPLATES[tpl])throw new Error('Unknown rig type');
 const total=items().length+(tpl==='chain'?(opt.segments||6):Rig.TEMPLATES[tpl].bones().length);
 if(total>700)throw new Error('Too many objects (limit 700).');
 const sc=opt.scale||1,o=opt.origin||[0,0,0],segs=tpl==='chain'?Math.max(2,Math.min(30,opt.segments|0||6)):undefined;
 const built=Rig.build(tpl,{scale:sc,origin:o,segments:segs}),gid=uid(),k=rigs().filter(r=>r.tpl===tpl).length+1,rn=Rig.TEMPLATES[tpl].label+' '+k;
 const made=[];
 built.bones.forEach((b,i)=>{
  const e=Rig.qToEuler(b.q),sd=b.name.endsWith('.L')?'L':b.name.endsWith('.R')?'R':'';
  const m=host.make({t:'bone',n:host.nextCount(),label:(rn+' '+b.name).slice(0,40),c:SIDE[sd]||'#ffd24a',p:b.pos.slice(),r:e,s:[1,1,1],
   id:uid()+i,pid:b.parent>=0?made[b.parent].userData.id:null,len:b.len,bone:{g:gid,tpl,name:b.name,sc,o:o.slice(),n:segs,rn}});
  made.push(m)});
 applyBoneVisibility();
 return rigById(gid)}
function removeRig(r){
 items().filter(m=>isBone(m)&&m.userData.bone.g===r.id).forEach(m=>host.remove(m));
 dropBrokenSkins()}
function resetPose(r){
 r.built.bones.forEach((b,i)=>{if(r.items[i])setLocal(r.items[i],b.pos,b.q)})}
function applyBoneVisibility(){items().forEach(m=>{if(m.userData.t==='bone')host.setVisible(m,state.boneVisible)})}

/* ---------- keys ---------- */
function frameList(from,to,step){
 const fps=host.fps(),a=Math.round(from*fps),b=Math.round(to*fps),out=[];
 for(let f=a;f<=b;f+=step)out.push(f);if(out[out.length-1]!==b)out.push(b);return out.map(f=>({f,t:f/fps}))}
function checkFrames(n){if(n>MAX_FRAMES)throw new Error('Too many frames ('+n+'). The limit is '+MAX_FRAMES+'. Shorten the playback range or raise "key every N frames".')}
function clearBoneKeys(list){list.forEach(m=>{if(m)host.clearKeys(m)})}
function hasAnyKeys(list){return list.some(m=>m&&host.hasKeys(m))}

/* Bake a motion from the library into keys on the Base layer, over the playback range. */
function bakeMotion(r,name,opt){
 opt=opt||{};const step=Math.max(1,Math.min(12,opt.every|0||2)),[rs,re]=host.range();
 if(!(re>rs))throw new Error('The playback range is empty. Set Start < End first.');
 const fl=frameList(rs,re,step);checkFrames(fl.length);
 const old=host.time(),bones=r.items;
 if(hasAnyKeys(bones)&&!host.ask('This rig already has keyframes. Replace them?'))return{cancelled:true};
 host.remember();clearBoneKeys(bones);
 fl.forEach(({t})=>{
  const m=Rig.motion(r.built,name,t-rs,{speed:opt.speed,amount:opt.amount}),loc=Rig.poseLocals(r.built,m.deltas);
  r.built.bones.forEach((b,i)=>{const it=r.items[i];if(!it)return;
   setLocal(it,i===0?Rig.vAdd(b.pos,Rig.vMul(m.root,r.sc)):b.pos,loc[i]);host.keyPose(it,t)})});
 host.setTime(old);host.commit();return{keys:fl.length,bones:bones.filter(Boolean).length}}

/* ---------- IK ---------- */
// chain: items root-first (bone items). Moves them so the TIP of the last bone reaches target (world). Returns {reached}.
function solveIK(chainItems,target,opt){
 opt=opt||{};const memo=new Map(),W=chainItems.map(m=>worldOf(m,memo)),n=chainItems.length;
 const lens=chainItems.map(m=>m.userData.len*W[0].s[1]);
 const pts=W.map(w=>w.pos);pts.push(Rig.vAdd(W[n-1].pos,Rig.qRot(W[n-1].q,[0,chainItems[n-1].userData.len*W[n-1].s[1],0])));
 let np,reached;
 if(n===2){const r=Rig.twoBoneIK(pts[0],pts[1],pts[2],target,opt.pole||null);np=[pts[0],r.b,r.c];reached=r.reached}
 else{const r=Rig.fabrik(pts,target,40);np=r.pts;reached=r.reached}
 const dirs=[];for(let i=0;i<n;i++)dirs.push(Rig.vNorm(Rig.vSub(np[i+1],np[i])));
 const p0=chainItems[0].userData.pid?host.byId(chainItems[0].userData.pid):null,parentQ=p0?worldOf(p0,memo).q:Rig.Q0;
 const loc=Rig.ikRotations(W.map(w=>({q:w.q})),parentQ,dirs);
 chainItems.forEach((m,i)=>setLocal(m,m.position.toArray(),loc[i]));
 return{reached}}
function chainFor(endItem,len){
 const out=[];let m=endItem;
 for(let i=0;i<len;i++){if(!m||!isBone(m))break;out.unshift(m);m=m.userData.pid?host.byId(m.userData.pid):null}
 return out}
const targetPos=t=>worldOf(t).pos;
function bakeIK(endItem,len,target){
 const chain=chainFor(endItem,len);if(chain.length<2)throw new Error('Not enough bones above the selected bone for this chain length.');
 const [rs,re]=host.range();if(!(re>rs))throw new Error('The playback range is empty.');
 const fl=frameList(rs,re,1);checkFrames(fl.length);
 const old=host.time();let missed=0;
 if(hasAnyKeys(chain)&&!host.ask('These bones already have keyframes. IK will add keys at every frame of the range. Continue?'))return{cancelled:true};
 host.remember();
 fl.forEach(({t})=>{host.setTime(t);const r=solveIK(chain,targetPos(target));if(!r.reached)missed++;chain.forEach(m=>host.keyPose(m,t))});
 host.setTime(old);host.commit();return{keys:fl.length,missed}}

/* ---------- retargeting between two Studio rigs ---------- */
function retarget(src,dst,opt){
 opt=opt||{};const step=Math.max(1,Math.min(12,opt.every|0||2)),[rs,re]=host.range();
 if(src.id===dst.id)throw new Error('Source and target are the same rig.');
 if(!(re>rs))throw new Error('The playback range is empty.');
 const map=Rig.mapBones(src.built.bones.map(b=>b.name),dst.built.bones.map(b=>b.name));
 if(map.length<3)throw new Error('Too few matching bones ('+map.length+'). Retargeting needs bones with matching names.');
 if(!hasAnyKeys(src.items))throw new Error('The source rig has no keyframes to copy.');
 const fl=frameList(rs,re,step);checkFrames(fl.length);
 if(hasAnyKeys(dst.items)&&!host.ask('The target rig already has keyframes. Replace them?'))return{cancelled:true};
 const old=host.time();host.remember();clearBoneKeys(dst.items);
 const sIdx={},dIdx={};src.built.bones.forEach((b,i)=>sIdx[b.name]=i);dst.built.bones.forEach((b,i)=>dIdx[b.name]=i);
 const sh=src.built.bones[0].head[1],dh=dst.built.bones[0].head[1];
 fl.forEach(({t})=>{
  host.setTime(t);
  const locals=src.built.bones.map((b,i)=>src.items[i]?Rig.qNorm(eulerQ(src.items[i])):b.q);
  const dq=Rig.deltasFrom(src.built,locals),srcRoot=src.items[0]?Rig.vSub(src.items[0].position.toArray(),src.built.bones[0].pos):[0,0,0];
  const res=Rig.retarget(dq,srcRoot,sh,dh,map),loc=Rig.poseLocals(dst.built,res.deltas);
  dst.built.bones.forEach((b,i)=>{const it=dst.items[i];if(!it)return;
   setLocal(it,i===0?Rig.vAdd(b.pos,res.root):b.pos,loc[i]);host.keyPose(it,t)})});
 host.setTime(old);host.commit();return{keys:fl.length,mapped:map.length}}


/* ---------- clips: sample a rig's animation, or apply a clip (Studio clip / BVH) to a rig ---------- */
function sampleClip(r,opt){
 opt=opt||{};const step=Math.max(1,Math.min(12,opt.every|0||1)),[rs,re]=host.range();
 if(!(re>rs))throw new Error('The playback range is empty.');if(!hasAnyKeys(r.items))throw new Error('This rig has no keyframes to export.');
 const fl=frameList(rs,re,step);checkFrames(fl.length);const old=host.time(),frames=[];
 fl.forEach(({t})=>{host.setTime(t);
  const locals=r.built.bones.map((b,i)=>r.items[i]?Rig.qNorm(eulerQ(r.items[i])):b.q);
  frames.push({t:t-rs,deltas:Rig.deltasFrom(r.built,locals),root:r.items[0]?Rig.vSub(r.items[0].position.toArray(),r.built.bones[0].pos):[0,0,0]})});
 host.setTime(old);return{fps:host.fps(),frames}}
function applyClip(r,clip,opt){
 opt=opt||{};const names=new Set();clip.frames.forEach(f=>Object.keys(f.deltas).forEach(n=>names.add(n)));
 const map=Rig.mapBones([...names],r.built.bones.map(b=>b.name));
 if(map.length<3)throw new Error('Too few bones match this rig ('+map.length+'). The clip needs bones named like hips, spine, thigh.L …');
 if(clip.frames.length>MAX_FRAMES)throw new Error('The clip has too many frames (limit '+MAX_FRAMES+').');
 const hipScale=clip.hip>0?r.built.bones[0].head[1]/clip.hip:1,t0=opt.start===undefined?host.time():opt.start,fps=host.fps();
 if(hasAnyKeys(r.items)&&!host.ask('This rig already has keyframes. Replace them?'))return{cancelled:true};
 host.remember();clearBoneKeys(r.items);
 clip.frames.forEach(f=>{
  const res=Rig.retarget(f.deltas,f.root,1,hipScale,map),loc=Rig.poseLocals(r.built,res.deltas),t=Math.round((t0+f.t)*fps)/fps;
  r.built.bones.forEach((b,i)=>{const it=r.items[i];if(!it)return;setLocal(it,i===0?Rig.vAdd(b.pos,res.root):b.pos,loc[i]);host.keyPose(it,t)})});
 host.extend(t0+clip.frames[clip.frames.length-1].t);host.setTime(host.time());host.commit();return{keys:clip.frames.length,mapped:map.length}}

/* ---------- skinning ---------- */
function underBone(m){for(let x=m.userData.pid?host.byId(m.userData.pid):null,i=0;x&&i<1000;x=x.userData.pid?host.byId(x.userData.pid):null,i++)if(isBone(x))return true;return false}
function prepare(m){ // compute runtime data (rest copy + weights) from the spec and the CURRENT (rest) geometry
 const spec=m.userData.skin,pos=host.positions(m);
 if(!pos||pos.length/3>MAX_VERTS||spec.b.length>MAX_BONES||spec.b.length<1)return false;
 const heads=[],tails=[],bones=spec.b.map(id=>host.byId(id));if(bones.some(b=>!b))return false;
 spec.i.forEach((inv,i)=>{const W=Rig.mInv(inv);if(!W)throw new Error('bad bind matrix');const len=bones[i].userData.len||.1;
  heads.push([W[12],W[13],W[14]]);tails.push([W[4]*len+W[12],W[5]*len+W[13],W[6]*len+W[14]])});
 const M=spec.m,wp=new Float32Array(pos.length);
 for(let v=0;v<pos.length/3;v++){const x=pos[v*3],y=pos[v*3+1],z=pos[v*3+2];
  wp[v*3]=M[0]*x+M[4]*y+M[8]*z+M[12];wp[v*3+1]=M[1]*x+M[5]*y+M[9]*z+M[13];wp[v*3+2]=M[2]*x+M[6]*y+M[10]*z+M[14]}
 const aw=Rig.autoWeights(wp,heads,tails);
 m.userData.skinRT={rest:pos,idx:aw.idx,w:aw.w,out:new Float32Array(pos.length),last:null};return true}
function bind(mesh,r){
 if(!mesh||isBone(mesh)||mesh.userData.cam||mesh.userData.light||(mesh.userData.face))throw new Error('Select a normal mesh object (not a bone, light, camera or face part).');
 if(mesh.userData.skin)throw new Error('This mesh is already bound. Unbind it first.');
 if(host.editing())throw new Error('Leave mesh edit mode first.');
 if(underBone(mesh))throw new Error('This mesh is a child of a bone. Unparent it before binding (it would move twice).');
 const bones=r.items.filter(Boolean);if(bones.length<1||bones.length>MAX_BONES)throw new Error('A rig needs 1 to '+MAX_BONES+' bones.');
 const pos=host.positions(mesh);if(!pos)throw new Error('This object has no mesh data to bind.');
 if(pos.length/3>MAX_VERTS)throw new Error('This mesh has '+(pos.length/3)+' vertices. The limit on a phone is '+MAX_VERTS+'. Use Simplify in mesh edit mode first.');
 const memo=new Map(),inv=bones.map(b=>Rig.mInv(matOf(worldOf(b,memo))));
 if(inv.some(x=>!x))throw new Error('A bone has a zero scale and cannot be used.');
 host.remember();
 mesh.userData.skin={b:bones.map(b=>b.userData.id),i:inv,m:matOf(worldOf(mesh,memo))};
 try{if(!prepare(mesh))throw new Error('Could not prepare the skin.')}catch(e){mesh.userData.skin=undefined;mesh.userData.skinRT=undefined;throw e}
 update(true);host.commit();return{verts:pos.length/3,bones:bones.length}}
function unbind(m,quiet){
 const rt=m.userData.skinRT;if(rt)host.writePositions(m,rt.rest);
 m.userData.skin=undefined;m.userData.skinRT=undefined;if(!quiet){host.commit()}}
function dropBrokenSkins(){
 items().forEach(m=>{const s=m.userData.skin;if(!s)return;
  if(s.b.some(id=>!host.byId(id))){const rt=m.userData.skinRT;if(rt)try{host.writePositions(m,rt.rest)}catch(e){}
   m.userData.skin=undefined;m.userData.skinRT=undefined;say('A bone used by "'+(m.userData.label||'mesh')+'" was deleted, so its skin was removed.')}})}
// recompute deformed vertices for every skinned mesh (skips work when no bone moved)
function update(force){
 if(!host)return 0;
 let n=0;
 items().forEach(m=>{
  const spec=m.userData.skin;if(!spec)return;
  if(!m.userData.skinRT){try{if(!prepare(m)){m.userData.skin=undefined;return}}catch(e){m.userData.skin=undefined;return}}
  const rt=m.userData.skinRT,bones=spec.b.map(id=>host.byId(id));
  if(bones.some(b=>!b)){dropBrokenSkins();return}
  const memo=new Map(),Mi=Rig.mInv(matOf(worldOf(m,memo)));if(!Mi)return;
  const mats=bones.map((b,i)=>Rig.mMul(Mi,Rig.mMul(matOf(worldOf(b,memo)),Rig.mMul(spec.i[i],spec.m))));
  if(!force&&rt.last&&rt.last.every((a,i)=>a.every((v,j)=>Math.abs(v-mats[i][j])<1e-9)))return;
  rt.last=mats;Rig.skin(rt.rest,rt.idx,rt.w,mats,rt.out);host.writePositions(m,rt.out);n++});
 return n}
// after a project is loaded: rebuild runtime skin data
function afterLoad(){
 if(!host)return;
 items().forEach(m=>{m.userData.skinRT=undefined});
 dropBrokenSkins();applyBoneVisibility();update(true)}
const skinned=m=>!!(m&&m.userData&&m.userData.skin);

/* ---------- face ---------- */
const faceHead=()=>items().filter(m=>m.userData.face&&m.userData.face.part==='head');
const facePartsOf=h=>{const o={};items().forEach(m=>{if(m.userData.pid===h.userData.id&&m.userData.face&&m.userData.face.part)o[m.userData.face.part]=m});return o};
const partScale=(p,s)=>p.shape==='sphere'?s.map(v=>v/.6):s.slice();
function placePart(item,partDef,P){
 item.position.fromArray(P.pos);item.scale.fromArray(partScale(partDef,P.scl));item.rotation.set(P.rot[0],P.rot[1],P.rot[2])}
function addFace(opt){
 opt=opt||{};const sc=opt.scale||1;if(items().length+Face.PARTS.length>700)throw new Error('Too many objects (limit 700).');
 const hid=uid()+'h';let pid=null,pos=opt.position||[0,1.5,0];
 if(opt.bone){pid=opt.bone.userData.id;pos=[0,opt.bone.userData.len*.55,0]}
 const made={};
 Face.PARTS.forEach((p,i)=>{
  const isHead=p.n==='head',P=isHead?{pos,scl:p.scl,rot:[0,0,0]}:{pos:p.pos,scl:p.scl,rot:[0,0,0]};
  made[p.n]=host.make({t:p.shape==='sphere'?'sphere':'box',n:host.nextCount(),label:'Face '+p.n,c:p.color,
   p:P.pos.slice(),r:[0,0,0],s:isHead?[sc,sc,sc]:partScale(p,p.scl),id:isHead?hid:uid()+i,pid:isHead?pid:hid,
   face:isHead?{part:'head',fs:Face.clean({})}:{part:p.n}})});
 return made.head}
function setFace(head,fs,opt){
 opt=opt||{};const f=Face.clean(fs),P=Face.facePose(f),parts=facePartsOf(head);
 head.userData.face.fs=f;
 Face.PARTS.forEach(p=>{if(p.n==='head')return;const it=parts[p.n];if(it&&(!opt.only||opt.only.includes(p.n)))placePart(it,p,P[p.n])});return f}
function keyFace(head,t,only){const parts=facePartsOf(head);Face.PARTS.forEach(p=>{if(p.n==='head')return;if(only&&!only.includes(p.n))return;if(parts[p.n])host.keyPose(parts[p.n],t)})}
const MOUTH=['mouth','cornerL','cornerR'];
function blinkHere(head){
 const t=host.time(),fps=host.fps(),base=Face.clean(head.userData.face.fs);host.remember();
 const k=[[0,0],[.08,1],[.16,0]];
 k.forEach(([dt,b])=>{setFace(head,{...base,blink:b});keyFace(head,Math.round((t+dt)*fps)/fps,['eyeL','eyeR','pupilL','pupilR','browL','browR'])});
 setFace(head,base);host.commit()}
/* Lip-sync from decoded audio samples. APPROXIMATE (loudness + optional text), see face.js. */
function lipSyncSamples(head,samples,sr,text,opt){
 opt=opt||{};const fps=host.fps(),t0=opt.start===undefined?host.time():opt.start;
 if(samples.length/sr>MAX_AUDIO_S)throw new Error('Audio is longer than '+MAX_AUDIO_S+' seconds. Cut it shorter (phones have little memory).');
 const env=Face.envelope(samples,sr,fps),res=Face.lipSyncFrames(env,text),keep=Face.reduceFrames(res.frames);
 const parts=facePartsOf(head),mouthItems=MOUTH.map(n=>parts[n]).filter(Boolean);
 if(hasAnyKeys(mouthItems)&&!host.ask('The mouth already has keyframes. Replace them?'))return{cancelled:true};
 host.remember();clearBoneKeys(mouthItems);
 const base=Face.clean(head.userData.face.fs);
 keep.forEach(i=>{const fr=res.frames[i],t=t0+i/fps;setFace(head,{...base,open:Math.max(base.open,fr.open),wide:fr.wide!==0?fr.wide:base.wide},{only:MOUTH});keyFace(head,Math.round(t*fps)/fps,MOUTH)});
 setFace(head,base,{only:MOUTH});
 host.extend(t0+res.frames.length/fps);host.setTime(host.time());host.commit();
 return{keys:keep.length,frames:res.frames.length,mode:res.mode,seconds:samples.length/sr}}
async function decodeFile(file){
 const AC=g.AudioContext||g.webkitAudioContext;if(!AC)throw new Error('This browser cannot decode audio.');
 if(file.size>25*1024*1024)throw new Error('Audio file is larger than 25 MB.');
 const ctx=new AC();try{
  const buf=await ctx.decodeAudioData(await file.arrayBuffer());
  if(buf.duration>MAX_AUDIO_S)throw new Error('Audio is longer than '+MAX_AUDIO_S+' seconds. Cut it shorter.');
  const n=buf.length,mono=new Float32Array(n);
  for(let c=0;c<buf.numberOfChannels;c++){const d=buf.getChannelData(c);for(let i=0;i<n;i++)mono[i]+=d[i]/buf.numberOfChannels}
  return{samples:mono,sr:buf.sampleRate}}finally{try{ctx.close()}catch(e){}}}

/* ---------- dialog ---------- */
let dlg=null,ui={};
function el(tag,props,kids){const e=document.createElement(tag);Object.assign(e,props||{});(kids||[]).forEach(k=>e.appendChild(typeof k==='string'?document.createTextNode(k):k));return e}
function section(title,note){const s=el('section',{className:'csec'},[el('h3',{textContent:title})]);if(note)s.appendChild(el('p',{className:'cnote',textContent:note}));return s}
function btn(text,fn,cls){const b=el('button',{textContent:text,className:cls||''});b.onclick=async()=>{try{await fn()}catch(e){report(e)}};return b}
function report(e){say(e&&e.message?e.message:String(e));if(ui.msg)ui.msg.textContent=e&&e.message?e.message:String(e)}
function note(t){say(t);if(ui.msg)ui.msg.textContent=t}
function select_(opts,change){const s=el('select');s.onchange=change||null;s.setOptions=(list,keep)=>{const v=s.value;s.textContent='';list.forEach(([val,txt])=>s.appendChild(el('option',{value:val,textContent:txt})));if(keep&&list.some(l=>l[0]===v))s.value=v};return s}
function num(v,min,max,step){return el('input',{type:'number',value:v,min,max,step:step||1})}
function rigList(){return rigs().map(r=>[r.id,(r.name||r.tpl)+' ('+r.items.filter(Boolean).length+' bones)'])}
const curRig=()=>{const id=ui.rigSel&&ui.rigSel.value;const sel=host.sel();return (id&&rigById(id))||(sel&&rigOf(sel))||rigs()[0]||null};
function need(r,what){if(!r)throw new Error('Add a rig first ('+what+').');return r}
function refreshLists(){
 if(!dlg)return;const rl=rigList();
 [ui.rigSel,ui.srcSel,ui.dstSel].forEach(s=>s&&s.setOptions(rl.length?rl:[['','(no rig yet)']],true));
 const r=curRig();ui.boneSel.setOptions(r?r.items.map((m,i)=>m?[m.userData.id,r.built.bones[i].name]:null).filter(Boolean):[['','(no rig)']],true);
 const h=faceHead();ui.faceSel.setOptions(h.length?h.map((m,i)=>[m.userData.id,'Face '+(i+1)]):[['','(no face yet)']],true);
 ui.meshInfo.textContent=host.sel()?'Selected: '+(host.sel().userData.label||host.sel().userData.t)+(skinned(host.sel())?' (bound)':''):'Nothing selected.';
 if(ui.motionSel&&r){const cur=ui.motionSel.value,list=Rig.TEMPLATES[r.tpl].motions.map(x=>[x,x]);ui.motionSel.setOptions(list,true);if(!list.some(l=>l[0]===cur))ui.motionSel.value=list[0][0]}
 const fh=curFace();if(fh){const f=Face.clean(fh.userData.face.fs);Object.keys(ui.sliders).forEach(k=>ui.sliders[k].value=f[k])}}
function curFace(){const id=ui.faceSel&&ui.faceSel.value;return(id&&host.byId(id))||faceHead()[0]||null}
function build(){
 dlg=document.querySelector('#charDlg');if(!dlg)return;dlg.textContent='';
 ui.msg=el('div',{className:'cmsg',role:'status'});
 // Rig
 const s1=section('1. Rig (skeleton)','Bones are scene objects: you can select, rotate and key them like anything else. Humanoid faces +Z; its left side is +X.');
 const tpl=select_();tpl.setOptions(Object.keys(Rig.TEMPLATES).map(k=>[k,Rig.TEMPLATES[k].label]));ui.tpl=tpl;
 const scl=num(1,.1,10,.1);const segs=num(6,2,30,1);
 s1.append(el('div',{className:'crow'},[tpl,el('label',{textContent:'Size '},[scl]),el('label',{textContent:'Segments '},[segs])]),
  el('div',{className:'crow'},[btn('Add rig',()=>{host.remember();const c=host.cursor();const r=addRig(tpl.value,{scale:+scl.value||1,origin:[c[0],0,c[1]],segments:+segs.value});host.commit();refreshLists();ui.rigSel.value=r.id;note('Added '+r.name+'.')}),
   btn('Delete rig',()=>{const r=need(curRig(),'delete');if(!host.ask('Delete all bones of this rig?'))return;host.remember();removeRig(r);host.commit();refreshLists();note('Rig deleted.')}),
   btn('Reset pose',()=>{const r=need(curRig(),'reset');host.remember();resetPose(r);host.commit();note('Bones returned to the rest pose at this time. Bones that have keyframes will show their keys again when time changes.')})]));
 ui.rigSel=select_(0,refreshLists);ui.boneSel=select_();
 s1.append(el('div',{className:'crow'},[el('label',{textContent:'Rig '},[ui.rigSel]),el('label',{textContent:'Bone '},[ui.boneSel]),btn('Select bone',()=>{const m=host.byId(ui.boneSel.value);if(!m)throw new Error('No bone to select.');host.select(m)}),
  btn('Show/hide bones',()=>{state.boneVisible=!state.boneVisible;applyBoneVisibility();note(state.boneVisible?'Bones shown.':'Bones hidden (they are always hidden in exported video).')})]));
 ui.meshInfo=el('div',{className:'cnote'});
 s1.append(ui.meshInfo,el('div',{className:'crow'},[btn('Bind selected mesh to this rig',()=>{const r=need(curRig(),'bind'),res=bind(host.sel(),r);refreshLists();note('Bound '+res.verts+' vertices to '+res.bones+' bones (automatic weights by distance, not hand-painted).')}),
  btn('Unbind selected mesh',()=>{const m=host.sel();if(!skinned(m))throw new Error('The selected mesh is not bound.');host.remember();unbind(m);refreshLists();note('Unbound. The mesh is back to its rest shape.')})]));
 // IK
 const s2=section('2. IK / FK','FK: rotate bones directly. IK: select the END bone (e.g. foot or hand), mark a target object (Mark button), then solve.');
 const clen=num(2,2,6,1);
 s2.append(el('div',{className:'crow'},[el('label',{textContent:'Chain length '},[clen]),
  btn('Solve IK now',()=>{const end=host.sel();if(!isBone(end))throw new Error('Select the end bone first.');const t=host.marked()[0];if(!t)throw new Error('Mark a target object first (Mark button in the Properties panel).');
   const chain=chainFor(end,+clen.value||2);if(chain.length<2)throw new Error('Chain is too short.');host.remember();const r=solveIK(chain,targetPos(t));host.commit();note(r.reached?'Reached the target.':'The target is out of reach: the limb is fully stretched.')}),
  btn('Bake IK over range',()=>{const end=host.sel();if(!isBone(end))throw new Error('Select the end bone first.');const t=host.marked()[0];if(!t)throw new Error('Mark a target object first.');
   const r=bakeIK(end,+clen.value||2,t);if(r.cancelled)return;refreshLists();note('Baked '+r.keys+' frames'+(r.missed?' ('+r.missed+' frames out of reach)':'')+'.')})]));
 // Face
 const s3=section('3. Face','A face is a head sphere with eyes, pupils, brows and a mouth (all normal objects). The sliders move them; "Key" records them.');
 ui.faceSel=select_(0,refreshLists);ui.sliders={};
 s3.append(el('div',{className:'crow'},[btn('Add face',()=>{host.remember();const sel=host.sel(),r=sel&&rigOf(sel),hb=r&&r.items[r.built.idx.head];const h=addFace({bone:hb||null,scale:hb?r.sc*.18:1,position:hb?undefined:(()=>{const c=host.cursor();return[c[0],1.5,c[1]]})()});host.commit();refreshLists();ui.faceSel.value=h.userData.id;note(hb?'Face attached to the head bone.':'Face added.')}),el('label',{textContent:'Face '},[ui.faceSel])]));
 const sl=el('div',{className:'csl'});
 Object.keys(Face.PARAMS).forEach(k=>{const[a,b]=Face.PARAMS[k];const i=el('input',{type:'range',min:a,max:b,step:.01,value:0});ui.sliders[k]=i;
  i.oninput=()=>{const h=curFace();if(!h)return;const f=Face.clean(h.userData.face.fs);f[k]=+i.value;setFace(h,f);host.touch()};
  i.onchange=()=>host.commit();sl.appendChild(el('label',{textContent:k+' '},[i]))});
 s3.append(sl);
 const ex=select_();ex.setOptions(Object.keys(Face.EXPR).map(k=>[k,k]));
 s3.append(el('div',{className:'crow'},[ex,btn('Apply expression',()=>{const h=curFace();if(!h)throw new Error('Add a face first.');host.remember();setFace(h,Face.expression(ex.value));host.commit();refreshLists()}),
  btn('Key face here',()=>{const h=curFace();if(!h)throw new Error('Add a face first.');host.remember();keyFace(h,host.time());host.commit();note('Face keyed at the current time.')}),
  btn('Blink here',()=>{const h=curFace();if(!h)throw new Error('Add a face first.');blinkHere(h);note('Blink keyed.')})]));
 // lip sync
 const s4=section('4. Lip-sync (approximate)','Follows the loudness of your audio, and (optionally) the letters of your text spread over the part that is loud. It does NOT recognise real phonemes. Audio up to '+MAX_AUDIO_S+' s; the video export is silent (sound comes in a later phase).');
 const file=el('input',{type:'file',accept:'audio/*'}),txt=el('textarea',{rows:2,placeholder:'Optional: the words being said (Latin letters work best)'});
 s4.append(el('div',{className:'crow'},[file]),txt,el('div',{className:'crow'},[btn('Generate mouth keys at current time',async()=>{
  const h=curFace();if(!h)throw new Error('Add a face first.');if(!file.files[0])throw new Error('Choose an audio file first.');
  note('Decoding audio…');const d=await decodeFile(file.files[0]);const r=lipSyncSamples(h,d.samples,d.sr,txt.value);if(r.cancelled){note('Cancelled.');return}
  note('Created '+r.keys+' mouth keys over '+r.seconds.toFixed(1)+' s ('+(r.mode==='text+audio'?'text + audio':'audio only')+').')})]));
 // motion
 const s5=section('5. Motion library','Procedural motions baked into keyframes on the Base layer over the playback range (Start–End). You can edit the keys afterwards.');
 ui.motionSel=select_();const spd=num(1,.2,3,.1),amt=num(1,0,2,.1),ev=num(2,1,12,1);
 s5.append(el('div',{className:'crow'},[ui.motionSel,el('label',{textContent:'Speed '},[spd]),el('label',{textContent:'Amount '},[amt]),el('label',{textContent:'Key every N frames '},[ev])]),
  el('div',{className:'crow'},[btn('Bake motion to rig',()=>{const r=need(curRig(),'motion');const res=bakeMotion(r,ui.motionSel.value,{speed:+spd.value,amount:+amt.value,every:+ev.value});if(res.cancelled)return;note('Baked '+res.keys+' key times on '+res.bones+' bones.')})]));
 // retarget
 const s6=section('6. Retarget','Copies the keyframed animation of one Studio rig onto another by matching bone names (best between rigs of the same type; the root movement is scaled by hip height). Importing a skeleton from FBX/GLB is not supported yet.');
 ui.srcSel=select_();ui.dstSel=select_();
 s6.append(el('div',{className:'crow'},[el('label',{textContent:'From '},[ui.srcSel]),el('label',{textContent:'To '},[ui.dstSel]),btn('Retarget',()=>{const a=rigById(ui.srcSel.value),b=rigById(ui.dstSel.value);if(!a||!b)throw new Error('Pick two rigs.');const r=retarget(a,b,{every:+ev.value});if(r.cancelled)return;note('Copied animation on '+r.mapped+' matching bones ('+r.keys+' key times).')})]));
 dlg.append(el('h2',{textContent:'Character & creature'}),s1,s2,s3,s4,s5,s6,ui.msg,el('div',{className:'crow'},[btn('Close',()=>dlg.close())]));
 refreshLists()}
function open(){if(!dlg)build();if(!dlg)return;refreshLists();if(!dlg.open)dlg.showModal()}
function init(h){
 host=h;
 const b=document.querySelector('#pchar');if(b)b.onclick=()=>{try{open()}catch(e){report(e)}}}

const Character={sampleClip,applyClip,init,open,refreshLists,rigs,rigOf,addRig,removeRig,resetPose,bakeMotion,solveIK,chainFor,bakeIK,retarget,bind,unbind,update,afterLoad,skinned,dropBrokenSkins,
 addFace,setFace,keyFace,blinkHere,lipSyncSamples,faceHead,facePartsOf,worldOf,applyBoneVisibility,state,isBone,
 setHost:h=>{host=h},limits:{MAX_VERTS,MAX_BONES,MAX_FRAMES,MAX_AUDIO_S}};
g.Character=Character;if(typeof module!=='undefined')module.exports=Character;
})(typeof window!=='undefined'?window:globalThis);
