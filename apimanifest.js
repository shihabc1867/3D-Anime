/* Single source of truth for the script API. Used by the editor (autocomplete), the AI context export
   and the import compatibility check. M.* is read from the real maths library, so it cannot drift. */
(function(g){
'use strict';
const GLOBALS=[
 ['param','param(name, defaultValue, min, max) → number','Creates a slider in the Code panel and returns its current value.'],
 ['add','add(type, {name, color, position:[x,y,z], scale}) → object','Creates a shape and returns its handle. type: box, sphere, cylinder, cone, torus, plane, point, sun, camera.'],
 ['onFrame','onFrame((t, dt, frame) => { ... })','Runs once per frame. t = seconds, dt = frame length, frame = frame number. Evaluate frame n at t = n / fps().'],
 ['scene.names','scene.names() → string[]','Names of all objects in the scene.'],
 ['scene.get','scene.get(name) → object','Handle of an existing object (throws if the name does not exist).'],
 ['mesh','mesh(name, {v:[x,y,z,...], f:[i,j,k,...]})','Creates or replaces a triangle mesh object.'],
 ['curve','curve(name, points, {radius})','Draws a tube along a list of [x,y,z] points.'],
 ['particles','particles(count, {origin, speed, life, gravity, size, color}) → object[]','Creates up to 300 small spheres that move by themselves (repeatable).'],
 ['camera.set','camera.set({theta, phi, dist, target:[x,y,z]})','Moves the viewport camera.'],
 ['camera.get','camera.get() → {theta, phi, dist, target}','Current viewport camera.'],
 ['random','random() → number in [0,1)','Repeatable random numbers. Use this, not Math.random().'],
 ['seed','seed(n)','Restarts random() from a seed.'],
 ['fps','fps() → number','Frames per second of the timeline.'],
 ['frame','frame() → number','Current frame number.'],
 ['time','time() → number','Current time in seconds.'],
 ['log','log(...values)','Prints to the Log panel.'],
 ['watch','watch(name, value)','Shows a value in the Watch panel.'],
 ['require','require(fileName) → exports','Loads another script file of the project, for example require("helpers.js").'],
 ['exports','exports.name = value','Exposes values from a file to require().']];
const HANDLE=[
 'position.x/.y/.z and position.set(x, y, z)','rotation.x/.y/.z (radians) and rotation.set(x, y, z)','scale.x/.y/.z and scale.set(x, y, z)',
 'color (string "#rrggbb")','opacity (0 to 1)','name (read only)'];
const M_NOTES={vec:'vectors as arrays',mat:'4×4 matrices, row-major arrays of 16',quat:'quaternions [x,y,z,w]',complex:'complex numbers [re,im]',calculus:'derivative, integral, solve, rk4, ode',
 physics:'projectile, spring, pendulum',geometry:'surface and revolve make {v,f} meshes',interp:'lerp, smoothstep, clamp, bezier, catmull',ease:'easing functions of t in 0..1'};
function mathTree(){
 const mk=typeof makeMath==='function'?makeMath:require('./mathlib.js').makeMath;return mk()}
function params(fn){const s=Function.prototype.toString.call(fn),m=/^\s*(?:async\s+)?(?:function\s*\w*\s*)?\(([^)]*)\)/.exec(s)||/^\s*(\w+)\s*=>/.exec(s);return m?m[1].replace(/\s+/g,''):''}
function walk(o,prefix,out){
 Object.keys(o).forEach(k=>{const v=o[k],p=prefix+'.'+k;
  if(typeof v==='function')out.push({path:p,sig:p+'('+params(v).replace(/,/g,', ')+')'});
  else if(v&&typeof v==='object'){walk(v,p,out)}})}
function mList(){const out=[];walk(mathTree(),'M',out);return out}
function paths(){
 const s=new Set(['M','scene','camera','update','exports','module']);
 GLOBALS.forEach(([n])=>{s.add(n);if(n.includes('.'))s.add(n.split('.')[0])});
 mList().forEach(x=>{s.add(x.path);x.path.split('.').reduce((a,p)=>{a=a?a+'.'+p:p;s.add(a);return a},'')});
 return s}
function members(){const mem={scene:['names','get'],camera:['get','set'],M:Object.keys(mathTree())};
 const t=mathTree();Object.keys(t).forEach(k=>{if(t[k]&&typeof t[k]==='object')mem['M.'+k]=Object.keys(t[k])});return mem}
function describeText(){
 const lines=['Globals:'];GLOBALS.forEach(([,sig,doc])=>lines.push('- '+sig+' — '+doc));
 lines.push('','Object handles (from add() and scene.get()):');HANDLE.forEach(h=>lines.push('- '+h));
 lines.push('','Maths library M (exact function names and parameters):');
 const t=mathTree();
 Object.keys(t).forEach(k=>{const v=t[k];
  if(typeof v==='function')lines.push('- M.'+k+'('+params(v).replace(/,/g,', ')+')');
  else{lines.push('- M.'+k+' ('+(M_NOTES[k]||'')+'): '+Object.keys(v).map(n=>n+'('+params(v[n]).replace(/,/g,', ')+')').join(', '))}});
 return lines.join('\n')}
const completions=()=>[...paths()].sort().concat(['position.set','rotation.set','scale.set']);
g.ApiManifest={GLOBALS,HANDLE,mList,paths,members,describeText,completions,params};
if(typeof module!=='undefined')module.exports=g.ApiManifest;
})(typeof window==='undefined'?globalThis:window);
