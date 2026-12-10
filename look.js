/* Materials, lights, environment and post effects. Pure logic is in matlib.js (tested in Node);
   this file talks to Three.js and the UI, and needs a real GPU to be fully verified. */
(function(){
'use strict';
const $=s=>document.querySelector(s),Mat=window.Mat,core=()=>window.StudioCore;
const QUAL={low:{shadows:false,ibl:false,post:false,tex:128},medium:{shadows:true,ibl:true,post:true,tex:256},high:{shadows:true,ibl:true,post:true,tex:512}};
const TONE={none:()=>THREE.NoToneMapping,linear:()=>THREE.LinearToneMapping,reinhard:()=>THREE.ReinhardToneMapping,aces:()=>THREE.ACESFilmicToneMapping};
let env=Mat.validateEnv({}),pmrem=null,envRT=null,envKey='',bgKey='',composer=null,passes={},floor=null,editing=false;
const texCache=new Map();
const postWanted=()=>QUAL[env.quality].post&&(env.bloom>0||env.vignette>0||env.saturation!==1||env.contrast!==1)&&!!THREE.EffectComposer&&!!THREE.ShaderPass&&!!THREE.RenderPass;
/* ---------- materials ---------- */
function texture(graph){
 const size=QUAL[env.quality].tex,key=size+JSON.stringify(graph);
 if(texCache.has(key)){const t=texCache.get(key);texCache.delete(key);texCache.set(key,t);return t}
 const cv=document.createElement('canvas');cv.width=cv.height=size;
 cv.getContext('2d').putImageData(new ImageData(Mat.bake(graph,size),size,size),0,0);
 const t=new THREE.CanvasTexture(cv);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=Math.min(4,core()?core().renderer.capabilities.getMaxAnisotropy():1);
 texCache.set(key,t);
 if(texCache.size>24){const k=texCache.keys().next().value;texCache.get(k).dispose();texCache.delete(k)}
 return t}
function applyMat(m){
 const mt=m.material;if(!mt||!mt.isMeshStandardMaterial)return;
 const a=m.userData.mat=Mat.validateMat(m.userData.mat);
 mt.metalness=a.metal;mt.emissive.set(a.emis);mt.emissiveIntensity=a.emisI;mt.envMapIntensity=env.envI;
 const tex=a.graph?texture(a.graph):null;
 if(mt.map!==tex||(!!mt.bumpMap)!==(a.bump&&!!tex)){mt.map=tex;mt.bumpMap=a.bump&&tex?tex:null;mt.bumpScale=.6;mt.needsUpdate=true}
 m.castShadow=m.receiveShadow=true}
function applyLight(m){
 const l=m.userData.light;if(!l)return;
 const p=m.userData.lp=Mat.validateLight(m.userData.lp,m.userData.t);
 const on=p.shadow&&env.shadows&&QUAL[env.quality].shadows&&!!l.shadow;
 if(l.shadow){l.castShadow=on;const s=env.shadowSize;if(l.shadow.mapSize.x!==s){l.shadow.mapSize.set(s,s);if(l.shadow.map){l.shadow.map.dispose();l.shadow.map=null}}l.shadow.bias=-.0005}
 if(m.userData.t==='spot'){l.angle=p.angle;l.penumbra=p.pen}
 if(m.userData.t==='hemi')l.groundColor.set(p.ground);
 if(m.userData.t==='sun'&&l.shadow){const c=l.shadow.camera;c.left=c.bottom=-14;c.right=c.top=14;c.near=.5;c.far=80;c.updateProjectionMatrix()}}
/* ---------- environment ---------- */
function skyGradient(top,mid,bottom){
 const cv=document.createElement('canvas');cv.width=2;cv.height=256;const c=cv.getContext('2d'),g=c.createLinearGradient(0,0,0,256);
 g.addColorStop(0,top);g.addColorStop(.5,mid);g.addColorStop(1,bottom);c.fillStyle=g;c.fillRect(0,0,2,256);return new THREE.CanvasTexture(cv)}
function buildSky(p){
 const s=new THREE.Scene(),geo=new THREE.SphereGeometry(50,32,16),col=[],pos=geo.attributes.position,T=new THREE.Color(p.top),M=new THREE.Color(p.mid),B=new THREE.Color(p.bottom),c=new THREE.Color();
 for(let i=0;i<pos.count;i++){const t=(pos.getY(i)/50+1)/2;if(t<.5)c.copy(B).lerp(M,t*2);else c.copy(M).lerp(T,(t-.5)*2);col.push(c.r,c.g,c.b)}
 geo.setAttribute('color',new THREE.Float32BufferAttribute(col,3));
 s.add(new THREE.Mesh(geo,new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.BackSide})));
 if(p.sun){const sun=new THREE.Mesh(new THREE.SphereGeometry(5,16,8),new THREE.MeshBasicMaterial());sun.material.color.setRGB(...p.sun[3]);sun.position.set(p.sun[0],p.sun[1],p.sun[2]);s.add(sun)}
 return s}
function setIBL(){
 const c=core(),preset=Mat.ENV_PRESETS[env.envPreset],on=!!preset&&QUAL[env.quality].ibl,key=on?env.envPreset:'';
 if(key===envKey)return;envKey=key;
 if(envRT){envRT.dispose();envRT=null}
 if(!on){c.scene.environment=null;return}
 if(!pmrem)pmrem=new THREE.PMREMGenerator(c.renderer);
 const sky=buildSky(preset);envRT=pmrem.fromScene(sky,0,.1,100);c.scene.environment=envRT.texture;
 sky.traverse(o=>{if(o.geometry)o.geometry.dispose();if(o.material)o.material.dispose()})}
function setBackground(){
 const c=core(),preset=Mat.ENV_PRESETS[env.envPreset],key=env.bg+env.bgColor+(env.bg==='sky'?env.envPreset:'');
 if(key===bgKey)return;bgKey=key;
 if(c.scene.background&&c.scene.background.isTexture)c.scene.background.dispose();
 c.scene.background=env.bg==='sky'?skyGradient(...(preset?[preset.top,preset.mid,preset.bottom]:[env.bgColor,env.bgColor,env.bgColor])):new THREE.Color(env.bgColor)}
function setShadows(){
 const c=core(),R=c.renderer,was=R.shadowMap.enabled,on=env.shadows&&QUAL[env.quality].shadows;
 R.shadowMap.enabled=on;R.shadowMap.type=THREE.PCFSoftShadowMap;
 c.scene.children.forEach(o=>{if(o.isDirectionalLight&&!o.userData.studioItem){o.castShadow=on;o.shadow.mapSize.set(env.shadowSize,env.shadowSize);const k=o.shadow.camera;k.left=k.bottom=-14;k.right=k.top=14;k.near=.5;k.far=60;k.updateProjectionMatrix();o.shadow.bias=-.0005}});
 c.items().forEach(m=>{applyMat(m);applyLight(m)});
 if(was!==on)c.scene.traverse(o=>{if(o.material)o.material.needsUpdate=true});
 if(!floor){floor=new THREE.Mesh(new THREE.PlaneGeometry(80,80),new THREE.ShadowMaterial({opacity:.35}));floor.rotation.x=-Math.PI/2;floor.position.y=-.002;floor.receiveShadow=true;c.scene.add(floor)}
 floor.visible=on&&env.floor}
function setTone(){const R=core().renderer;R.toneMapping=postWanted()?THREE.NoToneMapping:TONE[env.tone]();R.toneMappingExposure=env.exposure}
/* ---------- post effects ---------- */
const GRADE={uniforms:{tDiffuse:{value:null},vignette:{value:0},saturation:{value:1},contrast:{value:1},exposure:{value:1},tone:{value:0}},
 vertexShader:'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
 fragmentShader:'uniform sampler2D tDiffuse;uniform float vignette,saturation,contrast,exposure,tone;varying vec2 vUv;'
  +'vec3 aces(vec3 x){return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14),0.0,1.0);}'
  +'void main(){vec3 c=texture2D(tDiffuse,vUv).rgb*exposure;'
  +'if(tone>2.5)c=aces(c);else if(tone>1.5)c=c/(1.0+c);else if(tone>0.5)c=clamp(c,0.0,1.0);'
  +'float l=dot(c,vec3(0.2126,0.7152,0.0722));c=mix(vec3(l),c,saturation);c=(c-0.5)*contrast+0.5;'
  +'float d=distance(vUv,vec2(0.5));c*=1.0-vignette*smoothstep(0.35,0.9,d)*1.5;gl_FragColor=vec4(clamp(c,0.0,1.0),1.0);}'};
function ensureComposer(){
 if(composer)return true;if(!postWanted())return false;
 const c=core(),R=c.renderer,sz=R.getSize(new THREE.Vector2());
 composer=new THREE.EffectComposer(R);composer.setPixelRatio(R.getPixelRatio());composer.setSize(sz.x,sz.y);
 passes.render=new THREE.RenderPass(c.scene,c.camera);composer.addPass(passes.render);
 if(THREE.UnrealBloomPass){passes.bloom=new THREE.UnrealBloomPass(new THREE.Vector2(sz.x,sz.y),0,.6,.85);composer.addPass(passes.bloom)}
 passes.grade=new THREE.ShaderPass(GRADE);composer.addPass(passes.grade);
 return true}
function setPost(){
 if(!ensureComposer())return;
 if(passes.bloom){passes.bloom.strength=env.bloom;passes.bloom.enabled=env.bloom>0}
 const u=passes.grade.uniforms;u.vignette.value=env.vignette;u.saturation.value=env.saturation;u.contrast.value=env.contrast;u.exposure.value=env.exposure;u.tone.value=['none','linear','reinhard','aces'].indexOf(env.tone)}
function render(cam){
 const c=core();
 if(postWanted()&&ensureComposer()){setPost();passes.render.camera=cam;composer.render()}
 else c.renderer.render(c.scene,cam)}
function resize(){if(!composer)return;const R=core().renderer,s=R.getSize(new THREE.Vector2());composer.setPixelRatio(R.getPixelRatio());composer.setSize(s.x,s.y)}
function applyEnv(){
 if(!core())return;
 try{setTone();setBackground();setIBL();setShadows();setPost()}catch(e){console.error('Look.applyEnv',e)}}
const Look={applyMat,applyLight,render,resize,getEnv:()=>env,setEnv(o){env=Mat.validateEnv(o);applyEnv()},applyEnv,QUAL};
window.Look=Look;
/* ---------- UI ---------- */
const el=(t,c,x)=>{const e=document.createElement(t);if(c)e.className=c;if(x!==undefined)e.textContent=x;return e};
const begin=()=>{if(!editing){core().remember();editing=true}},end=()=>{editing=false;core().save()};
function field(box,label,input,out){const l=el('label','lk');l.append(label+' ',input);if(out)l.append(out);box.appendChild(l);return input}
function slider(box,label,val,min,max,step,on,fmt){
 const i=el('input');i.type='range';i.min=min;i.max=max;i.step=step;i.value=val;const o=el('output','',(+val).toFixed(2));
 i.oninput=()=>{begin();on(+i.value);o.textContent=(+i.value).toFixed(2)};i.onchange=end;return field(box,label,i,o)}
function color(box,label,val,on){const i=el('input');i.type='color';i.value=val;i.oninput=()=>{begin();on(i.value)};i.onchange=end;return field(box,label,i)}
function select(box,label,opts,val,on){const s=el('select');opts.forEach(o=>{const x=el('option','',Array.isArray(o)?o[1]:o);x.value=Array.isArray(o)?o[0]:o;s.appendChild(x)});s.value=val;s.onchange=()=>{begin();on(s.value);end()};return field(box,label,s)}
function check(box,label,val,on){const i=el('input');i.type='checkbox';i.checked=val;i.onchange=()=>{begin();on(i.checked);end()};return field(box,label,i)}
function graphEditor(box,m){
 const a=m.userData.mat,wrap=el('div','gedit');box.appendChild(wrap);
 const commit=()=>{const v=Mat.validateGraph(a.graph);if(v){a.graph=v;applyMat(m)}};
 (a.graph||[]).forEach((n,i)=>{
  const card=el('div','gnode'),head=el('div','ghead');head.appendChild(el('b','',(i+1)+'. '+n.t));
  const del=el('button','','Remove');del.onclick=()=>{if(i!==a.graph.length-1&&!confirm('Later nodes may use this one. Remove anyway?'))return;begin();a.graph.splice(i,1);
   a.graph=a.graph.map(x=>{const o={...x};for(const k of['a','b','m'])if(Mat.NODES[o.t][k]&&Mat.NODES[o.t][k][0]==='r'&&o[k]>=i)o[k]=Math.max(0,o[k]-1);return o});
   if(!a.graph.length)a.graph=null;else a.graph=Mat.validateGraph(a.graph)||null;applyMat(m);end();rebuild()};head.appendChild(del);card.appendChild(head);
  Object.entries(Mat.NODES[n.t]).forEach(([k,spec])=>{
   if(spec[0]==='n')slider(card,k,n[k],spec[1],spec[2],(spec[2]-spec[1])/100,v=>{n[k]=v;commit()});
   else if(spec[0]==='c')color(card,k,n[k],v=>{n[k]=v;commit()});
   else select(card,k,Array.from({length:i},(_,j)=>[j,'node '+(j+1)]),n[k],v=>{n[k]=Number(v);commit()})});
  wrap.appendChild(card)});
 const add=el('select');add.appendChild(el('option','','+ Add node…'));Object.keys(Mat.NODES).forEach(k=>{const o=el('option','',k);o.value=k;add.appendChild(o)});
 add.onchange=()=>{const t=add.value;if(!t)return;begin();const node={t};Object.entries(Mat.NODES[t]).forEach(([k,s])=>{node[k]=s[0]==='r'?Math.max(0,(a.graph||[]).length-1):s[0]==='c'?s[1]:s[3]});
  const g=[...(a.graph||[]),node],v=Mat.validateGraph(g);if(!v){end();return alert('This node needs an earlier node to read from. Add a colour, checker or noise node first.')}
  a.graph=v;applyMat(m);end();rebuild()};wrap.appendChild(add)}
let rebuild=()=>{};
function build(){
 const box=$('#lkbody');box.textContent='';const c=core(),m=c.sel();
 const sMat=el('details');sMat.open=true;sMat.appendChild(el('summary','','Material'+(m&&m.userData.label?' — '+m.userData.label:'')));box.appendChild(sMat);
 if(m&&m.material&&m.material.isMeshStandardMaterial){
  const a=m.userData.mat=Mat.validateMat(m.userData.mat),mt=m.material;
  color(sMat,'Colour','#'+mt.color.getHexString(),v=>mt.color.set(v));
  slider(sMat,'Roughness',mt.roughness,0,1,.01,v=>{mt.roughness=v});
  slider(sMat,'Metalness',a.metal,0,1,.01,v=>{a.metal=v;applyMat(m)});
  color(sMat,'Glow colour',a.emis,v=>{a.emis=v;applyMat(m)});
  slider(sMat,'Glow strength',a.emisI,0,5,.05,v=>{a.emisI=v;applyMat(m)});
  slider(sMat,'Opacity',mt.opacity,0,1,.01,v=>{mt.opacity=v;mt.transparent=v<1;mt.needsUpdate=true});
  const names=['none',...Object.keys(Mat.PRESETS),'custom'];
  const cur=!a.graph?'none':names.find(n=>n!=='none'&&n!=='custom'&&JSON.stringify(Mat.validateGraph(Mat.PRESETS[n]))===JSON.stringify(a.graph))||'custom';
  select(sMat,'Texture',names,cur,v=>{if(v==='none')a.graph=null;else if(v!=='custom')a.graph=Mat.validateGraph(Mat.copy(Mat.PRESETS[v]));else if(!a.graph)a.graph=Mat.validateGraph([{t:'checker',scale:8,a:'#ffffff',b:'#222222'}]);applyMat(m);rebuild()});
  if(a.graph){check(sMat,'Also use as bump',a.bump,v=>{a.bump=v;applyMat(m)});graphEditor(sMat,m)}
  sMat.appendChild(el('div','dim','Textures are made on the phone (no files). Resolution follows the quality setting.'))}
 else sMat.appendChild(el('div','dim','Select a mesh object (cube, sphere, imported or script-made mesh) to edit its material.'));
 if(m&&m.userData.light){
  const sL=el('details');sL.open=true;sL.appendChild(el('summary','','Light'));box.appendChild(sL);
  const p=m.userData.lp=Mat.validateLight(m.userData.lp,m.userData.t),l=m.userData.light;
  color(sL,'Colour','#'+m.material.color.getHexString(),v=>{m.material.color.set(v);l.color.set(v)});
  slider(sL,'Power',m.userData.power,0,10,.05,v=>{m.userData.power=l.intensity=v});
  if(l.shadow)check(sL,'Casts shadows',p.shadow,v=>{p.shadow=v;applyLight(m)});
  if(m.userData.t==='spot'){slider(sL,'Cone angle',p.angle,.1,1.5,.01,v=>{p.angle=v;applyLight(m)});slider(sL,'Soft edge',p.pen,0,1,.01,v=>{p.pen=v;applyLight(m)})}
  if(m.userData.t==='hemi')color(sL,'Ground colour',p.ground,v=>{p.ground=v;applyLight(m)})}
 const sE=el('details');sE.open=true;sE.appendChild(el('summary','','Scene look'));box.appendChild(sE);
 const set=(k,v)=>{env[k]=v;applyEnv()};
 select(sE,'Quality',[['low','Low (fast, no shadows or effects)'],['medium','Medium'],['high','High']],env.quality,v=>{set('quality',v);rebuild()});
 select(sE,'Background',[['solid','Solid colour'],['sky','Sky gradient']],env.bg,v=>set('bg',v));
 color(sE,'Background colour',env.bgColor,v=>set('bgColor',v));
 select(sE,'Environment light',[['none','None'],['studio','Studio'],['sunny','Sunny sky'],['sunset','Sunset'],['night','Night']],env.envPreset,v=>{set('envPreset',v);c.items().forEach(applyMat)});
 slider(sE,'Environment strength',env.envI,0,3,.05,v=>{env.envI=v;c.items().forEach(applyMat)});
 check(sE,'Shadows',env.shadows,v=>set('shadows',v));
 select(sE,'Shadow detail',[[512,'512 (fast)'],[1024,'1024'],[2048,'2048 (sharp, heavy)']],env.shadowSize,v=>set('shadowSize',Number(v)));
 check(sE,'Ground that shows shadows',env.floor,v=>set('floor',v));
 select(sE,'Tone mapping',[['none','None'],['linear','Linear'],['reinhard','Reinhard'],['aces','Film (ACES)']],env.tone,v=>set('tone',v));
 slider(sE,'Exposure',env.exposure,.1,4,.05,v=>set('exposure',v));
 const sP=el('details');sP.open=true;sP.appendChild(el('summary','','Effects'));box.appendChild(sP);
 slider(sP,'Glow (bloom)',env.bloom,0,2,.05,v=>set('bloom',v));slider(sP,'Vignette',env.vignette,0,1,.02,v=>set('vignette',v));
 slider(sP,'Saturation',env.saturation,0,2,.02,v=>set('saturation',v));slider(sP,'Contrast',env.contrast,.5,1.8,.02,v=>set('contrast',v));
 if(!THREE.EffectComposer)sP.appendChild(el('div','warn','The effects library did not load. Go online once and reload.'));
 if(env.quality==='low')sP.appendChild(el('div','dim','Quality is Low: effects, shadows and environment light are switched off.'));
 box.appendChild(el('div','dim','Honest note: real global illumination (light bouncing between surfaces) is not possible in a phone browser. This panel gives approximations: environment lighting, shadows, hemisphere/ambient fill lights and effects. Use several lights, and a Hemisphere or Ambient light, to fake bounce.'))}
rebuild=build;
$('#plook').onclick=()=>{build();$('#lookDlg').showModal()};
$('#lkclose').onclick=()=>$('#lookDlg').close();
})();
