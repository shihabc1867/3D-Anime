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
g.MeshTools={weld,flat,pick,move,point};
})(typeof window==='undefined'?globalThis:window);
