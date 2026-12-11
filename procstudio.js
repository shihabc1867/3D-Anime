/* Procedural Studio UI: generators, geometry-nodes editor, asset library. Logic lives in procgen.js. */
(function(){
'use strict';
const $=s=>document.querySelector(s),P=window.Procgen;
const el=(t,c,x)=>{const e=document.createElement(t);if(c)e.className=c;if(x!==undefined)e.textContent=x;return e};
let tab='gen',kind='gen',cur={name:'tree',seed:4,p:{}},graph={seed:1,nodes:[]},lib=[],replaceGid=null,counter=0;
const gidNew=()=>'g'+Date.now().toString(36)+(++counter);
const status=(m,bad)=>{const s=$('#psmsg');s.textContent=m;s.className=bad?'bad':'dim'};
const spec=()=>kind==='gen'?{type:'gen',name:cur.name,seed:cur.seed,p:{...cur.p,seed:cur.seed}}:{type:'graph',seed:graph.seed,nodes:graph.nodes};
const origin=()=>{const c=StudioAPI.cameraState().target;return[c[0],0,c[2]]};
function loadSpec(s){
 const v=P.validateSpec(s);if(v.error)return status(v.error,true);
 if(v.spec.type==='gen'){tab='gen';cur={name:v.spec.name,seed:v.spec.seed,p:{...v.spec.p}}}else{tab='nodes';graph={seed:v.spec.seed,nodes:JSON.parse(JSON.stringify(v.spec.nodes))}}
 render()}
function info(){
 try{const r=P.generate(spec()),t=r.tris;return{ok:true,text:t.toLocaleString()+' triangles in '+r.parts.length+' part(s)'+(t>30000?' — heavy for a phone':'')+'. Checksum '+P.checksum(r.parts)}}
 catch(e){return{ok:false,text:e.message}}}
function place(replace){
 let r;try{r=P.generate(spec())}catch(e){return status(e.message,true)}
 const label=kind==='gen'?P.GEN[cur.name].label:'Nodes',gid=replace&&replaceGid?replaceGid:gidNew();
 if(replace&&replaceGid)StudioAPI.replaceGenerated(gid,r.parts,r.spec,label);else StudioAPI.addGenerated(r.parts,gid,r.spec,label,origin());
 replaceGid=gid;status((replace?'Replaced: ':'Added: ')+r.tris.toLocaleString()+' triangles. Use Undo to remove.');render()}
/* ---------- controls ---------- */
function control(box,label,sch,val,on){
 const l=el('label','lk');
 if(sch[0]==='e'){const s=el('select');sch[1].forEach(o=>{const x=el('option','',o);x.value=o;s.appendChild(x)});s.value=val;s.onchange=()=>on(s.value);l.append(label+' ',s)}
 else{const i=el('input');i.type='range';i.min=sch[1];i.max=sch[2];i.step=sch[4]||(sch[2]-sch[1])/100;i.value=val;const o=el('output','',String(+(+val).toFixed(2)));i.oninput=()=>{o.textContent=String(+(+i.value).toFixed(2))};i.onchange=()=>on(+i.value);l.append(label+' ',i,o)}
 box.appendChild(l)}
function seedRow(box,get,set){
 const l=el('label','lk'),i=el('input');i.type='number';i.min=0;i.max=99999;i.value=get();i.onchange=()=>{set(Math.max(0,Math.min(99999,Math.round(+i.value||0))));render()};
 const d=el('button','','Random seed');d.onclick=()=>{set(Math.floor(Math.random()*100000));render()};l.append('Seed ',i,d);box.appendChild(l)}
function genTab(box){
 const cats={nature:[],cosmic:[]};Object.entries(P.GEN).forEach(([k,g])=>cats[g.cat].push([k,g.label]));
 const l=el('label','lk'),s=el('select');
 [['nature','Nature'],['cosmic','Cosmic']].forEach(([c,n])=>{const og=el('optgroup');og.label=n;cats[c].forEach(([k,t])=>{const o=el('option','',t);o.value=k;og.appendChild(o)});s.appendChild(og)});
 s.value=cur.name;s.onchange=()=>{cur={name:s.value,seed:cur.seed,p:P.defaults(P.GEN[s.value].params)};replaceGid=null;render()};l.append('Generator ',s);box.appendChild(l);
 const sch=P.GEN[cur.name].params;cur.p=P.sanitize(sch,cur.p);
 Object.entries(sch).forEach(([k,sc])=>{if(k==='seed')return;control(box,sc[5],sc,cur.p[k],v=>{cur.p[k]=v;render()})});
 seedRow(box,()=>cur.seed,v=>{cur.seed=v})}
function nodesTab(box){
 if(!graph.nodes.length)graph.nodes=JSON.parse(JSON.stringify(P.PRESETS.find(p=>p.spec.type==='graph').spec.nodes));
 const v=P.validateGraph(graph.nodes);
 graph.nodes.forEach((n,i)=>{
  const spec=P.NODES[n.t],card=el('div','gnode'),head=el('div','ghead');head.appendChild(el('b','',(i+1)+'. '+n.t));
  const del=el('button','','Remove');del.onclick=()=>{if(graph.nodes.length>1&&i<graph.nodes.length-1&&!confirm('Later nodes may read this one. Remove anyway?'))return;
   graph.nodes.splice(i,1);graph.nodes.forEach((m,j)=>{for(const k of Object.keys(P.NODES[m.t]))if(P.NODES[m.t][k][0]==='r'&&m[k]>=i)m[k]=Math.max(0,m[k]-1)});render()};head.appendChild(del);card.appendChild(head);
  Object.entries(spec).forEach(([k,sc])=>{
   if(sc[0]==='r'){const l=el('label','lk'),s=el('select');for(let j=0;j<i;j++){const o=el('option','','node '+(j+1)+' ('+graph.nodes[j].t+')');o.value=j;s.appendChild(o)}s.value=Number.isInteger(n[k])?n[k]:i-1;n[k]=Number(s.value);s.onchange=()=>{n[k]=Number(s.value);render()};l.append(k+' ('+sc[1]+') ',s);card.appendChild(l)}
   else if(sc[0]==='g'){const gs=P.GEN[n.name].params;n.p=P.sanitize(gs,n.p);Object.entries(gs).forEach(([pk,ps])=>{if(pk==='seed')return;control(card,ps[5],ps,n.p[pk],val=>{n.p[pk]=val;render()})})}
   else if(sc[0]==='c'){const l=el('label','lk'),i2=el('input');i2.type='color';i2.value=n[k]||sc[1];i2.onchange=()=>{n[k]=i2.value;render()};l.append(k+' ',i2);card.appendChild(l)}
   else if(sc[0]==='e')control(card,k,sc,n[k]===undefined?sc[2]:n[k],val=>{n[k]=val;if(n.t==='gen'&&k==='name')n.p=P.defaults(P.GEN[val].params);render()});
   else control(card,k,[sc[0],sc[1],sc[2],sc[3],sc[4]||(sc[2]-sc[1])/100],n[k]===undefined?sc[3]:n[k],val=>{n[k]=val;render()})});
  box.appendChild(card)});
 const add=el('select');add.appendChild(el('option','','+ Add node…'));Object.keys(P.NODES).forEach(k=>{const o=el('option','',k);o.value=k;add.appendChild(o)});
 add.onchange=()=>{if(!add.value)return;if(graph.nodes.length>=P.MAX_NODES)return alert('At most '+P.MAX_NODES+' nodes.');graph.nodes.push({t:add.value});render()};box.appendChild(add);
 if(v.error)box.appendChild(el('div','bad',v.error));
 seedRow(box,()=>graph.seed,s=>{graph.seed=s})}
/* ---------- library ---------- */
async function loadLib(){try{lib=(await Foundation.metaGet('procLib'))||[]}catch(_){lib=[]}}
const saveLib=()=>Foundation.metaPut('procLib',lib).catch(e=>status('Could not save the library: '+e.message,true));
function row(box,name,btns){const d=el('div','row');d.appendChild(el('span','',name));btns.forEach(([t,f])=>{const b=el('button','',t);b.onclick=f;d.appendChild(b)});box.appendChild(d)}
function libTab(box){
 const save=el('div','row'),inp=el('input');inp.placeholder='Name for the current asset';const b=el('button','','Save current');
 b.onclick=async()=>{const n=inp.value.trim().slice(0,40);if(!n)return status('Type a name first.',true);const v=P.validateSpec(spec());if(v.error)return status(v.error,true);
  try{P.generate(v.spec)}catch(e){return status('Fix this first, it does not generate: '+e.message,true)}
  if(lib.length>=100)return status('The library is full (100 items).',true);lib.push({name:n,spec:v.spec});await saveLib();status('Saved "'+n+'" with seed '+v.spec.seed+'.');render()};
 save.append(inp,b);box.appendChild(save);
 box.appendChild(el('b','','My assets ('+lib.length+')'));
 if(!lib.length)box.appendChild(el('div','dim','Nothing saved yet.'));
 lib.forEach((it,i)=>row(box,it.name+'  ·  seed '+it.spec.seed,[
  ['Edit',()=>{replaceGid=null;loadSpec(it.spec)}],['Add',()=>{loadSpec(it.spec);place(false)}],
  ['Delete',async()=>{if(!confirm('Delete "'+it.name+'" from the library?'))return;lib.splice(i,1);await saveLib();render()}]]));
 const io=el('div','row'),ex=el('button','','Export library'),im=el('button','','Import library');
 ex.onclick=()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify({format:'studio3d-assets',v:1,items:lib},null,1)],{type:'application/json'}));a.download='assets.studio.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)};
 im.onclick=()=>$('#psfile').click();io.append(ex,im);box.appendChild(io);
 box.appendChild(el('b','','Built-in presets'));
 P.PRESETS.forEach(p=>row(box,p.name,[['Edit',()=>{replaceGid=null;loadSpec(p.spec)}],['Add',()=>{loadSpec(p.spec);place(false)}]]))}
$('#psfile').onchange=async e=>{
 const f=e.target.files[0];e.target.value='';if(!f)return;
 try{if(f.size>1e6)throw new Error('The file is larger than 1 MB.');let o;try{o=JSON.parse(await f.text())}catch(_){throw new Error('This is not an asset library file.')}
  if(o.format!=='studio3d-assets'||!Array.isArray(o.items))throw new Error('This is not an asset library file.');
  let n=0,bad=0;o.items.slice(0,100).forEach(it=>{const v=it&&typeof it.name==='string'?P.validateSpec(it.spec):{error:1};if(v.error||lib.length>=100){bad++;return}lib.push({name:it.name.slice(0,40),spec:v.spec});n++});
  await saveLib();status('Imported '+n+' asset(s)'+(bad?', skipped '+bad+' invalid':'')+'.');render()}catch(err){status('Import failed: '+err.message,true)}};
/* ---------- dialog ---------- */
function render(){
 if(tab!=='lib')kind=tab;
 document.querySelectorAll('[data-pt]').forEach(b=>b.classList.toggle('on',b.dataset.pt===tab||(b.dataset.pt==='lib'&&tab==='lib')));
 const box=$('#psbody');box.textContent='';
 if(tab==='gen')genTab(box);else if(tab==='nodes')nodesTab(box);else libTab(box);
 const act=tab!=='lib';$('#psacts').hidden=!act;
 if(act){const i=info(),t=$('#psinfo');t.textContent=i.text;t.className=i.ok?'dim':'bad';$('#psadd').disabled=!i.ok;$('#psrep').disabled=!i.ok||!replaceGid;$('#psrep').hidden=!replaceGid}}
function open(){
 const sel=StudioCore.sel();
 if(sel&&sel.userData.gen){replaceGid=sel.userData.gen.gid;loadSpec(sel.userData.gen.spec)}else replaceGid=null;
 if(!cur.p||!Object.keys(cur.p).length)cur.p=P.defaults(P.GEN[cur.name].params);
 loadLib().then(()=>{render();$('#procDlg').showModal()})}
document.querySelectorAll('[data-pt]').forEach(b=>b.onclick=()=>{tab=b.dataset.pt;render()});
$('#pproc').onclick=open;$('#psclose').onclick=()=>$('#procDlg').close();
$('#psadd').onclick=()=>place(false);$('#psrep').onclick=()=>place(true);
window.ProcStudio={spec,loadSpec,place};
})();
