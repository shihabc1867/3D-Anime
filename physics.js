/* Physics core: rigid bodies, rope, cloth, soft body, particle fluid (PBF), shatter, bake. Pure and deterministic
   (fixed time steps, no Math.random). Low-quality preview tools scaled for a phone, not a production solver. */
(function(g){
'use strict';
const V={add:(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]],sub:(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]],mul:(a,k)=>[a[0]*k,a[1]*k,a[2]*k],dot:(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],
 cross:(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],len:a=>Math.hypot(a[0],a[1],a[2]),norm:a=>{const l=Math.hypot(a[0],a[1],a[2])||1;return[a[0]/l,a[1]/l,a[2]/l]}};
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
/* quaternions [x,y,z,w] */
const qmul=(a,b)=>[a[3]*b[0]+a[0]*b[3]+a[1]*b[2]-a[2]*b[1],a[3]*b[1]-a[0]*b[2]+a[1]*b[3]+a[2]*b[0],a[3]*b[2]+a[0]*b[1]-a[1]*b[0]+a[2]*b[3],a[3]*b[3]-a[0]*b[0]-a[1]*b[1]-a[2]*b[2]];
const qrot=(q,v)=>{const t=V.mul(V.cross([q[0],q[1],q[2]],v),2);return V.add(V.add(v,V.mul(t,q[3])),V.cross([q[0],q[1],q[2]],t))};
const qinv=q=>[-q[0],-q[1],-q[2],q[3]];
const qnorm=q=>{const l=Math.hypot(...q)||1;return q.map(x=>x/l)};
const qeuler=e=>{const[x,y,z]=e.map(a=>a/2),cx=Math.cos(x),sx=Math.sin(x),cy=Math.cos(y),sy=Math.sin(y),cz=Math.cos(z),sz=Math.sin(z);
 return[sx*cy*cz+cx*sy*sz,cx*sy*cz-sx*cy*sz,cx*cy*sz+sx*sy*cz,cx*cy*cz-sx*sy*sz]};
const toEuler=q=>{const[x,y,z,w]=q,sy=clamp(2*(w*y-z*x),-1,1);return[Math.atan2(2*(w*x+y*z),1-2*(x*x+y*y)),Math.asin(sy),Math.atan2(2*(w*z+x*y),1-2*(y*y+z*z))]};
/* ---------- rigid bodies ---------- */
function makeBody(o){
 const b={id:o.id,shape:o.shape==='sphere'?'sphere':'box',pos:(o.pos||[0,0,0]).slice(),q:qnorm(o.q||qeuler(o.rot||[0,0,0])),v:(o.vel||[0,0,0]).slice(),w:[0,0,0],
  e:clamp(o.restitution===undefined?.3:o.restitution,0,1),mu:clamp(o.friction===undefined?.6:o.friction,0,2),static:!!o.static};
 if(b.shape==='sphere')b.r=Math.max(.01,o.r||.5);else b.h=(o.half||[.5,.5,.5]).map(x=>Math.max(.01,x));
 const m=b.static?0:Math.max(.01,o.mass||1);b.invM=m?1/m:0;
 if(b.static)b.invI=[0,0,0];
 else if(b.shape==='sphere'){const i=.4*m*b.r*b.r;b.invI=[1/i,1/i,1/i]}
 else{const[x,y,z]=b.h.map(a=>2*a);b.invI=[12/(m*(y*y+z*z)),12/(m*(x*x+z*z)),12/(m*(x*x+y*y))]}
 b.sleep=0;return b}
const invIApply=(b,t)=>{const l=qrot(qinv(b.q),t);return qrot(b.q,[l[0]*b.invI[0],l[1]*b.invI[1],l[2]*b.invI[2]])};
const toLocal=(b,p)=>qrot(qinv(b.q),V.sub(p,b.pos)),toWorld=(b,p)=>V.add(qrot(b.q,p),b.pos);
function corners(b){const out=[];for(const sx of[-1,1])for(const sy of[-1,1])for(const sz of[-1,1])out.push(toWorld(b,[sx*b.h[0],sy*b.h[1],sz*b.h[2]]));return out}
const UP=[0,1,0];
function contactsFor(A,B,groundY,out){
 if(A===null){ // ground vs B
  if(B.shape==='sphere'){const d=groundY-(B.pos[1]-B.r);if(d>0)out.push({a:null,b:B,p:[B.pos[0],groundY,B.pos[2]],n:UP,d})}
  else corners(B).forEach(c=>{if(c[1]<groundY)out.push({a:null,b:B,p:c,n:UP,d:groundY-c[1]})});return}
 if(A.static&&B.static)return;
 if(A.shape==='sphere'&&B.shape==='sphere'){const dv=V.sub(B.pos,A.pos),l=V.len(dv),s=A.r+B.r;if(l<s)out.push({a:A,b:B,p:V.add(A.pos,V.mul(dv,A.r/(l||1))),n:l>1e-9?V.mul(dv,1/l):UP,d:s-l});return}
 if(A.shape==='box'&&B.shape==='sphere'){boxSphere(A,B,out);return}
 if(A.shape==='sphere'&&B.shape==='box'){const n=out.length;boxSphere(B,A,out);for(let i=n;i<out.length;i++){const c=out[i];[c.a,c.b]=[c.b,c.a];c.n=V.mul(c.n,-1)}return}
 boxBox(A,B,out);boxBox(B,A,out,true)}
function boxSphere(box,s,out){
 const l=toLocal(box,s.pos),c=[clamp(l[0],-box.h[0],box.h[0]),clamp(l[1],-box.h[1],box.h[1]),clamp(l[2],-box.h[2],box.h[2])],d=V.sub(l,c),dist=V.len(d);
 if(dist>1e-9){if(dist<s.r)out.push({a:box,b:s,p:toWorld(box,c),n:qrot(box.q,V.mul(d,1/dist)),d:s.r-dist})}
 else{let k=0,best=1e9;for(let i=0;i<3;i++){const pen=box.h[i]-Math.abs(l[i]);if(pen<best){best=pen;k=i}}const nl=[0,0,0];nl[k]=Math.sign(l[k])||1;
  out.push({a:box,b:s,p:s.pos.slice(),n:qrot(box.q,nl),d:best+s.r})}}
function boxBox(A,B,out,flip){ // corners of B inside A (a small skin lets resting faces touch exactly)
 corners(B).forEach(c=>{const l=toLocal(A,c),pen=[0,1,2].map(i=>A.h[i]-Math.abs(l[i]));
  if(pen.every(x=>x>-.02)){let k=-1,best=1e9;for(let i=0;i<3;i++)if(pen[i]>1e-4&&pen[i]<best){best=pen[i];k=i}
   if(k<0)return;const nl=[0,0,0];nl[k]=Math.sign(l[k])||1;out.push({a:A,b:B,p:c,n:qrot(A.q,nl),d:best})}})}
function solveContacts(cs,dt,iters){
 const info=cs.map(c=>{const A=c.a,B=c.b,ra=A?V.sub(c.p,A.pos):[0,0,0],rb=V.sub(c.p,B.pos);
  const kN=r=>0; const nA=A?A:null;
  const eff=(n)=>{let k=B.invM+(A?A.invM:0);const ca=A?V.cross(ra,n):null,cb=V.cross(rb,n);if(A)k+=V.dot(V.cross(invIApply(A,ca),ra),n);k+=V.dot(V.cross(invIApply(B,cb),rb),n);return k};
  const t1=Math.abs(c.n[0])<.9?V.norm(V.cross(c.n,[1,0,0])):V.norm(V.cross(c.n,[0,1,0])),t2=V.cross(c.n,t1);
  const vel=()=>{const va=A?V.add(A.v,V.cross(A.w,ra)):[0,0,0],vb=V.add(B.v,V.cross(B.w,rb));return V.sub(vb,va)};
  const vn0=V.dot(vel(),c.n),e=Math.min(A?A.e:1,B.e)*(1)*(vn0<-1?1:0),mu=Math.sqrt((A?A.mu:.6)*B.mu);
  return{c,A,B,ra,rb,t1,t2,vel,kn:1/Math.max(1e-9,eff(c.n)),kt1:1/Math.max(1e-9,eff(t1)),kt2:1/Math.max(1e-9,eff(t2)),bias:Math.max(0,c.d-.005)*.2/dt,e,vn0,mu,jn:0,jt1:0,jt2:0}});
 const apply=(I,imp)=>{const{A,B,ra,rb}=I;B.v=V.add(B.v,V.mul(imp,B.invM));B.w=V.add(B.w,invIApply(B,V.cross(rb,imp)));if(A){A.v=V.sub(A.v,V.mul(imp,A.invM));A.w=V.sub(A.w,invIApply(A,V.cross(ra,imp)))}};
 for(let it=0;it<iters;it++)info.forEach(I=>{
  const{c}=I;let vn=V.dot(I.vel(),c.n);
  const target=-I.e*I.vn0+Math.min(I.bias,3);let j=I.kn*(target-vn);const old=I.jn;I.jn=Math.max(0,old+j);j=I.jn-old;apply(I,V.mul(c.n,j));
  for(const[t,key,kk]of[[I.t1,'jt1','kt1'],[I.t2,'jt2','kt2']]){const vt=V.dot(I.vel(),t);let jt=-vt*I[kk];const o=I[key],lim=I.mu*I.jn;I[key]=clamp(o+jt,-lim,lim);apply(I,V.mul(t,I[key]-o))}})}
/* ---------- particle systems (rope, cloth, soft, fluid) ---------- */
function ptSystem(P,invM){return{p:P,prev:P.map(a=>a.slice()),w:invM,cons:[]}}
function addDist(s,i,j,k=1){const a=s.p[i],b=s.p[j];s.cons.push([i,j,V.len(V.sub(a,b)),k])}
function integratePts(s,dt,gravity,damp,force){
 for(let i=0;i<s.p.length;i++){if(!s.w[i])continue;const p=s.p[i],q=s.prev[i];
  let ax=gravity[0],ay=gravity[1],az=gravity[2];if(force){const f=force(i,p);ax+=f[0];ay+=f[1];az+=f[2]}
  const nx=p[0]+(p[0]-q[0])*damp+ax*dt*dt,ny=p[1]+(p[1]-q[1])*damp+ay*dt*dt,nz=p[2]+(p[2]-q[2])*damp+az*dt*dt;q[0]=p[0];q[1]=p[1];q[2]=p[2];p[0]=nx;p[1]=ny;p[2]=nz}}
function solveDist(s,iters){
 for(let it=0;it<iters;it++)for(const[i,j,rest,k]of s.cons){const a=s.p[i],b=s.p[j],wa=s.w[i],wb=s.w[j],ws=wa+wb;if(!ws)continue;
  const dx=b[0]-a[0],dy=b[1]-a[1],dz=b[2]-a[2],l=Math.hypot(dx,dy,dz);if(l<1e-9)continue;const c=(l-rest)/l*k/ws;
  a[0]+=dx*c*wa;a[1]+=dy*c*wa;a[2]+=dz*c*wa;b[0]-=dx*c*wb;b[1]-=dy*c*wb;b[2]-=dz*c*wb}}
function collidePts(s,groundY,cols,radius,fric){
 for(let i=0;i<s.p.length;i++){if(!s.w[i])continue;const p=s.p[i];
  if(p[1]<groundY+radius){p[1]=groundY+radius;const q=s.prev[i];q[0]+=(p[0]-q[0])*fric;q[2]+=(p[2]-q[2])*fric}
  for(const c of cols){
   if(c.shape==='sphere'){const d=V.sub(p,c.pos),l=V.len(d),r=c.r+radius;if(l<r){const n=l>1e-9?V.mul(d,1/l):UP,q=V.add(c.pos,V.mul(n,r));p[0]=q[0];p[1]=q[1];p[2]=q[2]}}
   else{const l=toLocal(c,p);if(Math.abs(l[0])<c.h[0]+radius&&Math.abs(l[1])<c.h[1]+radius&&Math.abs(l[2])<c.h[2]+radius){let k=0,best=1e9;for(let a=0;a<3;a++){const pen=c.h[a]+radius-Math.abs(l[a]);if(pen<best){best=pen;k=a}}l[k]=Math.sign(l[k]||1)*(c.h[k]+radius);const w=toWorld(c,l);p[0]=w[0];p[1]=w[1];p[2]=w[2]}}}}}
/* rope */
function makeRope(o){
 const n=clamp(Math.round(o.segments||20),2,80),a=o.a||[0,3,0],b=o.b||[3,3,0],P=[],w=[];
 for(let i=0;i<=n;i++){const t=i/n;P.push([a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t-Math.sin(t*Math.PI)*(o.slack||0),a[2]+(b[2]-a[2])*t]);w.push((i===0&&o.pinA!==false)||(i===n&&o.pinB!==false&&o.pinB!==0)?0:1)}
 if(o.pinB===false||o.pinB===0)w[n]=1;
 const s=ptSystem(P,w);for(let i=0;i<n;i++)addDist(s,i,i+1);s.kind='rope';s.radius=o.radius||.03;return s}
/* cloth */
function makeCloth(o){
 const nx=clamp(Math.round(o.nx||16),2,40),nz=clamp(Math.round(o.nz||16),2,40),sx=o.sx||3,sz=o.sz||3,o0=o.origin||[0,3,0],P=[],w=[];
 for(let i=0;i<=nx;i++)for(let j=0;j<=nz;j++){P.push([o0[0]+(i/nx-.5)*sx,o0[1],o0[2]+(j/nz-.5)*sz]);
  const top=j===0,corner=(i===0||i===nx)&&j===0;w.push(o.pin==='top'&&top?0:o.pin==='corners'&&corner?0:o.pin==='four'&&(i===0||i===nx)&&(j===0||j===nz)?0:1)}
 const s=ptSystem(P,w),id=(i,j)=>i*(nz+1)+j;
 for(let i=0;i<=nx;i++)for(let j=0;j<=nz;j++){if(i<nx)addDist(s,id(i,j),id(i+1,j));if(j<nz)addDist(s,id(i,j),id(i,j+1));
  if(i<nx&&j<nz){addDist(s,id(i,j),id(i+1,j+1),.8);addDist(s,id(i+1,j),id(i,j+1),.8)}if(i<nx-1)addDist(s,id(i,j),id(i+2,j),.3);if(j<nz-1)addDist(s,id(i,j),id(i,j+2),.3)}
 s.kind='cloth';s.nx=nx;s.nz=nz;s.radius=.02;s.wind=o.wind||0;return s}
/* soft body */
function icoSoft(detail){
 const t=(1+Math.sqrt(5))/2,P=[[-1,t,0],[1,t,0],[-1,-t,0],[1,-t,0],[0,-1,t],[0,1,t],[0,-1,-t],[0,1,-t],[t,0,-1],[t,0,1],[-t,0,-1],[-t,0,1]].map(V.norm);
 let f=[0,11,5,0,5,1,0,1,7,0,7,10,0,10,11,1,5,9,5,11,4,11,10,2,10,7,6,7,1,8,3,9,4,3,4,2,3,2,6,3,6,8,3,8,9,4,9,5,2,4,11,6,2,10,8,6,7,9,8,1];
 for(let k=0;k<detail;k++){const c=new Map(),nf=[],mid=(a,b)=>{const key=a<b?a+','+b:b+','+a;if(!c.has(key)){P.push(V.norm(V.mul(V.add(P[a],P[b]),.5)));c.set(key,P.length-1)}return c.get(key)};
  for(let i=0;i<f.length;i+=3){const a=f[i],b=f[i+1],cc=f[i+2],ab=mid(a,b),bc=mid(b,cc),ca=mid(cc,a);nf.push(a,ab,ca,b,bc,ab,cc,ca,bc,ab,bc,ca)}f=nf}
 return{P,f}}
const volume=(P,f)=>{let v=0;for(let i=0;i<f.length;i+=3)v+=V.dot(P[f[i]],V.cross(P[f[i+1]],P[f[i+2]]))/6;return v};
function makeSoft(o){
 const ico=icoSoft(clamp(Math.round(o.detail===undefined?2:o.detail),1,3)),r=o.r||.7,c=o.center||[0,3,0],P=ico.P.map(p=>V.add(V.mul(p,r),c)),s=ptSystem(P,P.map(()=>1));
 const seen=new Set();for(let i=0;i<ico.f.length;i+=3)for(let k=0;k<3;k++){const a=ico.f[i+k],b=ico.f[i+(k+1)%3],key=a<b?a+','+b:b+','+a;if(!seen.has(key)){seen.add(key);addDist(s,a,b)}}
 s.kind='soft';s.faces=ico.f;s.v0=Math.abs(volume(P,ico.f));s.pressure=clamp(o.pressure===undefined?1.15:o.pressure,.5,2);s.radius=.02;return s}
function volumeConstraint(s){
 const P=s.p,f=s.faces,target=s.v0*s.pressure;let v=volume(P,f);const grad=P.map(()=>[0,0,0]);
 for(let i=0;i<f.length;i+=3){const a=P[f[i]],b=P[f[i+1]],c=P[f[i+2]],ga=V.mul(V.cross(b,c),1/6),gb=V.mul(V.cross(c,a),1/6),gc=V.mul(V.cross(a,b),1/6);
  for(const[k,gv]of[[f[i],ga],[f[i+1],gb],[f[i+2],gc]]){grad[k][0]+=gv[0];grad[k][1]+=gv[1];grad[k][2]+=gv[2]}}
 let den=0;grad.forEach((gv,i)=>den+=s.w[i]*V.dot(gv,gv));if(den<1e-12)return;const lam=-(v-target)/den;
 P.forEach((p,i)=>{p[0]+=s.w[i]*lam*grad[i][0];p[1]+=s.w[i]*lam*grad[i][1];p[2]+=s.w[i]*lam*grad[i][2]})}
/* position-based fluid (low quality preview) */
function makeFluid(o,rng){
 const n=clamp(Math.round(o.count||300),20,800),box=o.box||{min:[-1.5,0,-1.5],max:[1.5,6,1.5]},d=Math.cbrt((o.fill?o.fill:1)*1/1)*0,h=o.h||.34,sp=h*.5;
 const per=Math.max(1,Math.floor((box.max[0]-box.min[0]-.1)/sp)),perz=Math.max(1,Math.floor((box.max[2]-box.min[2]-.1)/sp)),P=[];
 const start=o.start||[box.min[0]+.1,box.min[1]+.1,box.min[2]+.1];
 for(let k=0;P.length<n;k++){const y=Math.floor(k/(per*perz)),r=k%(per*perz),x=r%per,z=Math.floor(r/per);P.push([start[0]+x*sp+(y%2)*sp*.25,start[1]+y*sp,start[2]+z*sp+(rng?(rng()-.5)*.01:0)])}
 const s=ptSystem(P,P.map(()=>1));s.kind='fluid';s.h=h;s.box=box;s.rho0=0;return s}
const W6=(r,h)=>r>=h?0:Math.pow(h*h-r*r,3)*315/(64*Math.PI*Math.pow(h,9)),gradW=(r,h)=>r>=h||r<1e-9?0:-45/(Math.PI*Math.pow(h,6))*(h-r)*(h-r);
function stepFluid(s,dt,gravity){
 const h=s.h,N=s.p.length,cell=h,grid=new Map(),key=(x,y,z)=>x+','+y+','+z;
 for(let i=0;i<N;i++){const q=s.prev[i],p=s.p[i];q[0]=p[0];q[1]=p[1];q[2]=p[2];s.vel=s.vel||P0(N);const v=s.vel[i];v[0]+=gravity[0]*dt;v[1]+=gravity[1]*dt;v[2]+=gravity[2]*dt;p[0]+=v[0]*dt;p[1]+=v[1]*dt;p[2]+=v[2]*dt}
 const clampBox=p=>{const b=s.box,m=.02;p[0]=clamp(p[0],b.min[0]+m,b.max[0]-m);p[1]=Math.max(p[1],b.min[1]+m);p[2]=clamp(p[2],b.min[2]+m,b.max[2]-m);if(p[1]>b.max[1]-m)p[1]=b.max[1]-m};
 for(let it=0;it<4;it++){
  grid.clear();for(let i=0;i<N;i++){const p=s.p[i],k=key(Math.floor(p[0]/cell),Math.floor(p[1]/cell),Math.floor(p[2]/cell));(grid.get(k)||grid.set(k,[]).get(k)).push(i)}
  const nb=i=>{const p=s.p[i],cx=Math.floor(p[0]/cell),cy=Math.floor(p[1]/cell),cz=Math.floor(p[2]/cell),out=[];for(let x=-1;x<=1;x++)for(let y=-1;y<=1;y++)for(let z=-1;z<=1;z++){const l=grid.get(key(cx+x,cy+y,cz+z));if(l)for(const j of l)if(j!==i){const d=V.sub(p,s.p[j]),r=V.len(d);if(r<h)out.push([j,d,r])}}return out};
  const nbs=new Array(N),lam=new Array(N);
  for(let i=0;i<N;i++){const L=nbs[i]=nb(i);let rho=W6(0,h);for(const[,,r]of L)rho+=W6(r,h);const C=rho/s.rho0-1;let sum=0,gx=[0,0,0];
   for(const[,d,r]of L){const gw=gradW(r,h)/s.rho0,gv=V.mul(d,gw/(r||1));sum+=V.dot(gv,gv);gx=V.add(gx,gv)}sum+=V.dot(gx,gx);lam[i]=C>0?-C/(sum+300):0}
  const dp=P0(N);
  for(let i=0;i<N;i++)for(const[j,d,r]of nbs[i]){const sc=lam[i]+lam[j]-.0001*Math.pow(W6(r,h)/W6(.2*h,h),4),gv=V.mul(d,gradW(r,h)/(r||1)/s.rho0*sc);dp[i][0]+=gv[0];dp[i][1]+=gv[1];dp[i][2]+=gv[2]}
  for(let i=0;i<N;i++){const p=s.p[i];p[0]+=clamp(dp[i][0],-h*.25,h*.25);p[1]+=clamp(dp[i][1],-h*.25,h*.25);p[2]+=clamp(dp[i][2],-h*.25,h*.25);clampBox(p)}}
 for(let i=0;i<N;i++){const p=s.p[i],q=s.prev[i],v=s.vel[i];v[0]=(p[0]-q[0])/dt*.995;v[1]=(p[1]-q[1])/dt*.995;v[2]=(p[2]-q[2])/dt*.995}}
const P0=n=>Array.from({length:n},()=>[0,0,0]);
function initFluid(s){let rho=0;const h=s.h,N=s.p.length,mid=Math.floor(N/2),p=s.p[mid];rho=W6(0,h);for(let j=0;j<N;j++){if(j===mid)continue;const r=V.len(V.sub(p,s.p[j]));rho+=W6(r,h)}s.rho0=rho*1.0;s.vel=P0(N)}
/* ---------- world ---------- */
function World(spec){
 const w={g:spec.gravity||[0,-9.81,0],groundY:spec.groundY||0,bodies:[],cols:[],sys:[],t:0};
 (spec.bodies||[]).forEach(o=>{const b=makeBody(o);(b.static?w.cols:w.bodies).push(b)});
 (spec.statics||[]).forEach(o=>w.cols.push(makeBody({...o,static:true})));
 const rng=spec.rng||(()=>.5);
 (spec.ropes||[]).forEach(o=>{const s=makeRope(o);s.id=o.id;w.sys.push(s)});
 (spec.cloths||[]).forEach(o=>{const s=makeCloth(o);s.id=o.id;w.sys.push(s)});
 (spec.softs||[]).forEach(o=>{const s=makeSoft(o);s.id=o.id;w.sys.push(s)});
 (spec.fluids||[]).forEach(o=>{const s=makeFluid(o,rng);s.id=o.id;initFluid(s);w.sys.push(s)});
 return w}
function stepWorld(w,dt){
 const all=[...w.cols,...w.bodies];
 for(const b of w.bodies){
  b.v=V.add(b.v,V.mul(w.g,dt));b.v=V.mul(b.v,1-.01*dt*10);b.w=V.mul(b.w,1-.02*dt*10);
  if(b.sleep>.6){b.v=[0,0,0];b.w=[0,0,0];continue}}
 const cs=[];
 for(const b of w.bodies){if(b.sleep>.6&&!w.bodies.some(o=>o!==b&&V.len(o.v)>.3))continue;contactsFor(null,b,w.groundY,cs)}
 for(let i=0;i<w.bodies.length;i++){const a=w.bodies[i];for(let j=i+1;j<w.bodies.length;j++)contactsFor(a,w.bodies[j],w.groundY,cs);for(const c of w.cols)contactsFor(c,a,w.groundY,cs)}
 const wakes=new Set();cs.forEach(c=>{wakes.add(c.b);if(c.a)wakes.add(c.a)});
 solveContacts(cs,dt,14);
 for(const b of w.bodies){
  if(b.sleep>.6&&!wakes.has(b))continue;
  b.pos=V.add(b.pos,V.mul(b.v,dt));const wl=V.len(b.w);if(wl>1e-9){const dq=qmul([...V.mul(b.w,Math.sin(wl*dt/2)/wl),Math.cos(wl*dt/2)],b.q);b.q=qnorm(dq)}
  const slow=V.len(b.v)<.08&&V.len(b.w)<.12&&wakes.has(b);b.sleep=slow?b.sleep+dt:0;if(b.sleep>.6){b.v=[0,0,0];b.w=[0,0,0]}}
 const cols=[...w.cols,...w.bodies];
 for(const s of w.sys){
  if(s.kind==='fluid'){stepFluid(s,dt,w.g);continue}
  const force=s.kind==='cloth'&&s.wind?(i,p)=>{const t=w.t;return[s.wind*(Math.sin(t*1.7+p[2]*1.3)*.5+.5),0,s.wind*.3*Math.sin(t*2.3+p[0]*1.1)]}:null;
  integratePts(s,dt,w.g,.995,force);
  const it=s.kind==='soft'?10:s.kind==='cloth'?12:16;
  for(let k=0;k<2;k++){solveDist(s,it/2);if(s.kind==='soft')volumeConstraint(s);collidePts(s,w.groundY,cols,s.radius,.5)}}
 w.t+=dt}
function simulate(spec,fps,frames,onFrame,sub=4){
 const w=World(spec),dt=1/(fps*sub);
 for(let f=0;f<frames;f++){for(let k=0;k<sub;k++)stepWorld(w,dt);onFrame&&onFrame(f,w)}
 return w}
/* bake: Float32 caches for bodies [x,y,z,rx,ry,rz] and systems [x,y,z...] */
function bake(spec,fps,frames,o={}){
 const w=World(spec),dt=1/(fps*(o.sub||4)),cache={fps,frames,bodies:{},systems:{}};
 const bodies=w.bodies;bodies.forEach(b=>cache.bodies[b.id]=new Float32Array(frames*6));w.sys.forEach(s=>cache.systems[s.id]=new Float32Array(frames*s.p.length*3));
 const it={frame:0,done:false,step(){
  if(it.frame>=frames){it.done=true;return false}
  for(let k=0;k<(o.sub||4);k++)stepWorld(w,dt);
  const f=it.frame;bodies.forEach(b=>{const e=toEuler(b.q),a=cache.bodies[b.id];a.set([b.pos[0],b.pos[1],b.pos[2],e[0],e[1],e[2]],f*6)});
  w.sys.forEach(s=>{const a=cache.systems[s.id];s.p.forEach((p,i)=>{a[(f*s.p.length+i)*3]=p[0];a[(f*s.p.length+i)*3+1]=p[1];a[(f*s.p.length+i)*3+2]=p[2]})});
  it.frame++;return true},world:w,cache};
 return it}
/* ---------- shatter (low-quality destruction preview) ---------- */
function clipPoly(poly,n,d){ // keep n·x <= d
 const out=[];for(let i=0;i<poly.length;i++){const a=poly[i],b=poly[(i+1)%poly.length],da=V.dot(n,a)-d,db=V.dot(n,b)-d;
  if(da<=0)out.push(a);if((da<0&&db>0)||(da>0&&db<0)){const t=da/(da-db);out.push(V.add(a,V.mul(V.sub(b,a),t)))}}return out}
function cellMesh(center,others,half,mid){
 let faces=[[[-1,-1,-1],[1,-1,-1],[1,-1,1],[-1,-1,1]],[[-1,1,-1],[-1,1,1],[1,1,1],[1,1,-1]],[[-1,-1,-1],[-1,1,-1],[1,1,-1],[1,-1,-1]],[[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]],[[-1,-1,-1],[-1,-1,1],[-1,1,1],[-1,1,-1]],[[1,-1,-1],[1,1,-1],[1,1,1],[1,-1,1]]].map(f=>f.map(p=>[mid[0]+p[0]*half[0],mid[1]+p[1]*half[1],mid[2]+p[2]*half[2]]));
 for(const o of others){const n=V.norm(V.sub(o,center)),d=V.dot(n,V.mul(V.add(o,center),.5)),cap=[];
  faces=faces.map(f=>{const c=clipPoly(f,n,d);c.forEach((p,i)=>{if(Math.abs(V.dot(n,p)-d)<1e-7)cap.push(p)});return c}).filter(f=>f.length>=3);
  if(cap.length>=3){const u=[];cap.forEach(p=>{if(!u.some(q=>V.len(V.sub(p,q))<1e-6))u.push(p)});
   if(u.length>=3){const c=V.mul(u.reduce((a,p)=>V.add(a,p),[0,0,0]),1/u.length),e1=V.norm(V.sub(u[0],c)),e2=V.cross(n,e1);u.sort((a,b)=>Math.atan2(V.dot(V.sub(a,c),e2),V.dot(V.sub(a,c),e1))-Math.atan2(V.dot(V.sub(b,c),e2),V.dot(V.sub(b,c),e1)));faces.push(u)}}}
 const v=[],f=[];faces.forEach(poly=>{const b=v.length/3;poly.forEach(p=>v.push(...p));for(let i=1;i<poly.length-1;i++)f.push(b,b+i,b+i+1)});
 // orient outward
 let vol=0;for(let i=0;i<f.length;i+=3){const a=[v[f[i]*3],v[f[i]*3+1],v[f[i]*3+2]],b=[v[f[i+1]*3],v[f[i+1]*3+1],v[f[i+1]*3+2]],c=[v[f[i+2]*3],v[f[i+2]*3+1],v[f[i+2]*3+2]];vol+=V.dot(a,V.cross(b,c))}
 if(vol<0)for(let i=0;i<f.length;i+=3)[f[i+1],f[i+2]]=[f[i+2],f[i+1]];return{v,f}}
function shatter(mesh,count,rng){
 if(!g.SolidTools)throw new Error('The solid-geometry module is missing');
 if(mesh.f.length/3>3000)throw new Error('This object has too many triangles to shatter on a phone (limit 3,000).');
 const lo=[1e9,1e9,1e9],hi=[-1e9,-1e9,-1e9];for(let i=0;i<mesh.v.length;i+=3)for(let k=0;k<3;k++){lo[k]=Math.min(lo[k],mesh.v[i+k]);hi[k]=Math.max(hi[k],mesh.v[i+k])}
 const n=clamp(Math.round(count),2,16),seeds=[];for(let i=0;i<n;i++)seeds.push([lo[0]+(hi[0]-lo[0])*rng(),lo[1]+(hi[1]-lo[1])*rng(),lo[2]+(hi[2]-lo[2])*rng()]);
 const big=Math.max(hi[0]-lo[0],hi[1]-lo[1],hi[2]-lo[2])*2+1,mid=[(lo[0]+hi[0])/2,(lo[1]+hi[1])/2,(lo[2]+hi[2])/2],out=[];
 seeds.forEach((s,i)=>{const cell=cellMesh(s,seeds.filter((_,j)=>j!==i),[big,big,big],mid);
  const hull=g.SolidTools.boolean(mesh,cell,'intersect');if(!hull||hull.f.length<12)return;
  const c=[0,0,0];let cnt=0;const l=[1e9,1e9,1e9],h=[-1e9,-1e9,-1e9];for(let k=0;k<hull.v.length;k+=3){for(let a=0;a<3;a++){c[a]+=hull.v[k+a];l[a]=Math.min(l[a],hull.v[k+a]);h[a]=Math.max(h[a],hull.v[k+a])}cnt++}
  const ctr=V.mul(c,1/cnt);for(let k=0;k<hull.v.length;k+=3){hull.v[k]-=ctr[0];hull.v[k+1]-=ctr[1];hull.v[k+2]-=ctr[2]}
  out.push({mesh:{v:hull.v.map(x=>Math.round(x*1e4)/1e4),f:hull.f},center:ctr.map(x=>Math.round(x*1e4)/1e4),half:[(h[0]-l[0])/2,(h[1]-l[1])/2,(h[2]-l[2])/2]})});
 return out}
/* cache encoding for IndexedDB */
function enc(f32){const u=new Uint8Array(f32.buffer,f32.byteOffset,f32.byteLength);let s='';for(let i=0;i<u.length;i+=8192)s+=String.fromCharCode.apply(null,u.subarray(i,i+8192));return typeof btoa==='function'?btoa(s):Buffer.from(s,'binary').toString('base64')}
function dec(b64){const s=typeof atob==='function'?atob(b64):Buffer.from(b64,'base64').toString('binary'),u=new Uint8Array(s.length);for(let i=0;i<s.length;i++)u[i]=s.charCodeAt(i);return new Float32Array(u.buffer)}
g.Physics={World,stepWorld,simulate,bake,shatter,makeBody,qeuler,toEuler,qrot,enc,dec,V,volume,icoSoft};
if(typeof module!=='undefined')module.exports=g.Physics;
})(typeof window==='undefined'?globalThis:window);
