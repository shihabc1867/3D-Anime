(function(g){
'use strict';

function makeRng(seed){
 let s=(seed>>>0)||123456789;
 return function(){
  s=(s+0x6D2B79F5)>>>0;
  let t=Math.imul(s^(s>>>15),1|s);
  t=(t+Math.imul(t^(t>>>7),61|t))^t;
  return((t^(t>>>14))>>>0)/4294967296;
 };
}

const QUALITY_CAPS={
 low:{substeps:2,maxCloth:12,maxRope:16,maxSoft:2,maxBodies:40},
 balanced:{substeps:4,maxCloth:18,maxRope:24,maxSoft:3,maxBodies:80},
 high:{substeps:6,maxCloth:24,maxRope:32,maxSoft:4,maxBodies:150}
};

function clamp(v,a,b){return v<a?a:v>b?b:v}

function createDeformable(cfg,quality){
 const cap=QUALITY_CAPS[quality]||QUALITY_CAPS.balanced;
 const pts=[],prev=[],invM=[],cons=[];
 if(cfg.type==='rope'){
  const n=clamp((cfg.segments|0)||12,3,cap.maxRope);
  const len=Number.isFinite(cfg.length)?clamp(cfg.length,.5,20):3;
  const step=len/(n-1);
  for(let i=0;i<n;i++){
   pts.push([0,2+cfg.length*0-i*step*0.15,i*step*0.85]);
   prev.push(pts[i].slice());
   const pin=(i===0&&cfg.pinStart!==false)||(i===n-1&&!!cfg.pinEnd);
   invM.push(pin?0:1);
   if(i>0)cons.push([i-1,i,Math.hypot(pts[i][0]-pts[i-1][0],pts[i][1]-pts[i-1][1],pts[i][2]-pts[i-1][2])]);
  }
  return{kind:'rope',n,pts,prev,invM,cons};
 }
 if(cfg.type==='cloth'){
  const cols=clamp((cfg.cols|0)||10,3,cap.maxCloth);
  const rows=clamp((cfg.rows|0)||10,3,cap.maxCloth);
  const w=clamp(Number(cfg.width)||2.4,.5,12),h=clamp(Number(cfg.height)||1.8,.5,12);
  const pinMode=cfg.pinMode||'top';
  for(let r=0;r<rows;r++){
   for(let c=0;c<cols;c++){
    const x=(c/(cols-1)-.5)*w,y=2+(1-r/(rows-1))*h*0.2,z=(r/(rows-1))*h*0.8;
    pts.push([x,y,z]);prev.push([x,y,z]);
    let pin=false;
    if(pinMode==='top'&&r===0)pin=true;
    else if(pinMode==='corners'&&r===0&&(c===0||c===cols-1))pin=true;
    else if(pinMode==='left'&&c===0)pin=true;
    invM.push(pin?0:1);
   }
  }
  const idx=(r,c)=>r*cols+c;
  const addC=(a,b)=>{
   const d=Math.hypot(pts[a][0]-pts[b][0],pts[a][1]-pts[b][1],pts[a][2]-pts[b][2]);
   cons.push([a,b,d]);
  };
  for(let r=0;r<rows;r++){
   for(let c=0;c<cols;c++){
    if(c+1<cols)addC(idx(r,c),idx(r,c+1));
    if(r+1<rows)addC(idx(r,c),idx(r+1,c));
    if(c+1<cols&&r+1<rows){addC(idx(r,c),idx(r+1,c+1));addC(idx(r+1,c),idx(r,c+1));}
   }
  }
  const faces=[];
  for(let r=0;r<rows-1;r++){
   for(let c=0;c<cols-1;c++){
    const a=idx(r,c),b=idx(r,c+1),d=idx(r+1,c),e=idx(r+1,c+1);
    faces.push(a,d,b,b,d,e);
   }
  }
  return{kind:'cloth',cols,rows,pts,prev,invM,cons,faces};
 }
 // soft body lattice
 const res=clamp((cfg.res|0)||2,1,cap.maxSoft);
 const nx=res+1,sz=clamp(Number(cfg.size)||1.2,.3,6);
 const id=(x,y,z)=>(x*nx+y)*nx+z;
 for(let x=0;x<nx;x++)for(let y=0;y<nx;y++)for(let z=0;z<nx;z++){
  const p=[(x/res-.5)*sz,(y/res-.5)*sz,(z/res-.5)*sz];
  pts.push(p);prev.push(p.slice());invM.push(1);
 }
 const addS=(a,b)=>{
  const d=Math.hypot(pts[a][0]-pts[b][0],pts[a][1]-pts[b][1],pts[a][2]-pts[b][2]);
  cons.push([a,b,d]);
 };
 for(let x=0;x<nx;x++)for(let y=0;y<nx;y++)for(let z=0;z<nx;z++){
  const a=id(x,y,z);
  if(x+1<nx)addS(a,id(x+1,y,z));
  if(y+1<nx)addS(a,id(x,y+1,z));
  if(z+1<nx)addS(a,id(x,y,z+1));
  if(x+1<nx&&y+1<nx)addS(a,id(x+1,y+1,z));
  if(y+1<nx&&z+1<nx)addS(a,id(x,y+1,z+1));
  if(x+1<nx&&z+1<nx)addS(a,id(x+1,y,z+1));
 }
 return{kind:'soft',nx,pts,prev,invM,cons,restCenter:[0,0,0]};
}

function stepDeformable(df,cfg,dt,gravity,rng,t){
 const damp=clamp(1-(cfg.damping!==undefined?cfg.damping:.02),0.8,0.999);
 const wind=cfg.wind||[0,0,0];
 const turb=Number(cfg.turbulence)||0;
 const n=df.pts.length;
 for(let i=0;i<n;i++){
  if(df.invM[i]===0)continue;
  const p=df.pts[i],pv=df.prev[i];
  const vx=(p[0]-pv[0])*damp,vy=(p[1]-pv[1])*damp,vz=(p[2]-pv[2])*damp;
  pv[0]=p[0];pv[1]=p[1];pv[2]=p[2];
  const wx=wind[0]+(turb?Math.sin(t*3.1+p[1]*2+i*0.3)*turb:0)+(rng()-0.5)*turb*0.3;
  const wz=wind[2]+(turb?Math.cos(t*2.7+p[0]*2+i*0.2)*turb:0);
  p[0]+=vx+(gravity[0]+wx)*dt*dt;
  p[1]+=vy+(gravity[1]+(wind[1]||0))*dt*dt;
  p[2]+=vz+(gravity[2]+wz)*dt*dt;
 }
 const stiff=clamp(cfg.stiffness!==undefined?cfg.stiffness:.85,.05,1);
 const iters=df.kind==='soft'?4:3;
 for(let k=0;k<iters;k++){
  for(let c=0;c<df.cons.length;c++){
   const [ia,ib,rest]=df.cons[c];
   const wa=df.invM[ia],wb=df.invM[ib],w=wa+wb;
   if(w===0)continue;
   const a=df.pts[ia],b=df.pts[ib];
   const dx=b[0]-a[0],dy=b[1]-a[1],dz=b[2]-a[2];
   const d=Math.hypot(dx,dy,dz)||1e-6;
   const diff=((d-rest)/d)*stiff;
   const ca=wa/w,cb=wb/w;
   a[0]+=dx*diff*ca;a[1]+=dy*diff*ca;a[2]+=dz*diff*ca;
   b[0]-=dx*diff*cb;b[1]-=dy*diff*cb;b[2]-=dz*diff*cb;
  }
  const floorY=cfg.floorY!==undefined?cfg.floorY:0.02;
  for(let i=0;i<n;i++){
   if(df.invM[i]===0)continue;
   if(df.pts[i][1]<floorY){
    df.pts[i][1]=floorY;
    df.prev[i][0]=df.pts[i][0]-(df.pts[i][0]-df.prev[i][0])*0.7;
    df.prev[i][2]=df.pts[i][2]-(df.pts[i][2]-df.prev[i][2])*0.7;
   }
  }
 }
}

function createWorld(opts){
 const o=opts||{};
 const gravity=Array.isArray(o.gravity)?o.gravity.slice(0,3):[0,-9.81,0];
 const fps=clamp(Number(o.fps)||24,10,120);
 const quality=QUALITY_CAPS[o.quality]?o.quality:'balanced';
 const seed=(o.seed>>>0)||42;
 const bodies=[];
 const deformables=new Map();
 const cache=new Map(); // frameIndex -> snapshot
 let time=0,frame=0,rng=makeRng(seed);

 function addBody(b){
  const cap=(QUALITY_CAPS[quality]||QUALITY_CAPS.balanced).maxBodies;
  if(bodies.length>=cap)return null;
  const body={
   id:b.id,
   mass:Number.isFinite(b.mass)?Math.max(0,b.mass):1,
   restitution:clamp(Number.isFinite(b.restitution)?b.restitution:.45,0,1),
   friction:clamp(Number.isFinite(b.friction)?b.friction:.5,0,1),
   shape:b.shape||'box',
   radius:Number.isFinite(b.radius)?Math.max(.05,b.radius):.5,
   half:Array.isArray(b.half)?b.half.slice(0,3):[.5,.5,.5],
   pos:Array.isArray(b.pos)?b.pos.slice(0,3):[0,1,0],
   rot:Array.isArray(b.rot)?b.rot.slice(0,3):[0,0,0],
   vel:Array.isArray(b.vel)?b.vel.slice(0,3):[0,0,0],
   angVel:Array.isArray(b.angVel)?b.angVel.slice(0,3):[0,0,0],
   damping:clamp(Number.isFinite(b.damping)?b.damping:.01,0,.5),
   pin:b.pin||null
  };
  bodies.push(body);
  return body;
 }

 function step(dt){
  const cap=QUALITY_CAPS[quality]||QUALITY_CAPS.balanced;
  const sub=cap.substeps,sdt=dt/sub;
  for(let s=0;s<sub;s++){
   // integrate rigid bodies
   for(let i=0;i<bodies.length;i++){
    const b=bodies[i];
    if(b.mass<=0)continue;
    const damp=Math.max(0,1-b.damping*sdt);
    b.vel[0]=(b.vel[0]+gravity[0]*sdt)*damp;
    b.vel[1]=(b.vel[1]+gravity[1]*sdt)*damp;
    b.vel[2]=(b.vel[2]+gravity[2]*sdt)*damp;
    b.pos[0]+=b.vel[0]*sdt;
    b.pos[1]+=b.vel[1]*sdt;
    b.pos[2]+=b.vel[2]*sdt;
    b.rot[0]+=b.angVel[0]*sdt;
    b.rot[1]+=b.angVel[1]*sdt;
    b.rot[2]+=b.angVel[2]*sdt;
    b.angVel[0]*=damp;b.angVel[1]*=damp;b.angVel[2]*=damp;
    if(b.pin){
     const dx=b.pos[0]-b.pin.point[0],dy=b.pos[1]-b.pin.point[1],dz=b.pos[2]-b.pin.point[2];
     const d=Math.hypot(dx,dy,dz)||1e-6,L=b.pin.length||2;
     if(d>L){
      const nx=dx/d,ny=dy/d,nz=dz/d,err=d-L;
      b.pos[0]-=nx*err;b.pos[1]-=ny*err;b.pos[2]-=nz*err;
      const vn=b.vel[0]*nx+b.vel[1]*ny+b.vel[2]*nz;
      if(vn>0){b.vel[0]-=nx*vn;b.vel[1]-=ny*vn;b.vel[2]-=nz*vn;}
     }
    }
    // ground plane y=0
    const bottom=b.shape==='sphere'?b.radius:b.half[1];
    if(b.pos[1]-bottom<0){
     b.pos[1]=bottom;
     if(b.vel[1]<0){
      b.vel[1]=-b.vel[1]*b.restitution;
      if(Math.abs(b.vel[1])<0.08)b.vel[1]=0;
      const f=1-b.friction*0.35;
      b.vel[0]*=f;b.vel[2]*=f;
      b.angVel[2]-=b.vel[0]*0.15;b.angVel[0]+=b.vel[2]*0.15;
     }
    }
   }
   // pairwise rigid body collisions
   for(let i=0;i<bodies.length;i++){
    for(let j=i+1;j<bodies.length;j++){
     const a=bodies[i],b=bodies[j];
     if(a.mass<=0&&b.mass<=0)continue;
     const invA=a.mass>0?1/a.mass:0,invB=b.mass>0?1/b.mass:0,invSum=invA+invB;
     if(invSum===0)continue;
     let nx=0,ny=0,nz=0,pen=0;
     if(a.shape==='sphere'&&b.shape==='sphere'){
      const dx=b.pos[0]-a.pos[0],dy=b.pos[1]-a.pos[1],dz=b.pos[2]-a.pos[2];
      const d=Math.hypot(dx,dy,dz),r=a.radius+b.radius;
      if(d<r&&d>1e-6){nx=dx/d;ny=dy/d;nz=dz/d;pen=r-d;}
     }else{
      const ha=a.shape==='sphere'?[a.radius,a.radius,a.radius]:a.half;
      const hb=b.shape==='sphere'?[b.radius,b.radius,b.radius]:b.half;
      const dx=b.pos[0]-a.pos[0],dy=b.pos[1]-a.pos[1],dz=b.pos[2]-a.pos[2];
      const ox=(ha[0]+hb[0])-Math.abs(dx),oy=(ha[1]+hb[1])-Math.abs(dy),oz=(ha[2]+hb[2])-Math.abs(dz);
      if(ox>0&&oy>0&&oz>0){
       if(ox<oy&&ox<oz){nx=dx>=0?1:-1;pen=ox;}
       else if(oy<oz){ny=dy>=0?1:-1;pen=oy;}
       else{nz=dz>=0?1:-1;pen=oz;}
      }
     }
     if(pen>0){
      const corr=pen/invSum;
      a.pos[0]-=nx*corr*invA;a.pos[1]-=ny*corr*invA;a.pos[2]-=nz*corr*invA;
      b.pos[0]+=nx*corr*invB;b.pos[1]+=ny*corr*invB;b.pos[2]+=nz*corr*invB;
      const rvx=b.vel[0]-a.vel[0],rvy=b.vel[1]-a.vel[1],rvz=b.vel[2]-a.vel[2];
      const vn=rvx*nx+rvy*ny+rvz*nz;
      if(vn<0){
       const e=Math.min(a.restitution,b.restitution);
       const jn=-(1+e)*vn/invSum;
       a.vel[0]-=jn*invA*nx;a.vel[1]-=jn*invA*ny;a.vel[2]-=jn*invA*nz;
       b.vel[0]+=jn*invB*nx;b.vel[1]+=jn*invB*ny;b.vel[2]+=jn*invB*nz;
       const fr=Math.max(a.friction,b.friction);
       const tx=rvx-vn*nx,ty=rvy-vn*ny,tz=rvz-vn*nz,tl=Math.hypot(tx,ty,tz);
       if(tl>1e-5){
        const jt=Math.min(fr*jn,tl/invSum);
        const ux=tx/tl,uy=ty/tl,uz=tz/tl;
        a.vel[0]+=jt*invA*ux;a.vel[1]+=jt*invA*uy;a.vel[2]+=jt*invA*uz;
        b.vel[0]-=jt*invB*ux;b.vel[1]-=jt*invB*uy;b.vel[2]-=jt*invB*uz;
       }
      }
     }
    }
   }
   deformables.forEach(entry=>{
    stepDeformable(entry.df,entry.cfg,sdt,gravity,rng,time);
   });
   time+=sdt;
  }
  frame++;
 }

 function snapshot(){
  const bSnap=bodies.map(b=>({id:b.id,p:b.pos.slice(),r:b.rot.slice(),v:b.vel.slice(),av:b.angVel.slice()}));
  const dSnap={};
  deformables.forEach((e,id)=>{dSnap[id]=e.df.pts.map(p=>p.slice());});
  return{frame,time,bodies:bSnap,deformables:dSnap};
 }

 return{
  get bodies(){return bodies},
  get deformables(){return deformables},
  get cache(){return cache},
  get time(){return time},
  get frame(){return frame},
  addBody,
  addDeformable(id,cfg){
   const df=createDeformable(cfg,quality);
   deformables.set(id,{df,cfg});
   return df;
  },
  step,
  snapshot,
  cacheFrame(f){cache.set(f,snapshot());},
  reset(){time=0;frame=0;rng=makeRng(seed);bodies.length=0;deformables.clear();cache.clear();}
 };
}

function shapeFromItem(m){
 const ud=m.userData||{},t=ud.t||'box',s=m.scale||{x:1,y:1,z:1};
 if(t==='sphere')return{shape:'sphere',radius:.6*Math.max(s.x,s.y,s.z),half:[.6*s.x,.6*s.y,.6*s.z]};
 if(t==='plane')return{shape:'box',radius:2*Math.max(s.x,s.z),half:[2*s.x,.025*s.y,2*s.z]};
 if(t==='cylinder'||t==='cone')return{shape:'box',radius:.6*Math.max(s.x,s.y,s.z),half:[.5*s.x,.6*s.y,.5*s.z]};
 return{shape:'box',radius:.5*Math.max(s.x,s.y,s.z),half:[.5*s.x,.5*s.y,.5*s.z]};
}

let activeCfg={gravity:[0,-9.81,0],quality:'balanced',seed:42};
let cachedFrames=new Map(); // frame -> {bodies:{id:{p,r}}, deformables:{id:pts}}
let lastKey='';

function worldKey(items,fps,cfg){
 return JSON.stringify({
  fps,cfg,
  items:items.filter(m=>m.userData&&m.userData.phys).map(m=>({
   id:m.userData.id,p:m.position.toArray(),r:[m.rotation.x,m.rotation.y,m.rotation.z],
   s:m.scale.toArray(),phys:m.userData.phys
  }))
 });
}

function buildWorld(items,fps,cfg){
 const w=createWorld({gravity:cfg.gravity,fps,quality:cfg.quality,seed:cfg.seed});
 items.forEach(m=>{
  const p=m.userData&&m.userData.phys;
  if(!p||!p.type||p.type==='none')return;
  if(p.type==='rigid'){
   const sh=shapeFromItem(m);
   w.addBody({
    id:m.userData.id,
    mass:p.mass!==undefined?p.mass:(m.userData.t==='plane'?0:1),
    restitution:p.restitution!==undefined?p.restitution:.45,
    friction:p.friction!==undefined?p.friction:.5,
    shape:sh.shape,radius:sh.radius,half:sh.half,
    pos:m.position.toArray(),
    rot:[m.rotation.x,m.rotation.y,m.rotation.z],
    vel:p.vel?p.vel.slice():[0,0,0],
    pin:p.pin||null
   });
  }else if(p.type==='rope'||p.type==='cloth'||p.type==='soft'){
   const df=w.addDeformable(m.userData.id,p);
   const base=m.position.toArray();
   for(let i=0;i<df.pts.length;i++){
    df.pts[i][0]+=base[0];df.pts[i][1]+=base[1];df.pts[i][2]+=base[2];
    df.prev[i][0]=df.pts[i][0];df.prev[i][1]=df.pts[i][1];df.prev[i][2]=df.pts[i][2];
   }
  }
 });
 return w;
}

function ensureFrame(targetFrame,items,fps){
 const key=worldKey(items,fps,activeCfg);
 if(key!==lastKey){cachedFrames.clear();lastKey=key;}
 if(cachedFrames.has(targetFrame))return cachedFrames.get(targetFrame);
 const hasPhys=items.some(m=>m.userData&&m.userData.phys&&m.userData.phys.type&&m.userData.phys.type!=='none');
 if(!hasPhys)return null;
 const maxF=clamp(targetFrame|0,0,Math.ceil(fps*60));
 const w=buildWorld(items,fps,activeCfg);
 const dt=1/fps;
 for(let f=0;f<=maxF;f++){
  if(!cachedFrames.has(f)){
   const snap=w.snapshot(),bMap={};
   snap.bodies.forEach(b=>{bMap[b.id]={p:b.p,r:b.r};});
   cachedFrames.set(f,{bodies:bMap,deformables:snap.deformables});
  }
  if(f<maxF)w.step(dt);
 }
 return cachedFrames.get(maxF);
}

function updateDeformableMesh(m,pts,cfg){
 if(!m.geometry)return;
 if(cfg.type==='cloth'){
  const posAttr=m.geometry.attributes.position;
  if(posAttr&&posAttr.count===pts.length){
   for(let i=0;i<pts.length;i++)posAttr.setXYZ(i,pts[i][0]-m.position.x,pts[i][1]-m.position.y,pts[i][2]-m.position.z);
   posAttr.needsUpdate=true;
   m.geometry.computeVertexNormals();
  }
 }else if(cfg.type==='rope'&&typeof THREE!=='undefined'){
  const flat=[];
  for(let i=0;i<pts.length;i++)flat.push(pts[i][0]-m.position.x,pts[i][1]-m.position.y,pts[i][2]-m.position.z);
  const posAttr=m.geometry.attributes.position;
  if(posAttr&&posAttr.count===pts.length){
   for(let i=0;i<pts.length;i++)posAttr.setXYZ(i,flat[i*3],flat[i*3+1],flat[i*3+2]);
   posAttr.needsUpdate=true;
  }
 }else if(cfg.type==='soft'){
  const posAttr=m.geometry.attributes.position;
  if(posAttr){
   let cx=0,cy=0,cz=0;
   for(let i=0;i<pts.length;i++){cx+=pts[i][0];cy+=pts[i][1];cz+=pts[i][2];}
   cx/=pts.length;cy/=pts.length;cz/=pts.length;
   m.position.set(cx,cy,cz);
  }
 }
}

function applyFrame(t,items,fps){
 const f=Math.max(0,Math.round(t*fps));
 const snap=ensureFrame(f,items,fps);
 if(!snap)return[];
 const saved=[];
 items.forEach(m=>{
  const p=m.userData&&m.userData.phys;
  if(!p||!p.type||p.type==='none')return;
  saved.push([m,m.position.clone(),m.rotation.clone()]);
  const b=snap.bodies[m.userData.id];
  if(b){m.position.fromArray(b.p);m.rotation.set(b.r[0],b.r[1],b.r[2]);}
  const dfPts=snap.deformables[m.userData.id];
  if(dfPts)updateDeformableMesh(m,dfPts,p);
 });
 return saved;
}

function bakeToKeys(m,items,startT,endT,fps){
 const keys=[];
 const f0=Math.max(0,Math.round(startT*fps)),f1=Math.max(f0,Math.round(endT*fps));
 for(let f=f0;f<=f1;f++){
  const snap=ensureFrame(f,items,fps);
  if(!snap)continue;
  const b=snap.bodies[m.userData.id];
  const t=+(f/fps).toFixed(4);
  if(b){
   keys.push({t,p:b.p.slice(),r:b.r.slice(),s:m.scale.toArray(),c:'#'+m.material.color.getHexString(),o:m.material.opacity,ro:m.material.roughness});
  }
 }
 return keys;
}

const api={
 makeRng,createWorld,createDeformable,QUALITY_CAPS,
 getConfig:()=>Object.assign({},activeCfg),
 setConfig:c=>{activeCfg=Object.assign({},activeCfg,c||{});cachedFrames.clear();lastKey='';},
 invalidate:()=>{cachedFrames.clear();lastKey='';},
 cacheAll:(items,dur,fps)=>{
  const f1=Math.max(1,Math.ceil(dur*fps));
  ensureFrame(f1,items,fps);
  return cachedFrames.size;
 },
 exportCache:()=>JSON.stringify({cfg:activeCfg,frames:Array.from(cachedFrames.entries())}),
 applyFrame,
 bakeToKeys
};

g.Physics=api;
if(typeof module!=='undefined')module.exports=api;
})(typeof window==='undefined'?globalThis:window);
