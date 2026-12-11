/* Phase 11: professional tools, pure logic (no DOM, no THREE). Tested in Node.
   Pipeline tracking, project merge, macros, device/performance profile, file formats (PLY, BVH, clip), render-job planning. */
(function(g){
'use strict';
const fin=Number.isFinite,isStr=s=>typeof s==='string';
const clip_=(s,n)=>String(s==null?'':s).replace(/[\u0000-\u001f]/g,' ').slice(0,n);
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);

/* ================= Pipeline tracking ================= */
const STATUS=['todo','wip','review','done','blocked'],KINDS=['task','scene','shot','asset'];
const Pipeline={STATUS,KINDS,
 empty:()=>({v:1,seq:0,tasks:[],log:[]}),
 clean(p){
  const o=Pipeline.empty();if(!p||typeof p!=='object')return o;
  o.seq=fin(p.seq)?p.seq:0;
  (Array.isArray(p.tasks)?p.tasks:[]).slice(0,500).forEach(t=>{if(!t||!isStr(t.id))return;
   o.tasks.push({id:clip_(t.id,20),title:clip_(t.title,80)||'Untitled',kind:KINDS.includes(t.kind)?t.kind:'task',status:STATUS.includes(t.status)?t.status:'todo',
    who:clip_(t.who,40),due:/^\d{4}-\d{2}-\d{2}$/.test(t.due||'')?t.due:'',notes:clip_(t.notes,500),at:fin(t.at)?t.at:0,upd:fin(t.upd)?t.upd:0})});
  (Array.isArray(p.log)?p.log:[]).slice(-300).forEach(l=>{if(l&&fin(l.t)&&isStr(l.msg))o.log.push({t:l.t,id:clip_(l.id,20),msg:clip_(l.msg,120)})});
  return o},
 add(p,f,now){
  if(p.tasks.length>=500)throw new Error('Task limit (500) reached.');
  const t={id:'T'+(++p.seq),title:clip_(f&&f.title,80).trim(),kind:KINDS.includes(f&&f.kind)?f.kind:'task',status:'todo',who:clip_(f&&f.who,40),due:/^\d{4}-\d{2}-\d{2}$/.test((f&&f.due)||'')?f.due:'',notes:clip_(f&&f.notes,500),at:now,upd:now};
  if(!t.title)throw new Error('Give the task a title.');
  p.tasks.push(t);Pipeline.note(p,t.id,'Added "'+t.title+'"',now);return t},
 note(p,id,msg,now){p.log.push({t:now,id,msg:clip_(msg,120)});if(p.log.length>300)p.log.splice(0,p.log.length-300)},
 setStatus(p,id,status,now){
  const t=p.tasks.find(x=>x.id===id);if(!t)throw new Error('No such task.');if(!STATUS.includes(status))throw new Error('Unknown status.');
  if(t.status===status)return t;Pipeline.note(p,id,t.title+': '+t.status+' → '+status,now);t.status=status;t.upd=now;return t},
 remove(p,id,now){const i=p.tasks.findIndex(x=>x.id===id);if(i<0)return false;Pipeline.note(p,id,'Removed "'+p.tasks[i].title+'"',now);p.tasks.splice(i,1);return true},
 summary(p,today){ // today: 'YYYY-MM-DD'
  const c={};STATUS.forEach(s=>c[s]=0);p.tasks.forEach(t=>c[t.status]++);
  const n=p.tasks.length,overdue=p.tasks.filter(t=>t.due&&t.status!=='done'&&today&&t.due<today).map(t=>t.id);
  return{counts:c,total:n,percent:n?Math.round(c.done/n*100):0,overdue}}};

/* ================= Project merge (three-way, by object id) ================= */
const OBJ_KEYS=o=>Object.keys(o||{});
function mergeObject(base,mine,theirs,prefer){
 if(eq(mine,theirs))return{v:mine,conf:[]};
 if(eq(mine,base))return{v:theirs,conf:[]};
 if(eq(theirs,base))return{v:mine,conf:[]};
 if(!mine||!theirs||!base||typeof mine!=='object'||typeof theirs!=='object'){return{v:prefer==='theirs'?theirs:mine,conf:['(whole object)']}}
 const out={},conf=[];
 new Set([...OBJ_KEYS(base),...OBJ_KEYS(mine),...OBJ_KEYS(theirs)]).forEach(k=>{
  const b=base[k],m=mine[k],t=theirs[k];let v;
  if(eq(m,t))v=m;else if(eq(m,b))v=t;else if(eq(t,b))v=m;else{conf.push(k);v=prefer==='theirs'?t:m}
  if(v!==undefined)out[k]=v});
 return{v:out,conf}}
/* base may be null (no common ancestor). prefer: 'mine'|'theirs'|{id:'mine'|'theirs'}  */
function merge3(base,mine,theirs,prefer){
 const B=base||{list:[]},res={},report={conflicts:[],added:0,removed:0,changed:0,fixed:[]};
 const pick=id=>typeof prefer==='object'&&prefer?prefer[id]||'mine':prefer||'mine';
 const idx=l=>{const m=new Map();(l||[]).forEach(o=>{if(o&&o.id)m.set(o.id,o)});return m};
 const bm=idx(B.list),mm=idx(mine.list),tm=idx(theirs.list),order=[];
 (mine.list||[]).forEach(o=>o&&o.id&&order.push(o.id));(theirs.list||[]).forEach(o=>{if(o&&o.id&&!mm.has(o.id))order.push(o.id)});
 const list=[];
 order.forEach(id=>{
  const b=bm.get(id),m=mm.get(id),t=tm.get(id);
  if(m&&t){const r=mergeObject(b,m,t,pick(id));if(r.conf.length)report.conflicts.push({id,label:(m.label||t.label||m.t||''),keys:r.conf});if(!eq(r.v,m))report.changed++;list.push(r.v)}
  else if(m&&!t){ if(b&&eq(b,m)){report.removed++} // theirs deleted it, mine untouched
   else if(b){report.conflicts.push({id,label:m.label||m.t||'',keys:['(deleted by them, changed by you)']});if(pick(id)==='theirs')report.removed++;else list.push(m)}
   else list.push(m)}
  else if(t&&!m){ if(b&&eq(b,t)){/* I deleted it, they did not touch it */}
   else if(b){report.conflicts.push({id,label:t.label||t.t||'',keys:['(deleted by you, changed by them)']});if(pick(id)==='theirs'){list.push(t);report.added++}}
   else{list.push(t);report.added++}}});
 // scalar / whole-value parts of the project
 const out={};new Set([...OBJ_KEYS(B),...OBJ_KEYS(mine),...OBJ_KEYS(theirs)]).forEach(k=>{
  if(k==='list'||k==='sel')return;const r=mergeObject({x:B[k]},{x:mine[k]},{x:theirs[k]},prefer==='theirs'?'theirs':'mine');if(r.conf.length)report.conflicts.push({id:'*'+k,label:k,keys:[k]});if(r.v.x!==undefined)out[k]=r.v.x});
 // repair links broken by the merge
 const ids=new Set(list.map(o=>o.id));
 list.forEach((o,i)=>{
  if(o.pid&&!ids.has(o.pid)){list[i]={...o,pid:null};report.fixed.push((o.label||o.t)+': parent no longer exists, unparented')}
  if(o.skin&&o.skin.b&&o.skin.b.some(b=>!ids.has(b))){const c={...list[i]};delete c.skin;list[i]=c;report.fixed.push((o.label||o.t)+': bound bone missing, skin removed')}});
 out.list=list;out.sel=-1;if(!fin(out.count))out.count=Math.max(fin(mine.count)?mine.count:0,fin(theirs.count)?theirs.count:0);
 return{merged:out,report}}
function diffSummary(base,next){const r=merge3(base,next,base||{list:[]});return r}

/* ================= Macros (automation) ================= */
const OPS={
 add:{need:['type','name']},set:{need:['name']},key:{need:['names']},clearKeys:{need:['names']},seek:{need:['t']},remove:{need:['name']}};
const TYPES_OK=['box','sphere','cylinder','cone','torus','plane','point','sun','camera'];
const num3=a=>Array.isArray(a)&&a.length===3&&a.every(fin);
function cleanMacro(m){
 if(!m||!isStr(m.name)||!Array.isArray(m.steps))throw new Error('A macro needs a name and a list of steps.');
 if(m.steps.length>200)throw new Error('A macro can have at most 200 steps.');
 const steps=m.steps.map((s,i)=>{
  if(!s||!OPS[s.op])throw new Error('Step '+(i+1)+': unknown operation "'+(s&&s.op)+'". Use: '+Object.keys(OPS).join(', '));
  const o={op:s.op};
  if(s.op==='add'){if(!TYPES_OK.includes(s.type))throw new Error('Step '+(i+1)+': unknown shape "'+s.type+'".');o.type=s.type}
  if('name' in s){if(!isStr(s.name)||!s.name||s.name.length>40)throw new Error('Step '+(i+1)+': bad name.');o.name=s.name}
  if('names' in s){if(!Array.isArray(s.names)||!s.names.length||s.names.length>100||!s.names.every(n=>isStr(n)&&n.length<=40))throw new Error('Step '+(i+1)+': bad names list.');o.names=s.names.slice()}
  ['p','r','s'].forEach(k=>{if(k in s){if(!num3(s[k]))throw new Error('Step '+(i+1)+': "'+k+'" must be three numbers.');o[k]=s[k].slice()}});
  if('c' in s){if(!/^#[0-9a-f]{6}$/i.test(s.c))throw new Error('Step '+(i+1)+': colour must look like #ffa53d.');o.c=s.c}
  if('t' in s){if(!fin(s.t)||s.t<0||s.t>600)throw new Error('Step '+(i+1)+': time must be 0–600 seconds.');o.t=s.t}
  return o});
 const times=m.times===undefined?1:m.times;if(!Number.isInteger(times)||times<1||times>100)throw new Error('"times" must be a whole number from 1 to 100.');
 const step=m.step===undefined?[0,0,0]:m.step;if(!num3(step))throw new Error('"step" must be three numbers.');
 if(times*steps.length>2000)throw new Error('Too many steps in total (limit 2000).');
 return{name:clip_(m.name,40),steps,times,step}}
/* api: {objs(), create(type,name), apply(changes), keyFrame(names,t), clearKeys(name), seek(t), remove(name)} */
function runMacro(macro,api){
 const m=cleanMacro(macro);let done=0;const used=[];
 for(let k=0;k<m.times;k++){
  const off=m.step.map(v=>v*k),sfx=m.times>1?' '+(k+1):'',res=n=>used.includes(n+sfx)?n+sfx:n;
  for(const s of m.steps){
   const nm=s.name?(m.times>1&&s.op==='add'?s.name+sfx:s.name):null;
   if(s.op==='add'){api.create(s.type,nm);if(!api.objs()[nm])throw new Error('Could not create "'+nm+'": the name is already used or the object limit was reached.');used.push(nm);
    const pose={p:(s.p||[0,0,0]).map((v,i)=>v+off[i]),r:s.r||[0,0,0],s:s.s||[1,1,1],c:s.c||'#8ab4ff'};api.apply({[nm]:pose})}
   else if(s.op==='set'){const tn=res(s.name),cur=api.objs()[tn];if(!cur)throw new Error('No object named "'+s.name+'".');
    api.apply({[tn]:{p:s.p?s.p.map((v,i)=>v+off[i]):cur.p,r:s.r||cur.r,s:s.s||cur.s,c:s.c||cur.c,o:cur.o}})}
   else if(s.op==='key')api.keyFrame(s.names.map(res),s.t===undefined?api.time():s.t);
   else if(s.op==='clearKeys')s.names.forEach(n=>api.clearKeys(n));
   else if(s.op==='seek')api.seek(s.t);
   else if(s.op==='remove')api.remove(s.name);
   done++}}
 return{steps:done}}

/* ================= Device & performance ================= */
const TIERS={
 low:{label:'Low (saves memory)',pixelRatio:1,maxObjects:150,maxVerts:60000,maxSkinVerts:8000,note:'Keep scenes small; avoid 1080p export.'},
 mid:{label:'Medium',pixelRatio:1.5,maxObjects:400,maxVerts:200000,maxSkinVerts:20000,note:''},
 high:{label:'High',pixelRatio:2,maxObjects:700,maxVerts:600000,maxSkinVerts:30000,note:''}};
function profile(c){
 c=c||{};let tier='mid';const notes=[];
 const mem=fin(c.memoryGB)?c.memoryGB:null,cores=fin(c.cores)?c.cores:null;
 if(mem!==null&&mem<=2||cores!==null&&cores<=4)tier='low';
 else if(mem!==null&&mem>=6&&(cores===null||cores>=8))tier='high';
 if(c.lowMemoryMode)tier='low';
 if(mem===null)notes.push('This browser does not report device memory, so a medium profile is assumed.');
 if(!c.webCodecs)notes.push('MP4 export is not available here (no WebCodecs).');
 if(c.storageQuota&&c.storageUsage!==undefined&&c.storageQuota-c.storageUsage<50e6)notes.push('Less than 50 MB of storage is free: export a backup and delete old versions.');
 return{tier,...TIERS[tier],notes}}
function estimate(projectJson,prof){
 let o;try{o=typeof projectJson==='string'?JSON.parse(projectJson):projectJson}catch(e){throw new Error('Project data is not valid JSON.')}
 const list=Array.isArray(o&&o.list)?o.list:[];let verts=0,skinVerts=0,keys=0,bones=0;
 list.forEach(m=>{const v=m.mesh&&m.mesh.v?m.mesh.v.length/3:0;verts+=v;if(m.skin)skinVerts+=v;keys+=(m.k||[]).length+Object.values(m.lk||{}).reduce((a,b)=>a+(b||[]).length,0);if(m.t==='bone')bones++});
 const bytes=(typeof projectJson==='string'?projectJson:JSON.stringify(projectJson)).length;
 const warn=[];
 if(prof){if(list.length>prof.maxObjects)warn.push(list.length+' objects (profile limit '+prof.maxObjects+')');
  if(verts>prof.maxVerts)warn.push(verts+' imported/edited vertices (profile limit '+prof.maxVerts+')');
  if(skinVerts>prof.maxSkinVerts)warn.push(skinVerts+' skinned vertices (profile limit '+prof.maxSkinVerts+')');
  if(bytes>8e6)warn.push('project data is '+(bytes/1e6).toFixed(1)+' MB; undo history keeps up to 50 copies in memory')}
 return{objects:list.length,verts,skinVerts,keys,bones,bytes,warn}}
const RATIOS=[.75,1,1.5,2];
function monitor(opt){
 opt=opt||{};const target=opt.targetFps||30,win=opt.window||60;let buf=[],ratio=opt.ratio||1.5,cool=0;
 return{get ratio(){return ratio},
  push(dtMs){ // returns {ratio,changed} once per window
   if(!(dtMs>0)||dtMs>1000)return null;buf.push(dtMs);if(buf.length<win)return null;
   const avg=buf.reduce((a,b)=>a+b,0)/buf.length,fps=1000/avg;buf=[];if(cool>0){cool--;return{ratio,changed:false,fps}}
   const i=RATIOS.indexOf(ratio);let n=ratio;
   if(fps<target*.8&&i>0)n=RATIOS[i-1];else if(fps>target*1.8&&i<RATIOS.length-1&&(!opt.max||RATIOS[i+1]<=opt.max))n=RATIOS[i+1];
   const ch=n!==ratio;ratio=n;if(ch)cool=2;return{ratio,changed:ch,fps}}}}

/* ================= File formats ================= */
// PLY (ascii). meshes: [{v:[x,y,z,...], f:[a,b,c,...]}] -> one text file
function toPLY(meshes){
 const V=[],F=[];let off=0;
 meshes.forEach(m=>{for(let i=0;i<m.v.length;i++)V.push(+m.v[i]);for(let i=0;i<m.f.length;i+=3)F.push([m.f[i]+off,m.f[i+1]+off,m.f[i+2]+off]);off+=m.v.length/3});
 if(!V.length)throw new Error('Nothing to export.');
 const r=n=>String(Math.round(n*1e6)/1e6),L=['ply','format ascii 1.0','comment Studio export','element vertex '+V.length/3,'property float x','property float y','property float z','element face '+F.length,'property list uchar int vertex_indices','end_header'];
 for(let i=0;i<V.length;i+=3)L.push(r(V[i])+' '+r(V[i+1])+' '+r(V[i+2]));F.forEach(f=>L.push('3 '+f.join(' ')));return L.join('\n')+'\n'}
function parsePLY(text,maxVerts){
 maxVerts=maxVerts||200000;const lines=String(text).split(/\r?\n/);if(lines[0].trim()!=='ply')throw new Error('Not a PLY file.');
 let nv=0,nf=0,i=1,props=[],cur=null,ascii=false;
 for(;i<lines.length;i++){const l=lines[i].trim();if(l==='end_header'){i++;break}
  const p=l.split(/\s+/);if(p[0]==='format')ascii=p[1]==='ascii';
  if(p[0]==='element'){cur=p[1];if(cur==='vertex')nv=+p[2];if(cur==='face')nf=+p[2]}
  if(p[0]==='property'&&cur==='vertex')props.push(p[p.length-1])}
 if(!ascii)throw new Error('Only ASCII PLY files are supported (binary PLY is not).');
 if(!(nv>0)||nv>maxVerts)throw new Error('The file has '+nv+' vertices; the limit is '+maxVerts+'.');
 const xi=props.indexOf('x'),yi=props.indexOf('y'),zi=props.indexOf('z');if(xi<0||yi<0||zi<0)throw new Error('The PLY file has no x/y/z.');
 const v=[],f=[];
 for(let k=0;k<nv;k++){const p=(lines[i++]||'').trim().split(/\s+/).map(Number);const a=[p[xi],p[yi],p[zi]];if(!a.every(fin))throw new Error('Bad vertex on line '+i);v.push(...a)}
 for(let k=0;k<nf;k++){const p=(lines[i++]||'').trim().split(/\s+/).map(Number);if(!p.every(fin)||p[0]<3||p.length<p[0]+1)throw new Error('Bad face on line '+i);
  const idx=p.slice(1,1+p[0]);if(idx.some(x=>x<0||x>=nv||!Number.isInteger(x)))throw new Error('Face refers to a missing vertex (line '+i+').');for(let t=1;t<idx.length-1;t++)f.push(idx[0],idx[t],idx[t+1])}
 if(!f.length)throw new Error('The PLY file has no faces.');
 return{v,f}}

// Quaternion helpers (same as rig.js, copied so this file has no dependency)
const qm=(a,b)=>[a[3]*b[0]+a[0]*b[3]+a[1]*b[2]-a[2]*b[1],a[3]*b[1]-a[0]*b[2]+a[1]*b[3]+a[2]*b[0],a[3]*b[2]+a[0]*b[1]-a[1]*b[0]+a[2]*b[3],a[3]*b[3]-a[0]*b[0]-a[1]*b[1]-a[2]*b[2]];
const qa=(ax,ang)=>{const s=Math.sin(ang/2);return[ax[0]*s,ax[1]*s,ax[2]*s,Math.cos(ang/2)]};
function qe(q){const n=Math.hypot(...q)||1,[x,y,z,w]=q.map(v=>v/n),m11=1-2*(y*y+z*z),m12=2*(x*y-z*w),m13=2*(x*z+y*w),m23=2*(y*z-x*w),m33=1-2*(x*x+y*y),ey=Math.asin(Math.max(-1,Math.min(1,m13)));
 return Math.abs(m13)<.9999999?[Math.atan2(-m23,m33),ey,Math.atan2(-m12,m11)]:[Math.atan2(2*(y*z+x*w),1-2*(x*x+z*z)),ey,0]}
const AX={X:[1,0,0],Y:[0,1,0],Z:[0,0,1]};
/* BVH. rig: {bones:[{name,parent,head,dir,len}]} (rest, world-aligned). frames: [{deltas:{name:quat}, root:[x,y,z] offset}] */
function toBVH(rig,frames,fps){
 if(!frames.length)throw new Error('No frames to export.');
 const B=rig.bones,kids=B.map(()=>[]);B.forEach((b,i)=>{if(b.parent>=0)kids[b.parent].push(i)});
 const safe=n=>String(n).replace(/[^A-Za-z0-9_]/g,'_'),r=n=>(Math.round(n*1e6)/1e6).toString(),out=['HIERARCHY'],order=[];
 const walk=(i,d)=>{const b=B[i],ind='  '.repeat(d),off=b.parent<0?b.head:b.head.map((v,k)=>v-B[b.parent].head[k]);order.push(i);
  out.push(ind+(b.parent<0?'ROOT ':'JOINT ')+safe(b.name),ind+'{',ind+'  OFFSET '+off.map(r).join(' '));
  out.push(ind+'  CHANNELS '+(b.parent<0?'6 Xposition Yposition Zposition ':'3 ')+'Xrotation Yrotation Zrotation');
  if(!kids[i].length)out.push(ind+'  End Site',ind+'  {',ind+'    OFFSET '+b.dir.map(v=>r(v*b.len)).join(' '),ind+'  }');
  kids[i].forEach(k=>walk(k,d+1));out.push(ind+'}')};
 walk(0,0);
 out.push('MOTION','Frames: '+frames.length,'Frame Time: '+(1/fps).toFixed(7));
 const D=180/Math.PI;
 frames.forEach(f=>{const row=[];order.forEach(i=>{const b=B[i];if(b.parent<0)row.push(...b.head.map((v,k)=>r(v+((f.root||[0,0,0])[k]||0))));
  const q=(f.deltas&&f.deltas[b.name])||[0,0,0,1],e=qe(q);row.push(...e.map(a=>r(a*D)))});out.push(row.join(' '))});
 return out.join('\n')+'\n'}
function parseBVH(text,limits){
 limits=limits||{};const maxJ=limits.joints||200,maxF=limits.frames||1500;
 const tok=String(text).replace(/\r/g,'').split(/\s+/).filter(Boolean);let p=0;
 const next=()=>{if(p>=tok.length)throw new Error('The BVH file ended unexpectedly.');return tok[p++]};
 if(next()!=='HIERARCHY')throw new Error('Not a BVH file.');
 const joints=[];
 const joint=(parent)=>{
  const name=next();if(joints.length>=maxJ)throw new Error('More than '+maxJ+' joints.');
  if(next()!=='{')throw new Error('Expected { after '+name);
  const j={name,parent,offset:[0,0,0],channels:[]};joints.push(j);const me=joints.length-1;
  while(true){const t=next();
   if(t==='OFFSET'){j.offset=[+next(),+next(),+next()];if(!j.offset.every(fin))throw new Error('Bad OFFSET in '+name)}
   else if(t==='CHANNELS'){const n=+next();if(!(n>=0&&n<=6))throw new Error('Bad channel count');j.channels=[];for(let i=0;i<n;i++)j.channels.push(next())}
   else if(t==='JOINT')joint(me);
   else if(t==='End'){next();if(next()!=='{')throw new Error('Bad End Site');while(next()!=='}');}
   else if(t==='}')return;
   else throw new Error('Unexpected "'+t+'" in '+name)}};
 const t0=next();if(t0!=='ROOT')throw new Error('Expected ROOT.');joint(-1);
 if(next()!=='MOTION')throw new Error('Missing MOTION section.');
 if(next()!=='Frames:')throw new Error('Missing Frames:');const nf=+next();
 if(next()!=='Frame'||next()!=='Time:')throw new Error('Missing Frame Time:');const ft=+next();
 if(!Number.isInteger(nf)||nf<1||nf>maxF)throw new Error('The file has '+nf+' frames; the limit is '+maxF+'.');if(!(ft>0))throw new Error('Bad frame time.');
 const per=joints.reduce((a,j)=>a+j.channels.length,0),data=[];
 for(let f=0;f<nf;f++){const row=[];for(let k=0;k<per;k++){const v=+next();if(!fin(v))throw new Error('Bad number in frame '+(f+1));row.push(v)}data.push(row)}
 return{joints,frames:nf,frameTime:ft,fps:1/ft,data}}
/* frame -> {jointName:quat}, root position (as in the file) */
function bvhFrame(bvh,f){
 const row=bvh.data[f],out={};let k=0,root=null;
 bvh.joints.forEach(j=>{let q=[0,0,0,1],pos=[0,0,0],has=false;
  j.channels.forEach(c=>{const v=row[k++],ax=c[0],kind=c.slice(1);
   if(kind==='position'){pos['XYZ'.indexOf(ax)]=v;has=true}
   else if(kind==='rotation')q=qm(q,qa(AX[ax],v*Math.PI/180))});
  out[j.name]=q;if(j.parent<0&&has)root=pos});
 return{deltas:out,root}}

/* Studio animation clip (portable between projects) */
function toClip(name,fps,frames){return JSON.stringify({format:'studio-clip',v:1,name:clip_(name,40),fps,frames:frames.map((f,i)=>({t:fin(f.t)?f.t:i/fps,root:f.root,d:Object.fromEntries(Object.entries(f.deltas).map(([k,q])=>[k,q.map(v=>Math.round(v*1e6)/1e6)]))}))})}
function parseClip(text){
 let o;try{o=JSON.parse(text)}catch(e){throw new Error('Not a JSON file.')}
 if(!o||o.format!=='studio-clip'||o.v!==1)throw new Error('This is not a Studio animation clip.');
 if(!fin(o.fps)||o.fps<1||o.fps>120||!Array.isArray(o.frames)||!o.frames.length||o.frames.length>1500)throw new Error('The clip has an invalid frame rate or frame count.');
 o.frames.forEach((f,i)=>{if(!f||!fin(f.t)||!f.d||typeof f.d!=='object'||!(f.root===undefined||num3(f.root)))throw new Error('Bad frame '+(i+1));
  Object.entries(f.d).forEach(([k,q])=>{if(!Array.isArray(q)||q.length!==4||!q.every(fin))throw new Error('Bad rotation for '+k+' in frame '+(i+1))})});
 return{name:clip_(o.name,40),fps:o.fps,frames:o.frames.map(f=>({t:f.t,root:f.root||[0,0,0],deltas:f.d}))}}

/* ================= Render job planning ================= */
function planJobs(o){
 const fps=o.fps,a=Math.round(o.start*fps),b=Math.round(o.end*fps),total=b-a;
 if(!(fps>0)||!(total>0))throw new Error('The frame range is empty.');
 let n=o.chunks?Math.floor(o.chunks):Math.ceil(total/(o.framesPerChunk||120));n=Math.max(1,Math.min(n,total,500));
 const base=Math.floor(total/n),extra=total%n,jobs=[];let f=a;
 for(let i=0;i<n;i++){const len=base+(i<extra?1:0);jobs.push({id:i+1,name:'part_'+String(i+1).padStart(3,'0'),startFrame:f,endFrame:f+len,startSec:f/fps,endSec:(f+len)/fps,frames:len});f+=len}
 const m={format:'studio-render-plan',v:1,project:clip_(o.project,60),fps,width:o.width,height:o.height,codec:o.codec||'h264',container:o.container||'mp4',totalFrames:total,jobs,
  merge:o.container==='zip'||o.container==='png'?'Unzip every part into one folder: frames keep their global numbers (frame_00001 …), so nothing needs renaming.':
   'Join the parts in order with ffmpeg:  printf "file \'%s\'\\n" part_*.mp4 > list.txt && ffmpeg -f concat -safe 0 -i list.txt -c copy movie.mp4  (all parts must use the same resolution, fps and codec).'};
 return m}
function checkPlan(p,start,end,fps){ // used by tests and before export
 let next=Math.round(start*fps);for(const j of p.jobs){if(j.startFrame!==next||j.endFrame<=j.startFrame)return false;next=j.endFrame}return next===Math.round(end*fps)}

const Pro={Pipeline,merge3,diffSummary,mergeObject,cleanMacro,runMacro,TIERS,profile,estimate,monitor,toPLY,parsePLY,toBVH,parseBVH,bvhFrame,toClip,parseClip,planJobs,checkPlan};
g.Pro=Pro;if(typeof module!=='undefined')module.exports=Pro;
})(typeof window!=='undefined'?window:globalThis);
