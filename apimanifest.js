/* The one list of everything a Studio script may use. The editor (auto-complete), the AI bridge (context text and compatibility check)
   and the tests all read this file, so the AI is never told about a function that does not exist.
   The names mirror sandbox.js and mathlib.js; tests/apimanifest.test.js fails if they drift apart. */
(function(g){
'use strict';
// A leaf is [signature, description]. A plain object is a group of leaves.
const M={
 vec:{add:['(a, b)','sum of two [x,y,z] vectors'],sub:['(a, b)','a minus b'],mul:['(a, k)','vector times number'],dot:['(a, b)','dot product'],cross:['(a, b)','cross product'],len:['(a)','length of a vector'],norm:['(a)','unit vector'],lerp:['(a, b, t)','blend between two vectors, t from 0 to 1']},
 mat:{identity:['()','4x4 identity matrix (array of 16, row-major)'],mul:['(a, b)','multiply two matrices'],translate:['(x, y, z)','translation matrix'],scale:['(x, y, z)','scale matrix'],rotX:['(angle)','rotation matrix, radians'],rotY:['(angle)','rotation matrix, radians'],rotZ:['(angle)','rotation matrix, radians'],apply:['(m, v)','apply a matrix to an [x,y,z] point'],transpose:['(m)','transposed matrix'],inverse:['(m)','inverse matrix']},
 quat:{identity:['()','identity quaternion'],fromAxisAngle:['(axis, angle)','quaternion from an axis and an angle in radians'],mul:['(a, b)','combine rotations'],normalize:['(q)','unit quaternion'],conjugate:['(q)','conjugate'],rotate:['(q, v)','rotate a vector'],slerp:['(a, b, t)','smooth blend between rotations'],toEuler:['(q)','[x,y,z] angles in radians']},
 complex:{add:['(a, b)','complex numbers are [re, im]'],sub:['(a, b)','a minus b'],mul:['(a, b)','product'],div:['(a, b)','quotient'],abs:['(a)','magnitude'],arg:['(a)','angle'],exp:['(a)','e to the power a'],pow:['(a, n)','power'],sqrt:['(a)','square root']},
 calculus:{derivative:['(f, x, h)','numeric derivative of f at x'],integral:['(f, a, b, n)','numeric integral of f from a to b (Simpson)'],solve:['(f, x0, iterations)','root of f(x)=0 near x0 (Newton)'],rk4:['(f, y, t, h)','one Runge-Kutta step; f(t, y) returns an array'],ode:['(f, y0, t0, t1, steps)','solve dy/dt = f(t, y); returns an array of states']},
 physics:{projectile:['(speed, angleDegrees, t, g)','[x, y] of a thrown object at time t'],spring:['(x0, k, mass, damping, t)','position of a damped spring at time t'],pendulum:['(startAngle, length, t, g)','angle of a pendulum at time t (slow for large t)']},
 geometry:{surface:['(fn, nu, nv)','mesh {v,f} from fn(u, v) returning [x,y,z]; u and v run from 0 to 1; pass it to mesh()'],revolve:['(profile, segments)','mesh {v,f} made by spinning a list of [radius, height] points']},
 interp:{lerp:['(a, b, t)','linear blend of numbers'],smoothstep:['(a, b, x)','smooth 0 to 1 step'],clamp:['(x, a, b)','limit x to a..b'],bezier:['(p0, p1, p2, p3, t)','cubic Bezier'],catmull:['(p0, p1, p2, p3, t)','Catmull-Rom spline']},
 ease:{inQuad:['(t)','t from 0 to 1'],outQuad:['(t)','t from 0 to 1'],inOutQuad:['(t)','t from 0 to 1'],inCubic:['(t)','t from 0 to 1'],outCubic:['(t)','t from 0 to 1'],inOutSine:['(t)','t from 0 to 1'],outBack:['(t)','t from 0 to 1'],outElastic:['(t)','t from 0 to 1'],outBounce:['(t)','t from 0 to 1']},
 rng:['(seed)','returns a seeded random function () => number from 0 to 1'],
 noise:['(x, y, z, seed)','smooth value noise, about -1..1'],
 seededRandom:['(seed)','same idea as rng']};
const TREE={
 param:['(name, default, min, max)','live slider on screen; returns the current value'],
 log:['(...values)','print to the log panel'],
 watch:['(name, value)','show a value in the watch panel'],
 random:['()','seeded random number 0..1 (same every run). Use this, not Math.random'],
 seed:['(n)','restart random() from seed n'],
 fps:['()','frames per second of the project'],
 frame:['()','current frame number'],
 time:['()','current time in seconds'],
 onFrame:['(fn)','fn(t, dt, frame) runs once per frame; t and dt are in seconds'],
 add:['(shape, options)','create an object and return its handle. shape: box, sphere, cylinder, cone, torus, plane, point, sun, camera. options: name, color "#rrggbb", position [x,y,z], scale number or [x,y,z]'],
 scene:{names:['()','list of object names in the scene'],get:['(name)','handle of an existing object (throws if there is no such name)']},
 mesh:['(name, {v, f})','create or replace a mesh object from vertices v (flat x,y,z list) and triangle indices f'],
 curve:['(name, points, options)','tube along a list of [x,y,z] points. options: radius'],
 particles:['(count, options)','up to 300 particles (they are objects). options: origin [x,y,z], speed, life, gravity, size, color. Returns the list of handles'],
 camera:{get:['()','current camera {theta, phi, dist, target} or null'],set:['({theta, phi, dist, target})','move the preview/export camera: theta and phi in radians, dist in units, target [x,y,z]']},
 require:['(fileName)','load another project file, for example require("helpers.js")'],
 exports:['','object to fill in a helper file: exports.name = value'],
 module:['','module.exports can be replaced in a helper file'],
 update:['(t, dt, frame)','optional: a function named update in any file is called every frame, like onFrame'],
 M:M};
// What every object handle (result of add / scene.get / particles) has
const HANDLE={position:['x, y, z, set(x, y, z)','position in units'],rotation:['x, y, z, set(x, y, z)','rotation in radians'],scale:['x, y, z, set(x, y, z)','scale'],color:['"#rrggbb"','colour text'],opacity:['0..1','transparency'],name:['text','object name']};
const SHAPES=['box','sphere','cylinder','cone','torus','plane','point','sun','camera'];
const BUILTIN=['Math','Number','String','Boolean','Array','Object','JSON','parseInt','parseFloat','isNaN','isFinite','Symbol','Error','TypeError','RangeError','Map','Set','Date','Float32Array','Float64Array','Int32Array','Uint8Array','Uint32Array','Promise','BigInt','undefined','NaN','Infinity','console','Intl','RegExp','WeakMap','WeakSet','structuredClone','encodeURIComponent','decodeURIComponent'];
const isLeaf=x=>Array.isArray(x);
const node=path=>{let n=TREE;for(const k of path.split('.')){if(!n||isLeaf(n)||!Object.prototype.hasOwnProperty.call(n,k))return undefined;n=n[k]}return n};
const has=path=>node(path)!==undefined;
const children=path=>{const n=path?node(path):TREE;return n&&!isLeaf(n)?Object.keys(n):[]};
function walk(n,p,out){for(const k of Object.keys(n)){const q=p?p+'.'+k:k;out.push(q);if(!isLeaf(n[k]))walk(n[k],q,out)}return out}
const all=()=>walk(TREE,'',[]);
const functions=()=>all().filter(p=>{const n=node(p);return isLeaf(n)&&n[0]!==''&&!/^(exports|module)$/.test(p)});
const completions=()=>all().concat(Object.keys(HANDLE).map(k=>k),['position.set','rotation.set','scale.set']);
function dist(a,b){const d=Array.from({length:a.length+1},(_,i)=>[i]);for(let j=1;j<=b.length;j++)d[0][j]=j;
 for(let i=1;i<=a.length;i++)for(let j=1;j<=b.length;j++)d[i][j]=Math.min(d[i-1][j]+1,d[i][j-1]+1,d[i-1][j-1]+(a[i-1]===b[j-1]?0:1));return d[a.length][b.length]}
// closest real name next to a wrong one: suggest('M.vec.lenght') -> 'M.vec.len'
function suggest(path){
 const parts=path.split('.'),last=parts.pop(),parent=parts.join('.'),pool=parent?children(parent):Object.keys(TREE);
 let best=null,bd=1e9;pool.forEach(k=>{const d=dist(last.toLowerCase(),k.toLowerCase());if(d<bd){bd=d;best=k}});
 return best!==null&&bd<=Math.max(3,Math.ceil(last.length/2))?(parent?parent+'.':'')+best:null}
function lines(n,p,out,indent){
 for(const k of Object.keys(n)){const q=p?p+'.'+k:k,v=n[k];
  if(isLeaf(v)){if(q==='exports'||q==='module')continue;out.push(indent+q+v[0]+' - '+v[1])}else if(q!=='M')lines(v,q,out,indent)}
 return out}
function docText(){
 const out=['Global functions and objects:'];
 Object.keys(TREE).filter(k=>k!=='M').forEach(k=>{const v=TREE[k];if(isLeaf(v)){if(k!=='exports'&&k!=='module')out.push('  '+k+v[0]+' - '+v[1])}else lines(v,k,out,'  ')});
 out.push('  exports.name = value, module.exports = value - share things from a helper file');
 out.push('Object handles (returned by add, scene.get, particles) have: '+Object.keys(HANDLE).map(k=>k==='name'?'name':k+'.x/.y/.z/.set(x,y,z)').join(', ').replace('color.x/.y/.z/.set(x,y,z)','color ("#rrggbb")').replace('opacity.x/.y/.z/.set(x,y,z)','opacity (0..1)')+'.');
 out.push('Shapes for add(): '+SHAPES.join(', ')+'.');
 out.push('M is the maths library (arrays [x,y,z] are vectors):');
 const m=TREE.M;
 Object.keys(m).forEach(ns=>{const v=m[ns];if(isLeaf(v))out.push('  M.'+ns+v[0]+' - '+v[1]);else Object.keys(v).forEach(k=>out.push('  M.'+ns+'.'+k+v[k][0]+' - '+v[k][1]))});
 out.push('Standard JavaScript (Math, Array, Object, JSON, Number, String, Map, Set...) works. Not available: document, window, fetch, timers, imports, THREE.');
 return out.join('\n')}
g.ApiManifest={TREE,HANDLE,SHAPES,BUILTIN,node,has,children,all,functions,completions,suggest,docText,dist};
if(typeof module!=='undefined')module.exports=g.ApiManifest;
})(typeof window!=='undefined'?window:globalThis);
