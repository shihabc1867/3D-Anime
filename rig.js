/* Phase 8: skeleton maths. Pure JavaScript (no THREE, no DOM), tested in Node.
   Conventions: quaternion = [x,y,z,w]; Euler order XYZ (same as three.js); a bone points along its local +Y; the character faces +Z; its left side is +X.
   Animation is described as "deltas": a rotation of a bone about the world axes of the REST pose (X = swing forward/back, Y = turn, Z = sideways).
   A child's delta is applied first and the parent's on top, so rotating a thigh carries the shin with it. */
(function(g){
'use strict';
/* ---------- quaternions and vectors ---------- */
const Q0=[0,0,0,1];
const qMul=(a,b)=>[a[3]*b[0]+a[0]*b[3]+a[1]*b[2]-a[2]*b[1],a[3]*b[1]-a[0]*b[2]+a[1]*b[3]+a[2]*b[0],a[3]*b[2]+a[0]*b[1]-a[1]*b[0]+a[2]*b[3],a[3]*b[3]-a[0]*b[0]-a[1]*b[1]-a[2]*b[2]];
const qInv=a=>{const n=a[0]*a[0]+a[1]*a[1]+a[2]*a[2]+a[3]*a[3]||1;return[-a[0]/n,-a[1]/n,-a[2]/n,a[3]/n]};
const qNorm=a=>{const n=Math.hypot(a[0],a[1],a[2],a[3])||1;return[a[0]/n,a[1]/n,a[2]/n,a[3]/n]};
function qAxis(axis,ang){const s=Math.sin(ang/2);return[axis[0]*s,axis[1]*s,axis[2]*s,Math.cos(ang/2)]}
function qEuler(x,y,z){ // three.js order XYZ
 const c1=Math.cos(x/2),c2=Math.cos(y/2),c3=Math.cos(z/2),s1=Math.sin(x/2),s2=Math.sin(y/2),s3=Math.sin(z/2);
 return[s1*c2*c3+c1*s2*s3,c1*s2*c3-s1*c2*s3,c1*c2*s3+s1*s2*c3,c1*c2*c3-s1*s2*s3]}
function qToEuler(q){ // inverse of qEuler
 const[x,y,z,w]=qNorm(q),m11=1-2*(y*y+z*z),m12=2*(x*y-z*w),m13=2*(x*z+y*w),m23=2*(y*z-x*w),m33=1-2*(x*x+y*y);
 const ey=Math.asin(Math.max(-1,Math.min(1,m13)));
 if(Math.abs(m13)<.9999999)return[Math.atan2(-m23,m33),ey,Math.atan2(-m12,m11)];
 return[Math.atan2(2*(y*z+x*w),1-2*(x*x+z*z)),ey,0]}
const qRot=(q,v)=>{const p=qMul(qMul(q,[v[0],v[1],v[2],0]),qInv(q));return[p[0],p[1],p[2]]};
const vAdd=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]],vSub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]],vMul=(a,k)=>[a[0]*k,a[1]*k,a[2]*k];
const vDot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],vLen=a=>Math.hypot(a[0],a[1],a[2]);
const vCross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const vNorm=a=>{const l=vLen(a);return l<1e-12?[0,1,0]:[a[0]/l,a[1]/l,a[2]/l]};
function qFromTo(a,b){ // smallest rotation taking direction a to direction b
 a=vNorm(a);b=vNorm(b);const d=vDot(a,b);
 if(d>.999999)return Q0.slice();
 if(d<-.999999){let ax=vCross([1,0,0],a);if(vLen(ax)<1e-6)ax=vCross([0,1,0],a);return qAxis(vNorm(ax),Math.PI)}
 const c=vCross(a,b);return qNorm([c[0],c[1],c[2],1+d])}
const qSlerp=(a,b,t)=>{let d=a[0]*b[0]+a[1]*b[1]+a[2]*b[2]+a[3]*b[3];if(d<0){b=b.map(v=>-v);d=-d}
 if(d>.9995)return qNorm(a.map((v,i)=>v+(b[i]-v)*t));const th=Math.acos(d),s=Math.sin(th);
 const k1=Math.sin((1-t)*th)/s,k2=Math.sin(t*th)/s;return a.map((v,i)=>v*k1+b[i]*k2)};

/* ---------- skeleton templates (rest pose in world space) ---------- */
// bone: n name, p parent name, h head position, d direction, l length
const B=(n,p,h,d,l)=>({n,p,h,d,l});
const CENTER=['hips','spine','chest','neck','head'];
const mirror=(n,p,h,d,l)=>{const c=!p||CENTER.includes(p);return[B(n+'.L',c?p:p+'.L',h,d,l),B(n+'.R',c?p:p+'.R',[-h[0],h[1],h[2]],[-d[0],d[1],d[2]],l)]};
function humanoidBones(){
 const out=[B('hips',null,[0,.95,0],[0,1,0],.12),B('spine','hips',[0,1.05,0],[0,1,0],.2),B('chest','spine',[0,1.25,0],[0,1,0],.25),B('neck','chest',[0,1.5,0],[0,1,0],.1),B('head','neck',[0,1.6,0],[0,1,0],.22)];
 const L=[];
 const add=(a)=>a.forEach(x=>L.push(x));
 add(mirror('upperArm','chest',[.18,1.45,0],[1,0,0],.28));add(mirror('foreArm','upperArm',[.46,1.45,0],[1,0,0],.26));add(mirror('hand','foreArm',[.72,1.45,0],[1,0,0],.1));
 add(mirror('thigh','hips',[.09,.92,0],[0,-1,0],.45));add(mirror('shin','thigh',[.09,.47,0],[0,-1,0],.42));add(mirror('foot','shin',[.09,.05,0],[0,0,1],.18));
 return out.concat(L)}
function quadrupedBones(){
 const L=[B('hips',null,[0,.7,-.4],[0,0,1],.25),B('spine','hips',[0,.7,-.15],[0,0,1],.25),B('chest','spine',[0,.7,.1],[0,0,1],.25),B('neck','chest',[0,.7,.35],[0,.5,.85],.2),B('head','neck',[0,.8,.52],[0,0,1],.25)];
 const add=a=>a.forEach(x=>L.push(x));
 add(mirror('frontUpper','chest',[.12,.7,.25],[0,-1,0],.35));add(mirror('frontLower','frontUpper',[.12,.35,.25],[0,-1,0],.33));add(mirror('frontPaw','frontLower',[.12,.02,.25],[0,0,1],.12));
 add(mirror('backUpper','hips',[.12,.7,-.4],[0,-1,0],.35));add(mirror('backLower','backUpper',[.12,.35,-.4],[0,-1,0],.33));add(mirror('backPaw','backLower',[.12,.02,-.4],[0,0,1],.12));
 let prev='hips',z=-.4;for(let i=1;i<=4;i++){L.push(B('tail'+i,prev,[0,.72+.03*i,z],[0,.25,-1],.15));prev='tail'+i;z-=.15}
 return L}
function chainBones(n,len){const L=[];for(let i=1;i<=n;i++)L.push(B('seg'+i,i>1?'seg'+(i-1):null,[0,(i-1)*len,0],[0,1,0],len));return L}
const TEMPLATES={
 humanoid:{label:'Humanoid',bones:humanoidBones,motions:['relax','idle','walk','run','wave','jump','look']},
 quadruped:{label:'Four-legged creature',bones:quadrupedBones,motions:['idle','walk','tail']},
 chain:{label:'Tail / tentacle',bones:()=>chainBones(6,.3),motions:['sway','whip']}};
/* Build a rig description: each bone gets its rest orientation and a position relative to its parent. */
function build(templateName,opt){
 opt=opt||{};const t=TEMPLATES[templateName];if(!t)throw new Error('Unknown rig: '+templateName);
 const sc=opt.scale||1,org=opt.origin||[0,0,0],list=templateName==='chain'&&opt.segments?chainBones(Math.max(2,Math.min(30,opt.segments|0)),.3):t.bones();
 const idx={},bones=[],Wrest=[];
 list.forEach((b,i)=>{
  idx[b.n]=i;const pi=b.p===null||b.p===undefined?-1:idx[b.p];if(b.p&&pi===undefined)throw new Error('Template order: '+b.n);
  const W=qFromTo([0,1,0],b.d),head=vAdd(vMul(b.h,sc),org),len=b.l*sc;
  let local,pos;
  if(pi<0){local=W;pos=head}else{local=qMul(qInv(Wrest[pi]),W);pos=qRot(qInv(Wrest[pi]),vSub(head,bones[pi].head))}
  Wrest.push(W);bones.push({name:b.n,parent:pi,pos,q:local,len,head,dir:vNorm(b.d)})});
 return{template:templateName,bones,idx,Wrest}}

/* ---------- forward kinematics ---------- */
// nodes in parent-first order: {parent, pos, q, s}. Returns world {pos,q,s} for each node.
function world(nodes){
 const out=[];
 nodes.forEach((n,i)=>{
  const s=n.s||[1,1,1];
  if(n.parent<0||n.parent===undefined||n.parent===null)out.push({pos:n.pos.slice(),q:n.q.slice(),s:s.slice()});
  else{const P=out[n.parent];out.push({pos:vAdd(P.pos,qRot(P.q,[P.s[0]*n.pos[0],P.s[1]*n.pos[1],P.s[2]*n.pos[2]])),q:qMul(P.q,n.q),s:[P.s[0]*s[0],P.s[1]*s[1],P.s[2]*s[2]]})}});
 return out}
const tail=(rig,W,i)=>vAdd(W[i].pos,qRot(W[i].q,[0,rig.bones[i].len*W[i].s[1],0]));
/* local rotations of every bone for a set of deltas ({boneName: [rx,ry,rz] or quaternion}). Missing bones stay at rest. */
function poseLocals(rig,deltas){
 return rig.bones.map((b,i)=>{
  const d=deltas&&deltas[b.name];if(!d)return b.q.slice();
  const R=d.length===4?d:qEuler(d[0],d[1],d[2]);
  const Pw=b.parent<0?Q0:rig.Wrest[b.parent];
  return qNorm(qMul(qInv(Pw),qMul(R,rig.Wrest[i])))})}
// inverse of poseLocals: read the deltas (quaternions) back from local rotations
function deltasFrom(rig,locals){
 const o={};rig.bones.forEach((b,i)=>{const Pw=b.parent<0?Q0:rig.Wrest[b.parent];o[b.name]=qNorm(qMul(qMul(Pw,locals[i]),qInv(rig.Wrest[i])))});return o}
function pose(rig,deltas,root){
 const q=poseLocals(rig,deltas),nodes=rig.bones.map((b,i)=>({parent:b.parent,pos:i===0&&root?vAdd(b.pos,root):b.pos,q:q[i]}));
 const W=world(nodes);return{locals:q,world:W,nodes,tails:rig.bones.map((b,i)=>tail(rig,W,i))}}

/* ---------- inverse kinematics ---------- */
// two joints: root a, middle b, end c. Moves the chain so c reaches target (or points at it). pole = direction the middle joint should bend toward.
function twoBoneIK(a,b,c,target,pole){
 const l1=vLen(vSub(b,a)),l2=vLen(vSub(c,b)),to=vSub(target,a),dRaw=vLen(to),dir=vNorm(to);
 const d=Math.max(Math.abs(l1-l2)+1e-6,Math.min(l1+l2-1e-6,dRaw));
 const x=(d*d+l1*l1-l2*l2)/(2*d),h=Math.sqrt(Math.max(0,l1*l1-x*x));
 let bend=pole?vSub(pole,vMul(dir,vDot(pole,dir))):[0,0,0];
 if(vLen(bend)<1e-6){const cur=vSub(b,a);bend=vSub(cur,vMul(dir,vDot(cur,dir)))}
 if(vLen(bend)<1e-6)bend=vCross(dir,Math.abs(dir[1])<.9?[0,1,0]:[1,0,0]);
 bend=vNorm(bend);
 const nb=vAdd(a,vAdd(vMul(dir,x),vMul(bend,h))),nc=vAdd(a,vMul(dir,d));
 return{b:nb,c:nc,reached:dRaw<=l1+l2+1e-9}}
// FABRIK for any number of joints. pts[0] stays fixed.
function fabrik(pts,target,iters){
 const n=pts.length,len=[];for(let i=0;i<n-1;i++)len.push(vLen(vSub(pts[i+1],pts[i])));
 let p=pts.map(x=>x.slice());const root=p[0].slice(),total=len.reduce((a,b)=>a+b,0);
 if(vLen(vSub(target,root))>=total){const dir=vNorm(vSub(target,root));for(let i=1;i<n;i++)p[i]=vAdd(p[i-1],vMul(dir,len[i-1]));return{pts:p,reached:false}}
 for(let it=0;it<(iters||24);it++){
  if(vLen(vSub(p[n-1],target))<1e-5)break;
  p[n-1]=target.slice();for(let i=n-2;i>=0;i--)p[i]=vAdd(p[i+1],vMul(vNorm(vSub(p[i],p[i+1])),len[i]));
  p[0]=root.slice();for(let i=1;i<n;i++)p[i]=vAdd(p[i-1],vMul(vNorm(vSub(p[i],p[i-1])),len[i-1]))}
 return{pts:p,reached:vLen(vSub(p[n-1],target))<1e-3}}
/* Turn new joint positions into local bone rotations.
   chain: [{q: current WORLD rotation, local: current LOCAL rotation}] root-first, parentQ: world rotation of the root bone's parent, newDirs: wanted world direction of each bone. */
function ikRotations(chain,parentQ,newDirs){
 const out=[];let P=parentQ||Q0;
 chain.forEach((b,i)=>{
  const cur=qRot(b.q,[0,1,0]),delta=qFromTo(cur,newDirs[i]);
  // the parent may have turned already, so work from the bone's local rotation under the NEW parent
  const wantWorld=qMul(delta,b.q);let local=qNorm(qMul(qInv(P),wantWorld));
  out.push(local);P=qMul(P,local)});
 return out}

/* ---------- skinning: bones move the vertices of a mesh ---------- */
function segDist(p,a,b){const ab=vSub(b,a),t=Math.max(0,Math.min(1,vDot(vSub(p,a),ab)/(vDot(ab,ab)||1)));return vLen(vSub(p,vAdd(a,vMul(ab,t))))}
// weights from distance to each bone (up to 4 bones per vertex). pos: flat xyz array; heads/tails: arrays of [x,y,z] in the same space as pos.
function autoWeights(pos,heads,tails,opt){
 opt=opt||{};const n=pos.length/3,nb=heads.length,pw=opt.power||4,idx=new Uint8Array(n*4),w=new Float32Array(n*4);
 const d=new Array(nb);
 for(let v=0;v<n;v++){
  const p=[pos[v*3],pos[v*3+1],pos[v*3+2]];
  for(let b=0;b<nb;b++)d[b]=segDist(p,heads[b],tails[b]);
  const order=d.map((x,i)=>i).sort((a,b)=>d[a]-d[b]).slice(0,4),near=d[order[0]]+1e-4;
  let sum=0;const ws=order.map(b=>{const x=Math.pow(near/(d[b]+1e-4),pw);sum+=x;return x});
  order.forEach((b,k)=>{idx[v*4+k]=b;w[v*4+k]=ws[k]/sum})}
 return{idx,w}}
// mats: one 16-number column-major matrix per bone that takes a rest vertex to its posed place. out: flat xyz array.
function skin(rest,idx,w,mats,out){
 const n=rest.length/3;out=out||new Float32Array(rest.length);
 for(let v=0;v<n;v++){
  const x=rest[v*3],y=rest[v*3+1],z=rest[v*3+2];let ox=0,oy=0,oz=0;
  for(let k=0;k<4;k++){const wt=w[v*4+k];if(!wt)continue;const m=mats[idx[v*4+k]];
   ox+=wt*(m[0]*x+m[4]*y+m[8]*z+m[12]);oy+=wt*(m[1]*x+m[5]*y+m[9]*z+m[13]);oz+=wt*(m[2]*x+m[6]*y+m[10]*z+m[14])}
  out[v*3]=ox;out[v*3+1]=oy;out[v*3+2]=oz}
 return out}
/* 4x4 column-major helpers */
const mIdent=()=>[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1];
function mFromTRS(p,q,s){
 const[x,y,z,w]=q,x2=x+x,y2=y+y,z2=z+z,xx=x*x2,xy=x*y2,xz=x*z2,yy=y*y2,yz=y*z2,zz=z*z2,wx=w*x2,wy=w*y2,wz=w*z2;
 return[(1-(yy+zz))*s[0],(xy+wz)*s[0],(xz-wy)*s[0],0,(xy-wz)*s[1],(1-(xx+zz))*s[1],(yz+wx)*s[1],0,(xz+wy)*s[2],(yz-wx)*s[2],(1-(xx+yy))*s[2],0,p[0],p[1],p[2],1]}
function mMul(a,b){const o=new Array(16);for(let c=0;c<4;c++)for(let r=0;r<4;r++){let s=0;for(let k=0;k<4;k++)s+=a[k*4+r]*b[c*4+k];o[c*4+r]=s}return o}
function mInv(m){
 const a=m,o=new Array(16),i=[
  a[5]*a[10]*a[15]-a[5]*a[11]*a[14]-a[9]*a[6]*a[15]+a[9]*a[7]*a[14]+a[13]*a[6]*a[11]-a[13]*a[7]*a[10],
  -a[1]*a[10]*a[15]+a[1]*a[11]*a[14]+a[9]*a[2]*a[15]-a[9]*a[3]*a[14]-a[13]*a[2]*a[11]+a[13]*a[3]*a[10],
  a[1]*a[6]*a[15]-a[1]*a[7]*a[14]-a[5]*a[2]*a[15]+a[5]*a[3]*a[14]+a[13]*a[2]*a[7]-a[13]*a[3]*a[6],
  -a[1]*a[6]*a[11]+a[1]*a[7]*a[10]+a[5]*a[2]*a[11]-a[5]*a[3]*a[10]-a[9]*a[2]*a[7]+a[9]*a[3]*a[6],
  -a[4]*a[10]*a[15]+a[4]*a[11]*a[14]+a[8]*a[6]*a[15]-a[8]*a[7]*a[14]-a[12]*a[6]*a[11]+a[12]*a[7]*a[10],
  a[0]*a[10]*a[15]-a[0]*a[11]*a[14]-a[8]*a[2]*a[15]+a[8]*a[3]*a[14]+a[12]*a[2]*a[11]-a[12]*a[3]*a[10],
  -a[0]*a[6]*a[15]+a[0]*a[7]*a[14]+a[4]*a[2]*a[15]-a[4]*a[3]*a[14]-a[12]*a[2]*a[7]+a[12]*a[3]*a[6],
  a[0]*a[6]*a[11]-a[0]*a[7]*a[10]-a[4]*a[2]*a[11]+a[4]*a[3]*a[10]+a[8]*a[2]*a[7]-a[8]*a[3]*a[6],
  a[4]*a[9]*a[15]-a[4]*a[11]*a[13]-a[8]*a[5]*a[15]+a[8]*a[7]*a[13]+a[12]*a[5]*a[11]-a[12]*a[7]*a[9],
  -a[0]*a[9]*a[15]+a[0]*a[11]*a[13]+a[8]*a[1]*a[15]-a[8]*a[3]*a[13]-a[12]*a[1]*a[11]+a[12]*a[3]*a[9],
  a[0]*a[5]*a[15]-a[0]*a[7]*a[13]-a[4]*a[1]*a[15]+a[4]*a[3]*a[13]+a[12]*a[1]*a[7]-a[12]*a[3]*a[5],
  -a[0]*a[5]*a[11]+a[0]*a[7]*a[9]+a[4]*a[1]*a[11]-a[4]*a[3]*a[9]-a[8]*a[1]*a[7]+a[8]*a[3]*a[5],
  -a[4]*a[9]*a[14]+a[4]*a[10]*a[13]+a[8]*a[5]*a[14]-a[8]*a[6]*a[13]-a[12]*a[5]*a[10]+a[12]*a[6]*a[9],
  a[0]*a[9]*a[14]-a[0]*a[10]*a[13]-a[8]*a[1]*a[14]+a[8]*a[2]*a[13]+a[12]*a[1]*a[10]-a[12]*a[2]*a[9],
  -a[0]*a[5]*a[14]+a[0]*a[6]*a[13]+a[4]*a[1]*a[14]-a[4]*a[2]*a[13]-a[12]*a[1]*a[6]+a[12]*a[2]*a[5],
  a[0]*a[5]*a[10]-a[0]*a[6]*a[9]-a[4]*a[1]*a[10]+a[4]*a[2]*a[9]+a[8]*a[1]*a[6]-a[8]*a[2]*a[5]];
 const det=a[0]*i[0]+a[1]*i[4]+a[2]*i[8]+a[3]*i[12];if(Math.abs(det)<1e-14)return null;
 for(let k=0;k<16;k++)o[k]=i[k]/det;return o}

/* ---------- names: the same canonical bone from different naming styles ---------- */
const PARTS=[
 ['hips',/(^|[^a-z])(hips?|pelvis|root)([^a-z]|$)/],['neck',/neck/],['head',/(^|[^a-z])head([^a-z]|$)/],
 ['chest',/(upper)?chest|spine[_.]?(2|02|03|3)|spine2/],['spine',/spine|torso/],
 ['foreArm',/fore(arm)?|lowerarm|lower[_.]arm|elbow/],['upperArm',/upper[_.]?arm|^(l|r|left|right)[_.]?arm|[_.]arm|arm[_.]?(l|r)|^arm|shoulder/],['hand',/hand|wrist/],
 ['thigh',/thigh|upleg|upper[_.]?leg|hip(?!s)/],['shin',/shin|calf|lowleg|lower[_.]?leg|knee/],['foot',/foot|ankle/]];
function canonical(name){
 let s=String(name||'');if(/^[A-Za-z0-9]+[:|]/.test(s))s=s.replace(/^[A-Za-z0-9]+[:|]/,'');
 s=s.replace(/([a-z])([A-Z])/g,'$1_$2').toLowerCase();
 if(/^(hips|spine|chest|neck|head)\d*$/.test(s)&&!/\.[lr]$/.test(s))return PARTS.find(p=>p[1].test(s)||p[0]===s.replace(/\d+$/,''))[0];
 let side=null;
 if(/(^|[_.\-\s])(left|l)([_.\-\s]|$)|^left|_l$|\.l$/.test(s))side='L';else if(/(^|[_.\-\s])(right|r)([_.\-\s]|$)|^right|_r$|\.r$/.test(s))side='R';
 const core=s.replace(/(left|right)/g,'');
 const compact=core.replace(/[_.\-\s]/g,'');
 for(const[c,re]of PARTS){if(re.test(core)||re.test(s)||re.test(compact)){return['hips','neck','head','chest','spine'].includes(c)?c:(side?c+'.'+side:null)}}
 return null}
/* map bones of one rig to another by canonical name */
function mapBones(srcNames,dstNames){
 const dst={};dstNames.forEach(n=>{const c=canonical(n)||n;if(!(c in dst))dst[c]=n});
 const out=[];srcNames.forEach(n=>{const c=canonical(n)||n;if(c in dst)out.push([n,dst[c]])});return out}
/* copy an animation from one rig to another. srcDeltas: {name: quaternion}. Returns deltas for the target and the scaled root move. */
function retarget(srcDeltas,srcRoot,srcHip,dstHip,map){
 const o={};map.forEach(([s,d])=>{if(srcDeltas[s])o[d]=srcDeltas[s]});
 const k=srcHip>0?dstHip/srcHip:1;return{deltas:o,root:vMul(srcRoot||[0,0,0],k)}}

/* ---------- motion library: pure functions of time (same result every time) ---------- */
const TAU=Math.PI*2,sn=Math.sin,cs=Math.cos,mx=Math.max;
const ARM=1.25; // arms hang down at the sides
function motionHumanoid(name,t,sp,am){
 const D={},root=[0,0,0],f=t*sp;
 const set=(n,x,y,z)=>{const o=D[n]||[0,0,0];D[n]=[o[0]+x,o[1]+y,o[2]+z]};
 const relax=()=>{set('upperArm.L',0,0,-ARM);set('upperArm.R',0,0,ARM);set('foreArm.L',0,-.15,0);set('foreArm.R',0,.15,0)};
 if(name==='relax'){relax();return{deltas:D,root}}
 if(name==='idle'){
  relax();const b=sn(TAU*.25*f);
  set('chest',.025*b*am,0,0);set('spine',.01*b*am,0,0);set('head',-.02*b*am,.06*sn(TAU*.1*f)*am,0);set('hips',0,0,.01*sn(TAU*.2*f)*am);
  set('upperArm.L',0,0,-.015*b*am);set('upperArm.R',0,0,.015*b*am);root[1]=.004*b*am;return{deltas:D,root}}
 if(name==='walk'||name==='run'){
  const run=name==='run',w=TAU*(run?1.4:.9)*f,A=(run?.85:.5)*am,K=(run?1.3:.75)*am,S=(run?.9:.45)*am,lean=run?.18:.03;
  relax();
  [['L',0],['R',Math.PI]].forEach(([s,ph])=>{
   const a=sn(w+ph),sw=cs(w+ph),th=-A*a,kn=K*mx(0,sw);
   set('thigh.'+s,th,0,0);set('shin.'+s,kn,0,0);set('foot.'+s,-(th+kn)*.9,0,0);
   const arm=A*a*(S/A||1)*(s==='L'?1:1);
   set('upperArm.'+s,arm*(run?1.1:.9),0,0);set('foreArm.'+s,0,(s==='L'?-1:1)*(run?.9:.25)*.9,0)});
  set('hips',-lean,.1*am*sn(w),.03*am*sn(w));set('spine',-lean*.5,-.1*am*sn(w),0);set('chest',0,-.08*am*sn(w),0);set('head',lean*1.2,.05*am*sn(w),0);
  root[1]=(run?.07:.035)*am*(cs(2*w)-1)*.5;return{deltas:D,root}}
 if(name==='wave'){
  relax();const wv=sn(TAU*2*f);
  set('upperArm.R',0,0,-ARM-1.75);set('foreArm.R',0,.2,.15*wv*am);set('hand.R',0,0,.45*wv*am);
  set('chest',0,0,.04*wv*am);set('head',0,.15*sn(TAU*.5*f)*am,0);return{deltas:D,root}}
 if(name==='jump'){
  const u=((f*.8)%1+1)%1,air=mx(0,sn(TAU*u*.5+0)),crouch=u<.3?sn(Math.PI*u/.3):0;
  const up=u>=.3&&u<.7?sn(Math.PI*(u-.3)/.4):0;relax();
  ['L','R'].forEach(s=>{set('thigh.'+s,-(.9*crouch)*am+.15*up,0,0);set('shin.'+s,1.5*crouch*am,0,0);set('foot.'+s,-.6*crouch*am,0,0);
   set('upperArm.'+s,0,0,(s==='L'?1:-1)*(-1.3*up*am))});
  set('spine',.3*crouch*am,0,0);root[1]=-.28*crouch*am+.5*up*am;return{deltas:D,root}}
 if(name==='look'){relax();set('neck',.03,.7*sn(TAU*.2*f)*am,0);set('head',.05*sn(TAU*.4*f)*am,.5*sn(TAU*.2*f)*am,0);set('chest',0,.15*sn(TAU*.2*f)*am,0);return{deltas:D,root}}
 return{deltas:D,root}}
function motionQuadruped(name,t,sp,am){
 const D={},root=[0,0,0],f=t*sp,set=(n,x,y,z)=>{const o=D[n]||[0,0,0];D[n]=[o[0]+x,o[1]+y,o[2]+z]};
 const tailWag=(a)=>{for(let i=1;i<=4;i++)set('tail'+i,0,a*sn(TAU*1.2*f-i*.6)*am*(.5+i*.2),0)};
 if(name==='idle'){const b=sn(TAU*.3*f);set('chest',-.02*b*am,0,0);set('head',.03*b*am,.08*sn(TAU*.15*f)*am,0);tailWag(.25);return{deltas:D,root}}
 if(name==='tail'){tailWag(.7);return{deltas:D,root}}
 if(name==='walk'){
  const w=TAU*1.0*f,A=.45*am,K=.6*am;
  [['frontUpper','frontLower','frontPaw','L',0],['frontUpper','frontLower','frontPaw','R',Math.PI],['backUpper','backLower','backPaw','L',Math.PI],['backUpper','backLower','backPaw','R',0]].forEach(([u,l,p,s,ph])=>{
   const a=sn(w+ph),th=-A*a,kn=K*mx(0,cs(w+ph))*(u==='frontUpper'?-1:1)*(u==='frontUpper'?.5:1);
   set(u+'.'+s,th,0,0);set(l+'.'+s,kn,0,0);set(p+'.'+s,-(th+kn)*.9,0,0)});
  set('spine',0,.06*am*sn(w),0);set('head',0,-.05*am*sn(w),0);tailWag(.3);root[1]=.02*am*(cs(2*w)-1)*.5;return{deltas:D,root}}
 return{deltas:D,root}}
function motionChain(name,t,sp,am,n){
 const D={},f=t*sp;
 for(let i=1;i<=n;i++){
  if(name==='sway')D['seg'+i]=[.22*am*sn(TAU*.5*f-i*.5),0,.22*am*sn(TAU*.5*f-i*.5+1.2)];
  else D['seg'+i]=[.35*am*sn(TAU*1.1*f-i*.9)*(.4+i/n),0,0]}
 return{deltas:D,root:[0,0,0]}}
function motion(rigOrTemplate,name,t,opt){
 opt=opt||{};const tpl=typeof rigOrTemplate==='string'?rigOrTemplate:rigOrTemplate.template,sp=opt.speed===undefined?1:opt.speed,am=opt.amount===undefined?1:opt.amount;
 if(!TEMPLATES[tpl]||!TEMPLATES[tpl].motions.includes(name))throw new Error('"'+name+'" is not available for '+tpl);
 if(tpl==='humanoid')return motionHumanoid(name,t,sp,am);
 if(tpl==='quadruped')return motionQuadruped(name,t,sp,am);
 return motionChain(name,t,sp,am,typeof rigOrTemplate==='string'?6:rigOrTemplate.bones.length)}

const Rig={Q0,qMul,qInv,qNorm,qAxis,qEuler,qToEuler,qRot,qFromTo,qSlerp,vAdd,vSub,vMul,vDot,vLen,vCross,vNorm,TEMPLATES,build,world,tail,poseLocals,deltasFrom,pose,twoBoneIK,fabrik,ikRotations,autoWeights,skin,segDist,mIdent,mFromTRS,mMul,mInv,canonical,mapBones,retarget,motion};
g.Rig=Rig;
if(typeof module!=='undefined')module.exports=Rig;
})(typeof window!=='undefined'?window:globalThis);
