/* BSP constructive solid geometry, after the MIT-licensed csg.js by Evan Wallace */
(function(g){
'use strict';
const sub=(a,b)=>a.map((x,i)=>x-b[i]),dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const unit=a=>{const l=Math.hypot(...a)||1;return a.map(x=>x/l)};
function poly(v){const n=unit(cross(sub(v[1],v[0]),sub(v[2],v[0])));return{v,n,w:dot(n,v[0])}}
const flip=p=>({v:p.v.slice().reverse(),n:p.n.map(x=>-x),w:-p.w});
function split(pl,p,cf,cb,front,back){
 const t=p.v.map(v=>{const d=dot(pl.n,v)-pl.w;return d<-1e-5?2:d>1e-5?1:0}),type=t.reduce((a,b)=>a|b,0);
 if(type===0)(dot(pl.n,p.n)>0?cf:cb).push(p);else if(type===1)front.push(p);else if(type===2)back.push(p);
 else{const f=[],b=[];
  p.v.forEach((a,i)=>{const j=(i+1)%p.v.length,c=p.v[j];if(t[i]!==2)f.push(a);if(t[i]!==1)b.push(a);
   if((t[i]|t[j])===3){const s=(pl.w-dot(pl.n,a))/dot(pl.n,sub(c,a)),x=a.map((q,k)=>q+(c[k]-q)*s);f.push(x);b.push(x)}});
  if(f.length>2)front.push({v:f,n:p.n,w:p.w});if(b.length>2)back.push({v:b,n:p.n,w:p.w})}}
class Node{
 constructor(list){this.polys=[];if(list)this.build(list)}
 build(list){if(!list.length)return;if(!this.plane)this.plane=list[0];const f=[],b=[];
  list.forEach(p=>split(this.plane,p,this.polys,this.polys,f,b));
  if(f.length)(this.front=this.front||new Node()).build(f);if(b.length)(this.back=this.back||new Node()).build(b)}
 invert(){this.polys=this.polys.map(flip);if(this.plane)this.plane=flip(this.plane);if(this.front)this.front.invert();if(this.back)this.back.invert();[this.front,this.back]=[this.back,this.front]}
 clip(list){if(!this.plane)return list.slice();let f=[],b=[];list.forEach(p=>split(this.plane,p,f,b,f,b));
  if(this.front)f=this.front.clip(f);b=this.back?this.back.clip(b):[];return f.concat(b)}
 clipTo(o){this.polys=o.clip(this.polys);if(this.front)this.front.clipTo(o);if(this.back)this.back.clipTo(o)}
 all(){return this.polys.concat(this.front?this.front.all():[],this.back?this.back.all():[])}}
const polys=m=>{const out=[];for(let i=0;i<m.f.length;i+=3)out.push(poly(m.f.slice(i,i+3).map(a=>m.v.slice(a*3,a*3+3))));return out};
function boolean(A,B,op){
 if(A.f.length>6000||B.f.length>6000)return null;
 const a=new Node(polys(A)),b=new Node(polys(B));
 if(op!=='union')a.invert();
 if(op==='intersect'){b.clipTo(a);b.invert();a.clipTo(b);b.clipTo(a);a.build(b.all())}
 else{a.clipTo(b);b.clipTo(a);b.invert();b.clipTo(a);b.invert();a.build(b.all())}
 if(op!=='union')a.invert();
 const pos=[];a.all().forEach(p=>{for(let i=1;i<p.v.length-1;i++)pos.push(...p.v[0],...p.v[i],...p.v[i+1])});
 return pos.length?g.MeshTools.weld(pos):null}
function bevelEdge(m,ids,r,seg){
 if(ids.length!==2)return null;
 const tris=[];for(let i=0;i<m.f.length;i+=3){const t=m.f.slice(i,i+3);if(ids.every(a=>t.includes(a)))tris.push(t)}
 if(tris.length!==2)return null;
 const[p,q]=ids.map(a=>m.v.slice(a*3,a*3+3)),mid=p.map((x,i)=>(x+q[i])/2),u=unit(sub(q,p)),len=Math.hypot(...sub(q,p));
 const away=t=>{const o=m.v.slice(t.find(a=>!ids.includes(a))*3,t.find(a=>!ids.includes(a))*3+3),d=sub(o,mid);return unit(sub(d,u.map(x=>x*dot(d,u))))};
 const w1=away(tris[0]),w2=away(tris[1]),c=dot(w1,w2);
 if(c>.99||c<-.99)return null;
 const th=Math.acos(c),bis=unit(w1.map((x,i)=>x+w2[i])),tt=r/Math.tan(th/2),cen=mid.map((x,i)=>x+bis[i]*r/Math.sin(th/2));
 const T1=mid.map((x,i)=>x+w1[i]*tt),T2=mid.map((x,i)=>x+w2[i]*tt),a=sub(T1,cen),b=sub(T2,cen),phi=Math.acos(Math.max(-1,Math.min(1,dot(a,b)/(r*r))));
 const ring=[mid.map((x,i)=>x-bis[i]*r)];
 for(let k=0;k<=seg;k++){const s1=Math.sin((1-k/seg)*phi),s2=Math.sin(k/seg*phi),sp=Math.sin(phi);ring.push(cen.map((x,i)=>x+(a[i]*s1+b[i]*s2)/sp))}
 const reach=len/2+r,A=ring.map(x=>x.map((y,i)=>y-u[i]*reach)),B=ring.map(x=>x.map((y,i)=>y+u[i]*reach)),n=ring.length,v=[...A,...B].flat(),f=[];
 for(let i=1;i<n-1;i++){f.push(0,i,i+1,n,n+i+1,n+i)}
 for(let i=0;i<n;i++){const j=(i+1)%n;f.push(i,j,n+j,i,n+j,n+i)}
 let vol=0;for(let i=0;i<f.length;i+=3){const t=f.slice(i,i+3).map(k=>v.slice(k*3,k*3+3));vol+=dot(t[0],cross(t[1],t[2]))}
 if(vol<0)for(let i=0;i<f.length;i+=3)[f[i+1],f[i+2]]=[f[i+2],f[i+1]];
 return boolean(m,{v,f},'subtract')}
function toFBX(list){
 const enc=new TextEncoder(),cat=a=>{const o=new Uint8Array(a.reduce((s,x)=>s+x.length,0));let p=0;a.forEach(x=>{o.set(x,p);p+=x.length});return o};
 const u32=n=>{const b=new Uint8Array(4);new DataView(b.buffer).setUint32(0,n,true);return b};
 const prop=p=>{
  if(p.t==='I')return cat([[73],u32(p.v>>>0)]);
  if(p.t==='L'){const b=new Uint8Array(8);new DataView(b.buffer).setBigInt64(0,BigInt(p.v),true);return cat([[76],b])}
  if(p.t==='S'){const s=enc.encode(p.v);return cat([[83],u32(s.length),s])}
  const dbl=p.t==='d',b=new Uint8Array(p.v.length*(dbl?8:4)),dv=new DataView(b.buffer);
  p.v.forEach((x,i)=>dbl?dv.setFloat64(i*8,x,true):dv.setInt32(i*4,x,true));
  return cat([[p.t.charCodeAt(0)],u32(p.v.length),u32(0),u32(b.length),b])};
 const node=(name,props,kids,at)=>{
  const nm=enc.encode(name),pr=cat((props||[]).map(prop)),head=13+nm.length;let off=at+head+pr.length;
  const k=(kids||[]).map(c=>{const b=node(c[0],c[1],c[2],off);off+=b.length;return b});
  if(k.length){k.push(new Uint8Array(13));off+=13}
  return cat([u32(off),u32((props||[]).length),u32(pr.length),[nm.length],nm,pr,...k])};
 const S=v=>({t:'S',v}),I=v=>({t:'I',v}),L=v=>({t:'L',v});
 const objects=[],conns=[];
 list.forEach((o,k)=>{const gid=1000+k*2,mid=gid+1,name=o.name.replace(/[^\w ]/g,'_')+'_'+k,m=o.mesh;
  objects.push(['Geometry',[L(gid),S(name+'\0\x01Geometry'),S('Mesh')],[['Vertices',[{t:'d',v:m.v}]],['PolygonVertexIndex',[{t:'i',v:m.f.map((a,i)=>i%3===2?-a-1:a)}]],['GeometryVersion',[I(124)]]]]);
  objects.push(['Model',[L(mid),S(name+'\0\x01Model'),S('Mesh')],[['Version',[I(232)]]]]);
  conns.push(['C',[S('OO'),L(gid),L(mid)]],['C',[S('OO'),L(mid),L(0)]])});
 const top=[['FBXHeaderExtension',[],[['FBXHeaderVersion',[I(1003)]],['FBXVersion',[I(7400)]]]],
  ['GlobalSettings',[],[['Version',[I(1000)]]]],['Objects',[],objects],['Connections',[],conns]];
 const head=cat([enc.encode('Kaydara FBX Binary  \0'),[26,0],u32(7400)]);let off=head.length;
 const nodes=top.map(n=>{const b=node(n[0],n[1],n[2],off);off+=b.length;return b});
 const pad=(16-((off+13+16+4)%16))%16;
 return cat([head,...nodes,new Uint8Array(13),[250,188,171,9,208,200,212,102,177,118,251,131,28,247,38,126],new Uint8Array(4+pad+4),u32(7400),new Uint8Array(120),[248,90,140,106,222,245,217,126,236,233,12,227,117,143,41,11]])}
g.SolidTools={boolean,bevelEdge,toFBX};
})(typeof window==='undefined'?globalThis:window);
