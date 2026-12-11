/* Phase 8: face rig + lip-sync. Pure JavaScript (no THREE / DOM), tested in Node.
   A face is a small group of ordinary scene items (head, eyes, pupils, brows, mouth) so every movement is keyed like any other item.
   Lip-sync is APPROXIMATE: it follows the loudness of the audio and (optionally) the letters of a text you give.
   It does not recognise real phonemes. */
(function(g){
'use strict';
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
/* parts: n name, shape, rest position (relative to the head, which has radius R), base size */
const R=.6;
const PARTS=[
 {n:'head',shape:'sphere',pos:[0,0,0],scl:[R,R,R],color:'#e8b896'},
 {n:'eyeL',shape:'sphere',pos:[.22,.15,.5],scl:[.12,.12,.12],color:'#ffffff'},
 {n:'eyeR',shape:'sphere',pos:[-.22,.15,.5],scl:[.12,.12,.12],color:'#ffffff'},
 {n:'pupilL',shape:'sphere',pos:[.22,.15,.61],scl:[.06,.06,.06],color:'#222222'},
 {n:'pupilR',shape:'sphere',pos:[-.22,.15,.61],scl:[.06,.06,.06],color:'#222222'},
 {n:'browL',shape:'box',pos:[.22,.32,.54],scl:[.18,.03,.03],color:'#4a3220'},
 {n:'browR',shape:'box',pos:[-.22,.32,.54],scl:[.18,.03,.03],color:'#4a3220'},
 {n:'mouth',shape:'box',pos:[0,-.2,.56],scl:[.2,.04,.03],color:'#7a1f2b'},
 {n:'cornerL',shape:'sphere',pos:[.2,-.2,.55],scl:[.035,.035,.035],color:'#7a1f2b'},
 {n:'cornerR',shape:'sphere',pos:[-.2,-.2,.55],scl:[.035,.035,.035],color:'#7a1f2b'}];
const PARAMS={blink:[0,1],browL:[-1,1],browR:[-1,1],open:[0,1],wide:[-1,1],smile:[-1,1],lookX:[-1,1],lookY:[-1,1]};
const NEUTRAL={blink:0,browL:0,browR:0,open:0,wide:0,smile:0,lookX:0,lookY:0};
function clean(p){const o={};for(const k in NEUTRAL){const v=p&&Number.isFinite(+p[k])?+p[k]:NEUTRAL[k];o[k]=clamp(v,PARAMS[k][0],PARAMS[k][1])}return o}
const byName={};PARTS.forEach(p=>byName[p.n]=p);
/* Pose of every part for a set of face parameters. Returns {partName:{pos,scl,rot}} (local to the head). */
function facePose(fs,sizeScale){
 const f=clean(fs),k=sizeScale||1,o={};
 PARTS.forEach(p=>{o[p.n]={pos:p.pos.slice(),scl:p.scl.slice(),rot:[0,0,0]}});
 // eyes
 ['L','R'].forEach(s=>{
  const e=o['eye'+s],pu=o['pupil'+s],br=o['brow'+s],sg=s==='L'?1:-1;
  e.scl[1]=byName['eye'+s].scl[1]*(1-.92*f.blink);
  pu.pos[0]+=f.lookX*.045;pu.pos[1]+=f.lookY*.04;pu.scl[1]=byName['pupil'+s].scl[1]*(1-.92*f.blink);
  br.pos[1]+=f['brow'+s]*.07+(-.02*f.blink);
  br.rot[2]=-sg*f['brow'+s]*.35;
 });
 // mouth: open grows it downward, wide stretches, negative wide rounds it
 const m=o.mouth,w=f.wide,op=f.open;
 const wd=w>=0?1+.45*w:1+.5*w;
 m.scl[0]=byName.mouth.scl[0]*wd;m.scl[1]=byName.mouth.scl[1]+op*.11;m.pos[1]=byName.mouth.pos[1]-op*.055;
 const cx=.2*wd*1.0;
 o.cornerL.pos[0]=cx;o.cornerR.pos[0]=-cx;
 const cy=byName.cornerL.pos[1]-op*.055+f.smile*.07;
 o.cornerL.pos[1]=cy;o.cornerR.pos[1]=cy;
 m.rot[2]=0;
 // smile also tilts the mouth bar slightly flatter / raises the centre down a little
 m.pos[1]+=-.01*Math.max(0,f.smile);
 return o}
/* expressions */
const EXPR={
 neutral:{},
 happy:{smile:.9,browL:.3,browR:.3,wide:.3},
 sad:{smile:-.8,browL:.5,browR:.5,lookY:-.3},
 angry:{smile:-.4,browL:-1,browR:-1,open:.1},
 surprised:{open:.8,browL:1,browR:1,wide:-.3,blink:0},
};
const expression=name=>{if(!EXPR[name])throw new Error('Unknown expression: '+name);return clean(EXPR[name])};
function mix(a,b,t){const A=clean(a),B=clean(b),o={};for(const k in A)o[k]=A[k]+(B[k]-A[k])*t;return o}
/* visemes (mouth shapes). open 0..1, wide -1..1 (negative = rounded lips) */
const VISEMES={SIL:{open:0,wide:0},AA:{open:.95,wide:.1},EE:{open:.35,wide:.9},OH:{open:.6,wide:-.55},OO:{open:.3,wide:-.95},MBP:{open:0,wide:-.15},FV:{open:.12,wide:.25},SS:{open:.12,wide:.55}};
/* ---------- audio -> mouth ---------- */
// samples: Float32Array mono, sr: sample rate, fps: frames per second. Returns {rms[], zcr[]} one value per video frame.
function envelope(samples,sr,fps){
 const hop=sr/fps,n=Math.max(1,Math.ceil(samples.length/hop)),rms=new Float32Array(n),zcr=new Float32Array(n);
 for(let i=0;i<n;i++){
  const a=Math.floor(i*hop),b=Math.min(samples.length,Math.floor((i+1)*hop)),len=Math.max(1,b-a);let s=0,z=0,prev=samples[a]||0;
  for(let j=a;j<b;j++){const v=samples[j];s+=v*v;if((v>=0)!==(prev>=0))z++;prev=v}
  rms[i]=Math.sqrt(s/len);zcr[i]=z/len}
 // smooth a little and normalise to 0..1 by a high percentile (robust to a single click)
 const sm=new Float32Array(n);for(let i=0;i<n;i++)sm[i]=(rms[Math.max(0,i-1)]+2*rms[i]+rms[Math.min(n-1,i+1)])/4;
 const sorted=Array.from(sm).sort((a,b)=>a-b),top=sorted[Math.min(n-1,Math.floor(n*.95))]||sorted[n-1]||1;
 for(let i=0;i<n;i++)sm[i]=clamp(sm[i]/(top||1),0,1);
 return{rms:sm,zcr,peak:top,fps}}
const VOW=['AA','EE','OH','OO'];
/* From loudness only. Loud = more open; many zero crossings (hiss) = SS; very quiet = closed. The vowel shape changes slowly so it does not flicker. */
function visemeFrames(env,opt){
 opt=opt||{};const th=opt.threshold===undefined?.12:opt.threshold,out=[];let vi=0,hold=0,last='SIL';
 for(let i=0;i<env.rms.length;i++){
  const e=env.rms[i],z=env.zcr[i];let v;
  if(e<th)v='SIL';
  else if(z>.18&&e<.55)v='SS';
  else{if(hold<=0||last==='SIL'||last==='SS'){vi=(vi+1+(i%3))%VOW.length;hold=3+(i%3)}hold--;v=VOW[vi]}
  last=v;const sh=VISEMES[v];
  out.push({v,open:v==='SIL'?0:clamp(sh.open*(.35+.65*e),0,1),wide:sh.wide})}
 return out}
/* ---------- text -> visemes ---------- */
const LETTER={a:'AA',e:'EE',i:'EE',o:'OH',u:'OO',y:'EE',w:'OO',m:'MBP',b:'MBP',p:'MBP',f:'FV',v:'FV',s:'SS',z:'SS',c:'SS',x:'SS',j:'SS',q:'OO',r:'OH',l:'EE',t:'EE',d:'EE',n:'EE',k:'EE',g:'EE',h:'AA'};
// Latin letters only. Other scripts (e.g. Bengali) are mapped by vowel signs where possible, otherwise a neutral syllable open/close cycle.
const BN_VOWEL={'অ':'AA','আ':'AA','ই':'EE','ঈ':'EE','উ':'OO','ঊ':'OO','এ':'EE','ও':'OH','ঔ':'OH','া':'AA','ি':'EE','ী':'EE','ু':'OO','ূ':'OO','ে':'EE','ো':'OH','ৌ':'OH'};
function textToVisemes(text){
 const out=[];let any=false;
 for(const ch of String(text||'')){
  const lc=ch.toLowerCase();
  if(LETTER[lc]){out.push(LETTER[lc]);any=true}
  else if(BN_VOWEL[ch]){out.push(BN_VOWEL[ch]);any=true}
  else if(/[ঀ-৿]/.test(ch)&&!/[্ঁ-ঃ়]/.test(ch)){out.push('AA');out.push('SIL');any=true}
  else if(/[\s,.;:!?\-।]/.test(ch)){if(out[out.length-1]!=='SIL')out.push('SIL')}
 }
 while(out.length&&out[out.length-1]==='SIL')out.pop();
 // merge repeats
 const m=[];out.forEach(v=>{if(m[m.length-1]!==v||v!=='SIL')m.push(v)});
 return{list:m,recognised:any}}
/* Spread the text's mouth shapes over the part of the audio that is actually loud, and keep the mouth shut where the audio is quiet. */
function lipSyncFrames(env,text,opt){
 opt=opt||{};const th=opt.threshold===undefined?.12:opt.threshold,n=env.rms.length;
 let a=-1,b=-1;for(let i=0;i<n;i++)if(env.rms[i]>=th){if(a<0)a=i;b=i}
 const base=visemeFrames(env,opt);
 const tv=text?textToVisemes(text):null;
 if(!tv||!tv.recognised||a<0)return{frames:base,mode:'audio',from:a,to:b};
 const list=tv.list,span=b-a+1,out=[];
 for(let i=0;i<n;i++){
  if(i<a||i>b||env.rms[i]<th*.5){out.push({v:'SIL',open:0,wide:0});continue}
  const v=list[Math.min(list.length-1,Math.floor((i-a)/span*list.length))],sh=VISEMES[v];
  out.push({v,open:v==='SIL'?0:clamp(sh.open*(.35+.65*env.rms[i]),0,1),wide:sh.wide})}
 return{frames:out,mode:'text+audio',from:a,to:b}}
/* Fewer keyframes: drop frames that sit on a straight line between their neighbours (per parameter set). */
function reduceFrames(frames,tol){
 tol=tol===undefined?.02:tol;const keep=[];
 for(let i=0;i<frames.length;i++){
  if(i===0||i===frames.length-1){keep.push(i);continue}
  const p=frames[keep[keep.length-1]],c=frames[i],nx=frames[i+1];
  const same=Math.abs(c.open-p.open)<tol&&Math.abs(c.wide-p.wide)<tol&&Math.abs(c.open-nx.open)<tol&&Math.abs(c.wide-nx.wide)<tol;
  if(!same)keep.push(i)}
 return keep}
const Face={PARTS,PARAMS,NEUTRAL,EXPR,VISEMES,clean,facePose,expression,mix,envelope,visemeFrames,textToVisemes,lipSyncFrames,reduceFrames};
g.Face=Face;if(typeof module!=='undefined')module.exports=Face;
})(typeof window!=='undefined'?window:globalThis);
