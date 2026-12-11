/* Equation parser and builders. No eval / new Function: text is tokenised and compiled to closures. */
(function(g){
'use strict';
const FN={sin:Math.sin,cos:Math.cos,tan:Math.tan,asin:Math.asin,acos:Math.acos,atan:Math.atan,atan2:Math.atan2,sinh:Math.sinh,cosh:Math.cosh,tanh:Math.tanh,sqrt:Math.sqrt,abs:Math.abs,exp:Math.exp,ln:Math.log,log:Math.log10,
 pow:Math.pow,min:Math.min,max:Math.max,floor:Math.floor,ceil:Math.ceil,round:Math.round,sign:Math.sign,mod:(a,b)=>((a%b)+b)%b,hypot:Math.hypot};
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const CONST={pi:Math.PI,e:Math.E,tau:2*Math.PI};
function tokenize(s){
 const out=[],re=/\s*(?:(\d+\.?\d*(?:[eE][+-]?\d+)?|\.\d+)|([A-Za-z_]\w*)|(.))/gy;let m;
 if(s.length>400)throw new Error('Equation is too long (limit 400 characters)');
 while(re.lastIndex<s.length&&(m=re.exec(s))){
  if(m[1]!==undefined)out.push({t:'num',v:parseFloat(m[1]),p:m.index});
  else if(m[2])out.push({t:'id',v:m[2],p:m.index});
  else if(m[3]&&m[3].trim()){if(!'+-*/^%(),'.includes(m[3]))throw new Error('Unexpected "'+m[3]+'"');out.push({t:'op',v:m[3],p:m.index})}}
 return out}
function parse(src,vars=[]){
 const tk=tokenize(src);let i=0;
 const peek=()=>tk[i],eat=v=>{const t=tk[i];if(t&&t.t==='op'&&t.v===v){i++;return true}return false};
 const need=v=>{if(!eat(v))throw new Error('Expected "'+v+'"'+(tk[i]?' near "'+tk[i].v+'"':' at the end'))};
 function expr(d){if(d>40)throw new Error('Equation is nested too deeply');let l=term(d);
  for(;;){if(eat('+')){const a=l,b=term(d);l=s=>a(s)+b(s)}else if(eat('-')){const a=l,b=term(d);l=s=>a(s)-b(s)}else return l}}
 function term(d){let l=unary(d);
  for(;;){const t=peek();
   if(eat('*')){const a=l,b=unary(d);l=s=>a(s)*b(s)}
   else if(eat('/')){const a=l,b=unary(d);l=s=>a(s)/b(s)}
   else if(eat('%')){const a=l,b=unary(d);l=s=>a(s)%b(s)}
   else if(t&&(t.t==='id'||(t.t==='op'&&t.v==='('))&&l.isNum){const a=l,b=unary(d);l=s=>a(s)*b(s)}
   else return l}}
 function unary(d){if(eat('-')){const a=unary(d);return s=>-a(s)}if(eat('+'))return unary(d);return power(d)}
 function power(d){const b=atom(d);if(eat('^')){const e=unary(d);return s=>Math.pow(b(s),e(s))}return b}
 function atom(d){
  const t=tk[i++];if(!t)throw new Error('The equation ends too early');
  if(t.t==='num'){const f=()=>t.v;f.isNum=true;return f}
  if(t.t==='op'&&t.v==='('){const e=expr(d+1);need(')');return e}
  if(t.t==='id'){
   if(eat('(')){const f=own(FN,t.v)?FN[t.v]:null;if(!f)throw new Error('Unknown function "'+t.v+'"');
    const args=[];if(!eat(')')){do args.push(expr(d+1));while(eat(','));need(')')}
    return s=>f(...args.map(a=>a(s)))}
   if(vars.includes(t.v))return s=>s[t.v];
   if(own(CONST,t.v)){const c=CONST[t.v];return()=>c}
   throw new Error('Unknown name "'+t.v+'". Variables here: '+(vars.join(', ')||'none'))}
  throw new Error('Unexpected "'+t.v+'"')}
 const f=expr(0);if(i<tk.length)throw new Error('Unexpected "'+tk[i].v+'"');
 return f}
const num=(x,name)=>{const v=typeof x==='number'?x:parse(String(x),[])({});if(!Number.isFinite(v))throw new Error(name+' must be a number');return v};
function curve2d(rhs,a,b,n=400){
 const f=parse(rhs,['x']),pts=[];a=num(a,'x start');b=num(b,'x end');if(!(b>a))throw new Error('x end must be larger than x start');
 for(let k=0;k<=n;k++){const x=a+(b-a)*k/n,y=f({x});if(Number.isFinite(y))pts.push([x,y,0])}
 if(pts.length<2)throw new Error('The equation gives no valid values in this range');return pts}
function parametric(ex,ey,ez,a,b,n=400){
 const f=[ex,ey,ez].map(e=>parse(e||'0',['t'])),pts=[];a=num(a,'t start');b=num(b,'t end');if(!(b>a))throw new Error('t end must be larger than t start');
 for(let k=0;k<=n;k++){const t=a+(b-a)*k/n,p=f.map(h=>h({t}));if(p.every(Number.isFinite))pts.push(p)}
 if(pts.length<2)throw new Error('The equation gives no valid values in this range');return pts}
function surface(rhs,x0,x1,y0,y1,n=40){
 const f=parse(rhs,['x','y']);x0=num(x0,'x start');x1=num(x1,'x end');y0=num(y0,'y start');y1=num(y1,'y end');if(!(x1>x0&&y1>y0))throw new Error('End values must be larger than start values');
 const v=[],fc=[];
 for(let i=0;i<=n;i++)for(let j=0;j<=n;j++){const x=x0+(x1-x0)*i/n,y=y0+(y1-y0)*j/n,z=f({x,y});v.push(x,Number.isFinite(z)?z:0,y)}
 for(let i=0;i<n;i++)for(let j=0;j<n;j++){const a=i*(n+1)+j,b=a+1,c=a+n+1,d=c+1;fc.push(a,b,c,b,d,c)}
 return{v,f:fc}}
function ode(spec){
 const names=spec.vars.map(v=>v.name);if(names.length<1||names.length>6)throw new Error('Use between 1 and 6 variables');
 if(new Set(names).size!==names.length)throw new Error('Variable names must be different');
 const scope=[...names,'t'],rhs=spec.vars.map(v=>parse(v.eq,scope)),out=(spec.out||[]).map(e=>e?parse(e,scope):null);
 const t0=num(spec.t0,'t start'),t1=num(spec.t1,'t end'),h=num(spec.dt,'step');if(!(t1>t0)||!(h>0)||(t1-t0)/h>20000)throw new Error('Check the time range and step (at most 20000 steps)');
 let y=spec.vars.map(v=>num(v.init,'initial value of '+v.name)),t=t0;const pts=[];
 const f=(tt,s)=>{const sc={t:tt};names.forEach((n,k)=>sc[n]=s[k]);return rhs.map(r=>r(sc))};
 const place=(tt,s)=>{const sc={t:tt};names.forEach((n,k)=>sc[n]=s[k]);
  const d=[0,1,2].map(k=>out[k]?out[k](sc):(names.includes(['x','y','z'][k])?sc[['x','y','z'][k]]:(!out.some(Boolean)?(s[k]||0):0)));return d};
 for(let k=0;k<=Math.round((t1-t0)/h);k++){const p=place(t,y);if(!p.every(Number.isFinite))throw new Error('The solution blew up (numbers became too large). Try a smaller step.');pts.push(p);y=rk4(f,y,t,h);t+=h}
 return pts}
function rk4(f,y,t,h){const a=(v,k,s)=>v.map((x,i)=>x+k[i]*s),k1=f(t,y),k2=f(t+h/2,a(y,k1,h/2)),k3=f(t+h/2,a(y,k2,h/2)),k4=f(t+h,a(y,k3,h));return y.map((v,i)=>v+h/6*(k1[i]+2*k2[i]+2*k3[i]+k4[i]))}
function tube(points,radius=.05,sides=6){
 if(points.length<2)throw new Error('A curve needs at least 2 points');
 const step=Math.max(1,Math.ceil(points.length/1500)),P=points.filter((_,i)=>i%step===0||i===points.length-1),v=[],f=[];
 P.forEach((p,i)=>{const a=P[Math.max(0,i-1)],b=P[Math.min(P.length-1,i+1)];let d=[b[0]-a[0],b[1]-a[1],b[2]-a[2]];const l=Math.hypot(...d)||1;d=d.map(x=>x/l);
  let u=Math.abs(d[1])<.9?[0,1,0]:[1,0,0];let n1=[d[1]*u[2]-d[2]*u[1],d[2]*u[0]-d[0]*u[2],d[0]*u[1]-d[1]*u[0]];const l1=Math.hypot(...n1)||1;n1=n1.map(x=>x/l1);
  const n2=[d[1]*n1[2]-d[2]*n1[1],d[2]*n1[0]-d[0]*n1[2],d[0]*n1[1]-d[1]*n1[0]];
  for(let s=0;s<sides;s++){const an=s/sides*Math.PI*2,c=Math.cos(an)*radius,sn=Math.sin(an)*radius;v.push(p[0]+n1[0]*c+n2[0]*sn,p[1]+n1[1]*c+n2[1]*sn,p[2]+n1[2]*c+n2[2]*sn)}});
 for(let i=0;i<P.length-1;i++)for(let s=0;s<sides;s++){const a=i*sides+s,b=i*sides+(s+1)%sides,c=a+sides,d=b+sides;f.push(a,c,b,b,c,d)}
 return{v,f}}
const TEMPLATES={
 projectile:{label:'Projectile',params:[['Speed',12],['Angle (deg)',50]],build:(p)=>({kind:'parametric',ex:p[0]+'*cos('+p[1]+'*pi/180)*t',ey:p[0]+'*sin('+p[1]+'*pi/180)*t-4.905*t^2',ez:'0',a:0,b:2*p[0]*Math.sin(p[1]*Math.PI/180)/9.81})},
 pendulum:{label:'Pendulum',params:[['Length',2],['Start angle (rad)',1.2]],build:(p)=>({kind:'ode',vars:[{name:'th',eq:'w',init:p[1]},{name:'w',eq:'-9.81/'+p[0]+'*sin(th)',init:0}],out:[p[0]+'*sin(th)',p[0]+'-'+p[0]+'*cos(th)','0'],t0:0,t1:10,dt:.01})},
 spring:{label:'Spring',params:[['Stiffness k',20],['Damping c',0.4],['Start offset',1.5]],build:(p)=>({kind:'ode',vars:[{name:'u',eq:'v',init:p[2]},{name:'v',eq:'-'+p[0]+'*u-'+p[1]+'*v',init:0}],out:['0','2+u','0'],t0:0,t1:10,dt:.01})},
 orbit:{label:'Orbit',params:[['Start radius',3],['Start speed',0.55]],build:(p)=>({kind:'ode',vars:[{name:'px',eq:'vx',init:p[0]},{name:'pz',eq:'vz',init:0},{name:'vx',eq:'-px/(px^2+pz^2)^1.5',init:0},{name:'vz',eq:'-pz/(px^2+pz^2)^1.5',init:p[1]}],out:['px','0.3','pz'],t0:0,t1:40,dt:.02})}};
function build(spec){
 switch(spec.kind){
  case'curve':return{type:'curve',points:curve2d(spec.rhs,spec.a,spec.b)};
  case'parametric':return{type:'curve',points:parametric(spec.ex,spec.ey,spec.ez,spec.a,spec.b)};
  case'ode':return{type:'curve',points:ode(spec)};
  case'surface':return{type:'surface',mesh:surface(spec.rhs,spec.x0,spec.x1,spec.y0,spec.y1)};
  case'template':{const T=TEMPLATES[spec.name];if(!T)throw new Error('Unknown template');return build(T.build(spec.params.map(Number)))}
  default:throw new Error('Unknown equation type')}}
g.Equations={parse,curve2d,parametric,surface,ode,tube,build,TEMPLATES,FN};
if(typeof module!=='undefined')module.exports=g.Equations;
})(typeof window==='undefined'?globalThis:window);
