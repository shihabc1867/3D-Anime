/* VFX particle layers as closed-form functions of time: every frame can be computed directly (scrub, export and
   re-render give identical results). No state, no Math.random: per-particle randomness comes from a seeded hash. */
(function(g){
'use strict';
const M=(typeof makeMath==='function'?makeMath:require('./mathlib.js').makeMath)();
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),HEX=/^#[0-9a-f]{6}$/i;
const hex=h=>[parseInt(h.slice(1,3),16)/255,parseInt(h.slice(3,5),16)/255,parseInt(h.slice(5,7),16)/255];
const hashSeed=(...a)=>{let h=2166136261;a.forEach(x=>{h^=(Number(x)|0);h=Math.imul(h,16777619)});return h>>>0};
const MAX_PER_LAYER=1500,MAX_TOTAL=3000;
/* a layer: kind stream (continuous) or burst (one shot) */
const LAYER={kind:['e',['stream','burst'],'stream'],count:['n',1,MAX_PER_LAYER,200],life:['n',.1,10,2],start:['n',0,600,0],
 shape:['e',['point','disc','sphere'],'point'],radius:['n',0,10,.2],dir:['v',[0,1,0]],spread:['n',0,3.14,.4],speedMin:['n',0,30,1],speedMax:['n',0,30,2],
 gravity:['n',-30,30,0],drag:['n',0,8,0],turb:['n',0,3,.2],turbFreq:['n',.1,6,1],size0:['n',.005,6,.2],size1:['n',.005,6,.4],
 color0:['c','#ffffff'],color1:['c','#888888'],alpha0:['n',0,1,.8],alpha1:['n',0,1,0],blend:['e',['normal','add'],'normal']};
function sanitizeLayer(l){
 l=l&&typeof l==='object'?l:{};const o={};
 for(const[k,s]of Object.entries(LAYER)){
  if(s[0]==='n'){const v=Number(l[k]);o[k]=Number.isFinite(v)&&l[k]!==null&&l[k]!==''?clamp(v,s[1],s[2]):s[3]}
  else if(s[0]==='e')o[k]=s[1].includes(l[k])?l[k]:s[2];
  else if(s[0]==='c')o[k]=typeof l[k]==='string'&&HEX.test(l[k])?l[k].toLowerCase():s[1];
  else{const v=Array.isArray(l[k])&&l[k].length===3&&l[k].every(Number.isFinite)?l[k].map(x=>clamp(x,-1,1)):s[1];const n=Math.hypot(...v);o[k]=n>1e-6?v.map(x=>x/n):s[1]}}
 return o}
const L=(o)=>o;
const PRESETS={
 fire:{label:'Fire',layers:s=>[
  L({kind:'stream',count:260,life:1.3,shape:'disc',radius:.25*s,dir:[0,1,0],spread:.25,speedMin:.8*s,speedMax:1.8*s,gravity:1.2*s,drag:.4,turb:.45*s,turbFreq:1.6,size0:.45*s,size1:.08*s,color0:'#ffd36b',color1:'#e0301e',alpha0:.9,alpha1:0,blend:'add'}),
  L({kind:'stream',count:70,life:2.2,shape:'disc',radius:.3*s,dir:[0,1,0],spread:.5,speedMin:1.2*s,speedMax:2.6*s,gravity:-.4*s,drag:.3,turb:.7*s,turbFreq:2,size0:.05*s,size1:.02*s,color0:'#ffcf7a',color1:'#ff6a00',alpha0:1,alpha1:0,blend:'add'}),
  L({kind:'stream',count:90,life:3,shape:'disc',radius:.3*s,dir:[0,1,0],spread:.3,speedMin:1*s,speedMax:2*s,gravity:1*s,drag:.5,turb:.8*s,turbFreq:.8,size0:.4*s,size1:1.2*s,color0:'#3a3a3a',color1:'#1a1a1a',alpha0:.0,alpha1:.0,blend:'normal'})]},
 smoke:{label:'Smoke',layers:s=>[L({kind:'stream',count:150,life:5,shape:'disc',radius:.2*s,dir:[0,1,0],spread:.2,speedMin:.5*s,speedMax:1.1*s,gravity:.3*s,drag:.3,turb:.6*s,turbFreq:.5,size0:.4*s,size1:2.2*s,color0:'#9a9a9a',color1:'#dcdcdc',alpha0:.45,alpha1:0,blend:'normal'})]},
 explosion:{label:'Explosion',layers:s=>[
  L({kind:'burst',count:14,life:.35,shape:'point',radius:0,dir:[0,1,0],spread:3.14,speedMin:0,speedMax:.5*s,size0:1.2*s,size1:3*s,color0:'#fff3c0',color1:'#ffb347',alpha0:1,alpha1:0,blend:'add'}),
  L({kind:'burst',count:160,life:1.2,shape:'sphere',radius:.2*s,dir:[0,1,0],spread:3.14,speedMin:2*s,speedMax:6*s,drag:2.2,turb:.4*s,turbFreq:1.5,size0:.6*s,size1:1.3*s,color0:'#ffd36b',color1:'#d8290f',alpha0:.95,alpha1:0,blend:'add'}),
  L({kind:'burst',count:110,life:4.5,shape:'sphere',radius:.3*s,dir:[0,1,0],spread:3.14,speedMin:.8*s,speedMax:3*s,gravity:.6*s,drag:1.4,turb:.8*s,turbFreq:.7,size0:.6*s,size1:2.4*s,color0:'#4a4a4a',color1:'#9a9a9a',alpha0:.6,alpha1:0,blend:'normal'}),
  L({kind:'burst',count:140,life:1.8,shape:'point',dir:[0,1,0],spread:3.14,speedMin:4*s,speedMax:11*s,gravity:-9,drag:.3,size0:.06*s,size1:.02*s,color0:'#fff0a0',color1:'#ff7a1a',alpha0:1,alpha1:0,blend:'add'}),
  L({kind:'burst',count:36,life:2.4,shape:'point',dir:[0,1,0],spread:2.2,speedMin:3*s,speedMax:8*s,gravity:-9,drag:.1,size0:.12*s,size1:.1*s,color0:'#3b2f2a',color1:'#2a2220',alpha0:1,alpha1:.8,blend:'normal'})]},
 sparks:{label:'Sparks',layers:s=>[L({kind:'stream',count:200,life:1.2,shape:'point',dir:[0,1,0],spread:.9,speedMin:2*s,speedMax:6*s,gravity:-9,drag:.2,size0:.05*s,size1:.015*s,color0:'#fff0a0',color1:'#ff6a00',alpha0:1,alpha1:0,blend:'add'})]},
 steam:{label:'Steam',layers:s=>[L({kind:'stream',count:120,life:3,shape:'disc',radius:.15*s,dir:[0,1,0],spread:.35,speedMin:.6*s,speedMax:1.3*s,gravity:.5*s,drag:.4,turb:.5*s,turbFreq:.9,size0:.2*s,size1:1.1*s,color0:'#ffffff',color1:'#e8f1f7',alpha0:.3,alpha1:0,blend:'normal'})]},
 magic:{label:'Magic dust',layers:s=>[L({kind:'stream',count:220,life:2.4,shape:'sphere',radius:.5*s,dir:[0,1,0],spread:3.14,speedMin:.1*s,speedMax:.5*s,gravity:.2*s,drag:.5,turb:1.1*s,turbFreq:1.2,size0:.07*s,size1:.01*s,color0:'#9fd8ff',color1:'#c07bff',alpha0:1,alpha1:0,blend:'add'})]}};
function validateEffect(e){
 e=e&&typeof e==='object'?e:{};
 const num=(v,a,b,d)=>Number.isFinite(Number(v))&&v!==null&&v!==''?clamp(Number(v),a,b):d;
 return{preset:PRESETS[e.preset]?e.preset:'fire',scale:num(e.scale,.1,6,1),intensity:num(e.intensity,.2,2,1),seed:Math.round(num(e.seed,0,99999,1)),start:num(e.start,0,600,0),
  opacity:num(e.opacity,0,1,1),blend:['auto','normal','add'].includes(e.blend)?e.blend:'auto'}}
function layersFor(spec){
 const e=validateEffect(spec),raw=PRESETS[e.preset].layers(e.scale);let total=0;
 const out=raw.map(l=>{const c=sanitizeLayer({...l,count:Math.round(l.count*e.intensity),start:(l.start||0)+e.start});if(e.blend!=='auto')c.blend=e.blend;return c});
 out.forEach(l=>{if(total+l.count>MAX_TOTAL)l.count=Math.max(0,MAX_TOTAL-total);total+=l.count});
 return out.filter(l=>l.count>0)}
/* evaluate one layer at time t into typed arrays (offset i0). returns how many particles are alive */
function evalLayer(l,t,seed,li,out,i0,opacity){
 const n=l.count,c0=hex(l.color0),c1=hex(l.color1);let alive=0;
 const d=l.dir,u=Math.abs(d[1])<.9?[0,1,0]:[1,0,0],ax=[d[1]*u[2]-d[2]*u[1],d[2]*u[0]-d[0]*u[2],d[0]*u[1]-d[1]*u[0]],al=Math.hypot(...ax)||1,e1=ax.map(x=>x/al),e2=[d[1]*e1[2]-d[2]*e1[1],d[2]*e1[0]-d[0]*e1[2],d[0]*e1[1]-d[1]*e1[0]];
 for(let i=0;i<n;i++){
  const o=i0+i;let age;
  if(t<l.start){out.alpha[o]=0;out.size[o]=0;continue}
  const rng=M.rng(hashSeed(seed,li,i));
  if(l.kind==='burst'){age=t-l.start;if(age>l.life){out.alpha[o]=0;out.size[o]=0;continue}}
  else{const ph=(i/n+rng()*.5/n)%1;age=(((t-l.start)/l.life+ph)%1)*l.life}
  const u01=age/l.life,r1=rng(),r2=rng(),r3=rng(),r4=rng(),r5=rng();
  const cone=Math.cos(l.spread*Math.sqrt(r1)),sn=Math.sqrt(Math.max(0,1-cone*cone)),ph2=r2*Math.PI*2;
  const vd=[d[0]*cone+(e1[0]*Math.cos(ph2)+e2[0]*Math.sin(ph2))*sn,d[1]*cone+(e1[1]*Math.cos(ph2)+e2[1]*Math.sin(ph2))*sn,d[2]*cone+(e1[2]*Math.cos(ph2)+e2[2]*Math.sin(ph2))*sn];
  const sp=l.speedMin+(l.speedMax-l.speedMin)*r3;
  let p0;
  if(l.shape==='disc'){const a=r4*Math.PI*2,rr=l.radius*Math.sqrt(r5);p0=[e1[0]*Math.cos(a)*rr+e2[0]*Math.sin(a)*rr,e1[1]*Math.cos(a)*rr+e2[1]*Math.sin(a)*rr,e1[2]*Math.cos(a)*rr+e2[2]*Math.sin(a)*rr]}
  else if(l.shape==='sphere'){const z=r4*2-1,a=r5*Math.PI*2,q=Math.sqrt(1-z*z),rr=l.radius*Math.cbrt(rng());p0=[q*Math.cos(a)*rr,z*rr,q*Math.sin(a)*rr]}
  else p0=[0,0,0];
  const k=l.drag,dist=k>1e-6?(1-Math.exp(-k*age))/k:age,gy=.5*l.gravity*age*age;
  const tf=l.turbFreq,ta=l.turb*Math.min(1,age*1.5),sd=seed*.37;
  const tx=ta*M.noise(i*.731+sd,age*tf,1.3,seed),ty=ta*M.noise(i*.731+sd,age*tf,5.7,seed+1),tz=ta*M.noise(i*.731+sd,age*tf,9.1,seed+2);
  out.pos[o*3]=p0[0]+vd[0]*sp*dist+tx;out.pos[o*3+1]=p0[1]+vd[1]*sp*dist+gy+ty;out.pos[o*3+2]=p0[2]+vd[2]*sp*dist+tz;
  out.size[o]=l.size0+(l.size1-l.size0)*u01;
  out.alpha[o]=clamp((l.alpha0+(l.alpha1-l.alpha0)*u01)*Math.min(1,u01*12)*opacity,0,1);
  out.col[o*3]=c0[0]+(c1[0]-c0[0])*u01;out.col[o*3+1]=c0[1]+(c1[1]-c0[1])*u01;out.col[o*3+2]=c0[2]+(c1[2]-c0[2])*u01;
  if(out.alpha[o]>0)alive++}
 return alive}
function evaluate(spec,t){
 const e=validateEffect(spec),layers=layersFor(spec),n=layers.reduce((s,l)=>s+l.count,0),out={pos:new Float32Array(n*3),size:new Float32Array(n),alpha:new Float32Array(n),col:new Float32Array(n*3),layers:[]};
 let i0=0;layers.forEach((l,li)=>{evalLayer(l,t,e.seed,li,out,i0,e.opacity);out.layers.push({start:i0,count:l.count,blend:l.blend});i0+=l.count});
 return out}
g.Vfx={PRESETS,LAYER,validateEffect,layersFor,evaluate,MAX_TOTAL};
if(typeof module!=='undefined')module.exports=g.Vfx;
})(typeof window==='undefined'?globalThis:window);
