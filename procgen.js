/* Procedural Studio core: seeded generators, geometry-nodes graph, library helpers. Pure (no DOM, no Three.js).
   Same spec + seed always gives the same mesh. Only mathlib's seeded RNG and noise are used (never Math.random). */
(function(g){
'use strict';
const MK=typeof makeMath==='function'?makeMath:require('./mathlib.js').makeMath,M=MK();
const MAX_TRIS=60000,MAX_NODES=24;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),HEX=/^#[0-9a-f]{6}$/i;
const add=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]],sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]],mul=(a,k)=>[a[0]*k,a[1]*k,a[2]*k];
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],len=a=>Math.hypot(a[0],a[1],a[2]),norm=a=>{const l=len(a)||1;return[a[0]/l,a[1]/l,a[2]/l]};
const fbm=(x,y,z,oct,seed)=>{let s=0,a=.5,f=1,n=0;for(let i=0;i<oct;i++){s+=a*M.noise(x*f,y*f,z*f,seed+i*17);n+=a;a/=2;f*=2}return s/n};
const hashSeed=(...a)=>{let h=2166136261;a.forEach(x=>{h^=(Number(x)|0);h=Math.imul(h,16777619)});return h>>>0};
const mesh=()=>({v:[],f:[]}),vtx=(m,p)=>(m.v.push(p[0],p[1],p[2]),m.v.length/3-1),tri=(m,a,b,c)=>m.f.push(a,b,c);
const P=(m,i)=>[m.v[i*3],m.v[i*3+1],m.v[i*3+2]];
/* ---------- primitives ---------- */
function icosphere(d){
 const t=(1+Math.sqrt(5))/2,m=mesh();
 [[-1,t,0],[1,t,0],[-1,-t,0],[1,-t,0],[0,-1,t],[0,1,t],[0,-1,-t],[0,1,-t],[t,0,-1],[t,0,1],[-t,0,-1],[-t,0,1]].forEach(p=>vtx(m,norm(p)));
 let f=[0,11,5,0,5,1,0,1,7,0,7,10,0,10,11,1,5,9,5,11,4,11,10,2,10,7,6,7,1,8,3,9,4,3,4,2,3,2,6,3,6,8,3,8,9,4,9,5,2,4,11,6,2,10,8,6,7,9,8,1];
 for(let k=0;k<d;k++){const c=new Map(),nf=[];
  const mid=(a,b)=>{const key=a<b?a+','+b:b+','+a;if(!c.has(key))c.set(key,vtx(m,norm(add(P(m,a),P(m,b)))));return c.get(key)};
  for(let i=0;i<f.length;i+=3){const a=f[i],b=f[i+1],cc=f[i+2],ab=mid(a,b),bc=mid(b,cc),ca=mid(cc,a);nf.push(a,ab,ca,b,bc,ab,cc,ca,bc,ab,bc,ca)}
  f=nf}
 m.f=f;return m}
function frame(d){const a=Math.abs(d[1])<.9?[0,1,0]:[1,0,0],u=norm(cross(d,a));return[u,cross(d,u)]}
function tube(m,p0,p1,r0,r1,sides,cap){
 const d=norm(sub(p1,p0)),[u,w]=frame(d),base=m.v.length/3;
 for(const[p,r]of[[p0,r0],[p1,r1]])for(let s=0;s<sides;s++){const a=s/sides*Math.PI*2;vtx(m,add(p,add(mul(u,Math.cos(a)*r),mul(w,Math.sin(a)*r))))}
 for(let s=0;s<sides;s++){const a=base+s,b=base+(s+1)%sides,c=a+sides,e=b+sides;tri(m,a,c,b);tri(m,b,c,e)}
 if(cap){const c0=vtx(m,p0);for(let s=0;s<sides;s++)tri(m,c0,base+(s+1)%sides,base+s)}}
function blob(m,c,r,rng,detail=1){
 const s=icosphere(detail),o=m.v.length/3;
 for(let i=0;i<s.v.length;i+=3)vtx(m,add(c,mul([s.v[i]*(1+(rng()-.5)*.3),s.v[i+1]*(.8+(rng()-.5)*.3),s.v[i+2]*(1+(rng()-.5)*.3)],r)));
 s.f.forEach(i=>m.f.push(i+o))}
const tetra=(m,c,r)=>{const a=vtx(m,add(c,[r,r,r])),b=vtx(m,add(c,[-r,-r,r])),d=vtx(m,add(c,[-r,r,-r])),e=vtx(m,add(c,[r,-r,-r]));tri(m,a,b,d);tri(m,a,d,e);tri(m,a,e,b);tri(m,b,e,d)};
const rotY=(p,a)=>{const c=Math.cos(a),s=Math.sin(a);return[p[0]*c+p[2]*s,p[1],-p[0]*s+p[2]*c]};
const rotEuler=(p,rx,ry,rz)=>{let[x,y,z]=p,c=Math.cos(rx),s=Math.sin(rx);[y,z]=[y*c-z*s,y*s+z*c];c=Math.cos(ry);s=Math.sin(ry);[x,z]=[x*c+z*s,-x*s+z*c];c=Math.cos(rz);s=Math.sin(rz);[x,y]=[x*c-y*s,x*s+y*c];return[x,y,z]};
const parts=(name,color,m,o)=>({name,color,v:m.v,f:m.f,...o});
const smoothPart=p=>({...p,s:1});
function vnormals(p){const n=new Array(p.v.length).fill(0);
 for(let i=0;i<p.f.length;i+=3){const a=P(p,p.f[i]),b=P(p,p.f[i+1]),c=P(p,p.f[i+2]),k=cross(sub(b,a),sub(c,a));for(let j=0;j<3;j++)for(let q=0;q<3;q++)n[p.f[i+j]*3+q]+=k[q]}
 for(let i=0;i<n.length;i+=3){const l=Math.hypot(n[i],n[i+1],n[i+2])||1;n[i]/=l;n[i+1]/=l;n[i+2]/=l}return n}
const trisOf=ps=>ps.reduce((s,p)=>s+p.f.length/3,0);
/* ---------- parameter schema helpers ---------- */
const SEED=['n',0,99999,1,1,'Seed'];
const defaults=sch=>Object.fromEntries(Object.entries(sch).map(([k,s])=>[k,s[0]==='e'?s[2]:s[3]]));
function sanitize(sch,p){
 p=p&&typeof p==='object'?p:{};const o={};
 for(const[k,s]of Object.entries(sch)){
  if(s[0]==='e')o[k]=s[1].includes(p[k])?p[k]:s[2];
  else{const v=Number(p[k]);o[k]=Number.isFinite(v)&&p[k]!==null&&p[k]!==''?clamp(s[4]>=1?Math.round(v):v,s[1],s[2]):s[3]}}
 return o}
/* ---------- generators ---------- */
const GEN={
 tree:{label:'Tree',cat:'nature',params:{species:['e',['oak','birch','pine','palm','bush'],'oak','Species'],height:['n',1,15,5,.1,'Height'],trunk:['n',.05,1,.2,.01,'Trunk radius'],levels:['n',1,4,3,1,'Branch levels'],spread:['n',.2,1.4,.7,.01,'Spread'],leaves:['n',0,1,1,.05,'Leaf amount'],seed:SEED},
  build(p,rng){
   const W=mesh(),L=mesh(),sp=p.species;let wood='#6b4a2b',leaf='#3f8f3a';
   if(sp==='birch'){wood='#e6e2d6';leaf='#7fb069'}if(sp==='pine'){leaf='#2f6b3a'}if(sp==='palm'){wood='#8a6a43';leaf='#4aa34a'}
   if(sp==='pine'){tube(W,[0,0,0],[0,p.height*.9,0],p.trunk,p.trunk*.3,6);const n=Math.max(3,p.levels+2);
    for(let i=0;i<n;i++){const y=p.height*(.25+.7*i/n),r=p.height*.28*(1-i/(n+.5))*(.8+.4*p.leaves);tube(L,[0,y,0],[0,y+p.height*.3,0],r,.01,9,true)}}
   else if(sp==='palm'){const pts=[];for(let i=0;i<=6;i++){const t=i/6;pts.push([Math.sin(t*1.2)*p.height*.18,t*p.height,0])}
    for(let i=0;i<6;i++)tube(W,pts[i],pts[i+1],p.trunk*(1-i/9),p.trunk*(1-(i+1)/9),6);
    const top=pts[6],n=5+Math.round(p.leaves*4);
    for(let i=0;i<n;i++){const a=i/n*Math.PI*2+rng()*.3,seg=[top];for(let k=1;k<=4;k++){const t=k/4;seg.push(add(top,[Math.cos(a)*t*p.height*.45,Math.sin(t*2.2)*p.height*.18-t*t*p.height*.2,Math.sin(a)*t*p.height*.45]))}
     for(let k=0;k<4;k++)tube(L,seg[k],seg[k+1],p.height*.045*(1-k/5),p.height*.045*(1-(k+1)/5),3)}}
   else if(sp==='bush'){tube(W,[0,0,0],[0,p.height*.15,0],p.trunk,p.trunk*.6,5);const n=5+Math.round(p.leaves*6);
    for(let i=0;i<n;i++){const a=rng()*Math.PI*2,r=p.height*.22*Math.sqrt(rng());blob(L,[Math.cos(a)*r,p.height*(.2+rng()*.25),Math.sin(a)*r],p.height*(.18+rng()*.1),rng)}}
   else{
    const branch=(s,d,l,r,lv)=>{const e=add(s,mul(d,l));tube(W,s,e,r,r*.65,5);
     if(lv<=0){if(rng()<p.leaves)blob(L,e,l*(1.1+rng()*.8),rng);return}
     const n=lv===p.levels?3:2+((rng()*2)|0);
     for(let i=0;i<n;i++){const nd=norm(add(d,[(rng()-.5)*p.spread*2,rng()*.35,(rng()-.5)*p.spread*2]));branch(e,nd,l*.72,r*.62,lv-1)}};
    branch([0,0,0],[0,1,0],p.height*.4,p.trunk,p.levels);
    const mx=Math.max(...W.v.filter((_,i)=>i%3===1),...L.v.filter((_,i)=>i%3===1),.001),k=p.height/mx;
    [W,L].forEach(m=>{for(let i=0;i<m.v.length;i++)m.v[i]*=k})}
   const out=[parts('trunk',wood,W)];if(L.f.length)out.push(parts('leaves',leaf,L));return out}},
 rock:{label:'Rock / crystal',cat:'nature',params:{kind:['e',['boulder','crystal'],'boulder','Kind'],size:['n',.2,6,1.2,.05,'Size'],rough:['n',0,1,.5,.01,'Roughness'],seed:SEED},
  build(p,rng){
   if(p.kind==='crystal'){const m=mesh(),n=5+((rng()*5)|0);
    for(let i=0;i<n;i++){const h=p.size*(.5+rng()),r=p.size*(.1+rng()*.12),a=rng()*Math.PI*2,tilt=(rng()-.5)*.8,base=[Math.cos(a)*p.size*.3*rng(),0,Math.sin(a)*p.size*.3*rng()],dir=norm([Math.sin(tilt)*Math.cos(a),1,Math.sin(tilt)*Math.sin(a)]);
     const mid=add(base,mul(dir,h*.75)),tip=add(base,mul(dir,h));tube(m,base,mid,r,r,6,true);tube(m,mid,tip,r,.001,6)}
    return[parts('crystal','#8be9fd',m,{opacity:.92,emis:'#2bb3d0',emisI:.5})]}
   const s=icosphere(3),sd=rng()*50;
   for(let i=0;i<s.v.length;i+=3){const x=s.v[i],y=s.v[i+1],z=s.v[i+2],d=1+fbm(x*1.6+sd,y*1.6,z*1.6,4,3)*p.rough*.9;s.v[i]=x*d*p.size;s.v[i+1]=y*d*p.size*.7+p.size*.35;s.v[i+2]=z*d*p.size}
   return[parts('rock','#8d8d92',s)]}},
 grass:{label:'Grass patch',cat:'nature',params:{count:['n',20,500,200,1,'Blades'],area:['n',.5,10,2.5,.1,'Radius'],height:['n',.1,2,.5,.01,'Height'],seed:SEED},
  build(p,rng){
   const A=mesh(),B=mesh();
   for(let i=0;i<p.count;i++){const m=rng()<.6?A:B,a=rng()*Math.PI*2,r=p.area*Math.sqrt(rng()),b=[Math.cos(a)*r,0,Math.sin(a)*r],h=p.height*(.6+rng()*.7),w=p.height*.05,la=rng()*Math.PI*2,lean=h*(.1+rng()*.35);
    const mid=add(b,[0,h*.55,0]),tip=add(b,[Math.cos(la)*lean,h,Math.sin(la)*lean]),sx=Math.cos(la+Math.PI/2)*w,sz=Math.sin(la+Math.PI/2)*w;
    const b0=vtx(m,add(b,[-sx,0,-sz])),b1=vtx(m,add(b,[sx,0,sz])),m0=vtx(m,add(mid,[-sx*.6,0,-sz*.6])),m1=vtx(m,add(mid,[sx*.6,0,sz*.6])),t=vtx(m,tip);
    tri(m,b0,b1,m1);tri(m,b0,m1,m0);tri(m,m0,m1,t)}
   return[parts('grass','#5fae4a',A),parts('grass light','#86c96f',B)]}},
 flower:{label:'Flower',cat:'nature',params:{petals:['n',4,14,8,1,'Petals'],size:['n',.1,2,.5,.01,'Size'],tone:['e',['pink','yellow','white','purple','red'],'pink','Colour'],seed:SEED},
  build(p,rng){
   const S=mesh(),C=mesh(),Pm=mesh(),h=p.size*2.2;tube(S,[0,0,0],[0,h,0],p.size*.05,p.size*.04,5);blob(C,[0,h,0],p.size*.16,rng);
   for(let i=0;i<p.petals;i++){const a=i/p.petals*Math.PI*2,s=icosphere(1),o=Pm.v.length/3;
    for(let k=0;k<s.v.length;k+=3){const q=rotY([s.v[k]*.14*p.size*2,s.v[k+1]*.03*p.size*2,s.v[k+2]*.28*p.size*2+.22*p.size*2],a);vtx(Pm,add(q,[0,h,0]))}
    s.f.forEach(i2=>Pm.f.push(i2+o))}
   const col={pink:'#f48fb1',yellow:'#ffd54f',white:'#f5f5f5',purple:'#ab7bd8',red:'#e53935'}[p.tone];
   return[parts('stem','#3f8f3a',S),parts('centre','#f6c343',C),parts('petals',col,Pm)]}},
 terrain:{label:'Terrain',cat:'nature',params:{size:['n',10,100,40,1,'Size'],res:['n',16,120,72,1,'Detail'],height:['n',.5,15,5,.1,'Height'],rough:['n',1,6,4,1,'Octaves'],water:['n',0,.6,.22,.01,'Sea level'],island:['n',0,1,1,1,'Island edge'],seed:SEED},
  build(p,rng){
   const n=p.res,sd=rng()*80,S=mesh(),H=[];
   for(let i=0;i<=n;i++)for(let j=0;j<=n;j++){const u=i/n-.5,v=j/n-.5;let h=Math.pow(clamp(fbm(u*3.2+sd,v*3.2,0,p.rough,5)*.5+.5,0,1),1.4);
    if(p.island)h*=1-clamp((Math.hypot(u,v)*2-.55)/.45,0,1)**2;H.push(h);vtx(S,[u*p.size,Math.max(h,p.water)*p.height,v*p.size])}
   const bands=[[],[],[],[],[]],col=['#2a6fb0','#d8c48a','#4c9a45','#7d7468','#f2f5f7'],cut=[p.water+.001,p.water+.06,.55,.72,9];
   for(let i=0;i<n;i++)for(let j=0;j<n;j++){const a=i*(n+1)+j,b=a+1,c=a+n+1,d=c+1;
    [[a,b,c],[b,d,c]].forEach(t=>{const h=(H[t[0]]+H[t[1]]+H[t[2]])/3;bands[cut.findIndex(x=>h<x)].push(t)})}
   const out=[];bands.forEach((fs,k)=>{if(!fs.length)return;const m={v:S.v,f:fs.flat()};out.push(smoothPart(parts(['water','shore','grass','rock','snow'][k],col[k],m)))});
   return out}},
 forest:{label:'Forest',cat:'nature',params:{count:['n',3,50,16,1,'Trees'],radius:['n',3,30,10,.5,'Area radius'],species:['e',['oak','pine','birch','mixed'],'mixed','Species'],seed:SEED},
  build(p,rng){
   const pos=[];for(let t=0;t<p.count*30&&pos.length<p.count;t++){const a=rng()*Math.PI*2,r=p.radius*Math.sqrt(rng()),q=[Math.cos(a)*r,Math.sin(a)*r];if(pos.every(o=>Math.hypot(o[0]-q[0],o[1]-q[1])>1.4))pos.push(q)}
   const acc={};
   pos.forEach(q=>{const sp=p.species==='mixed'?['oak','pine','birch'][(rng()*3)|0]:p.species,tp=sanitize(GEN.tree.params,{species:sp,height:3.5+rng()*3,trunk:.12+rng()*.08,levels:2,spread:.7,leaves:1}),a=rng()*Math.PI*2;
    GEN.tree.build(tp,rng).forEach(pt=>{const k=pt.color,a0=acc[k]||(acc[k]={name:pt.name,color:pt.color,v:[],f:[]}),o=a0.v.length/3;
     for(let i=0;i<pt.v.length;i+=3){const r=rotY([pt.v[i],pt.v[i+1],pt.v[i+2]],a);a0.v.push(r[0]+q[0],r[1],r[2]+q[1])}pt.f.forEach(i=>a0.f.push(i+o))})});
   const G=mesh();vtx(G,[0,0,0]);for(let s=0;s<24;s++){const a=s/24*Math.PI*2;vtx(G,[Math.cos(a)*(p.radius+2),0,Math.sin(a)*(p.radius+2)])}for(let s=0;s<24;s++)tri(G,0,1+(s+1)%24,1+s);
   return[parts('ground','#4f8a3c',G),...Object.values(acc)]}},
 planet:{label:'Planet',cat:'cosmic',params:{kind:['e',['earth','desert','ice','lava','moon','gas'],'earth','Type'],radius:['n',.5,8,2,.1,'Radius'],detail:['n',2,5,4,1,'Detail'],relief:['n',0,1,.5,.01,'Relief'],rings:['n',0,1,0,1,'Rings (0/1)'],atmo:['n',0,1,1,1,'Atmosphere (0/1)'],moons:['n',0,3,1,1,'Moons'],seed:SEED},
  build(p,rng){
   const T={earth:{sea:.45,c:['#1d5fa6','#d8c48a','#4c9a45','#7d7468','#f2f5f7'],cut:[.45,.5,.68,.82,9]},desert:{sea:0,c:['#c9a063','#d8b27a','#b8844a','#8a5a36','#d9c9a8'],cut:[.3,.5,.7,.85,9]},
    ice:{sea:0,c:['#cfe8ff','#e8f4ff','#b6d4f0','#8fb4d8','#ffffff'],cut:[.3,.5,.7,.85,9]},lava:{sea:.35,c:['#ff5a1f','#3a2a26','#4a3630','#2c2220','#6a5148'],cut:[.35,.5,.68,.82,9],glow:true},
    moon:{sea:0,c:['#8c8c8c','#9b9b9b','#7a7a7a','#6a6a6a','#b4b4b4'],cut:[.3,.5,.7,.85,9]}}[p.kind],S=icosphere(p.detail),out=[],R=p.radius,sd=rng()*70;
   if(p.kind==='gas'){
    const pal=['#d9b38c','#b5835a','#e8d2b0','#a86f4a','#f0e0c4','#8c5a3c'],bands=pal.map(()=>[]);
    for(let i=0;i<S.v.length;i+=3){S.v[i]*=R;S.v[i+1]*=R;S.v[i+2]*=R}
    for(let i=0;i<S.f.length;i+=3){const y=(S.v[S.f[i]*3+1]+S.v[S.f[i+1]*3+1]+S.v[S.f[i+2]*3+1])/3/R,x=S.v[S.f[i]*3]/R,z=S.v[S.f[i]*3+2]/R,w=fbm(x*2,y*3,z*2,2,sd|0)*.25,b=clamp(Math.floor(((y+w)*.5+.5)*pal.length*1.6)%pal.length,0,pal.length-1);bands[b].push(S.f.slice(i,i+3))}
    bands.forEach((fs,k)=>{if(fs.length)out.push(smoothPart(parts('band '+(k+1),pal[k],{v:S.v,f:fs.flat()})))})}
   else{
    const E=[];for(let i=0;i<S.v.length;i+=3){const x=S.v[i],y=S.v[i+1],z=S.v[i+2],e=clamp(fbm(x*2.2+sd,y*2.2,z*2.2,5,9)*.5+.5,0,1);E.push(e);
     const rr=R*(1+p.relief*.12*(Math.max(e,T.sea)-.5));S.v[i]=x*rr;S.v[i+1]=y*rr;S.v[i+2]=z*rr}
    const bands=T.c.map(()=>[]);for(let i=0;i<S.f.length;i+=3){const e=(E[S.f[i]]+E[S.f[i+1]]+E[S.f[i+2]])/3;bands[T.cut.findIndex(c=>e<c)].push(S.f.slice(i,i+3))}
    bands.forEach((fs,k)=>{if(fs.length)out.push(smoothPart(parts(['low','shore','plain','hills','peaks'][k],T.c[k],{v:S.v,f:fs.flat()},T.glow&&k===0?{emis:'#ff4a00',emisI:1.4}:{})))})}
   if(p.atmo&&p.kind!=='moon'){const a=icosphere(3);for(let i=0;i<a.v.length;i++)a.v[i]*=R*1.05;out.push(smoothPart(parts('atmosphere',p.kind==='lava'?'#ff8a4a':p.kind==='desert'?'#ffc98a':'#8ec5ff',a,{opacity:.16})))}
   if(p.rings){const r=mesh(),segs=72,cols=['#cdbf9f','#a79a7e','#e2d6b8'],R0=R*1.45,R1=R*2.4;
    cols.forEach((c,k)=>{const m=mesh(),a0=R0+(R1-R0)*k/3,a1=R0+(R1-R0)*(k+1)/3-R*.04;for(let s=0;s<=segs;s++){const a=s/segs*Math.PI*2,tp=rotEuler([Math.cos(a),0,Math.sin(a)],0,0,.35);vtx(m,mul(tp,a0));vtx(m,mul(tp,a1))}
     for(let s=0;s<segs;s++){const i=s*2;tri(m,i,i+1,i+3);tri(m,i,i+3,i+2)}out.push(parts('ring '+(k+1),c,m,{opacity:.85}))})}
   for(let k=0;k<p.moons;k++){const m=icosphere(2),mr=R*(.12+rng()*.1),a=rng()*Math.PI*2,d=R*(2.8+k*1.1),sdm=rng()*50;
    for(let i=0;i<m.v.length;i+=3){const f=1+fbm(m.v[i]*3+sdm,m.v[i+1]*3,m.v[i+2]*3,3,4)*.25;m.v[i]=m.v[i]*mr*f+Math.cos(a)*d;m.v[i+1]=m.v[i+1]*mr*f;m.v[i+2]=m.v[i+2]*mr*f+Math.sin(a)*d}
    out.push(smoothPart(parts('moon '+(k+1),'#9a9a9a',m)))}
   return out}},
 sun:{label:'Star / sun',cat:'cosmic',params:{radius:['n',.5,10,2.5,.1,'Radius'],heat:['e',['yellow','orange','blue','red'],'yellow','Colour'],seed:SEED},
  build(p,rng){const s=icosphere(4),sd=rng()*40;for(let i=0;i<s.v.length;i+=3){const f=1+fbm(s.v[i]*3+sd,s.v[i+1]*3,s.v[i+2]*3,3,2)*.03;s.v[i]*=p.radius*f;s.v[i+1]*=p.radius*f;s.v[i+2]*=p.radius*f}
   const c={yellow:['#ffd86b','#ffb347'],orange:['#ff9a3c','#ff6a00'],blue:['#9fc6ff','#4d8dff'],red:['#ff7a5a','#e0301e']}[p.heat];return[smoothPart(parts('star',c[0],s,{emis:c[1],emisI:2.2}))]}},
 galaxy:{label:'Galaxy',cat:'cosmic',params:{stars:['n',100,2500,900,10,'Stars'],arms:['n',2,6,3,1,'Arms'],radius:['n',3,40,14,.5,'Radius'],twist:['n',0,8,3.2,.1,'Twist'],seed:SEED},
  build(p,rng){const W=mesh(),C=mesh();
   for(let i=0;i<p.stars;i++){const arm=i%p.arms,r=p.radius*Math.pow(rng(),.7),th=arm/p.arms*Math.PI*2+r/p.radius*p.twist+(rng()+rng()-1)*.5*(.3+r/p.radius),y=(rng()-.5)*(1-r/p.radius)*p.radius*.12;
    tetra(rng()<.3?C:W,[Math.cos(th)*r,y,Math.sin(th)*r],p.radius*.006*(.5+rng()*1.3))}
   return[parts('warm stars','#ffe9b0',W,{emis:'#ffe9b0',emisI:1.2}),parts('cool stars','#9fc6ff',C,{emis:'#9fc6ff',emisI:1.2})]}},
 starfield:{label:'Star field',cat:'cosmic',params:{stars:['n',100,3000,1200,10,'Stars'],radius:['n',10,100,40,1,'Shell radius'],seed:SEED},
  build(p,rng){const m=mesh();for(let i=0;i<p.stars;i++){const a=rng()*Math.PI*2,z=rng()*2-1,r=Math.sqrt(1-z*z),d=p.radius*(.9+rng()*.1);tetra(m,[Math.cos(a)*r*d,z*d,Math.sin(a)*r*d],p.radius*.004*(.4+rng()*1.1))}
   return[parts('stars','#ffffff',m,{emis:'#ffffff',emisI:1.4})]}},
 asteroids:{label:'Asteroid belt',cat:'cosmic',params:{count:['n',10,150,60,1,'Rocks'],inner:['n',2,30,8,.5,'Inner radius'],width:['n',.5,10,3,.1,'Belt width'],seed:SEED},
  build(p,rng){const A=mesh(),B=mesh();
   for(let k=0;k<p.count;k++){const m=k%2?A:B,s=icosphere(1),o=m.v.length/3,a=rng()*Math.PI*2,r=p.inner+rng()*p.width,sz=.08+rng()*.22,c=[Math.cos(a)*r,(rng()-.5)*p.width*.3,Math.sin(a)*r],sd=rng()*30;
    for(let i=0;i<s.v.length;i+=3){const f=1+fbm(s.v[i]*2+sd,s.v[i+1]*2,s.v[i+2]*2,2,6)*.5;vtx(m,add(c,[s.v[i]*sz*f,s.v[i+1]*sz*f*.8,s.v[i+2]*sz*f]))}s.f.forEach(i=>m.f.push(i+o))}
   return[parts('rocks','#8a8076',A),parts('rocks dark','#5f5750',B)]}}
};
/* ---------- geometry nodes ---------- */
const NS=['n',0,99999,1,1,'Seed'];
const NODES={
 primitive:{kind:['e',['box','sphere','cylinder','cone','torus','grid'],'sphere'],size:['n',.1,20,2,0],detail:['n',0,4,2,1],seed:NS},
 gen:{name:['e',Object.keys(GEN),'tree'],p:['g'],seed:NS},
 scatter:{src:['r','mesh'],count:['n',1,2000,100,1],minUp:['n',-1,1,.2,0],seed:NS},
 instance:{pts:['r','points'],obj:['r','mesh'],smin:['n',.05,5,.8,0],smax:['n',.05,5,1.2,0],align:['n',0,1,0,1],seed:NS},
 transform:{src:['r','mesh'],tx:['n',-100,100,0,0],ty:['n',-100,100,0,0],tz:['n',-100,100,0,0],rx:['n',-360,360,0,0],ry:['n',-360,360,0,0],rz:['n',-360,360,0,0],s:['n',.01,50,1,0]},
 displace:{src:['r','mesh'],amp:['n',0,5,.3,0],scale:['n',.1,20,2,0],oct:['n',1,5,3,1],seed:NS},
 twist:{src:['r','mesh'],axis:['e',['x','y','z'],'y'],angle:['n',-720,720,90,0]},
 array:{src:['r','mesh'],count:['n',1,50,5,1],dx:['n',-50,50,1,0],dy:['n',-50,50,0,0],dz:['n',-50,50,0,0]},
 radial:{src:['r','mesh'],count:['n',2,64,8,1],radius:['n',0,50,3,0]},
 mirror:{src:['r','mesh'],axis:['e',['x','y','z'],'x']},
 subdivide:{src:['r','mesh'],levels:['n',1,2,1,1]},
 shade:{src:['r','mesh'],smooth:['n',0,1,1,1]},
 color:{src:['r','mesh'],c:['c','#9fb3d6']},
 merge:{a:['r','mesh'],b:['r','mesh']}};
function validateGraph(nodes){
 if(!Array.isArray(nodes)||!nodes.length)return{error:'The graph is empty'};
 if(nodes.length>MAX_NODES)return{error:'At most '+MAX_NODES+' nodes'};
 const out=[],kinds=[];
 for(let i=0;i<nodes.length;i++){
  const n=nodes[i],spec=n&&NODES[n.t];if(!spec)return{error:'Node '+(i+1)+': unknown type'};
  const o={t:n.t};
  for(const[k,s]of Object.entries(spec)){
   if(s[0]==='n'){const v=Number(n[k]);o[k]=Number.isFinite(v)&&n[k]!==null&&n[k]!==''?clamp(s[4]?Math.round(v):v,s[1],s[2]):s[3]}
   else if(s[0]==='e')o[k]=s[1].includes(n[k])?n[k]:s[2];
   else if(s[0]==='c')o[k]=typeof n[k]==='string'&&HEX.test(n[k])?n[k].toLowerCase():s[1];
   else if(s[0]==='g')o[k]=sanitize(GEN[o.name].params,n[k]);
   else{let r=n[k];if(!Number.isInteger(r))r=i-1;if(r<0||r>=i)return{error:'Node '+(i+1)+' ('+n.t+'): input "'+k+'" must read an earlier node'};
    if(kinds[r]!==s[1])return{error:'Node '+(i+1)+' ('+n.t+'): input "'+k+'" needs '+s[1]+' data but node '+(r+1)+' gives '+kinds[r]};o[k]=r}}
  kinds.push(n.t==='scatter'?'points':'mesh');out.push(o)}
 if(kinds[kinds.length-1]!=='mesh')return{error:'The last node must produce a mesh, not points. Add an Instance node.'};
 return{nodes:out}}
const cp=ps=>ps.map(p=>({...p,v:p.v.slice(),f:p.f.slice()}));
function mapV(ps,fn){return ps.map(p=>{const v=new Array(p.v.length);for(let i=0;i<p.v.length;i+=3){const r=fn([p.v[i],p.v[i+1],p.v[i+2]]);v[i]=r[0];v[i+1]=r[1];v[i+2]=r[2]}return{...p,v,f:p.f.slice()}})}
function joinParts(list){const m=new Map();
 list.forEach(p=>{const k=[p.color,p.opacity,p.emis,p.emisI,p.s].join('|'),a=m.get(k)||m.set(k,{...p,v:[],f:[]}).get(k),o=a.v.length/3;for(let i=0;i<p.v.length;i++)a.v.push(p.v[i]);p.f.forEach(i=>a.f.push(i+o))});
 return[...m.values()]}
function evalNodes(nodes,seed){
 const out=[],check=ps=>{if(trisOf(ps)>MAX_TRIS)throw new Error('Too many triangles (limit '+MAX_TRIS.toLocaleString()+'). Lower a count or detail value.');return ps};
 nodes.forEach((n,i)=>{
  const r=M.rng(hashSeed(seed,n.seed||0,i)),src=k=>out[n[k]];let res;
  switch(n.t){
   case'primitive':{const s=n.size;let m;
    if(n.kind==='sphere'){m=icosphere(Math.round(n.detail));for(let k=0;k<m.v.length;k++)m.v[k]*=s/2}
    else if(n.kind==='box'){m=mesh();const h=s/2;[[-h,-h,-h],[h,-h,-h],[h,h,-h],[-h,h,-h],[-h,-h,h],[h,-h,h],[h,h,h],[-h,h,h]].forEach(p=>vtx(m,p));m.f=[0,2,1,0,3,2,4,5,6,4,6,7,0,1,5,0,5,4,2,3,7,2,7,6,1,2,6,1,6,5,0,4,7,0,7,3]}
    else if(n.kind==='cylinder'){m=mesh();tube(m,[0,0,0],[0,s,0],s*.3,s*.3,Math.max(6,8+Math.round(n.detail)*4),true);tube(m,[0,s,0],[0,s+.0001,0],.0001,.0001,3)}
    else if(n.kind==='cone'){m=mesh();tube(m,[0,0,0],[0,s,0],s*.4,.001,Math.max(6,8+Math.round(n.detail)*4),true)}
    else if(n.kind==='torus'){m=mesh();const a=Math.max(8,12+Math.round(n.detail)*6),b=Math.max(6,8+Math.round(n.detail)*3);for(let u=0;u<a;u++)for(let v=0;v<b;v++){const U=u/a*Math.PI*2,V=v/b*Math.PI*2;vtx(m,[(s*.4+s*.15*Math.cos(V))*Math.cos(U),s*.15*Math.sin(V),(s*.4+s*.15*Math.cos(V))*Math.sin(U)])}
     for(let u=0;u<a;u++)for(let v=0;v<b;v++){const A=u*b+v,B=((u+1)%a)*b+v,C=((u+1)%a)*b+(v+1)%b,D=u*b+(v+1)%b;tri(m,A,B,C);tri(m,A,C,D)}}
    else{m=mesh();const k=Math.max(2,4+Math.round(n.detail)*4);for(let a=0;a<=k;a++)for(let b=0;b<=k;b++)vtx(m,[(a/k-.5)*s,0,(b/k-.5)*s]);for(let a=0;a<k;a++)for(let b=0;b<k;b++){const A=a*(k+1)+b;tri(m,A,A+1,A+k+2);tri(m,A,A+k+2,A+k+1)}}
    res={kind:'mesh',parts:[parts(n.kind,'#9fb3d6',m)]};break}
   case'gen':res={kind:'mesh',parts:GEN[n.name].build({...n.p,seed:n.p.seed},M.rng(hashSeed(seed,n.p.seed,i)))};break;
   case'scatter':{const ps=src('src').parts,tris=[];let total=0;
    ps.forEach(p=>{for(let k=0;k<p.f.length;k+=3){const a=P(p,p.f[k]),b=P(p,p.f[k+1]),c=P(p,p.f[k+2]),cr=cross(sub(b,a),sub(c,a)),ar=len(cr)/2;if(ar>0){total+=ar;tris.push({a,b,c,n:norm(cr),acc:total})}}});
    const pts=[];for(let t=0;t<n.count*6&&pts.length<n.count&&tris.length;t++){const x=r()*total;let lo=0,hi=tris.length-1;while(lo<hi){const mid=(lo+hi)>>1;if(tris[mid].acc<x)lo=mid+1;else hi=mid}
     const T=tris[lo];if(T.n[1]<n.minUp)continue;let u=r(),v=r();if(u+v>1){u=1-u;v=1-v}
     pts.push({p:add(T.a,add(mul(sub(T.b,T.a),u),mul(sub(T.c,T.a),v))),n:T.n})}
    res={kind:'points',pts};break}
   case'instance':{const pts=src('pts').pts,obj=src('obj').parts,per=trisOf(obj);
    if(per*pts.length>MAX_TRIS)throw new Error('Instancing '+pts.length+' copies of a '+per+'-triangle object is too heavy (limit '+MAX_TRIS.toLocaleString()+' triangles). Use fewer points or a simpler object.');
    const list=[];
    pts.forEach(pt=>{const s=n.smin+r()*(n.smax-n.smin),spin=r()*Math.PI*2;let up=[0,1,0],ax=null,ang=0;
     if(n.align){const nn=pt.n,d=nn[1];if(d<.9999){ax=norm(cross(up,nn));ang=Math.acos(clamp(d,-1,1))}}
     list.push(...mapV(obj,v=>{let q=rotY(mul(v,s),spin);if(ax){const c=Math.cos(ang),sn=Math.sin(ang),k=cross(ax,q),dd=ax[0]*q[0]+ax[1]*q[1]+ax[2]*q[2];q=[q[0]*c+k[0]*sn+ax[0]*dd*(1-c),q[1]*c+k[1]*sn+ax[1]*dd*(1-c),q[2]*c+k[2]*sn+ax[2]*dd*(1-c)]}return add(q,pt.p)}))});
    res={kind:'mesh',parts:joinParts(list)};break}
   case'transform':{const d=Math.PI/180;res={kind:'mesh',parts:mapV(src('src').parts,v=>add(rotEuler(mul(v,n.s),n.rx*d,n.ry*d,n.rz*d),[n.tx,n.ty,n.tz]))};break}
   case'displace':{const sd=n.seed;res={kind:'mesh',parts:src('src').parts.map(p=>{const nr=vnormals(p),v=p.v.slice();for(let i=0;i<v.length;i+=3){const d=fbm(v[i]*n.scale+sd,v[i+1]*n.scale,v[i+2]*n.scale,n.oct,3)*n.amp;v[i]+=nr[i]*d;v[i+1]+=nr[i+1]*d;v[i+2]+=nr[i+2]*d}return{...p,v,f:p.f.slice()}})};break}
   case'twist':{const k={x:0,y:1,z:2}[n.axis],a=n.angle*Math.PI/180;res={kind:'mesh',parts:mapV(src('src').parts,v=>{const t=v[k]*a/10,c=Math.cos(t),s=Math.sin(t),q=v.slice(),i=(k+1)%3,j=(k+2)%3;q[i]=v[i]*c-v[j]*s;q[j]=v[i]*s+v[j]*c;return q})};break}
   case'array':{const ps=src('src').parts,list=[];for(let k=0;k<n.count;k++)list.push(...mapV(ps,v=>add(v,[n.dx*k,n.dy*k,n.dz*k])));check(list);res={kind:'mesh',parts:joinParts(list)};break}
   case'radial':{const ps=src('src').parts,list=[];for(let k=0;k<n.count;k++){const a=k/n.count*Math.PI*2;list.push(...mapV(ps,v=>rotY(add(v,[n.radius,0,0]),a)))}check(list);res={kind:'mesh',parts:joinParts(list)};break}
   case'mirror':{const k={x:0,y:1,z:2}[n.axis],ps=src('src').parts,fl=mapV(ps,v=>{const q=v.slice();q[k]=-q[k];return q}).map(p=>{const f=p.f.slice();for(let i=0;i<f.length;i+=3)[f[i+1],f[i+2]]=[f[i+2],f[i+1]];return{...p,f}});res={kind:'mesh',parts:joinParts([...ps,...fl])};break}
   case'subdivide':{let ps=cp(src('src').parts);for(let L=0;L<n.levels;L++){if(trisOf(ps)*4>MAX_TRIS)throw new Error('Subdividing again would exceed '+MAX_TRIS.toLocaleString()+' triangles');
     ps=ps.map(p=>{const v=p.v.slice(),f=[],mid=new Map(),h=(a,b)=>{const key=a<b?a+','+b:b+','+a;if(!mid.has(key)){mid.set(key,v.length/3);v.push((p.v[a*3]+p.v[b*3])/2,(p.v[a*3+1]+p.v[b*3+1])/2,(p.v[a*3+2]+p.v[b*3+2])/2)}return mid.get(key)};
      for(let i=0;i<p.f.length;i+=3){const a=p.f[i],b=p.f[i+1],c=p.f[i+2],x=h(a,b),y=h(b,c),z=h(c,a);f.push(a,x,z,x,b,y,z,y,c,x,y,z)}return{...p,v,f}})}
    res={kind:'mesh',parts:ps};break}
   case'shade':res={kind:'mesh',parts:src('src').parts.map(p=>({...p,s:n.smooth?1:undefined}))};break;
   case'color':res={kind:'mesh',parts:src('src').parts.map(p=>({...p,color:n.c}))};break;
   case'merge':res={kind:'mesh',parts:joinParts([...src('a').parts,...src('b').parts])};break}
  if(res.kind==='mesh')check(res.parts);out.push(res)});
 return out[out.length-1].parts}
/* ---------- public API ---------- */
function compact(p){const map=new Map(),v=[];const f=p.f.map(i=>{if(!map.has(i)){map.set(i,v.length/3);v.push(p.v[i*3],p.v[i*3+1],p.v[i*3+2])}return map.get(i)});return{...p,v,f}}
const round4=ps=>ps.map(compact).map(p=>{const q={name:p.name,color:p.color,v:p.v.map(x=>Math.round(x*1e4)/1e4),f:p.f};['opacity','emis','emisI','s'].forEach(k=>{if(p[k]!==undefined)q[k]=p[k]});return q});
function validateSpec(spec){
 if(!spec||typeof spec!=='object')return{error:'Missing spec'};
 const seed=Number.isFinite(Number(spec.seed))?clamp(Math.round(Number(spec.seed)),0,99999):1;
 if(spec.type==='gen'){const G=GEN[spec.name];if(!G)return{error:'Unknown generator'};return{spec:{type:'gen',name:spec.name,seed,p:{...sanitize(G.params,{...spec.p,seed}),seed}}}}
 if(spec.type==='graph'){const v=validateGraph(spec.nodes);return v.error?v:{spec:{type:'graph',seed,nodes:v.nodes}}}
 return{error:'Unknown spec type'}}
function generate(spec){
 const v=validateSpec(spec);if(v.error)throw new Error(v.error);
 const s=v.spec;let ps;
 if(s.type==='gen'){ps=GEN[s.name].build(s.p,M.rng(hashSeed(s.seed,s.p.seed)))}else ps=evalNodes(s.nodes,s.seed);
 ps=joinParts(ps).filter(p=>p.f.length);
 if(!ps.length)throw new Error('The result has no geometry');
 if(trisOf(ps)>MAX_TRIS)throw new Error('Too many triangles (limit '+MAX_TRIS.toLocaleString()+')');
 for(const p of ps)if(!p.v.every(Number.isFinite))throw new Error('The result contains invalid numbers');
 return{spec:s,parts:round4(ps),tris:trisOf(ps)}}
const checksum=parts=>{let h=2166136261;const s=JSON.stringify(parts);for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619)}return(h>>>0).toString(16)};
const PRESETS=[
 {name:'Oak tree',spec:{type:'gen',name:'tree',seed:4,p:{species:'oak',height:5.5}}},
 {name:'Pine tree',spec:{type:'gen',name:'tree',seed:2,p:{species:'pine',height:6}}},
 {name:'Palm tree',spec:{type:'gen',name:'tree',seed:9,p:{species:'palm',height:5}}},
 {name:'Bush',spec:{type:'gen',name:'tree',seed:6,p:{species:'bush',height:1.4}}},
 {name:'Boulder',spec:{type:'gen',name:'rock',seed:12,p:{kind:'boulder',size:1.4}}},
 {name:'Crystal cluster',spec:{type:'gen',name:'rock',seed:5,p:{kind:'crystal',size:1.2}}},
 {name:'Grass patch',spec:{type:'gen',name:'grass',seed:3,p:{}}},
 {name:'Daisy',spec:{type:'gen',name:'flower',seed:2,p:{tone:'white',petals:11}}},
 {name:'Island terrain',spec:{type:'gen',name:'terrain',seed:21,p:{}}},
 {name:'Forest',spec:{type:'gen',name:'forest',seed:8,p:{}}},
 {name:'Earth-like planet',spec:{type:'gen',name:'planet',seed:3,p:{kind:'earth',moons:1}}},
 {name:'Ringed gas giant',spec:{type:'gen',name:'planet',seed:7,p:{kind:'gas',rings:1,moons:2,atmo:0}}},
 {name:'Lava world',spec:{type:'gen',name:'planet',seed:15,p:{kind:'lava',atmo:1}}},
 {name:'Spiral galaxy',spec:{type:'gen',name:'galaxy',seed:5,p:{}}},
 {name:'Asteroid belt',spec:{type:'gen',name:'asteroids',seed:11,p:{}}},
 {name:'Rocky field (nodes)',spec:{type:'graph',seed:3,nodes:[{t:'gen',name:'terrain',p:{size:30,res:40,height:3,water:0,island:0}},{t:'gen',name:'rock',p:{size:.7},seed:4},{t:'scatter',src:0,count:30,minUp:.7,seed:2},{t:'instance',pts:2,obj:1,smin:.4,smax:1.3,align:0,seed:6}]}},
 {name:'Twisted tower (nodes)',spec:{type:'graph',seed:1,nodes:[{t:'primitive',kind:'box',size:1.6},{t:'subdivide',src:0,levels:2},{t:'transform',src:1,sy:1,ty:0,s:1},{t:'displace',src:2,amp:.08,scale:3,oct:2,seed:3},{t:'array',src:3,count:6,dy:1.6},{t:'twist',src:4,axis:'y',angle:180},{t:'color',src:5,c:'#c9a063'}]}}];
g.Procgen={GEN,NODES,MAX_TRIS,MAX_NODES,PRESETS,generate,validateSpec,validateGraph,sanitize,defaults,checksum,hashSeed};
if(typeof module!=='undefined')module.exports=g.Procgen;
})(typeof window==='undefined'?globalThis:window);
