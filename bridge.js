/* AI bridge: sends project context to any AI, reads its reply, checks it, shows a diff, applies only what you approve.
   Part 1 (makeBridge) is pure logic and is tested in Node. Part 2 is the dialog. Nothing is ever run automatically. */
(function(g){
'use strict';
const Core=typeof BridgeCore!=='undefined'?BridgeCore:require('./bridgecore.js');
const MAX_FILES=20;
function makeBridge(host){
 async function context(request,includeScripts){
  await host.ready();
  const st=await host.state(),d=host.files();
  return Core.buildContext(Object.assign({},st,{files:d.files,current:d.current,hist:d.hist,runs:d.runs,includeScripts:includeScripts!==false,request:request||''}))}
 async function plan(reply){
  await host.ready();host.sync();
  const cur=host.files(),parsed=Core.parseReply(reply,cur.current),have=new Map(cur.files.map(f=>[f.name,f.code])),items=[];
  let syn=[];
  if(parsed.files.length){try{syn=await host.check(parsed.files.map(f=>({name:f.name,code:f.code})))}catch(e){parsed.problems.push('The syntax check could not run ('+e.message+'). Check the code carefully before you run it.')}}
  const finalNames=new Set([...have.keys(),...parsed.files.map(f=>f.name)]);
  for(const f of parsed.files){
   const old=have.has(f.name)?have.get(f.name):null,ops=Core.diffLines(old||'',f.code),stats=Core.diffStats(ops);
   const syntax=syn.filter(e=>e.file===f.name),compat=Core.checkCompat(f.code),same=old!==null&&old===f.code;
   const status=same?'same':syntax.length?'syntax':compat.errors.length?'compat':'ok';
   const notes=[];
   for(const m of f.code.matchAll(/\brequire\(\s*["']([\w./-]+)["']\s*\)/g)){let n=m[1].split('/').pop();if(!/\.js$/.test(n))n+='.js';if(!finalNames.has(n))notes.push('Loads "'+n+'" with require(), but there is no such file in the project or in this reply.')}
   items.push({name:f.name,isNew:old===null,code:f.code,old,ops,stats,shown:Core.diffText(ops,2),syntax,compat,notes:[...new Set(notes)],status,guessed:!!f.guessed,selected:status==='ok'})}
  const adding=items.filter(i=>i.isNew&&i.status!=='syntax').length;
  if(cur.files.length+adding>MAX_FILES)parsed.problems.push('Applying every new file would pass the limit of '+MAX_FILES+' files in a project.');
  return{items,notes:parsed.notes,problems:parsed.problems}}
 async function apply(pl,names){
  await host.ready();host.sync();
  const sel=pl.items.filter(i=>names.includes(i.name)&&i.status!=='syntax'&&i.status!=='same');
  if(!sel.length)return{applied:[]};
  const files=host.files().files,before=sel.map(i=>{const f=files.find(x=>x.name===i.name);return{name:i.name,code:f?f.code:null}});
  if(files.length+before.filter(b=>b.code===null).length>MAX_FILES)throw new Error('This would pass the limit of '+MAX_FILES+' files.');
  for(const i of sel){const f=files.find(x=>x.name===i.name);if(f){host.snapshot(f);f.code=i.code}else files.push({name:i.name,code:i.code})}
  sel.forEach(i=>host.snapshot(files.find(f=>f.name===i.name)));
  host.setImport({at:host.now(),before});host.persist();host.refresh();
  return{applied:sel.map(i=>i.name)}}
 async function undo(){
  await host.ready();const imp=host.getImport();if(!imp)return null;host.sync();
  const files=host.files().files;
  imp.before.forEach(b=>{const i=files.findIndex(f=>f.name===b.name);
   if(b.code===null){if(i>=0)files.splice(i,1)}
   else if(i>=0){host.snapshot(files[i]);files[i].code=b.code}else files.push({name:b.name,code:b.code})});
  if(!files.length)files.push({name:'main.js',code:'// main.js\n'});
  host.setImport(null);host.persist();host.refresh();return imp.before.map(b=>b.name)}
 return{context,plan,apply,undo,hasImport:()=>!!host.getImport()}}
g.makeBridge=makeBridge;
if(typeof module!=='undefined')module.exports={makeBridge};
if(typeof document==='undefined'||!document.querySelector('#cbridge'))return;

/* ---------- dialog ---------- */
const $=s=>document.querySelector(s),P=window.CodePanel;
const h=(tag,props,...kids)=>{const e=document.createElement(tag);Object.entries(props||{}).forEach(([k,v])=>{if(k==='text')e.textContent=v;else if(k==='class')e.className=v;else if(k.startsWith('on'))e[k]=v;else if(v!==false&&v!==undefined)e.setAttribute(k,v===true?'':v)});kids.flat().forEach(c=>c!=null&&e.append(c));return e};
const host={
 ready:()=>P.ready(),sync:()=>P.sync(),snapshot:f=>P.snapshot(f),persist:()=>P.persist(),refresh:()=>P.refresh(),check:files=>P.check(files),now:()=>Date.now(),
 getImport:()=>(P.data&&P.data.lastImport)||null,setImport:v=>{if(v)P.data.lastImport=v;else delete P.data.lastImport},
 files(){const d=P.data,names=new Set(d.files.map(f=>f.name)),hist={};Object.keys(d.hist||{}).forEach(n=>{if(names.has(n))hist[n]=d.hist[n]});return{files:d.files,current:P.current(),hist,runs:d.runs||[]}},
 async state(){const S=window.StudioAPI;return{projectName:window.Foundation&&Foundation.projectName?Foundation.projectName():'Project',dur:S.dur?S.dur():(Number($('#dur').value)||5),fps:S.fps(),range:S.range(),camera:S.cameraState(),objects:S.describe?S.describe():[]}}};
const B=makeBridge(host);
let current=null,built=false;
const say=(m,bad)=>{const s=$('#brstatus');s.textContent=m;s.className=bad?'bad':''};
function build(){
 if(built)return;built=true;const b=$('#bridgebody');
 b.append(
  h('b',{text:'1. Send your project to an AI'}),
  h('div',{class:'dim',text:'Works with any chatbot (Claude, ChatGPT, Gemini…). The text lists the real Studio functions, so the AI does not invent any.'}),
  h('label',{},'What should the AI do? ',h('textarea',{id:'brq',rows:'3',placeholder:'Example: make the cubes bounce and add a speed slider',autocapitalize:'off'})),
  h('label',{},h('input',{type:'checkbox',id:'brs',checked:true}),' Include my scripts'),
  h('div',{class:'cbar'},h('button',{id:'brcopy',text:'Copy for AI'}),h('button',{id:'brshow',text:'Show text'})),
  h('div',{id:'brinfo',class:'dim'}),h('pre',{id:'brctx',hidden:true}),
  h('b',{text:'2. Paste the AI’s reply'}),
  h('textarea',{id:'brin',rows:'6',placeholder:'Paste the whole reply here. Code blocks must look like: ```js file: main.js',autocapitalize:'off',spellcheck:'false'}),
  h('div',{class:'cbar'},h('button',{id:'brpaste',text:'Paste'}),h('button',{id:'brcheck',text:'Check reply'})),
  h('div',{id:'brplan'}),
  h('div',{class:'cbar'},h('button',{id:'brapply',text:'Apply selected files',disabled:true})),
  h('div',{class:'dim',text:'Nothing runs until you press Run in the code panel.'}),
  h('div',{id:'brstatus',role:'status'}));
 $('#brcopy').onclick=copy;$('#brshow').onclick=async()=>{const t=await text();const p=$('#brctx');p.textContent=t;p.hidden=!p.hidden};
 $('#brpaste').onclick=async()=>{try{$('#brin').value=await navigator.clipboard.readText();say('Pasted.')}catch(_){say('This browser blocked clipboard reading. Press and hold in the box, then choose Paste.',true)}};
 $('#brcheck').onclick=check;$('#brapply').onclick=apply;
 $('#bundo').onclick=undo;$('#bclose').onclick=()=>$('#bridgeDlg').close()}
const text=()=>B.context($('#brq').value,$('#brs').checked);
async function copy(){
 try{const t=await text();$('#brinfo').textContent=t.length.toLocaleString()+' characters, about '+Math.round(t.length/4).toLocaleString()+' tokens';
  try{await navigator.clipboard.writeText(t);say('Copied. Paste it into your AI chat.')}
  catch(_){const p=$('#brctx');p.textContent=t;p.hidden=false;const r=document.createRange();r.selectNodeContents(p);const s=getSelection();s.removeAllRanges();s.addRange(r);say('Could not copy automatically. The text is selected below: copy it by hand.',true)}}
 catch(e){say(e.message,true)}}
const cap=(l,n)=>l.length>n?l.slice(0,n).concat([{t:'…',s:(l.length-n)+' more lines'}]):l;
function diffEl(lines){const pre=h('pre',{class:'bdiff'});cap(lines,250).forEach(o=>pre.append(h('div',{class:o.t==='+'?'add':o.t==='-'?'del':o.t==='…'?'skip':'',text:(o.t==='…'?'':o.t+' ')+o.s})));return pre}
const LABEL={ok:'ready',same:'no changes',syntax:'syntax error, cannot apply',compat:'uses things Studio does not have'};
function render(pl){
 const box=$('#brplan');box.textContent='';
 if(pl.notes)box.append(h('div',{class:'dim',text:'AI notes: '+pl.notes}));
 pl.problems.forEach(p=>box.append(h('div',{class:'bad',text:p})));
 pl.items.forEach(it=>{
  const cb=h('input',{type:'checkbox'});cb.checked=it.selected;cb.disabled=it.status==='syntax'||it.status==='same';
  cb.onchange=()=>{it.selected=cb.checked;refreshApply()};
  const det=h('div',{hidden:true});
  it.syntax.forEach(e=>det.append(h('div',{class:'bad',text:'Syntax'+(e.line?' (line '+e.line+')':'')+': '+e.message})));
  it.compat.errors.forEach(e=>det.append(h('div',{class:'bad',text:'Line '+e.line+': '+e.msg})));
  it.compat.warnings.forEach(e=>det.append(h('div',{class:'warn',text:'Line '+e.line+': '+e.msg})));
  it.notes.forEach(n=>det.append(h('div',{class:'warn',text:n})));
  if(it.guessed)det.append(h('div',{class:'warn',text:'The AI gave no file name, so this replaces the file you have open.'}));
  det.append(diffEl(it.shown));
  const head=h('div',{class:'row bcard'},cb,h('span',{text:it.name+(it.isNew?' (new)':'')+'   +'+it.stats.added+' −'+it.stats.removed+'   '+LABEL[it.status]}),
   h('button',{text:'Changes',onclick:()=>{det.hidden=!det.hidden}}));
  box.append(head,det);
  if(it.status!=='ok'&&it.status!=='same'||it.compat.warnings.length||it.notes.length)det.hidden=false});
 refreshApply()}
function refreshApply(){$('#brapply').disabled=!current||!current.items.some(i=>i.selected);$('#bundo').disabled=!B.hasImport()}
async function check(){
 try{say('Checking…');current=null;$('#brplan').textContent='';
  current=await B.plan($('#brin').value);render(current);
  const n=current.items.length;say(n?n+' file(s) found. Tick the ones to apply, look at Changes, then Apply.':'No usable files found.',!n)}
 catch(e){say(e.message,true)}}
async function apply(){
 if(!current)return;const sel=current.items.filter(i=>i.selected),risky=sel.filter(i=>i.status==='compat');
 if(risky.length&&!confirm(risky.map(i=>i.name).join(', ')+' use(s) functions Studio does not have and will probably fail when run. Apply anyway?'))return;
 try{const r=await B.apply(current,sel.map(i=>i.name));
  current=null;$('#brplan').textContent='';say('Applied: '+r.applied.join(', ')+'. Nothing was run. Press Run when you are ready, or Undo last import to go back.');refreshApply()}
 catch(e){say(e.message,true)}}
async function undo(){
 if(!B.hasImport())return;if(!confirm('Put the files back the way they were before the last import?'))return;
 try{const n=await B.undo();say('Restored: '+(n||[]).join(', ')+'.');refreshApply()}catch(e){say(e.message,true)}}
$('#cbridge').onclick=async()=>{
 try{await P.ready();P.sync();build();$('#bridgeDlg').showModal();current=null;$('#brplan').textContent='';say('');refreshApply()}
 catch(e){alert('Could not open the AI bridge: '+e.message)}};
})(typeof window==='undefined'?globalThis:window);
