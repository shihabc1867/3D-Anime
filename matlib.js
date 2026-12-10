/* Pure material/lighting logic: procedural texture graph, validation, UV projection. Node-testable. */
(function(g){
'use strict';
const NZ=(typeof makeMath==='function'?makeMath:require('./mathlib.js').makeMath)().noise;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const HEX=/^#[0-9a-f]{6}$/i;
const NODES={
 color:{c:['c','#ffffff']},
 checker:{scale:['n',1,64,8],a:['c','#ffffff'],b:['c','#222222']},
 stripes:{scale:['n',1,64,10],angle:['n',0,180,0],a:['c','#ffffff'],b:['c','#333333']},
 bricks:{scale:['n',1,32,6],mortar:['n',0.01,0.3,0.06],a:['c','#a0522d'],b:['c','#d9d4c5']},
 gradient:{angle:['n',0,360,90],a:['c','#000000'],b:['c','#ffffff']},
 noise:{scale:['n',0.5,64,6],octaves:['n',1,6,3],seed:['n',0,999,1],a:['c','#222222'],b:['c','#eeeeee']},
 mix:{a:['r'],b:['r'],f:['n',0,1,.5]},
 maskmix:{a:['r'],b:['r'],m:['r']},
 multiply:{a:['r'],b:['r']},
 add:{a:['r'],b:['r']},
 invert:{a:['r']},
 contrast:{a:['r'],contrast:['n',0,3,1.2],brightness:['n',-1,1,0]}};
const PRESETS={
 checker:[{t:'checker',scale:8,a:'#f2f2f2',b:'#2a2a2a'}],
 stripes:[{t:'stripes',scale:12,angle:0,a:'#f2f2f2',b:'#3a6ea5'}],
 bricks:[{t:'bricks',scale:6,mortar:.06,a:'#a0522d',b:'#d9d4c5'}],
 clouds:[{t:'noise',scale:4,octaves:4,seed:3,a:'#2b4a7a',b:'#f4f7ff'}],
 gradient:[{t:'gradient',angle:90,a:'#1b2a49',b:'#ff9a5a'}],
 marble:[{t:'noise',scale:3,octaves:5,seed:11,a:'#f4f4f4',b:'#3a3a48'},{t:'contrast',a:0,contrast:2,brightness:-.1}],
 rust:[{t:'noise',scale:5,octaves:4,seed:5,a:'#4a2a14',b:'#c0602a'},{t:'noise',scale:18,octaves:2,seed:7,a:'#000000',b:'#ffffff'},{t:'mix',a:0,b:1,f:.25}]};
const ENV_PRESETS={
 none:null,
 studio:{top:'#e8eef7',mid:'#cfd6df',bottom:'#6b6f78',sun:null},
 sunny:{top:'#3f86d8',mid:'#cfe6ff',bottom:'#8c8f78',sun:[30,35,20,[9,8,6]]},
 sunset:{top:'#2d3a6b',mid:'#ff9a5a',bottom:'#3b2a2a',sun:[40,8,10,[8,4,1.5]]},
 night:{top:'#05070f',mid:'#101a33',bottom:'#0b0d12',sun:null}};
const ENUMS={bg:['solid','sky'],envPreset:Object.keys(ENV_PRESETS),tone:['none','linear','reinhard','aces'],quality:['low','medium','high'],shadowSize:[512,1024,2048]};
function validateGraph(graph){
 if(graph==null)return null;
 if(!Array.isArray(graph)||graph.length<1||graph.length>16)return null;
 const out=[];
 for(let i=0;i<graph.length;i++){
  const n=graph[i],def=n&&NODES[n.t];if(!def)return null;
  const o={t:n.t};
  for(const[k,spec]of Object.entries(def)){
   if(spec[0]==='n'){const v=Number(n[k]);o[k]=Number.isFinite(v)?clamp(v,spec[1],spec[2]):spec[3]}
   else if(spec[0]==='c')o[k]=typeof n[k]==='string'&&HEX.test(n[k])?n[k].toLowerCase():spec[1];
   else{let r=n[k];if(!Number.isInteger(r))r=i-1;if(r<0||r>=i)return null;o[k]=r}}
  out.push(o)}
 return out}
function validateMat(m){
 m=m&&typeof m==='object'?m:{};
 const num=(v,a,b,d)=>Number.isFinite(Number(v))&&v!==null&&v!==''?clamp(Number(v),a,b):d;
 return{metal:num(m.metal,0,1,0),emis:typeof m.emis==='string'&&HEX.test(m.emis)?m.emis.toLowerCase():'#000000',emisI:num(m.emisI,0,5,0),graph:validateGraph(m.graph),bump:!!m.bump}}
function validateEnv(e){
 e=e&&typeof e==='object'?e:{};
 const num=(v,a,b,d)=>Number.isFinite(Number(v))&&v!==null&&v!==''?clamp(Number(v),a,b):d;
 const en=(v,list,d)=>list.includes(v)?v:d;
 return{bg:en(e.bg,ENUMS.bg,'solid'),bgColor:typeof e.bgColor==='string'&&HEX.test(e.bgColor)?e.bgColor.toLowerCase():'#1b1e24',
  envPreset:en(e.envPreset,ENUMS.envPreset,'none'),envI:num(e.envI,0,3,1),tone:en(e.tone,ENUMS.tone,'none'),exposure:num(e.exposure,.1,4,1),
  shadows:e.shadows===undefined?true:!!e.shadows,shadowSize:en(Number(e.shadowSize),ENUMS.shadowSize,1024),floor:!!e.floor,quality:en(e.quality,ENUMS.quality,'medium'),
  bloom:num(e.bloom,0,2,0),vignette:num(e.vignette,0,1,0),saturation:num(e.saturation,0,2,1),contrast:num(e.contrast,.5,1.8,1)}}
function validateLight(l,type){
 l=l&&typeof l==='object'?l:{};
 const num=(v,a,b,d)=>Number.isFinite(Number(v))&&v!==null&&v!==''?clamp(Number(v),a,b):d;
 return{shadow:l.shadow===undefined?type!=='ambient'&&type!=='hemi':!!l.shadow,angle:num(l.angle,.1,1.5,.6),pen:num(l.pen,0,1,.3),ground:typeof l.ground==='string'&&HEX.test(l.ground)?l.ground.toLowerCase():'#30261c'}}
const rgb=h=>[parseInt(h.slice(1,3),16)/255,parseInt(h.slice(3,5),16)/255,parseInt(h.slice(5,7),16)/255];
const lerp3=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t];
const lum=c=>.2126*c[0]+.7152*c[1]+.0722*c[2];
const fbm=(x,y,oct,seed)=>{let s=0,a=.5,f=1,n=0;for(let i=0;i<oct;i++){s+=a*NZ(x*f,y*f,0,seed+i*13);n+=a;a/=2;f*=2}return clamp(s/n*.5+.5,0,1)};
const hash=(x,y)=>{const s=Math.sin(x*127.1+y*311.7)*43758.5453;return s-Math.floor(s)};
function evalPixel(graph,u,v){
 const out=new Array(graph.length),prep=graph.__rgb||(graph.__rgb=graph.map(n=>{const o={};for(const k of['a','b','c'])if(typeof n[k]==='string')o[k]=rgb(n[k]);return o}));
 for(let i=0;i<graph.length;i++){
  const n=graph[i],c=prep[i];let r;
  switch(n.t){
   case'color':r=c.c;break;
   case'checker':r=((Math.floor(u*n.scale)+Math.floor(v*n.scale))&1)?c.b:c.a;break;
   case'stripes':{const an=n.angle*Math.PI/180;r=(Math.floor((u*Math.cos(an)+v*Math.sin(an))*n.scale)&1)?c.b:c.a;break}
   case'bricks':{const row=Math.floor(v*n.scale),x=u*n.scale+(row&1?.5:0),bx=Math.floor(x),fx=x-bx,fy=v*n.scale-row;
    if(fx<n.mortar||fy<n.mortar)r=c.b;else r=lerp3(c.a,[c.a[0]*.8,c.a[1]*.8,c.a[2]*.8],hash(bx,row));break}
   case'gradient':{const an=n.angle*Math.PI/180;r=lerp3(c.a,c.b,clamp((u-.5)*Math.cos(an)+(v-.5)*Math.sin(an)+.5,0,1));break}
   case'noise':r=lerp3(c.a,c.b,fbm(u*n.scale,v*n.scale,Math.round(n.octaves),n.seed));break;
   case'mix':r=lerp3(out[n.a],out[n.b],n.f);break;
   case'maskmix':r=lerp3(out[n.a],out[n.b],clamp(lum(out[n.m]),0,1));break;
   case'multiply':r=[out[n.a][0]*out[n.b][0],out[n.a][1]*out[n.b][1],out[n.a][2]*out[n.b][2]];break;
   case'add':r=[Math.min(1,out[n.a][0]+out[n.b][0]),Math.min(1,out[n.a][1]+out[n.b][1]),Math.min(1,out[n.a][2]+out[n.b][2])];break;
   case'invert':r=out[n.a].map(x=>1-x);break;
   case'contrast':r=out[n.a].map(x=>clamp((x-.5)*n.contrast+.5+n.brightness,0,1));break}
  out[i]=r}
 return out[graph.length-1]}
function bake(graph,size){
 const px=new Uint8ClampedArray(size*size*4);
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){const c=evalPixel(graph,(x+.5)/size,(y+.5)/size),o=(y*size+x)*4;px[o]=c[0]*255;px[o+1]=c[1]*255;px[o+2]=c[2]*255;px[o+3]=255}
 return px}
/* box-style UV projection for meshes that have no UVs (positions are non-indexed triangles) */
function projectUV(pos,scale=.25){
 const uv=new Float32Array(pos.length/3*2);
 for(let t=0;t<pos.length;t+=9){
  const ux=pos[t+3]-pos[t],uy=pos[t+4]-pos[t+1],uz=pos[t+5]-pos[t+2],vx=pos[t+6]-pos[t],vy=pos[t+7]-pos[t+1],vz=pos[t+8]-pos[t+2];
  const nx=Math.abs(uy*vz-uz*vy),ny=Math.abs(uz*vx-ux*vz),nz=Math.abs(ux*vy-uy*vx),axis=nx>=ny&&nx>=nz?0:ny>=nz?1:2;
  for(let k=0;k<3;k++){const x=pos[t+k*3],y=pos[t+k*3+1],z=pos[t+k*3+2],o=(t/3+k)*2;
   if(axis===0){uv[o]=z*scale+.5;uv[o+1]=y*scale+.5}else if(axis===1){uv[o]=x*scale+.5;uv[o+1]=z*scale+.5}else{uv[o]=x*scale+.5;uv[o+1]=y*scale+.5}}}
 return uv}
const copy=x=>x==null?x:JSON.parse(JSON.stringify(x));
g.Mat={NODES,PRESETS,ENV_PRESETS,ENUMS,validateGraph,validateMat,validateEnv,validateLight,evalPixel,bake,projectUV,copy};
if(typeof module!=='undefined')module.exports=g.Mat;
})(typeof window==='undefined'?globalThis:window);
