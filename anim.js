/* Pure animation maths: keyframe sampling, layers, markers. No THREE, no DOM, so Node can test it. */
(function(root){
const DEF={o:1,ro:.55,w:1},NUM=['o','ro','w'];
const CURVES=['smooth','linear','in','out','step'];
const bez=(b,x)=>{let lo=0,hi=1,t=x;const f=(a,c,s)=>3*a*(1-s)*(1-s)*s+3*c*(1-s)*s*s+s**3;
 for(let i=0;i<30;i++){t=(lo+hi)/2;if(f(b[0],b[2],t)<x)lo=t;else hi=t}return f(b[1],b[3],t)};
const curve=(e,x,b)=>e==='bezier'&&b?bez(b,x):e==='linear'?x:e==='in'?x*x:e==='out'?1-(1-x)*(1-x):e==='step'?0:x*x*(3-2*x);
function sample(k,t){
 if(t<=k[0].t)return[k[0],k[0],0];
 for(let i=1;i<k.length;i++)if(t<=k[i].t){const a=k[i-1],b=k[i];return[a,b,curve(a.e,(t-a.t)/((b.t-a.t)||1),a.bz)]}
 const l=k[k.length-1];return[l,l,0]}
const mix=(a,b,f)=>a.map((v,i)=>v+(b[i]-v)*f);
const HEX=/^#[0-9a-f]{6}$/i;
const rgb=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16));
const hex=a=>'#'+a.map(v=>Math.round(Math.max(0,Math.min(255,v))).toString(16).padStart(2,'0')).join('');
const lerpHex=(a,b,f)=>HEX.test(a)&&HEX.test(b)?hex(mix(rgb(a),rgb(b),f)):(f<.5?a:b);
const val=(o,n)=>o[n]===undefined?DEF[n]:o[n];

function blend(k,t){const[a,b,f]=sample(k,t);
 const o={p:mix(a.p,b.p,f),r:mix(a.r,b.r,f),s:mix(a.s,b.s,f),c:lerpHex(a.c,b.c,f)};
 for(const n of NUM)if(a[n]!==undefined||b[n]!==undefined){const x=val(a,n),y=val(b,n);o[n]=x+(y-x)*f}
 return o}
// override layer: move the pose toward the layer's pose by weight w
function mixPose(P,Q,w){const o={p:mix(P.p,Q.p,w),r:mix(P.r,Q.r,w),s:mix(P.s,Q.s,w),c:lerpHex(P.c,Q.c,w)};
 for(const n of NUM){if(Q[n]!==undefined){const x=val(P,n);o[n]=x+(Q[n]-x)*w}else if(P[n]!==undefined)o[n]=P[n]}
 return o}
// additive layer: add w times the layer's offsets to the pose (colour is not offset)
function addPose(P,Q,w){const add=(a,b)=>a.map((v,i)=>v+b[i]*w);
 const o={p:add(P.p,Q.p),r:add(P.r,Q.r),s:add(P.s,Q.s),c:P.c};
 for(const n of NUM){if(Q[n]!==undefined)o[n]=val(P,n)+Q[n]*w;else if(P[n]!==undefined)o[n]=P[n]}
 return o}
// pose of one object at time t: base keys, then layers bottom to top, up to layer index upTo (default all)
function compose(base,layers,lk,t,upTo){
 let P=blend(base,t);const n=upTo===undefined?layers.length-1:upTo;
 for(let i=0;i<=n&&i<layers.length;i++){const L=layers[i],k=lk&&lk[L.id];
  if(!k||!k.length||L.mute||!(L.wt>0))continue;
  const Q=blend(k,t);P=L.mode==='add'?addPose(P,Q,L.wt):mixPose(P,Q,L.wt)}
 return P}
// the user moved the object from `full` to `disp`: what should the pose through the active layer become?
function retarget(through,full,disp){const d=(a,b,c)=>a.map((v,i)=>v+(c[i]-b[i]));
 const o={p:d(through.p,full.p,disp.p),r:d(through.r,full.r,disp.r),s:d(through.s,full.s,disp.s),c:disp.c};
 for(const n of NUM)if(disp[n]!==undefined)o[n]=val(through,n)+disp[n]-val(full,n);
 return o}
// layer key that makes the layer produce `target` on top of `below`
function solveKey(below,target,L){
 const w=Math.max(L.wt,.05),add=L.mode==='add';
 const f=(tv,bv)=>tv.map((v,i)=>add?(v-bv[i])/w:bv[i]+(v-bv[i])/w);
 const o={p:f(target.p,below.p),r:f(target.r,below.r),s:f(target.s,below.s),c:target.c};
 for(const n of NUM)if(target[n]!==undefined){const b=val(below,n);o[n]=add?(target[n]-b)/w:b+(target[n]-b)/w}
 return o}

function setKey(k,t,v,fps){const i=k.findIndex(x=>Math.abs(x.t-t)<.5/fps);v.t=t;
 if(i>=0){if(k[i].e&&!v.e)v.e=k[i].e;if(k[i].bz&&!v.bz)v.bz=k[i].bz;k[i]=v}else{k.push(v);k.sort((a,b)=>a.t-b.t)}}
function delKey(k,t,fps){const i=k.findIndex(x=>Math.abs(x.t-t)<.5/fps);if(i>=0){k.splice(i,1);return true}return false}

// markers: [{t,name}] sorted by t
const nextMarker=(ms,t,eps)=>ms.find(m=>m.t>t+eps);
const prevMarker=(ms,t,eps)=>{for(let i=ms.length-1;i>=0;i--)if(ms[i].t<t-eps)return ms[i]};
function rangeAround(ms,t,eps){let a,b;for(const m of ms){if(m.t<=t+eps)a=m;else{b=m;break}}return a&&b?[a.t,b.t]:null}

root.Anim={CURVES,curve,sample,mix,blend,mixPose,addPose,compose,retarget,solveKey,setKey,delKey,nextMarker,prevMarker,rangeAround};
if(typeof module!=='undefined')module.exports=root.Anim;
})(typeof window!=='undefined'?window:globalThis);
