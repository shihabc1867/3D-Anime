/* Offline frame-by-frame video export: every frame is rendered, encoded, then released (no screen recording). */
(function(){
'use strict';
const $=s=>document.querySelector(s);
const PRESETS=[{id:'480p',w:854,h:480},{id:'720p',w:1280,h:720},{id:'1080p',w:1920,h:1080}];
const BR={low:.05,medium:.09,high:.15}; // bits per pixel per frame
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const codecFor=(w,h,fps)=>{const r=w*h*fps;return r<=27648000?'avc1.64001F':r<=62914560?'avc1.640028':'avc1.64002A'};
const bitrateFor=(w,h,fps,q)=>Math.round(w*h*fps*BR[q]);
let supported={},cancelled=false,result=null,wake=null,busy=false;
const hasWC=()=>typeof VideoEncoder!=='undefined'&&typeof VideoFrame!=='undefined';
async function probe(){
 supported={};if(!hasWC())return;
 for(const p of PRESETS)for(const fps of[24,30,60]){
  try{const c={codec:codecFor(p.w,p.h,fps),width:p.w,height:p.h,bitrate:bitrateFor(p.w,p.h,fps,'medium'),framerate:fps,avc:{format:'avc'}};
   const r=await VideoEncoder.isConfigSupported(c);if(r.supported)(supported[p.id]=supported[p.id]||{})[fps]=true}catch(_){}}}
function fill(){
 const mp4=Object.keys(supported).length>0,fmt=$('#vformat');fmt.textContent='';
 const add=(v,t)=>{const o=document.createElement('option');o.value=v;o.textContent=t;fmt.appendChild(o)};
 if(mp4)add('mp4','MP4 (H.264)');
 add('zip','PNG images in a ZIP file');
 if(typeof MediaRecorder!=='undefined')add('webm','WebM (lower quality, real-time)');
 fmt.onchange=refresh;refresh()}
function refresh(){
 const f=$('#vformat').value,pr=$('#vpreset'),fp=$('#vfps'),keepP=pr.value,keepF=fp.value;pr.textContent='';fp.textContent='';
 const presets=f==='mp4'?PRESETS.filter(p=>supported[p.id]):PRESETS.filter(p=>p.id!=='1080p');
 presets.forEach(p=>{const o=document.createElement('option');o.value=p.id;o.textContent=p.id+' ('+p.w+'×'+p.h+')';pr.appendChild(o)});
 if([...pr.options].some(o=>o.value===keepP))pr.value=keepP;
 const fpsList=[24,30,60].filter(x=>f!=='mp4'||presets.some(p=>supported[p.id][x]));
 fpsList.forEach(x=>{const o=document.createElement('option');o.value=x;o.textContent=x+' fps';fp.appendChild(o)});
 const tl=StudioAPI.fps();if(fpsList.includes(Number(keepF)))fp.value=keepF;else if(fpsList.includes(tl))fp.value=tl;
 pr.onchange=fp.onchange=$('#vbitrate').onchange=estimate;estimate()}
function setup(){
 const p=PRESETS.find(x=>x.id===$('#vpreset').value)||PRESETS[1],fps=Number($('#vfps').value)||24,[rs,re]=StudioAPI.range();
 return{p,fps,frames:Math.max(1,Math.round((re-rs)*fps)),startSec:rs,q:$('#vbitrate').value}}
function estimate(){
 const{p,fps,frames,q}=setup(),secs=frames/fps,f=$('#vformat').value;
 const mb=f==='mp4'?bitrateFor(p.w,p.h,fps,q)*secs/8/1e6:f==='zip'?frames*p.w*p.h*.0000012:bitrateFor(p.w,p.h,fps,q)*secs/8/1e6*1.2;
 $('#vinfo').textContent=frames+' frames, '+secs.toFixed(1)+' s, about '+mb.toFixed(1)+' MB'+(f==='zip'&&frames>400?'  — too many frames for a ZIP on a phone (limit 400)':'')+(f==='webm'?'  — WebM records in real time, so export takes as long as the video':'')}
async function lock(on){
 try{if(on){if(navigator.wakeLock)wake=await navigator.wakeLock.request('screen')}else if(wake){await wake.release();wake=null}}catch(_){}}
const warn=e=>{e.preventDefault();e.returnValue=''};
function progress(i,n,t0){
 $('#vprog').value=i/n;const el=(performance.now()-t0)/1000,eta=i?el/i*(n-i):0;
 $('#veta').textContent='Frame '+i+' / '+n+(i?'  ·  about '+Math.ceil(eta)+' s left':'')}
async function render(i,fps,useScript){
 StudioAPI.setTime(i/fps);if(useScript)await CodeRunner.frame(i);return StudioAPI.renderFrame()}
async function mp4(o){
 const{p,fps,frames,q,startF,useScript}=o,bitrate=bitrateFor(p.w,p.h,fps,q),samples=[];let avcC=null,bytes=0,err=null,last=-1;
 const enc=new VideoEncoder({output:(c,meta)=>{
   if(c.timestamp<=last){err=new Error('The encoder reordered frames, which this exporter cannot store. Try PNG ZIP.');return}last=c.timestamp;
   if(meta&&meta.decoderConfig&&meta.decoderConfig.description&&!avcC)avcC=new Uint8Array(meta.decoderConfig.description.slice?meta.decoderConfig.description.slice(0):meta.decoderConfig.description);
   const d=new Uint8Array(c.byteLength);c.copyTo(d);samples.push({data:d,key:c.type==='key'});bytes+=d.length;
   if(bytes>300e6)err=new Error('The video is larger than 300 MB. Lower the resolution or bitrate.')},
  error:e=>{err=e}});
 enc.configure({codec:codecFor(p.w,p.h,fps),width:p.w,height:p.h,bitrate,framerate:fps,avc:{format:'avc'},latencyMode:'quality'});
 const t0=performance.now();
 for(let k=0;k<frames&&!cancelled&&!err;k++){
  const canvas=await render(startF+k,fps,useScript);
  const vf=new VideoFrame(canvas,{timestamp:Math.round(k*1e6/fps),duration:Math.round(1e6/fps)});
  enc.encode(vf,{keyFrame:k%(fps*2)===0});vf.close();
  while(enc.encodeQueueSize>6&&!err)await sleep(4);
  progress(k+1,frames,t0)}
 if(cancelled)try{enc.close()}catch(_){}
 if(err){try{enc.close()}catch(_){}throw err}
 if(cancelled)return null;
 await enc.flush();enc.close();if(err)throw err;
 if(!avcC||samples.length!==frames)throw new Error('The encoder produced '+samples.length+' frames instead of '+frames+'.');
 const file=Mp4.mux({width:p.w,height:p.h,fps,avcC,samples}),info=Mp4.parse(file);
 if(info.count!==frames||!info.dataFits)throw new Error('The MP4 file failed the structure check.');
 return{blob:new Blob([file],{type:'video/mp4'}),name:'animation.mp4',expect:{frames,seconds:frames/fps,w:p.w,h:p.h}}}
async function zip(o){
 const{p,fps,frames,startF,useScript}=o;if(frames>400)throw new Error('PNG ZIP is limited to 400 frames on a phone. Shorten the animation range.');
 const files={},t0=performance.now();
 for(let k=0;k<frames&&!cancelled;k++){
  const canvas=await render(startF+k,fps,useScript);
  const b=await new Promise(r=>canvas.toBlob(r,'image/png'));files['frame_'+String(k+1).padStart(5,'0')+'.png']=new Uint8Array(await b.arrayBuffer());progress(k+1,frames,t0)}
 if(cancelled)return null;
 return{blob:new Blob([fflate.zipSync(files,{level:0})],{type:'application/zip'}),name:'frames.zip'}}
async function webm(o){
 const{p,fps,frames,startF,useScript}=o,canvas0=StudioAPI.renderFrame(),stream=canvas0.captureStream(0),track=stream.getVideoTracks()[0];
 const mime=['video/webm;codecs=vp9','video/webm;codecs=vp8','video/webm'].find(m=>MediaRecorder.isTypeSupported(m));
 const rec=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:bitrateFor(p.w,p.h,fps,o.q)}),chunks=[];
 rec.ondataavailable=e=>e.data.size&&chunks.push(e.data);const done=new Promise(r=>rec.onstop=r);rec.start();
 const t0=performance.now();
 for(let k=0;k<frames&&!cancelled;k++){await render(startF+k,fps,useScript);track.requestFrame();await sleep(1000/fps);progress(k+1,frames,t0)}
 rec.stop();await done;if(cancelled)return null;
 return{blob:new Blob(chunks,{type:'video/webm'}),name:'animation.webm'}}
async function verify(r){
 if(!r.expect)return'File saved ('+(r.blob.size/1e6).toFixed(2)+' MB).';
 const url=URL.createObjectURL(r.blob),v=document.createElement('video');v.muted=true;v.preload='metadata';
 const ok=await new Promise(res=>{const t=setTimeout(()=>res('timeout'),6000);v.onloadedmetadata=()=>{clearTimeout(t);res('ok')};v.onerror=()=>{clearTimeout(t);res('error')};v.src=url});
 const msg=ok==='ok'?'The phone opened the file: '+v.videoWidth+'×'+v.videoHeight+', '+v.duration.toFixed(2)+' s (expected '+r.expect.w+'×'+r.expect.h+', '+r.expect.seconds.toFixed(2)+' s).'
  :'The file structure is valid, but this browser could not open it for a check ('+ok+').';
 URL.revokeObjectURL(url);return msg+' '+r.expect.frames+' frames.'}
async function start(){
 if(busy)return;busy=true;cancelled=false;result=null;$('#vdl').hidden=true;$('#vstart').disabled=true;$('#vcancel').hidden=false;$('#vstatus').className='';
 const s=setup(),fmt=$('#vformat').value,useScript=$('#vscript').checked;
 const o={...s,startF:Math.round(s.startSec*s.fps),useScript};
 let began=false;
 try{
  StudioAPI.beginExport(s.p.w,s.p.h,s.fps);began=true;
  await lock(true);addEventListener('beforeunload',warn);
  $('#vstatus').textContent='Rendering. Keep this tab open and the screen on…';
  if(useScript){const b=await CodeRunner.begin(o.startF);if(!b.hasUpdate)$('#vstatus').textContent='The script has no onFrame function, so only the timeline animation is rendered.'}
  result=fmt==='mp4'?await mp4(o):fmt==='zip'?await zip(o):await webm(o);
  if(!result)$('#vstatus').textContent='Cancelled. Nothing was saved.';
  else{$('#vstatus').textContent='Done. '+await verify(result);$('#vdl').hidden=false;$('#vdl').textContent='Download '+result.name}
 }catch(e){$('#vstatus').className='bad';$('#vstatus').textContent='Export failed: '+e.message}
 finally{CodeRunner.end();if(began)StudioAPI.endExport();removeEventListener('beforeunload',warn);await lock(false);busy=false;$('#vstart').disabled=false;$('#vcancel').hidden=true}}
$('#vstart').onclick=start;
$('#vcancel').onclick=()=>{cancelled=true;$('#vstatus').textContent='Cancelling…'};
$('#vdl').onclick=()=>{if(!result)return;const a=document.createElement('a');a.href=URL.createObjectURL(result.blob);a.download=result.name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000)};
$('#vclose').onclick=()=>{if(busy)return alert('An export is running. Cancel it first.');$('#vidDlg').close()};
$('#pvideo').onclick=async()=>{
 $('#vstatus').className='';$('#vstatus').textContent='Checking what this phone can encode…';$('#vdl').hidden=true;$('#vprog').value=0;$('#veta').textContent='';
 $('#vidDlg').showModal();await probe();fill();
 CodeRunner.hasScript().then(h=>{$('#vscript').checked=h});
 $('#vstatus').textContent=hasWC()&&Object.keys(supported).length?'MP4 is available. Presets shown are the ones this phone can encode.':'MP4 (WebCodecs H.264) is not available on this phone/browser, so only PNG ZIP and WebM are offered.'};
window.VideoExport={codecFor,bitrateFor,PRESETS};
})();
