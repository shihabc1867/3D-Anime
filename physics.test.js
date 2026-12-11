// node tests/physics.test.js — physics core (deterministic, Node only)
require('../mesh.js');require('../csg.js');const Ph=require('../physics.js'),{makeMath}=require('../mathlib.js');
let fails=0;const ok=(c,m)=>{if(!c){fails++;console.log('FAIL',m)}else console.log('pass',m)};
const hash=a=>{let h=2166136261;const s=JSON.stringify(a,(k,v)=>typeof v==='number'?Math.round(v*1e5)/1e5:v);for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619)}return(h>>>0).toString(16)};
const run=(spec,sec,fps=60)=>Ph.simulate(spec,fps,Math.round(sec*fps));
// rigid: sphere drops, bounces, rests on the ground
let w=run({bodies:[{id:'s',shape:'sphere',r:.5,pos:[0,5,0],restitution:.5}]},7);let b=w.bodies[0];
ok(Math.abs(b.pos[1]-.5)<.02&&Math.hypot(...b.v)<.2,'sphere comes to rest on the ground (y='+b.pos[1].toFixed(3)+')');
let minV=1e9,maxY=0;w=run({bodies:[{id:'s',shape:'sphere',r:.5,pos:[0,5,0],restitution:.7}]},3,60);
let peak=0,hit=false;Ph.simulate({bodies:[{id:'s',shape:'sphere',r:.5,pos:[0,5,0],restitution:.7}]},60,240,(f,wd)=>{const y=wd.bodies[0].pos[1],v=wd.bodies[0].v[1];if(y<.55)hit=true;if(hit&&v>0)peak=Math.max(peak,y)});
ok(peak>1&&peak<4.5,'a bouncy sphere rebounds to a lower height ('+peak.toFixed(2)+' m)');
// rigid: box lands flat
w=run({bodies:[{id:'b',shape:'box',half:[.5,.25,.4],pos:[0,3,0],rot:[.6,.3,.5]}]},6);b=w.bodies[0];const e=Ph.toEuler(b.q);
ok(Math.abs(b.pos[1]-.25)<.03||Math.abs(b.pos[1]-.4)<.03||Math.abs(b.pos[1]-.5)<.03,'tilted box settles on a face (y='+b.pos[1].toFixed(3)+')');
ok(Math.hypot(...b.v)<.2&&Math.hypot(...b.w)<.3,'box has stopped moving');
// stack of three boxes stays standing
w=run({bodies:[0,1,2].map(i=>({id:'b'+i,shape:'box',half:[.5,.5,.5],pos:[0,.5+i*1.02,0],friction:.8}))},4);
ok(w.bodies.every(b=>Math.abs(b.pos[0])<.15&&Math.abs(b.pos[2])<.15)&&Math.abs(w.bodies[2].pos[1]-2.5)<.2,'a stack of three boxes stays standing (top y='+w.bodies[2].pos[1].toFixed(2)+')');
// ball hits static box
w=run({bodies:[{id:'s',shape:'sphere',r:.4,pos:[0,3,0],restitution:.2}],statics:[{id:'c',shape:'box',half:[1,.5,1],pos:[0,1,0]}]},4);
ok(Math.abs(w.bodies[0].pos[1]-1.9)<.05,'a ball rests on top of a static box collider (y='+w.bodies[0].pos[1].toFixed(2)+')');
// determinism
const spec={bodies:[{id:'a',shape:'box',half:[.5,.5,.5],pos:[.2,4,0],rot:[.3,.2,.1]},{id:'b',shape:'sphere',r:.4,pos:[0,2,.1]}]};
ok(hash(run(spec,3).bodies)===hash(run(spec,3).bodies),'rigid simulation is exactly repeatable');
// rope
w=run({ropes:[{id:'r',a:[0,4,0],b:[3,4,0],segments:20,pinA:true,pinB:true}]},2);let rp=w.sys[0];
ok(Math.hypot(...Ph.V.sub(rp.p[0],[0,4,0]))<1e-9&&Math.hypot(...Ph.V.sub(rp.p[20],[3,4,0]))<1e-9,'rope ends stay pinned');
const ropeLen=r=>{let s=0;for(let i=0;i<r.p.length-1;i++)s+=Ph.V.len(Ph.V.sub(r.p[i],r.p[i+1]));return s};
const rw0=Ph.World({ropes:[{id:'r',a:[0,4,0],b:[2,4,0],segments:20,slack:.8,pinA:true,pinB:true}]});const L0=ropeLen(rw0.sys[0]);
w=run({ropes:[{id:'r',a:[0,4,0],b:[2,4,0],segments:20,slack:.8,pinA:true,pinB:true}]},3);rp=w.sys[0];const L=ropeLen(rp);
ok(Math.abs(L-L0)/L0<.04&&rp.p[10][1]<3.5,'a slack rope hangs and keeps its length (len '+L.toFixed(2)+' vs '+L0.toFixed(2)+', sag y='+rp.p[10][1].toFixed(2)+')');
// cloth over a sphere collider
w=run({cloths:[{id:'c',nx:14,nz:14,sx:3,sz:3,origin:[0,2.5,0],pin:'none'}],statics:[{id:'s',shape:'sphere',r:.8,pos:[0,1,0]}]},4);const cl=w.sys[0];
let inside=0;cl.p.forEach(p=>{if(Math.hypot(p[0],p[1]-1,p[2])<.78)inside++});
ok(inside===0&&cl.p.every(p=>Number.isFinite(p[1])&&p[1]>=-0.001),'cloth drapes over a sphere without passing through it or the ground');
w=run({cloths:[{id:'c',nx:10,nz:10,sx:3,sz:3,origin:[0,3,0],pin:'top'}]},3);ok(w.sys[0].p.filter((_,i)=>i%11===0).every(p=>Math.abs(p[1]-3)<1e-9),'pinned cloth edge does not move');
// soft body keeps roughly its volume and rests on the ground
w=run({softs:[{id:'s',center:[0,3,0],r:.7,detail:2,pressure:1.15}]},4);const sb=w.sys[0],svol=Math.abs(Ph.volume(sb.p,sb.faces));
ok(svol>sb.v0*.7&&svol<sb.v0*1.6&&Math.min(...sb.p.map(p=>p[1]))>-.01,'soft ball keeps about its volume and rests on the ground ('+(svol/sb.v0).toFixed(2)+'x)');
// fluid stays in its box and settles
w=run({fluids:[{id:'f',count:400,box:{min:[-1.2,0,-1.2],max:[1.2,5,1.2]}}]},3,30);const fl=w.sys[0];
ok(fl.p.every(p=>p.every(Number.isFinite)&&p[0]>=-1.2&&p[0]<=1.2&&p[2]>=-1.2&&p[2]<=1.2&&p[1]>=0&&p[1]<=5),'fluid particles never leave the container');
ok(Math.max(...fl.p.map(p=>p[1]))<3.2,'fluid has settled into the lower part of the box (top y='+Math.max(...fl.p.map(p=>p[1])).toFixed(2)+')');
ok(hash(fl.p)===hash(run({fluids:[{id:'f',count:400,box:{min:[-1.2,0,-1.2],max:[1.2,5,1.2]}}]},3,30).sys[0].p),'fluid simulation is exactly repeatable');
// bake produces caches that match a direct run
const it=Ph.bake({bodies:[{id:'s',shape:'sphere',r:.5,pos:[0,5,0]}]},60,120);while(it.step());
const direct=run({bodies:[{id:'s',shape:'sphere',r:.5,pos:[0,5,0]}]},2,60).bodies[0];ok(Math.abs(it.cache.bodies.s[119*6+1]-direct.pos[1])<1e-4,'bake cache equals a direct run at the last frame');
const f32=new Float32Array([1.5,-2.25,3e5,0]);ok(Array.from(Ph.dec(Ph.enc(f32))).join()===Array.from(f32).join(),'cache survives base64 encoding');
// shatter
const mk=Math.max;const rng=makeMath().rng(5);const box={v:[],f:[]};{const h=1;[[-h,-h,-h],[h,-h,-h],[h,h,-h],[-h,h,-h],[-h,-h,h],[h,-h,h],[h,h,h],[-h,h,h]].forEach(p=>box.v.push(...p));box.f=[0,2,1,0,3,2,4,5,6,4,6,7,0,1,5,0,5,4,2,3,7,2,7,6,1,2,6,1,6,5,0,4,7,0,7,3]}
const vol=m=>{let s=0;for(let i=0;i<m.f.length;i+=3){const a=m.f.slice(i,i+3).map(k=>m.v.slice(k*3,k*3+3));s+=Ph.V.dot(a[0],Ph.V.cross(a[1],a[2]))/6}return s};
const ch=Ph.shatter(box,6,rng);const total=ch.reduce((s,c)=>s+Math.abs(vol(c.mesh)),0);
ok(ch.length>=4&&Math.abs(total-8)<.4,'shatter splits a cube into '+ch.length+' chunks whose volumes add up ('+total.toFixed(2)+' of 8)');
const ch2=Ph.shatter(box,6,makeMath().rng(5));ok(hash(ch.map(c=>c.mesh))===hash(ch2.map(c=>c.mesh)),'shatter with the same seed gives the same pieces');
console.log(fails?fails+' FAILED':'ALL PASSED');process.exit(fails?1:0);
