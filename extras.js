(function(){
'use strict';
const $=s=>document.querySelector(s);
let token='',auto=null,busy=false;
async function autoTick(){
 if(!auto||busy)return;busy=true;
 try{
  const F=Foundation;if(F.projectId()!==auto.project)throw new Error('Project changed');
  const content=await F.pack(),g=await gh('/'+auto.id,'GET');
  if(g.updated_at!==auto.stamp){
   if(content!==auto.content)throw new Error('Both this phone and the cloud changed. Nothing was overwritten. Use Backup, then Download.');
   const f=g.files['project.studio.json'];
   await F.restore(f.truncated?await (await fetch(f.raw_url,{cache:'no-store'})).text():f.content);
   auto.project=F.projectId();auto.stamp=g.updated_at;auto.content=await F.pack();return}
  if(content===auto.content)return;
  auto.stamp=(await gh('/'+auto.id,'PATCH',{files:{'project.studio.json':{content}}})).updated_at;auto.content=content;
 }catch(e){auto=null;alert('Auto sync stopped: '+e.message)}finally{busy=false}}
setInterval(autoTick,60000);
function panel(){$('#list').textContent='';if(!$('#panel').open)$('#panel').showModal()}
function row(label,actions){
 const d=document.createElement('div');d.className='row';
 const s=document.createElement('span');s.textContent=label;d.appendChild(s);
 actions.forEach(([t,fn])=>{const b=document.createElement('button');b.textContent=t;b.onclick=()=>Promise.resolve().then(fn).catch(e=>alert('Error: '+e.message));d.appendChild(b)});
 $('#list').appendChild(d)}
async function assets(){
 const F=Foundation,list=await F.metaGet('assets')||[];panel();
 row('Asset library',[['Save selected object',async()=>{
  const o=F.api.selected();if(!o)return alert('Select an object first.');
  const name=prompt('Asset name');if(!name)return;
  list.push({name,o});await F.metaPut('assets',list);await assets()}]]);
 list.forEach((a,i)=>row(a.name,[
  ['Add',()=>{F.api.add(a.o);$('#panel').close()}],
  ['Delete',async()=>{if(!confirm('Delete this asset?'))return;list.splice(i,1);await F.metaPut('assets',list);await assets()}]]))}
async function settings(){
 const F=Foundation,c=F.config;panel();
 const item=(label,key,min,max)=>row(label+': '+c[key],[['Change',async()=>{
  const v=Number(prompt(label+' ('+min+'–'+max+')',c[key]));
  if(!Number.isInteger(v)||v<min||v>max)return;
  c[key]=v;await F.metaPut('config',c);F.api.quality(c.quality);await settings()}]]);
 item('Render quality','quality',1,2);item('Auto version (minutes)','minutes',1,60);item('Maximum versions','keep',5,100)}
async function gh(path,method,body){
 const r=await fetch('https://api.github.com/gists'+path,{method,cache:'no-store',headers:{Authorization:'Bearer '+token,Accept:'application/vnd.github+json'},body:body&&JSON.stringify(body)});
 if(!r.ok)throw new Error('GitHub '+r.status);return r.json()}
function auth(){token=token||prompt('GitHub token (gist scope only; not saved)')||'';return !!token}
async function cloud(){
 const F=Foundation;let id=await F.metaGet('gist')||'';panel();
 row('Cloud (optional): Gist '+(id||'none'),[['Set Gist ID',async()=>{const v=prompt('Gist ID',id);if(v===null)return;auto=null;await F.metaPut('gist',v.trim());await cloud()}]]);
 row('Auto sync (every minute): '+(auto?'On':'Off'),[[auto?'Turn off':'Turn on',async()=>{
  if(auto){auto=null;return cloud()}
  if(!id||!auth())return alert('Upload once first to create the cloud copy.');
  if(!confirm('Auto sync will replace this cloud copy with the current project. Continue?'))return;
  auto={id,project:F.projectId(),stamp:(await gh('/'+id,'GET')).updated_at};await autoTick();await cloud()}]]);
 row('Current project',[
  ['Upload',async()=>{
   if(!auth())return;
   if(!confirm('Anyone with the Gist link can view it. The old cloud copy is replaced. Upload?'))return;
   const files={'project.studio.json':{content:await F.pack()}};
   const g=await gh(id?'/'+id:'',id?'PATCH':'POST',id?{files}:{public:false,files});
   await F.metaPut('gist',g.id);alert('Uploaded');await cloud()}],
  ['Download',async()=>{
   if(!id||!auth())return;
   const f=(await gh('/'+id,'GET')).files['project.studio.json'];
   if(!f)throw new Error('Backup not found');
   await F.restore(f.truncated?await (await fetch(f.raw_url,{cache:'no-store'})).text():f.content);
   $('#panel').close()}]])}
window.Extras={bind(){[['#passet',assets],['#pset',settings],['#pcloud',cloud]].forEach(([s,f])=>$(s).onclick=()=>f().catch(e=>alert(e.message)))}};
})();
