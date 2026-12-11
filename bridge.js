/* AI bridge UI: export a project briefing for an AI, check and preview an AI reply, apply with approval, roll back. */
(function(){
'use strict';
const $=s=>document.querySelector(s),C=window.BridgeCore;
let checked=null,busy=false;
const el=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e};
/* ---------- export ---------- */
async function buildExport(){
 const st=await CodeAccess.state(),sum=StudioAPI.summary();
 const text=C.buildContext({projectName:Foundation.projectName(),fps:sum.fps,dur:sum.dur,range:sum.range,camera:sum.camera,objects:sum.objects,
  includeScripts:$('#bscripts').checked,files:st.files,current:st.current,hist:st.hist,runs:st.runs,request:$('#breq').value.trim()});
 $('#bout').value=text;$('#binfo').textContent=text.length.toLocaleString()+' characters (about '+Math.round(text.length/4).toLocaleString()+' tokens). Paste it into your AI chat.';
 return text}
async function copy(text,box,okMsg){
 try{await navigator.clipboard.writeText(text);return okMsg}
 catch(_){box.focus();box.select();try{if(document.execCommand('copy'))return okMsg}catch(__){}return'Copy was blocked. The text is selected: long-press it and choose Copy.'}}
/* ---------- checking an AI reply ---------- */
function withWorker(fn){
 const url=URL.createObjectURL(new Blob([window.SandboxSource],{type:'text/javascript'})),w=new Worker(url);URL.revokeObjectURL(url);
 let id=0;const pend=new Map();
 w.onmessage=e=>{const p=pend.get(e.data.id);if(p){pend.delete(e.data.id);clearTimeout(p.t);p.res(e.data)}};
 const send=(msg,limit)=>new Promise((res,rej)=>{const i=++id,t=setTimeout(()=>{pend.delete(i);rej(new Error('Took longer than '+limit+' ms (endless loop?)'))},limit);pend.set(i,{res,t});w.postMessage({id:i,...msg})});
 return fn(send).finally(()=>w.terminate())}
async function dryRun(files){
 return withWorker(async send=>{
  const fps=StudioAPI.fps(),objs=JSON.parse(JSON.stringify(StudioAPI.objs())),cam=StudioAPI.cameraState();
  const rep={touched:new Set(),created:0,meshes:0,camera:0,logs:[],frames:0,bad:0,ms:0,hasUpdate:false,error:null};
  const absorb=r=>{
   Object.entries(r.changes||{}).forEach(([n,c])=>{if(![...c.p,...c.r,...c.s].every(Number.isFinite)||![...c.p,...c.s].every(x=>Math.abs(x)<1e4)){rep.bad++;return}rep.touched.add(n);objs[n]={...(objs[n]||{}),...c}});
   (r.creates||[]).forEach(c=>{rep.created++;objs[c.name]=objs[c.name]||{p:[0,0,0],r:[0,0,0],s:[1,1,1],c:'#8ab4ff',o:1}});
   rep.meshes+=(r.meshes||[]).length;if(r.camera)rep.camera++;(r.logs||[]).forEach(l=>{if(rep.logs.length<6)rep.logs.push(l)})};
  try{
   let r=await send({type:'load',files,t:0,frame:0,objs,cam,params:{},fps},3000);
   if(r.type==='error')throw Object.assign(new Error(r.message),{line:r.line});
   absorb(r);rep.hasUpdate=r.hasUpdate;
   const N=Math.min(60,Math.round(fps*2.5));
   if(r.hasUpdate)for(let i=0;i<N;i++){const t0=performance.now();r=await send({type:'frame',t:i/fps,dt:1/fps,frame:i,objs,cam,params:{},fps},2000);rep.ms+=performance.now()-t0;
    if(r.type==='error')throw Object.assign(new Error(r.message),{line:r.line,frame:i});absorb(r);rep.frames++}
  }catch(e){rep.error={message:e.message,line:e.line,frame:e.frame}}
  return rep})}
async function syntax(files){return withWorker(async send=>{const r=await send({type:'check',files},2000);return r.errors})}
async function check(){
 const out=$('#bres');out.textContent='Checking…';$('#bapply').disabled=true;$('#bok').checked=false;checked=null;
 const st=await CodeAccess.state(),parsed=C.parseReply($('#bin').value,st.current);
 out.textContent='';
 const problems=[...parsed.problems];
 if(parsed.notes)out.appendChild(el('div','note','AI notes: '+parsed.notes));
 problems.forEach(p=>out.appendChild(el('div','warn',p)));
 if(!parsed.files.length){out.appendChild(el('div','bad','Nothing to import.'));return}
 const merged=st.files.map(f=>({...f}));
 const items=parsed.files.map(f=>{
  const old=st.files.find(x=>x.name===f.name),i=merged.findIndex(x=>x.name===f.name);
  if(i>=0)merged[i]={name:f.name,code:f.code};else merged.push({name:f.name,code:f.code});
  const ops=C.diffLines(old?old.code:'',f.code),stat=C.diffStats(ops);
  return{...f,status:!old?'new':old.code===f.code?'unchanged':'changed',ops,stat,compat:C.checkCompat(f.code)}});
 const syn=await syntax(parsed.files.map(f=>({name:f.name,code:f.code})));
 let blocking=0;
 items.forEach(it=>{
  const card=el('div','bfile'),sx=syn.filter(e=>e.file===it.name);
  card.appendChild(el('b','',it.name+' — '+it.status+(it.status!=='unchanged'?'  (+'+it.stat.added+' −'+it.stat.removed+')':'')));
  sx.forEach(e=>{blocking++;card.appendChild(el('div','bad','Syntax error'+(e.line?' near line '+e.line:'')+': '+e.message))});
  it.compat.errors.forEach(e=>{blocking++;card.appendChild(el('div','bad','Line '+e.line+': '+e.msg))});
  it.compat.warnings.forEach(w=>card.appendChild(el('div','warn','Line '+w.line+': '+w.msg)));
  if(!sx.length&&!it.compat.errors.length&&!it.compat.warnings.length)card.appendChild(el('div','okk','API check passed.'));
  const d=el('details');d.appendChild(el('summary','','Show changes'));
  const pre=el('div','diff');C.diffText(it.ops,2).forEach(o=>pre.appendChild(el('div','d'+(o.t==='+'?'a':o.t==='-'?'r':o.t==='…'?'s':'c'),(o.t==='…'?'… ':o.t+' ')+o.s)));
  d.appendChild(pre);card.appendChild(d);out.appendChild(card)});
 let dry=null;
 if(!syn.length){
  const box=el('div','bfile');box.appendChild(el('b','','Trial run (nothing in your scene is changed)'));out.appendChild(box);
  dry=await dryRun(merged);
  if(dry.error){blocking++;box.appendChild(el('div','bad','The script failed'+(dry.error.frame!==undefined?' on frame '+dry.error.frame:' while loading')+(dry.error.line?' (line '+dry.error.line+')':'')+': '+dry.error.message))}
  else{
   box.appendChild(el('div','',dry.hasUpdate?'Ran '+dry.frames+' frames, about '+(dry.ms/Math.max(1,dry.frames)).toFixed(1)+' ms each.':'The script has no onFrame function, so it only runs once.'));
   box.appendChild(el('div','','Objects it would change: '+(dry.touched.size?[...dry.touched].slice(0,8).join(', ')+(dry.touched.size>8?' … ('+dry.touched.size+')':''):'none')));
   box.appendChild(el('div','','New objects: '+dry.created+' · meshes: '+dry.meshes+' · camera moves: '+dry.camera));
   if(dry.logs.length)box.appendChild(el('div','dim','Log: '+dry.logs.join(' | ')));
   if(dry.bad)box.appendChild(el('div','warn',dry.bad+' invalid value(s) would be dropped.'));
   if(dry.hasUpdate&&dry.ms/Math.max(1,dry.frames)>30)box.appendChild(el('div','warn','This looks slow for a phone.'))}}
 checked={files:parsed.files.map(f=>({name:f.name,code:f.code})),blocking};
 out.appendChild(el('div',blocking?'bad':'okk',blocking?blocking+' problem(s) must be fixed before applying. Use "Copy problem report" and send it back to the AI.':'Ready. Review the changes, tick the box and press Apply.'));
 checked.report=items.flatMap(it=>[...syn.filter(e=>e.file===it.name).map(e=>it.name+(e.line?' line '+e.line:'')+': '+e.message),...it.compat.errors.map(e=>it.name+' line '+e.line+': '+e.msg)]).concat(dry&&dry.error?['Trial run failed: '+dry.error.message+(dry.error.line?' (line '+dry.error.line+')':'')]:[]);
 updateApply()}
function updateApply(){$('#bapply').disabled=!(checked&&checked.blocking===0&&$('#bok').checked);$('#bfix').hidden=!(checked&&checked.blocking>0)}
async function lastInfo(){const st=await CodeAccess.state(),l=st.lastImport;$('#blast').textContent=l?'Last import: '+new Date(l.at).toLocaleString()+' ('+l.files.map(f=>f.name).join(', ')+')':'No import yet.';$('#broll').disabled=!l}
/* ---------- wiring ---------- */
function tab(t){document.querySelectorAll('[data-bt]').forEach(b=>b.classList.toggle('on',b.dataset.bt===t));$('#bexp').hidden=t!=='exp';$('#bimp').hidden=t!=='imp';if(t==='exp')buildExport();else lastInfo()}
document.querySelectorAll('[data-bt]').forEach(b=>b.onclick=()=>tab(b.dataset.bt));
$('#pbridge').onclick=async()=>{$('#bridgeDlg').showModal();tab('exp')};
$('#bclose').onclick=()=>$('#bridgeDlg').close();
$('#breq').oninput=$('#bscripts').onchange=()=>buildExport();
$('#bcopy').onclick=async()=>{const t=await buildExport();$('#bmsg').textContent=await copy(t,$('#bout'),'Copied. Now paste it into your AI chat.')};
$('#bshare').onclick=async()=>{const t=await buildExport();if(!navigator.share)return $('#bmsg').textContent='Share is not available in this browser. Use Copy.';
 try{await navigator.share({title:'3D Studio project',text:t})}catch(e){if(e.name!=='AbortError')$('#bmsg').textContent='Could not share: '+e.message}};
$('#bdown').onclick=async()=>{const t=await buildExport(),a=document.createElement('a');a.href=URL.createObjectURL(new Blob([t],{type:'text/plain'}));a.download='studio-context.txt';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)};
$('#bpaste').onclick=async()=>{try{$('#bin').value=await navigator.clipboard.readText();$('#bmsg2').textContent=''}catch(_){$('#bmsg2').textContent='The browser did not allow reading the clipboard. Long-press the box and choose Paste.'}};
$('#bcheck').onclick=async()=>{if(busy)return;busy=true;try{await check()}catch(e){$('#bres').textContent='Check failed: '+e.message}busy=false};
$('#bok').onchange=updateApply;
$('#bfix').onclick=async()=>{if(!checked)return;const t='Your code has these problems. Please reply again with the corrected complete files in the same format:\n'+checked.report.map(x=>'- '+x).join('\n');$('#bmsg2').textContent=await copy(t,$('#bin'),'Problem report copied. Paste it to the AI.')};
$('#bapply').onclick=async()=>{
 if(!checked||checked.blocking||!$('#bok').checked)return;
 if(!confirm('Apply '+checked.files.length+' file(s) to the project? The old versions are saved and you can undo this import.'))return;
 await CodeAccess.apply(checked.files,'AI import');checked=null;$('#bapply').disabled=true;$('#bok').checked=false;
 $('#bres').textContent='Applied. Nothing was run. Open Code and press Run when you are ready.';lastInfo()};
$('#broll').onclick=async()=>{if(!confirm('Undo the last import and restore the previous script files?'))return;const r=await CodeAccess.rollback();$('#bres').textContent=r?'Rolled back: '+r.files.map(f=>f.name).join(', '):'Nothing to undo.';lastInfo()};
})();
