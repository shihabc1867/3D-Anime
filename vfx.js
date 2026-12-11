(function(g){
'use strict';

const CAPS={low:150,balanced:350,high:700};
const PRESETS={
 fire:{kind:'fire',count:180,rate:45,life:1.1,speed:2.2,spread:.45,gravity:.6,size:.55,color:'#ff7a1a',colorEnd:'#ff1e00',additive:true},
 smoke:{kind:'smoke',count:140,rate:25,life:2.6,speed:1.1,spread:.55,gravity:.35,size:1.1,color:'#9aa3b2',colorEnd:'#2a2f3a',additive:false},
 explosion:{kind:'explosion',count:260,rate:260,life:1.4,speed:5.5,spread:1,gravity:-3.5,size:.85,color:'#ffd15c',colorEnd:'#6b2010',additive:true,burst:true},
 sparks:{kind:'sparks',count:200,rate:60,life:1.3,speed:4.2,spread:.8,gravity:-9.8,size:.28,color:'#ffe484',colorEnd:'#ff5500',additive:true}
};

function makeRng(seed){
 let s=(seed>>>0)||987654321;
 return function(){
  s=(s+0x6D2B79F5)>>>0;
  let t=Math.imul(s^(s>>>15),1|s);
  t=(t+Math.imul(t^(t>>>7),61|t))^t;
  return((t^(t>>>14))>>>0)/4294967296;
 };
}

function hexRgb(h){
 const n=parseInt((h||'#ffffff').replace('#',''),16);
 return[((n>>16)&255)/255,((n>>8)&255)/255,(n&255)/255];
}

function evalEmitter(cfg,t,quality){
 const cap=CAPS[quality]||CAPS.balanced;
 const count=Math.min(cap,Math.max(10,(cfg.count|0)||150));
 const life=Math.max(.2,Number(cfg.life)||1.5);
 const speed=Number.isFinite(cfg.speed)?cfg.speed:2.5;
 const spread=Number.isFinite(cfg.spread)?cfg.spread:.5;
 const grav=Number.isFinite(cfg.gravity)?cfg.gravity:-2;
 const burst=!!cfg.burst;
 const rng=makeRng((cfg.seed|0)||1337);
 const c0=hexRgb(cfg.color||'#ffa53d'),c1=hexRgb(cfg.colorEnd||'#ff2200');
 const pos=new Float32Array(count*3),col=new Float32Array(count*3);
 let active=0;

 for(let i=0;i<count;i++){
  const delay=burst?rng()*0.08:(i/count)*life;
  const localT=burst?t-delay:((t-delay)%life+life)%life;
  const u=localT/life;
  const rx=(rng()-.5)*2,ry=rng(),rz=(rng()-.5)*2;
  const dirX=rx*spread,dirY=burst?(rng()-.25)*1.4:(0.6+ry*0.7),dirZ=rz*spread;
  if(burst&&(t<delay||t>delay+life)){
   pos[i*3]=0;pos[i*3+1]=-9999;pos[i*3+2]=0;
   continue;
  }
  active++;
  const drag=cfg.kind==='smoke'?0.65:0.85;
  const k=(1-Math.exp(-drag*localT))/drag;
  pos[i*3]=dirX*speed*k;
  pos[i*3+1]=dirY*speed*k+0.5*grav*localT*localT;
  pos[i*3+2]=dirZ*speed*k;
  if(pos[i*3+1]<0&&cfg.kind==='sparks')pos[i*3+1]=Math.abs(pos[i*3+1])*0.45;
  const fade=1-u;
  col[i*3]=(c0[0]*(1-u)+c1[0]*u)*fade;
  col[i*3+1]=(c0[1]*(1-u)+c1[1]*u)*fade;
  col[i*3+2]=(c0[2]*(1-u)+c1[2]*u)*fade;
 }
 return{count,active,pos,col};
}

let spriteTex=null;
function getSprite(){
 if(spriteTex||typeof THREE==='undefined'||typeof document==='undefined')return spriteTex;
 const cv=document.createElement('canvas');cv.width=64;cv.height=64;
 const cx=cv.getContext('2d'),g2=cx.createRadialGradient(32,32,2,32,32,30);
 g2.addColorStop(0,'rgba(255,255,255,1)');
 g2.addColorStop(0.4,'rgba(255,255,255,0.65)');
 g2.addColorStop(1,'rgba(255,255,255,0)');
 cx.fillStyle=g2;cx.fillRect(0,0,64,64);
 spriteTex=new THREE.CanvasTexture(cv);
 return spriteTex;
}

const pools=new Map(); // itemId -> THREE.Points

function syncPointCloud(m,t,scene,quality){
 if(typeof THREE==='undefined')return;
 const cfg=m.userData&&m.userData.vfx;
 if(!cfg||!cfg.kind||cfg.kind==='none'){removePool(m.userData&&m.userData.id);return;}
 const id=m.userData.id;
 const res=evalEmitter(cfg,t,quality);
 let pts=pools.get(id);
 if(!pts||pts.geometry.attributes.position.count!==res.count){
  removePool(id);
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.BufferAttribute(res.pos,3));
  geo.setAttribute('color',new THREE.BufferAttribute(res.col,3));
  const mat=new THREE.PointsMaterial({
   size:cfg.size||.6,
   map:getSprite(),
   vertexColors:true,
   transparent:true,
   depthWrite:false,
   blending:cfg.additive!==false?THREE.AdditiveBlending:THREE.NormalBlending
  });
  pts=new THREE.Points(geo,mat);
  pts.frustumCulled=false;
  scene.add(pts);
  pools.set(id,pts);
 }else{
  pts.geometry.attributes.position.array.set(res.pos);
  pts.geometry.attributes.position.needsUpdate=true;
  pts.geometry.attributes.color.array.set(res.col);
  pts.geometry.attributes.color.needsUpdate=true;
  pts.material.size=cfg.size||.6;
  pts.material.blending=cfg.additive!==false?THREE.AdditiveBlending:THREE.NormalBlending;
 }
 pts.position.copy(m.position);
}

function removePool(id){
 const pts=pools.get(id);
 if(!pts)return;
 if(pts.parent)pts.parent.remove(pts);
 pts.geometry.dispose();
 pts.material.dispose();
 pools.delete(id);
}

let quality='balanced',fogDensity=0,fogColor='#1b1e24';

function applyCompositing(scene){
 if(typeof THREE==='undefined'||!scene)return;
 if(fogDensity>0)scene.fog=new THREE.FogExp2(fogColor,fogDensity);
 else scene.fog=null;
}

const api={
 PRESETS,CAPS,evalEmitter,
 getQuality:()=>quality,
 setQuality:q=>{if(CAPS[q])quality=q;},
 getCompositing:()=>({fogDensity,fogColor}),
 setCompositing:(o,scene)=>{
  if(o){
   if(Number.isFinite(o.fogDensity))fogDensity=Math.max(0,Math.min(.25,o.fogDensity));
   if(typeof o.fogColor==='string')fogColor=o.fogColor;
  }
  applyCompositing(scene);
 },
 evaluate:(t,items,scene)=>{
  if(!items)return;
  const activeIds=new Set();
  items.forEach(m=>{
   if(m.userData&&m.userData.vfx&&m.userData.vfx.kind&&m.userData.vfx.kind!=='none'){
    activeIds.add(m.userData.id);
    syncPointCloud(m,t,scene,quality);
   }
  });
  pools.forEach((_,id)=>{if(!activeIds.has(id))removePool(id);});
 },
 disposeAll:()=>{
  Array.from(pools.keys()).forEach(removePool);
 }
};

g.VFX=api;
if(typeof module!=='undefined')module.exports=api;
})(typeof window==='undefined'?globalThis:window);
