(function(){
'use strict';
const $=s=>document.querySelector(s);
let token='';
function panel(){$('#list').textContent='';if(!$('#panel').open)$('#panel').showModal()}
function row(label,actions){
 const d=document.createElement('div');d.className='row';
 const s=document.createElement('span');s.textContent=label;d.appendChild(s);
 actions.forEach(([t,fn])=>{const b=document.createElement('button');b.textContent=t;b.onclick=()=>Promise.resolve().then(fn).catch(e=>alert('সমস্যা: '+e.message));d.appendChild(b)});
 $('#list').appendChild(d)}
async function assets(){
 const F=Foundation,list=await F.metaGet('assets')||[];panel();
 row('অ্যাসেট লাইব্রেরি',[['নির্বাচিত বস্তু রাখুন',async()=>{
  const o=F.api.selected();if(!o)return alert('আগে একটি বস্তু বাছুন।');
  const name=prompt('অ্যাসেটের নাম');if(!name)return;
  list.push({name,o});await F.metaPut('assets',list);await assets()}]]);
 list.forEach((a,i)=>row(a.name,[
  ['যোগ',()=>{F.api.add(a.o);$('#panel').close()}],
  ['মুছুন',async()=>{if(!confirm('অ্যাসেটটি মুছবেন?'))return;list.splice(i,1);await F.metaPut('assets',list);await assets()}]]))}
async function settings(){
 const F=Foundation,c=F.config;panel();
 const item=(label,key,min,max)=>row(label+': '+c[key],[['বদলান',async()=>{
  const v=Number(prompt(label+' ('+min+'–'+max+')',c[key]));
  if(!Number.isInteger(v)||v<min||v>max)return;
  c[key]=v;await F.metaPut('config',c);F.api.quality(c.quality);await settings()}]]);
 item('রেন্ডার মান','quality',1,2);item('অটো ভার্সন (মিনিট)','minutes',1,60);item('সর্বোচ্চ ভার্সন','keep',5,100)}
async function gh(path,method,body){
 const r=await fetch('https://api.github.com/gists'+path,{method,cache:'no-store',headers:{Authorization:'Bearer '+token,Accept:'application/vnd.github+json'},body:body&&JSON.stringify(body)});
 if(!r.ok)throw new Error('GitHub '+r.status);return r.json()}
function auth(){token=token||prompt('GitHub token (শুধু gist অনুমতি; সেভ করা হবে না)')||'';return !!token}
async function cloud(){
 const F=Foundation;let id=await F.metaGet('gist')||'';panel();
 row('ক্লাউড (ঐচ্ছিক): Gist '+(id||'নেই'),[['Gist ID দিন',async()=>{const v=prompt('Gist ID',id);if(v===null)return;await F.metaPut('gist',v.trim());await cloud()}]]);
 row('বর্তমান প্রজেক্ট',[
  ['আপলোড',async()=>{
   if(!auth())return;
   if(!confirm('Gist-এর লিংক যে পাবে সে দেখতে পারবে। ক্লাউডের আগের কপি বদলাবে। আপলোড করবেন?'))return;
   const files={'project.studio.json':{content:F.pack()}};
   const g=await gh(id?'/'+id:'',id?'PATCH':'POST',id?{files}:{public:false,files});
   await F.metaPut('gist',g.id);alert('আপলোড হয়েছে');await cloud()}],
  ['নামান',async()=>{
   if(!id||!auth())return;
   const f=(await gh('/'+id,'GET')).files['project.studio.json'];
   if(!f)throw new Error('ব্যাকআপ পাওয়া যায়নি');
   await F.restore(f.truncated?await (await fetch(f.raw_url,{cache:'no-store'})).text():f.content);
   $('#panel').close()}]])}
window.Extras={bind(){[['#passet',assets],['#pset',settings],['#pcloud',cloud]].forEach(([s,f])=>$(s).onclick=()=>f().catch(e=>alert(e.message)))}};
})();
