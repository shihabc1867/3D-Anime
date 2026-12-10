(function(g){
'use strict';
function weld(pos,index){
 const v=[],f=[],map=new Map(),n=index?index.length:pos.length/3;
 for(let i=0;i<n;i+=3){
  const t=[0,1,2].map(j=>{const o=(index?index[i+j]:i+j)*3,p=[pos[o],pos[o+1],pos[o+2]],k=p.map(x=>Math.round(x*1e4)).join();
   if(!map.has(k)){map.set(k,v.length/3);v.push(...p)}return map.get(k)});
  if(new Set(t).size===3)f.push(...t)}
 return{v,f}}
const point=(m,i)=>m.v.slice(i*3,i*3+3);
const flat=m=>m.f.flatMap(i=>point(m,i));
const tri=(m,i)=>m.f.slice(i*3,i*3+3);
function normal(m,i){
 const[a,b,c]=tri(m,i).map(x=>point(m,x)),u=b.map((x,j)=>x-a[j]),w=c.map((x,j)=>x-a[j]);
 const n=[u[1]*w[2]-u[2]*w[1],u[2]*w[0]-u[0]*w[2],u[0]*w[1]-u[1]*w[0]],l=Math.hypot(...n)||1;return n.map(x=>x/l)}
function face(m,start){
 const n=normal(m,start),seen=new Set([start]),verts=new Set(tri(m,start)),queue=[start];
 while(queue.length){const a=tri(m,queue.pop());
  for(let i=0;i<m.f.length/3;i++){if(seen.has(i))continue;const b=tri(m,i);
   if(b.filter(x=>a.includes(x)).length===2&&normal(m,i).every((x,j)=>Math.abs(x-n[j])<.001)){seen.add(i);queue.push(i);b.forEach(x=>verts.add(x))}}}
 return[...verts]}
function pick(m,t,p,kind){
 if(kind==='face')return face(m,t);
 const ids=tri(m,t),d=(a,b)=>Math.hypot(...a.map((x,j)=>x-b[j]));
 if(kind==='vertex')return[ids.reduce((a,b)=>d(point(m,a),p)<=d(point(m,b),p)?a:b)];
 const line=([a,b])=>{const A=point(m,a),u=point(m,b).map((x,j)=>x-A[j]),s=Math.max(0,Math.min(1,u.reduce((r,x,j)=>r+x*(p[j]-A[j]),0)/u.reduce((r,x)=>r+x*x,0)));return d(A.map((x,j)=>x+u[j]*s),p)};
 return[[ids[0],ids[1]],[ids[1],ids[2]],[ids[2],ids[0]]].reduce((a,b)=>line(a)<=line(b)?a:b)}
const move=(m,ids,axis,step)=>{const v=m.v.slice();ids.forEach(i=>v[i*3+axis]+=step);return{v,f:m.f}};
function extrude(m,ids,dist,inset){
 const sel=[],n=[0,0,0];
 for(let i=0;i<m.f.length/3;i++)if(tri(m,i).every(x=>ids.includes(x))){sel.push(i);normal(m,i).forEach((x,j)=>n[j]+=x)}
 const l=Math.hypot(...n);if(!sel.length||l<1e-6)return null;
 const used=[...new Set(sel.flatMap(i=>tri(m,i)))],c=[0,1,2].map(j=>used.reduce((s,a)=>s+m.v[a*3+j],0)/used.length);
 const v=m.v.slice(),f=m.f.slice(),copy=new Map(),edges=new Set();
 sel.forEach(i=>{const t=tri(m,i);t.forEach((a,k)=>edges.add(a+','+t[(k+1)%3]))});
 sel.forEach(i=>tri(m,i).forEach((a,k)=>{
  if(!copy.has(a)){copy.set(a,v.length/3);v.push(...point(m,a).map((x,j)=>x+(c[j]-x)*(inset||0)+n[j]/l*dist))}
  f[i*3+k]=copy.get(a)}));
 edges.forEach(e=>{const[a,b]=e.split(',').map(Number);if(!edges.has(b+','+a))f.push(a,b,copy.get(b),a,copy.get(b),copy.get(a))});
 return{mesh:{v,f},ids:[...copy.values()]}}
function remove(m,ids){
 const f=[];for(let i=0;i<m.f.length/3;i++)if(!tri(m,i).every(x=>ids.includes(x)))f.push(...tri(m,i));
 return f.length&&f.length<m.f.length?{mesh:{v:m.v,f},ids:[]}:null}
function subdivide(m){
 if(m.f.length/3*4>8000)return null;
 const v=m.v.slice(),f=[],mid=new Map();
 const half=(a,b)=>{const k=a<b?a+','+b:b+','+a;if(!mid.has(k)){mid.set(k,v.length/3);v.push(...point(m,a).map((x,j)=>(x+m.v[b*3+j])/2))}return mid.get(k)};
 for(let i=0;i<m.f.length/3;i++){const[a,b,c]=tri(m,i),x=half(a,b),y=half(b,c),z=half(c,a);f.push(a,x,z,x,b,y,z,y,c,x,y,z)}
 return{mesh:{v,f},ids:[]}}
function merge(m,ids){
 if(ids.length<2)return null;
 const v=m.v.slice(),keep=ids[0],f=[];
 [0,1,2].forEach(j=>v[keep*3+j]=ids.reduce((s,a)=>s+m.v[a*3+j],0)/ids.length);
 for(let i=0;i<m.f.length/3;i++){const t=tri(m,i).map(a=>ids.includes(a)?keep:a);if(new Set(t).size===3)f.push(...t)}
 return f.length?{mesh:{v,f},ids:[keep]}:null}
function clean(m){
 const w=weld(m.v,m.f),seen=new Set(),f=[];
 for(let i=0;i<w.f.length/3;i++){const t=tri(w,i),k=[...t].sort((a,b)=>a-b).join();if(!seen.has(k)){seen.add(k);f.push(...t)}}
 return{mesh:{v:w.v,f},ids:[]}}
function mirror(m,axis){
 if(m.f.length/3>4000)return null;
 const n=m.v.length/3,v=m.v.concat(m.v.map((x,i)=>i%3===axis?-x:x)),f=m.f.slice();
 for(let i=0;i<m.f.length/3;i++){const[a,b,c]=tri(m,i);f.push(a+n,c+n,b+n)}
 return clean({v,f})}
function smooth(m){
 const near=Array.from({length:m.v.length/3},()=>new Set());
 for(let i=0;i<m.f.length/3;i++){const t=tri(m,i);t.forEach(a=>t.forEach(b=>a!==b&&near[a].add(b)))}
 const v=m.v.map((x,i)=>{const l=[...near[i/3|0]];return l.length?(x+l.reduce((s,a)=>s+m.v[a*3+i%3],0)/l.length)/2:x});
 return{mesh:{v,f:m.f},ids:[]}}
function toOBJ(list){
 let out='',base=1;
 list.forEach(({name,mesh:m},k)=>{out+='o '+name.replace(/\s+/g,'_')+'_'+k+'\n';
  for(let i=0;i<m.v.length;i+=3)out+='v '+m.v.slice(i,i+3).join(' ')+'\n';
  for(let i=0;i<m.f.length;i+=3)out+='f '+m.f.slice(i,i+3).map(a=>a+base).join(' ')+'\n';
  base+=m.v.length/3});
 return out}
function toSTL(list){
 let out='solid studio\n';
 list.forEach(({mesh:m})=>{for(let i=0;i<m.f.length/3;i++)out+='facet normal '+normal(m,i).join(' ')+'\nouter loop\n'+tri(m,i).map(a=>'vertex '+point(m,a).join(' ')).join('\n')+'\nendloop\nendfacet\n'});
 return out+'endsolid studio\n'}
function fromOBJ(text){
 const v=[],f=[];
 text.split(/\r?\n/).forEach(line=>{const[k,...p]=line.trim().split(/\s+/);
  if(k==='v')v.push(...p.slice(0,3).map(Number));
  if(k==='f'){const ids=p.map(s=>{const n=parseInt(s,10);return n<0?v.length/3+n:n-1});
   for(let i=1;i<ids.length-1;i++)f.push(ids[0],ids[i],ids[i+1])}});
 if(!f.length||f.length>60000||!v.every(Number.isFinite)||!f.every(i=>Number.isInteger(i)&&i>=0&&i<v.length/3))return null;
 return clean({v,f}).mesh}
function cut(m,axis){
 if(m.f.length/3>4000)return null;
 const xs=m.v.filter((x,i)=>i%3===axis),c=(Math.min(...xs)+Math.max(...xs))/2;
 const v=m.v.slice(),f=[],cache=new Map();
 const side=a=>{const d=m.v[a*3+axis]-c;return Math.abs(d)<1e-5?0:Math.sign(d)};
 const cross=(a,b)=>{if(a>b)[a,b]=[b,a];const k=a+','+b;
  if(!cache.has(k)){const p=point(m,a),q=point(m,b),t=(c-p[axis])/(q[axis]-p[axis]);cache.set(k,v.length/3);v.push(...p.map((x,j)=>x+(q[j]-x)*t))}
  return cache.get(k)};
 for(let i=0;i<m.f.length/3;i++){const t=tri(m,i),s=t.map(side);
  if(!(s.includes(1)&&s.includes(-1))){f.push(...t);continue}
  const up=[],down=[];
  t.forEach((a,k)=>{const b=t[(k+1)%3];if(s[k]>=0)up.push(a);if(s[k]<=0)down.push(a);
   if(s[k]*s[(k+1)%3]<0){const x=cross(a,b);up.push(x);down.push(x)}});
  [up,down].forEach(p=>{for(let j=1;j<p.length-1;j++)f.push(p[0],p[j],p[j+1])})}
 return cache.size?{mesh:{v,f},ids:[]}:null}
function sculpt(m,p,r,amount,sym){
 const n=new Array(m.v.length).fill(0);
 for(let i=0;i<m.f.length/3;i++){const k=normal(m,i);tri(m,i).forEach(a=>k.forEach((x,j)=>n[a*3+j]+=x))}
 const v=m.v.slice(),q=[-p[0],p[1],p[2]];
 for(let a=0;a<v.length/3;a++){const o=point(m,a),dist=t=>Math.hypot(...o.map((x,j)=>x-t[j])),d=sym?Math.min(dist(p),dist(q)):dist(p);
  if(d<r){const k=n.slice(a*3,a*3+3),l=Math.hypot(...k)||1;k.forEach((x,j)=>v[a*3+j]+=x/l*amount*(1-d/r)**2)}}
 return{v,f:m.f}}
function mirrored(m,ids){
 const out=[];for(let a=0;a<m.v.length/3;a++)if(!ids.includes(a)&&ids.some(i=>Math.abs(m.v[a*3]+m.v[i*3])<1e-4&&Math.abs(m.v[a*3+1]-m.v[i*3+1])<1e-4&&Math.abs(m.v[a*3+2]-m.v[i*3+2])<1e-4))out.push(a);
 return out}
function fromSTL(buf){
 let pos=[];const d=new DataView(buf),n=buf.byteLength>=84?d.getUint32(80,true):0;
 if(n&&buf.byteLength===84+n*50){if(n>20000)return null;for(let i=0;i<n;i++)for(let k=0;k<9;k++)pos.push(d.getFloat32(96+i*50+k*4,true))}
 else for(const x of new TextDecoder().decode(buf).matchAll(/vertex\s+(\S+)\s+(\S+)\s+(\S+)/g))pos.push(+x[1],+x[2],+x[3]);
 if(!pos.length||pos.length%9||pos.length>180000||!pos.every(Number.isFinite))return null;
 return weld(pos)}
function quads(m){
 const long=i=>{const t=tri(m,i),len=k=>Math.hypot(...point(m,t[k]).map((x,j)=>x-m.v[t[(k+1)%3]*3+j]));
  const k=[0,1,2].reduce((a,b)=>len(a)>=len(b)?a:b);return[t[k],t[(k+1)%3],t[(k+2)%3]]};
 const open=new Map(),out=[];
 for(let i=0;i<m.f.length/3;i++){const[a,b,c]=long(i),other=open.get(b+','+a);
  if(other&&normal(m,i).reduce((s,x,j)=>s+x*normal(m,other.i)[j],0)>.7){open.delete(b+','+a);out.push({q:[a,c,b,other.c].reverse(),t:[i,other.i]})}
  else open.set(a+','+b,{i,c})}
 return out}
function loopCut(m,ids,count,at){
 if(ids.length!==2)return null;
 const N=Math.max(1,Math.min(8,count|0||1)),all=quads(m),key=(a,b)=>a<b?a+','+b:b+','+a;
 const start=new Map([[key(...ids),ids[0]]]),done=new Map(),queue=[key(...ids)];
 while(queue.length){const e=queue.pop();
  all.forEach(x=>{if(done.has(x))return;for(let k=0;k<4;k++){
   const a=x.q[k],b=x.q[(k+1)%4];if(key(a,b)!==e)continue;
   let r=[0,1,2,3].map(j=>x.q[(k+j)%4]),flip=false;
   if(start.get(e)===r[1]){r=[r[1],r[0],r[3],r[2]];flip=true}
   const out=key(r[2],r[3]);if(!start.has(out)){start.set(out,r[3]);queue.push(out)}
   done.set(x,{r,flip});return}})}
 if(!done.size)return null;
 const used=new Set([...done.keys()].flatMap(x=>x.t)),edges=new Set([...start.keys()]);
 const v=m.v.slice(),f=[],pts=new Map();
 for(let i=0;i<m.f.length/3;i++)if(!used.has(i)){const t=tri(m,i);if(t.some((a,k)=>edges.has(key(a,t[(k+1)%3]))))return null;f.push(...t)}
 const along=(a,b)=>{const e=key(a,b);if(!pts.has(e)){const s=start.get(e),o=s===a?b:a,l=[];
  for(let k=1;k<=N;k++){const t=N===1&&at?at:k/(N+1);l.push(v.length/3);v.push(...point(m,s).map((x,j)=>x+(m.v[o*3+j]-x)*t))}
  pts.set(e,{s,l})}
  const p=pts.get(e);return p.s===a?p.l:p.l.slice().reverse()};
 done.forEach(({r,flip})=>{
  const E=[r[0],...along(r[0],r[1]),r[1]],X=[r[3],...along(r[3],r[2]),r[2]];
  for(let k=0;k<=N;k++){const t=[[E[k],E[k+1],X[k+1]],[E[k],X[k+1],X[k]]];t.forEach(([a,b,c])=>f.push(...(flip?[a,c,b]:[a,b,c])))}});
 return{mesh:{v,f},ids:[]}}
function simplify(m){
 const size=Math.max(...[0,1,2].map(j=>{const x=m.v.filter((_,i)=>i%3===j);return Math.max(...x)-Math.min(...x)}))/8,cells=new Map();
 const keys=Array.from({length:m.v.length/3},(_,a)=>{const k=point(m,a).map(x=>Math.round(x/size)).join();if(!cells.has(k))cells.set(k,[]);cells.get(k).push(a);return k});
 const v=m.v.slice();cells.forEach(l=>l.forEach(a=>[0,1,2].forEach(j=>v[a*3+j]=l.reduce((s,b)=>s+m.v[b*3+j],0)/l.length)));
 const r=clean({v,f:m.f.map(a=>cells.get(keys[a])[0])});
 return r.mesh.f.length&&r.mesh.f.length<m.f.length?r:null}
function fill(m){
 const edges=new Set();for(let i=0;i<m.f.length/3;i++){const t=tri(m,i);t.forEach((a,k)=>edges.add(a+','+t[(k+1)%3]))}
 const next=new Map();edges.forEach(e=>{const[a,b]=e.split(',').map(Number);if(!edges.has(b+','+a))next.set(b,a)});
 const f=m.f.slice();
 while(next.size){const start=next.keys().next().value,loop=[];let a=start;
  while(next.has(a)){loop.push(a);const b=next.get(a);next.delete(a);a=b}
  if(a===start)for(let i=1;i<loop.length-1;i++)f.push(loop[0],loop[i],loop[i+1])}
 return f.length>m.f.length?{mesh:{v:m.v,f},ids:[]}:null}
function flip(m){const f=m.f.slice();for(let i=0;i<f.length;i+=3)[f[i+1],f[i+2]]=[f[i+2],f[i+1]];return{mesh:{v:m.v,f},ids:[]}}
function flatten(m,ids){
 if(ids.length<3)return null;
 const range=[0,1,2].map(j=>{const x=ids.map(a=>m.v[a*3+j]);return Math.max(...x)-Math.min(...x)}),j=range.indexOf(Math.min(...range));
 const mean=ids.reduce((s,a)=>s+m.v[a*3+j],0)/ids.length,v=m.v.slice();ids.forEach(a=>v[a*3+j]=mean);
 return{mesh:{v,f:m.f},ids}}
function brush(m,p,r,mode,sym){
 const n=m.v.length/3,near=Array.from({length:n},()=>new Set());
 for(let i=0;i<m.f.length/3;i++){const t=tri(m,i);t.forEach(a=>t.forEach(b=>a!==b&&near[a].add(b)))}
 const q=[-p[0],p[1],p[2]],dist=(a,t)=>Math.hypot(...point(m,a).map((x,j)=>x-t[j])),w=a=>{const d=sym?Math.min(dist(a,p),dist(a,q)):dist(a,p);return d<r?(1-d/r)**2:0};
 const hit=[];for(let a=0;a<n;a++)if(w(a))hit.push(a);
 if(!hit.length)return null;
 const v=m.v.slice();
 if(mode==='flat'){const c=[0,1,2].map(j=>hit.reduce((s,a)=>s+m.v[a*3+j],0)/hit.length),k=[0,0,0];
  for(let i=0;i<m.f.length/3;i++)if(tri(m,i).some(a=>hit.includes(a)))normal(m,i).forEach((x,j)=>k[j]+=x);
  const l=Math.hypot(...k)||1,nn=k.map(x=>x/l);
  hit.forEach(a=>{const d=nn.reduce((s,x,j)=>s+x*(m.v[a*3+j]-c[j]),0);nn.forEach((x,j)=>v[a*3+j]-=x*d*Math.min(1,w(a)*2))})}
 else hit.forEach(a=>{const l=[...near[a]],x=point(m,a);
  const target=mode==='smooth'&&l.length?[0,1,2].map(j=>l.reduce((s,b)=>s+m.v[b*3+j],0)/l.length):(sym&&dist(a,q)<dist(a,p)?q:p);
  [0,1,2].forEach(j=>v[a*3+j]=x[j]+(target[j]-x[j])*Math.min(1,w(a)*(mode==='smooth'?1:.3)))});
 return{v,f:m.f}}
function remesh(m,res){
 const x=[0,1,2].map(j=>{const a=m.v.filter((_,i)=>i%3===j);return Math.max(...a)-Math.min(...a)}),size=Math.max(...x)/res,cells=new Map();
 const keys=Array.from({length:m.v.length/3},(_,a)=>{const k=point(m,a).map(c=>Math.round(c/size)).join();if(!cells.has(k))cells.set(k,[]);cells.get(k).push(a);return k});
 const v=m.v.slice();cells.forEach(l=>l.forEach(a=>[0,1,2].forEach(j=>v[a*3+j]=l.reduce((s,b)=>s+m.v[b*3+j],0)/l.length)));
 let r=clean({v,f:m.f.map(a=>cells.get(keys[a])[0])});
 if(!r.mesh.f.length)return null;
 for(let i=0;i<2;i++)r=smooth(r.mesh);
 const v2=r.mesh.v.slice();
 for(let a=0;a<v2.length;a+=3){let best=1e9,bp=null;const p=v2.slice(a,a+3);
  for(let i=0;i<m.f.length/3;i++){const t=tri(m,i).map(x=>point(m,x)),c=closest(p,t[0],t[1],t[2]),d=(c[0]-p[0])**2+(c[1]-p[1])**2+(c[2]-p[2])**2;if(d<best){best=d;bp=c}}
  if(bp)bp.forEach((x,j)=>v2[a+j]=x)}
 return{mesh:{v:v2,f:r.mesh.f},ids:[]}}
function closest(p,a,b,c){
 const sb=(x,y)=>x.map((q,i)=>q-y[i]),d=(x,y)=>x[0]*y[0]+x[1]*y[1]+x[2]*y[2],ab=sb(b,a),ac=sb(c,a),ap=sb(p,a),at=(s,t)=>a.map((q,i)=>q+ab[i]*s+ac[i]*t);
 const d1=d(ab,ap),d2=d(ac,ap);if(d1<=0&&d2<=0)return a;
 const bp=sb(p,b),d3=d(ab,bp),d4=d(ac,bp);if(d3>=0&&d4<=d3)return b;
 const vc=d1*d4-d3*d2;if(vc<=0&&d1>=0&&d3<=0)return at(d1/(d1-d3),0);
 const cp=sb(p,c),d5=d(ab,cp),d6=d(ac,cp);if(d6>=0&&d5<=d6)return c;
 const vb=d5*d2-d1*d6;if(vb<=0&&d2>=0&&d6<=0)return at(0,d2/(d2-d6));
 const va=d3*d6-d5*d4;if(va<=0&&d4-d3>=0&&d5-d6>=0){const w=(d4-d3)/((d4-d3)+(d5-d6));return at(1-w,w)}
 const dn=1/(va+vb+vc);return at(vb*dn,vc*dn)}
g.MeshTools={brush,remesh,simplify,fill,flip,flatten,loopCut,sculpt,mirrored,fromSTL,cut,clean,mirror,smooth,toOBJ,toSTL,fromOBJ,subdivide,merge,remove,extrude,weld,flat,pick,move,point};
})(typeof window==='undefined'?globalThis:window);
