/* Phase 11: "Pro tools" dialog. Glue between pro.js / plugins.js and the app. Each tab only calls things that exist. */
(function(g){
'use strict';
const $=s=>document.querySelector(s);
let dlg=null,tabs={},msg=null,cfg={lowMemory:false,adapt:false},mon=null,state={pipe:null,merge:null};
const el=(tag,props,kids)=>{const e=document.createElement(tag);Object.assign(e,props||{});(kids||[]).forEach(k=>e.appendChild(typeof k==='string'?document.createTextNode(k):k));return e};
const say=t=>{if(msg)msg.textContent=t;const s=$('#status');if(s)s.textContent=String(t).slice(0,120)};
const fail=e=>say(e&&e.message?e.message:String(e));
const btn=(t,fn)=>{const b=el('button',{textContent:t});b.onclick=async()=>{try{await fn()}catch(e){fail(e)}};return b};
const row=(...k)=>el('div',{className:'crow'},k);
const note=t=>el('p',{className:'cnote',textContent:t});
const field=(label,input)=>el('label',{textContent:label+' '},[input]);
const sel=(list)=>{const s=el('select');list.forEach(([v,t])=>s.appendChild(el('option',{value:v,textContent:t})));return s};
const pid=()=>Foundation.projectId();
const meta={get:k=>Foundation.metaGet(k),put:(k,v)=>Foundation.metaPut(k,v)};
function download(name,data,type){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([data],{type:type||'application/octet-stream'}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000)}
function pickFile(accept){return new Promise((res,rej)=>{const i=el('input',{type:'file',accept});i.onchange=()=>i.files[0]?res(i.files[0]):rej(new Error('No file chosen.'));i.click()})}
const readText=async(f,max)=>{if(f.size>(max||20e6))throw new Error('File is larger than '+Math.round((max||20e6)/1e6)+' MB.');return f.text()};
const safeName=n=>String(n||'project').replace(/[^A-Za-z0-9 ._-]/g,'').trim().slice(0,40)||'project';
const H=()=>window.StudioHost;

/* ---------- Pipeline ---------- */
function pipeTab(){
 const root=el('div'),list=el('div',{className:'plist'}),sum=el('div',{className:'cnote'}),title=el('input',{placeholder:'Task, scene or shot name'}),kind=sel(Pro.Pipeline.KINDS.map(k=>[k,k])),who=el('input',{placeholder:'Assigned to',size:10}),due=el('input',{type:'date'});
 const save=()=>meta.put('pipe:'+pid(),state.pipe);
 const draw=()=>{const p=state.pipe;list.textContent='';const today=new Date().toISOString().slice(0,10),s=Pro.Pipeline.summary(p,today);
  sum.textContent=s.total?s.percent+'% done · '+Pro.Pipeline.STATUS.map(k=>k+' '+s.counts[k]).join(' · ')+(s.overdue.length?' · OVERDUE: '+s.overdue.join(', '):''):'No tasks yet.';
  p.tasks.forEach(t=>{const st=sel(Pro.Pipeline.STATUS.map(k=>[k,k]));st.value=t.status;st.onchange=async()=>{try{Pro.Pipeline.setStatus(p,t.id,st.value,Date.now());await save();draw()}catch(e){fail(e)}};
   list.appendChild(el('div',{className:'crow'},[el('b',{textContent:t.kind+': '+t.title}),el('span',{textContent:(t.who?' · '+t.who:'')+(t.due?' · due '+t.due:'')}),st,btn('Delete',async()=>{if(!confirm('Delete "'+t.title+'"?'))return;Pro.Pipeline.remove(p,t.id,Date.now());await save();draw()})]))});
  const lg=p.log.slice(-5).reverse().map(l=>new Date(l.t).toLocaleString()+' — '+l.msg).join('\n');list.appendChild(el('pre',{className:'cnote',textContent:lg||''}))};
 root.append(note('Track scenes, shots and assets for this project. Saved with the project in this browser (not inside the scene file).'),sum,
  row(title,kind,who,due,btn('Add',async()=>{Pro.Pipeline.add(state.pipe,{title:title.value,kind:kind.value,who:who.value,due:due.value},Date.now());title.value='';await save();draw()})),list,
  row(btn('Export tracker (.json)',()=>download('pipeline-'+safeName(Foundation.projectName())+'.json',JSON.stringify(state.pipe,null,1),'application/json')),
   btn('Import tracker',async()=>{const f=await pickFile('.json');const p=Pro.Pipeline.clean(JSON.parse(await readText(f,2e6)));if(!confirm('Replace the tracker with '+p.tasks.length+' tasks from this file?'))return;state.pipe=p;await save();draw()})));
 root.refresh=async()=>{state.pipe=Pro.Pipeline.clean(await meta.get('pipe:'+pid()));draw()};return root}

/* ---------- Merge ---------- */
function sceneJsonOf(text){const o=JSON.parse(text);
 if(o&&o.format==='studio3d'){const sc=o.scenes&&o.scenes[o.active];return sc?sc.data:o.data}
 return text}
function mergeTab(){
 const root=el('div'),out=el('div');
 root.append(note('Work together without a server: send the shared file to a friend, they edit and send it back, and you merge. Objects are matched by id, so edits to different objects or different properties combine automatically; real clashes are listed for you to decide.'),
  row(btn('Save shared copy',async()=>{await Foundation.metaPut('collabbase:'+pid(),H().projectJson());download(safeName(Foundation.projectName())+'-share.json',await Foundation.pack(),'application/json');say('Shared copy saved. It is remembered as the common starting point for the next merge.')}),
   btn('Merge a returned file…',async()=>{
    const f=await pickFile('.json'),theirsText=sceneJsonOf(await readText(f)),theirs=JSON.parse(Foundation.check(theirsText)),mine=JSON.parse(H().projectJson());
    const baseText=await meta.get('collabbase:'+pid()),base=baseText?JSON.parse(baseText):null;
    state.merge={base,mine,theirs,choice:{}};drawMerge(out,!base)})),out);return root}
function drawMerge(out,noBase){
 const m=state.merge,r=Pro.merge3(m.base,m.mine,m.theirs,m.choice);out.textContent='';
 out.append(el('p',{className:'cnote',textContent:(noBase?'No saved starting point was found, so every difference counts as a possible clash. ':'')+'Result: '+r.report.added+' added, '+r.report.removed+' removed, '+r.report.changed+' changed, '+r.report.conflicts.length+' clashes.'}));
 r.report.conflicts.forEach(c=>{const s=sel([['mine','Keep mine'],['theirs','Take theirs']]);s.value=m.choice[c.id]||'mine';s.onchange=()=>{m.choice[c.id]=s.value;drawMerge(out,noBase)};out.appendChild(row(el('span',{textContent:(c.label||c.id)+' — '+c.keys.join(', ')}),s))});
 r.report.fixed.forEach(t=>out.appendChild(el('p',{className:'cnote',textContent:'Repaired: '+t})));
 out.appendChild(row(btn('Apply merge',async()=>{const text=Foundation.check(JSON.stringify(r.merged));if(!confirm('Replace the open scene with the merged result? You can undo it.'))return;H().loadProject(text);await Foundation.metaPut('collabbase:'+pid(),H().projectJson());say('Merged. Use Undo to go back.');out.textContent=''})))}

/* ---------- Plugins ---------- */
function apiForPlugins(){return{objs:()=>StudioAPI.objs(),create:(t,n)=>StudioAPI.create(t,n),apply:c=>StudioAPI.apply(c)}}
function pluginTab(){
 const root=el('div'),list=el('div');
 const load=async()=>{const a=await meta.get('plugins');return Array.isArray(a)?a:[]};
 const draw=async()=>{list.textContent='';const all=await load();if(!all.length)list.appendChild(note('No plugins installed.'));
  all.forEach(p=>list.appendChild(el('div',{className:'crow'},[el('b',{textContent:p.name+' '+p.version}),el('span',{className:'cnote',textContent:'can: '+(p.perms.length?p.perms.join(', '):'nothing')}),
   btn('Run',async()=>{H().remember();say('Running…');const r=await Plugins.run(p,apiForPlugins());H().commit();say(r.ok?'Plugin finished ('+r.calls+' calls).'+(r.logs.length?' '+r.logs.join(' | '):''):r.error)}),
   btn('Export',()=>download(p.id+'.plugin.json',JSON.stringify(p,null,1),'application/json')),
   btn('Remove',async()=>{if(!confirm('Remove plugin "'+p.name+'"?'))return;await meta.put('plugins',(await load()).filter(x=>x.id!==p.id));draw()})])))};
 const install=async raw=>{const p=Plugins.validate(raw);
  if(!confirm('Install "'+p.name+'" '+p.version+'?\nIt runs in a sandbox and will be allowed to:\n'+(p.perms.length?p.perms.map(x=>'• '+Plugins.PERMS[x]).join('\n'):'• nothing (it can only write to the log)')+'\n\nOnly install plugins you trust.'))return;
  const all=(await load()).filter(x=>x.id!==p.id);all.push(p);if(all.length>20)throw new Error('At most 20 plugins can be installed.');await meta.put('plugins',all);draw();say('Installed '+p.name+'.')};
 root.append(note('Plugins are small scripts that run in a sandbox and can only use the permissions you approve. They stop after 4 seconds. This limits mistakes and casual misuse; it is not a guarantee against a determined attacker.'),
  row(btn('Install example plugin',()=>install(Plugins.EXAMPLE)),btn('Install from file…',async()=>install(JSON.parse(await readText(await pickFile('.json'),200000))))),list);
 root.refresh=draw;return root}

/* ---------- Macros ---------- */
const MACRO_EXAMPLE={name:'Block row',times:5,step:[1.5,0,0],steps:[{op:'add',type:'box',name:'Block',p:[0,.5,0],c:'#ffa53d'},{op:'key',names:['Block'],t:0}]};
function macroTab(){
 const root=el('div'),ta=el('textarea',{rows:9,spellcheck:false,value:JSON.stringify(MACRO_EXAMPLE,null,1)}),list=el('div');
 ta.style.cssText='width:100%;box-sizing:border-box;font-family:monospace;font-size:12px';
 const parse=()=>Pro.cleanMacro(JSON.parse(ta.value));
 const api=()=>({objs:()=>StudioAPI.objs(),create:(t,n)=>StudioAPI.create(t,n),apply:c=>StudioAPI.apply(c),keyFrame:(n,t)=>StudioAPI.keyFrame(n,t),clearKeys:n=>StudioAPI.clearKeys(n),seek:t=>StudioAPI.seek(t),remove:n=>H().removeByLabel(n),time:()=>StudioAPI.time()});
 const load=async()=>{const a=await meta.get('macros');return Array.isArray(a)?a:[]};
 const draw=async()=>{list.textContent='';(await load()).forEach(m=>list.appendChild(row(el('b',{textContent:m.name+' ('+m.steps.length+' steps ×'+m.times+')'}),btn('Load',()=>{ta.value=JSON.stringify(m,null,1)}),btn('Delete',async()=>{await meta.put('macros',(await load()).filter(x=>x.name!==m.name));draw()}))))};
 root.append(note('A macro is a list of steps (add, set, key, clearKeys, seek, remove) that can repeat with an offset. Shapes: box sphere cylinder cone torus plane point sun camera.'),ta,
  row(btn('Check',()=>{const m=parse();say('Macro is valid: '+m.steps.length+' steps × '+m.times+'.')}),
   btn('Run on this scene',()=>{const m=parse();H().remember();const r=Pro.runMacro(m,api());H().commit();say('Ran '+r.steps+' steps. Use Undo to revert.')}),
   btn('Run on every scene',async()=>{const m=parse(),n=await Foundation.sceneCount();if(!confirm('Run "'+m.name+'" on all '+n+' scenes?'))return;
    for(let i=0;i<n;i++){await Foundation.openScene(i);H().remember();Pro.runMacro(m,api());H().commit()}await Foundation.openScene(0);say('Ran on '+n+' scenes.')}),
   btn('Save macro',async()=>{const m=parse(),a=(await load()).filter(x=>x.name!==m.name);a.push(m);if(a.length>30)throw new Error('At most 30 macros.');await meta.put('macros',a);draw();say('Saved "'+m.name+'".')})),list);
 root.refresh=draw;return root}

/* ---------- Device & performance ---------- */
async function caps(){
 const c={memoryGB:navigator.deviceMemory,cores:navigator.hardwareConcurrency,webCodecs:typeof VideoEncoder!=='undefined',lowMemoryMode:cfg.lowMemory};
 try{const e=await navigator.storage.estimate();c.storageQuota=e.quota;c.storageUsage=e.usage}catch(_){}
 try{if(navigator.getBattery){const b=await navigator.getBattery();c.battery=Math.round(b.level*100)+'%'+(b.charging?' (charging)':'')}}catch(_){}return c}
function deviceTab(){
 const root=el('div'),out=el('pre',{className:'cnote'}),lm=el('input',{type:'checkbox'}),ad=el('input',{type:'checkbox'});
 const draw=async()=>{const c=await caps(),p=Pro.profile(c),e=Pro.estimate(H().projectJson(),p);
  out.textContent=['Device: '+(c.memoryGB?c.memoryGB+' GB memory':'memory unknown')+', '+(c.cores||'?')+' cores'+(c.battery?', battery '+c.battery:''),
   c.storageQuota?'Storage: '+(c.storageUsage/1e6).toFixed(0)+' MB used of '+(c.storageQuota/1e6).toFixed(0)+' MB':'Storage: unknown','MP4 export: '+(c.webCodecs?'available':'not available'),
   'Profile: '+p.label+' (render scale up to '+p.pixelRatio+')','Project: '+e.objects+' objects, '+e.verts+' mesh vertices, '+e.keys+' keys, '+e.bones+' bones, '+(e.bytes/1e3).toFixed(0)+' KB',
   ...p.notes,...e.warn.map(w=>'⚠ '+w),p.note].filter(Boolean).join('\n')};
 lm.onchange=async()=>{cfg.lowMemory=lm.checked;await meta.put('proconf',cfg);applyQuality();draw()};
 ad.onchange=async()=>{cfg.adapt=ad.checked;await meta.put('proconf',cfg);mon=null;say(cfg.adapt?'Automatic quality is on: the render scale follows your frame rate.':'Automatic quality is off.')};
 root.append(note('Shows what this phone reports and warns when a project is heavy. Browsers hide some values, so treat them as hints. Android Chrome rounds device memory to a few steps.'),out,
  row(el('label',{textContent:'Low-memory mode '},[lm]),el('label',{textContent:'Adapt quality to frame rate '},[ad]),btn('Refresh',draw),btn('Apply profile quality',async()=>{const p=Pro.profile(await caps());Foundation.api.quality(p.pixelRatio);say('Render scale set to '+p.pixelRatio+'.')})));
 root.refresh=async()=>{lm.checked=cfg.lowMemory;ad.checked=cfg.adapt;await draw()};return root}
async function applyQuality(){const p=Pro.profile(await caps());Foundation.api.quality(cfg.lowMemory?1:p.pixelRatio)}
function frame(now){ // called every animation frame by app.js
 if(!cfg.adapt||!window.Foundation)return;
 if(!frame.last){frame.last=now;return}
 const dt=now-frame.last;frame.last=now;
 if(!mon)mon=Pro.monitor({targetFps:30,window:90,ratio:1.5,max:cfg.lowMemory?1:2});
 const r=mon.push(dt);if(r&&r.changed)try{Foundation.api.quality(r.ratio);say('Render scale '+r.ratio+' ('+Math.round(r.fps)+' fps)')}catch(_){}}

/* ---------- Formats ---------- */
function rigPick(){const s=H().sel(),r=(s&&Character.rigOf(s))||Character.rigs()[0];if(!r)throw new Error('Add a rig first (Character dialog).');return r}
function meshWorld(m){ // vertices in world space for a mesh item (own maths, so it also works for skinned meshes)
 const pos=H().positions(m);if(!pos)throw new Error('"'+(m.userData.label||m.userData.t)+'" has no mesh data.');
 const w=Character.worldOf(m),M=Rig.mFromTRS(w.pos,w.q,w.s),v=[];
 for(let i=0;i<pos.length;i+=3){const x=pos[i],y=pos[i+1],z=pos[i+2];v.push(M[0]*x+M[4]*y+M[8]*z+M[12],M[1]*x+M[5]*y+M[9]*z+M[13],M[2]*x+M[6]*y+M[10]*z+M[14])}
 let f=H().indices(m);if(!f){f=[];for(let i=0;i<v.length/3;i++)f.push(i)}return{v,f}}
function formatsTab(){
 const root=el('div');
 root.append(note('PLY: simple mesh format (ASCII only). BVH: skeleton animation that Blender and most mocap tools read; Studio humanoid rigs are exported in a T-pose. Clip: Studio\'s own portable animation file.'),
  row(btn('Export selected mesh (PLY)',()=>{const m=H().sel();if(!m||m.userData.t==='bone'||m.userData.cam||m.userData.light)throw new Error('Select a mesh object first.');download(safeName(m.userData.label||'mesh')+'.ply',Pro.toPLY([meshWorld(m)]),'text/plain');say('PLY saved (positions are in world space; materials are not stored).')}),
   btn('Import PLY',async()=>{const f=await pickFile('.ply'),d=Pro.parsePLY(await readText(f,30e6));H().remember();StudioAPI.mesh(safeName(f.name.replace(/\.ply$/i,'')),d);H().commit();say('Imported '+d.v.length/3+' vertices.')})),
  row(btn('Export rig animation (BVH)',()=>{const r=rigPick(),c=Character.sampleClip(r,{every:1});download(safeName(r.name)+'.bvh',Pro.toBVH(r.built,c.frames,c.fps),'text/plain');say('BVH saved: '+c.frames.length+' frames at '+c.fps+' fps.')}),
   btn('Import BVH to rig',async()=>{const r=rigPick(),b=Pro.parseBVH(await readText(await pickFile('.bvh'),20e6));
    if(b.fps!==H().fps()&&!confirm('The file runs at '+Math.round(b.fps)+' fps, the project at '+H().fps()+' fps. Times are kept; continue?'))return;
    const clip={hip:b.joints[0].offset[1],frames:b.data.map((_,i)=>{const f=Pro.bvhFrame(b,i);return{t:i*b.frameTime,deltas:f.deltas,root:f.root?[f.root[0]-b.joints[0].offset[0],f.root[1]-b.joints[0].offset[1],f.root[2]-b.joints[0].offset[2]]:[0,0,0]}})};
    const res=Character.applyClip(r,clip);if(!res.cancelled)say('Applied '+res.keys+' frames on '+res.mapped+' matching bones. BVH files should start in a T-pose like Studio rigs.')})),
  row(btn('Export clip (JSON)',()=>{const r=rigPick(),c=Character.sampleClip(r,{every:1});download(safeName(r.name)+'.clip.json',Pro.toClip(r.name,c.fps,c.frames),'application/json');say('Clip saved.')}),
   btn('Import clip to rig',async()=>{const r=rigPick(),c=Pro.parseClip(await readText(await pickFile('.json'),30e6)),res=Character.applyClip(r,c);if(!res.cancelled)say('Applied '+res.keys+' frames on '+res.mapped+' bones.')})));
 return root}

/* ---------- Render plan ---------- */
function renderTab(){
 const root=el('div'),chunks=el('input',{type:'number',value:4,min:1,max:500}),preset=sel(VideoExport.PRESETS.map(p=>[p.id,p.id+' ('+p.w+'×'+p.h+')'])),cont=sel([['mp4','MP4 parts'],['zip','PNG images']]),out=el('pre',{className:'cnote'}),job=sel([['1','—']]);
 let plan=null;
 const make=()=>{const[rs,re]=StudioAPI.range(),pr=VideoExport.PRESETS.find(p=>p.id===preset.value);
  plan=Pro.planJobs({start:rs,end:re,fps:StudioAPI.fps(),chunks:+chunks.value||1,width:pr.w,height:pr.h,project:Foundation.projectName(),container:cont.value});
  job.textContent='';plan.jobs.forEach(j=>job.appendChild(el('option',{value:j.id,textContent:j.name+' (frames '+(j.startFrame+1)+'–'+j.endFrame+')'})));
  out.textContent=plan.jobs.length+' parts, '+plan.totalFrames+' frames in total.\n'+plan.merge;return plan};
 root.append(note('Splits the playback range into parts. Render each part on this phone (set it as the range, then use Export video) or hand the package to a render machine. Studio does not include a farm renderer: the package holds the project, the plan and instructions.'),
  row(field('Parts',chunks),preset,cont,btn('Make plan',()=>{make()})),out,
  row(btn('Save plan (.json)',()=>{make();download('render-plan.json',JSON.stringify(plan,null,1),'application/json')}),
   btn('Save package (.zip)',async()=>{make();const enc=new TextEncoder(),files={'render-plan.json':enc.encode(JSON.stringify(plan,null,1)),'project.json':enc.encode(await Foundation.pack()),
     'README.txt':enc.encode('Studio render package\n\n1. Open project.json in Studio (Projects > Import) on the machine that will render.\n2. For each job in render-plan.json set Start/End to startSec/endSec and use Export video with the resolution and fps in the plan.\n3. Join the parts:\n'+plan.merge+'\n')};
    download(safeName(Foundation.projectName())+'-render-package.zip',fflate.zipSync(files,{level:6}),'application/zip');say('Package saved.')})),
  row(field('Part',job),btn('Use as playback range',()=>{if(!plan)make();const j=plan.jobs.find(x=>String(x.id)===job.value);if(!j)throw new Error('Make a plan first.');H().setRange(j.startSec,j.endSec);say('Playback range set to '+j.startSec.toFixed(2)+'–'+j.endSec.toFixed(2)+' s. Open File > Export video to render this part.')})));
 return root}

/* ---------- dialog ---------- */
const TABS=[['Pipeline',pipeTab],['Merge',mergeTab],['Plugins',pluginTab],['Macros',macroTab],['Device',deviceTab],['Formats',formatsTab],['Render plan',renderTab]];
function build(){
 dlg=$('#proDlg');if(!dlg)return;dlg.textContent='';msg=el('div',{className:'cmsg',role:'status'});
 const bar=el('div',{className:'crow'}),body=el('div');
 TABS.forEach(([name,make])=>{const pane=make();pane.hidden=true;tabs[name]=pane;body.appendChild(pane);
  bar.appendChild(btn(name,async()=>{Object.keys(tabs).forEach(k=>tabs[k].hidden=k!==name);if(pane.refresh)await pane.refresh()}))});
 dlg.append(el('h2',{textContent:'Pro tools'}),bar,body,msg,row(btn('Close',()=>dlg.close())));tabs.Pipeline.hidden=false}
async function open(){
 if(!dlg)build();if(!dlg)return;
 try{Object.assign(cfg,await meta.get('proconf')||{})}catch(_){}
 if(!dlg.open)dlg.showModal();if(tabs.Pipeline&&!tabs.Pipeline.hidden)await tabs.Pipeline.refresh()}
async function init(){
 const b=$('#ppro');if(b)b.onclick=()=>open().catch(fail);
 setTimeout(async()=>{try{Object.assign(cfg,await meta.get('proconf')||{});if(cfg.lowMemory)applyQuality()}catch(_){}},1500)}
g.ProUI={init,open,frame,cfg:()=>cfg};
init();
})(window);
