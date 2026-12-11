/* Maths engine. Pure, no globals: it is run in Node tests and also serialised into the script Worker. */
function makeMath(){
 const mm=(a,b)=>{const o=new Array(16).fill(0);for(let r=0;r<4;r++)for(let c=0;c<4;c++)for(let k=0;k<4;k++)o[r*4+c]+=a[r*4+k]*b[k*4+c];return o};
 const rk4=(f,y,t,h)=>{const a=(v,k,s)=>v.map((x,i)=>x+k[i]*s),k1=f(t,y),k2=f(t+h/2,a(y,k1,h/2)),k3=f(t+h/2,a(y,k2,h/2)),k4=f(t+h,a(y,k3,h));
  return y.map((v,i)=>v+h/6*(k1[i]+2*k2[i]+2*k3[i]+k4[i]))};
 const grid=(pt,nu,nv)=>{nu=Math.max(1,Math.min(100,nu|0));nv=Math.max(1,Math.min(100,nv|0));const v=[],f=[];
  for(let i=0;i<=nu;i++)for(let j=0;j<=nv;j++)v.push(...pt(i/nu,j/nv));
  for(let i=0;i<nu;i++)for(let j=0;j<nv;j++){const a=i*(nv+1)+j,b=a+1,c=a+nv+1,d=c+1;f.push(a,c,b,b,c,d)}return{v,f}};
 const rng=seed=>{let s=seed>>>0;return()=>{s=(s+0x6D2B79F5)>>>0;let t=s;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return((t^t>>>14)>>>0)/4294967296}};
 const hash=(x,y,z,seed)=>{let h=(Math.imul(x|0,374761393)+Math.imul(y|0,668265263)+Math.imul(z|0,2147483647)+Math.imul(seed|0,1274126177))|0;h=Math.imul(h^h>>>13,1274126177);return(((h^h>>>16)>>>0)/4294967296)*2-1};
 const fade=t=>t*t*t*(t*(t*6-15)+10),mix=(a,b,t)=>a+(b-a)*t;
 const noise=(x,y=0,z=0,seed=0)=>{const xi=Math.floor(x),yi=Math.floor(y),zi=Math.floor(z),u=fade(x-xi),v=fade(y-yi),w=fade(z-zi),h=(a,b,c)=>hash(xi+a,yi+b,zi+c,seed);
  return mix(mix(mix(h(0,0,0),h(1,0,0),u),mix(h(0,1,0),h(1,1,0),u),v),mix(mix(h(0,0,1),h(1,0,1),u),mix(h(0,1,1),h(1,1,1),u),v),w)};
 const qmul=(a,b)=>[a[3]*b[0]+a[0]*b[3]+a[1]*b[2]-a[2]*b[1],a[3]*b[1]-a[0]*b[2]+a[1]*b[3]+a[2]*b[0],a[3]*b[2]+a[0]*b[1]-a[1]*b[0]+a[2]*b[3],a[3]*b[3]-a[0]*b[0]-a[1]*b[1]-a[2]*b[2]];
 const qnorm=q=>{const l=Math.hypot(...q)||1;return q.map(x=>x/l)};
 const inv4=m=>{const a=m.slice(),o=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1];
  for(let i=0;i<4;i++){let p=i;for(let r=i+1;r<4;r++)if(Math.abs(a[r*4+i])>Math.abs(a[p*4+i]))p=r;
   if(Math.abs(a[p*4+i])<1e-12)return null;
   for(let c=0;c<4;c++){[a[i*4+c],a[p*4+c]]=[a[p*4+c],a[i*4+c]];[o[i*4+c],o[p*4+c]]=[o[p*4+c],o[i*4+c]]}
   const d=a[i*4+i];for(let c=0;c<4;c++){a[i*4+c]/=d;o[i*4+c]/=d}
   for(let r=0;r<4;r++)if(r!==i){const f=a[r*4+i];for(let c=0;c<4;c++){a[r*4+c]-=f*a[i*4+c];o[r*4+c]-=f*o[i*4+c]}}}
  return o};
 const c01=t=>Math.max(0,Math.min(1,t));
 const bounce=t=>{const n=7.5625,d=2.75;if(t<1/d)return n*t*t;if(t<2/d)return n*(t-=1.5/d)*t+.75;if(t<2.5/d)return n*(t-=2.25/d)*t+.9375;return n*(t-=2.625/d)*t+.984375};
 return{
  vec:{add:(a,b)=>a.map((x,i)=>x+b[i]),sub:(a,b)=>a.map((x,i)=>x-b[i]),mul:(a,k)=>a.map(x=>x*k),dot:(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0),
   cross:(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],len:a=>Math.hypot(...a),norm:a=>{const l=Math.hypot(...a)||1;return a.map(x=>x/l)},lerp:(a,b,t)=>a.map((x,i)=>x+(b[i]-x)*t)},
  mat:{identity:()=>[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1],mul:mm,translate:(x,y,z)=>[1,0,0,x,0,1,0,y,0,0,1,z,0,0,0,1],scale:(x,y,z)=>[x,0,0,0,0,y,0,0,0,0,z,0,0,0,0,1],
   rotX:a=>{const c=Math.cos(a),s=Math.sin(a);return[1,0,0,0,0,c,-s,0,0,s,c,0,0,0,0,1]},rotY:a=>{const c=Math.cos(a),s=Math.sin(a);return[c,0,s,0,0,1,0,0,-s,0,c,0,0,0,0,1]},
   rotZ:a=>{const c=Math.cos(a),s=Math.sin(a);return[c,-s,0,0,s,c,0,0,0,0,1,0,0,0,0,1]},apply:(m,v)=>[0,1,2].map(r=>m[r*4]*v[0]+m[r*4+1]*v[1]+m[r*4+2]*v[2]+m[r*4+3]),
   transpose:m=>m.map((_,i)=>m[(i%4)*4+(i/4|0)]),inverse:inv4},
  quat:{identity:()=>[0,0,0,1],fromAxisAngle:(axis,a)=>{const n=Math.hypot(...axis)||1,s=Math.sin(a/2);return[axis[0]/n*s,axis[1]/n*s,axis[2]/n*s,Math.cos(a/2)]},mul:qmul,normalize:qnorm,
   conjugate:q=>[-q[0],-q[1],-q[2],q[3]],rotate:(q,v)=>{const p=qmul(qmul(q,[v[0],v[1],v[2],0]),[-q[0],-q[1],-q[2],q[3]]);return[p[0],p[1],p[2]]},
   slerp:(a,b,t)=>{let d=a[0]*b[0]+a[1]*b[1]+a[2]*b[2]+a[3]*b[3];if(d<0){b=b.map(x=>-x);d=-d}
    if(d>.9995)return qnorm(a.map((x,i)=>x+(b[i]-x)*t));const th=Math.acos(d),s=Math.sin(th),w1=Math.sin((1-t)*th)/s,w2=Math.sin(t*th)/s;return a.map((x,i)=>x*w1+b[i]*w2)},
   toEuler:q=>{const[x,y,z,w]=q,sy=2*(w*y-z*x);return[Math.atan2(2*(w*x+y*z),1-2*(x*x+y*y)),Math.abs(sy)>=1?Math.sign(sy)*Math.PI/2:Math.asin(sy),Math.atan2(2*(w*z+x*y),1-2*(y*y+z*z))]}},
  complex:{add:(a,b)=>[a[0]+b[0],a[1]+b[1]],sub:(a,b)=>[a[0]-b[0],a[1]-b[1]],mul:(a,b)=>[a[0]*b[0]-a[1]*b[1],a[0]*b[1]+a[1]*b[0]],
   div:(a,b)=>{const d=b[0]*b[0]+b[1]*b[1];return[(a[0]*b[0]+a[1]*b[1])/d,(a[1]*b[0]-a[0]*b[1])/d]},abs:a=>Math.hypot(a[0],a[1]),arg:a=>Math.atan2(a[1],a[0]),
   exp:a=>{const e=Math.exp(a[0]);return[e*Math.cos(a[1]),e*Math.sin(a[1])]},pow:(a,n)=>{const r=Math.hypot(a[0],a[1])**n,t=Math.atan2(a[1],a[0])*n;return[r*Math.cos(t),r*Math.sin(t)]},
   sqrt:a=>{const r=Math.sqrt(Math.hypot(a[0],a[1])),t=Math.atan2(a[1],a[0])/2;return[r*Math.cos(t),r*Math.sin(t)]}},
  calculus:{derivative:(f,x,h=1e-5)=>(f(x+h)-f(x-h))/(2*h),
   integral:(f,a,b,n=1000)=>{n=Math.min(100000,n+n%2);const h=(b-a)/n;let s=f(a)+f(b);for(let i=1;i<n;i++)s+=f(a+i*h)*(i%2?4:2);return s*h/3},
   solve:(f,x0,it=50)=>{let x=x0;for(let i=0;i<it;i++){const d=(f(x+1e-6)-f(x-1e-6))/2e-6;if(!d)break;x-=f(x)/d}return x},
   rk4,ode:(f,y0,t0,t1,steps=200)=>{const h=(t1-t0)/steps,out=[y0];let y=y0;for(let i=0;i<Math.min(steps,100000);i++){y=rk4(f,y,t0+i*h,h);out.push(y)}return out}},
  physics:{projectile:(v0,deg,t,g=9.81)=>{const a=deg*Math.PI/180;return[v0*Math.cos(a)*t,v0*Math.sin(a)*t-g*t*t/2]},
   spring:(x0,k,m,c,t)=>{const w=Math.sqrt(k/m),z=c/(2*Math.sqrt(k*m));if(z<1){const wd=w*Math.sqrt(1-z*z);return Math.exp(-z*w*t)*x0*(Math.cos(wd*t)+z*w/wd*Math.sin(wd*t))}if(z>1+1e-9){const q=w*Math.sqrt(z*z-1),s1=-z*w+q,s2=-z*w-q;return x0*(s2*Math.exp(s1*t)-s1*Math.exp(s2*t))/(s2-s1)}return Math.exp(-w*t)*x0*(1+w*t)},
   pendulum:(th,L,t,g=9.81)=>{let y=[th,0];const n=Math.min(20000,Math.ceil(t/.001)),h=t/(n||1);for(let i=0;i<n;i++)y=rk4((_,v)=>[v[1],-g/L*Math.sin(v[0])],y,0,h);return y[0]}},
  geometry:{surface:(fn,nu=20,nv=20)=>grid(fn,nu,nv),
   revolve:(profile,seg=24)=>grid((u,v)=>{const p=profile[Math.min(profile.length-1,Math.round(u*(profile.length-1)))],a=v*Math.PI*2;return[p[0]*Math.cos(a),p[1],p[0]*Math.sin(a)]},profile.length-1,seg)},
  interp:{lerp:(a,b,t)=>a+(b-a)*t,smoothstep:(a,b,x)=>{const t=c01((x-a)/(b-a));return t*t*(3-2*t)},clamp:(x,a,b)=>Math.max(a,Math.min(b,x)),
   bezier:(p0,p1,p2,p3,t)=>{const u=1-t;return u*u*u*p0+3*u*u*t*p1+3*u*t*t*p2+t*t*t*p3},
   catmull:(p0,p1,p2,p3,t)=>.5*(2*p1+(p2-p0)*t+(2*p0-5*p1+4*p2-p3)*t*t+(3*p1-p0-3*p2+p3)*t*t*t)},
  ease:{inQuad:t=>t*t,outQuad:t=>1-(1-t)*(1-t),inOutQuad:t=>t<.5?2*t*t:1-Math.pow(-2*t+2,2)/2,inCubic:t=>t*t*t,outCubic:t=>1-Math.pow(1-t,3),
   inOutSine:t=>-(Math.cos(Math.PI*t)-1)/2,outBack:t=>{const c=1.70158;return 1+(c+1)*Math.pow(t-1,3)+c*Math.pow(t-1,2)},
   outElastic:t=>t===0||t===1?t:Math.pow(2,-10*t)*Math.sin((t*10-.75)*(2*Math.PI/3))+1,outBounce:bounce},
  rng,noise,seededRandom:rng
 };
}
if(typeof module!=='undefined')module.exports={makeMath};
