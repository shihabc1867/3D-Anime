(function(){
'use strict';
const $=s=>document.querySelector(s);
const dlg=$('#physDlg');
if(!dlg)return;

const msg=$('#phmsg'),ptype=$('#phtype'),pmass=$('#phmass'),pbounce=$('#phbounce'),pfric=$('#phfric');
const pwindx=$('#phwindx'),pwindz=$('#phwindz'),ppin=$('#phpin');
const vtype=$('#phvfx'),vsize=$('#phvsize'),vspeed=$('#phvspeed'),vcount=$('#phvcount');
const wgrav=$('#phgrav'),wqual=$('#phqual'),wfog=$('#phfog');

function syncFromSel(){
 const m=window.StudioCore&&StudioCore.sel();
 const p=(m&&m.userData&&m.userData.phys)||{type:'none',mass:1,restitution:.45,friction:.5,wind:[0,0,0],pinMode:'top'};
 ptype.value=p.type||'none';
 pmass.value=p.mass!==undefined?p.mass:1;
 pbounce.value=p.restitution!==undefined?p.restitution:.45;
 pfric.value=p.friction!==undefined?p.friction:.5;
 pwindx.value=(p.wind&&p.wind[0])||0;
 pwindz.value=(p.wind&&p.wind[2])||0;
 ppin.value=p.pinMode||'top';

 const v=(m&&m.userData&&m.userData.vfx)||{kind:'none',size:.6,speed:2.5,count:180};
 vtype.value=v.kind||'none';
 vsize.value=v.size!==undefined?v.size:.6;
 vspeed.value=v.speed!==undefined?v.speed:2.5;
 vcount.value=v.count!==undefined?v.count:180;

 const wc=Physics.getConfig();
 wgrav.value=wc.gravity[1];
 wqual.value=wc.quality;
 wfog.value=VFX.getCompositing().fogDensity;
 msg.textContent=m?'Selected: '+(m.userData.label||m.userData.t+' '+m.userData.n):'No object selected — add a preset or select an object.';
}

function applyToSel(){
 const m=StudioCore.sel();if(!m)return;
 StudioCore.remember();
 const t=ptype.value;
 if(t==='none')m.userData.phys=undefined;
 else{
  m.userData.phys={
   type:t,
   mass:Math.max(0,Number(pmass.value)||0),
   restitution:Math.max(0,Math.min(1,Number(pbounce.value)||0)),
   friction:Math.max(0,Math.min(1,Number(pfric.value)||0)),
   wind:[Number(pwindx.value)||0,0,Number(pwindz.value)||0],
   pinMode:ppin.value
  };
 }
 const vk=vtype.value;
 if(vk==='none')m.userData.vfx=undefined;
 else{
  const base=VFX.PRESETS[vk]||VFX.PRESETS.fire;
  m.userData.vfx=Object.assign({},base,{
   kind:vk,
   size:Math.max(.05,Number(vsize.value)||.6),
   speed:Number(vspeed.value)||2.5,
   count:Math.max(10,Number(vcount.value)|0||180)
  });
 }
 Physics.invalidate();
 StudioCore.save();
 msg.textContent='Updated physics/VFX for object.';
}

function addPreset(kind){
 const core=window.StudioCore,api=window.StudioAPI;
 if(!core||!api)return;
 core.remember();
 if(kind==='bounce'){
  api.create('plane','Physics Floor');
  const floor=core.items()[core.items().length-1];
  floor.scale.set(3,1,3);
  floor.userData.phys={type:'rigid',mass:0,restitution:.7,friction:.4};
  api.create('sphere','Bouncing Ball');
  const ball=core.items()[core.items().length-1];
  ball.position.set(0,4,0);
  ball.material.color.set('#ffa53d');
  ball.userData.phys={type:'rigid',mass:1,restitution:.78,friction:.3};
  core.select(ball);
 }else if(kind==='cloth'){
  const df=Physics.createDeformable({type:'cloth',cols:10,rows:10,width:2.4,height:1.8,pinMode:'top'},Physics.getConfig().quality);
  const v=[];df.pts.forEach(p=>v.push(p[0],p[1],p[2]));
  api.mesh('Cloth Flag',{v,f:df.faces});
  const m=core.items()[core.items().length-1];
  m.material.color.set('#5aa9ff');m.material.side=THREE.DoubleSide;
  m.userData.phys={type:'cloth',cols:10,rows:10,width:2.4,height:1.8,pinMode:'top',wind:[4,0,1.5],turbulence:3,stiffness:.9};
  core.select(m);
 }else if(kind==='rope'){
  const df=Physics.createDeformable({type:'rope',segments:12,length:3,pinStart:true,pinEnd:false},Physics.getConfig().quality);
  const v=[];df.pts.forEach(p=>v.push(p[0],p[1],p[2]));
  const f=[];for(let i=0;i<df.pts.length-2;i++)f.push(i,i+1,i+2);
  api.mesh('Rope Chain',{v,f});
  const m=core.items()[core.items().length-1];
  m.material.wireframe=true;m.material.color.set('#ffd15c');
  m.userData.phys={type:'rope',segments:12,length:3,pinStart:true,pinEnd:false,wind:[1,0,0],stiffness:.92};
  core.select(m);
 }else if(kind==='soft'){
  api.create('box','Soft Cube');
  const m=core.items()[core.items().length-1];
  m.position.set(0,3.5,0);m.material.color.set('#7bd66f');
  m.userData.phys={type:'soft',res:2,size:1.2,stiffness:.55,damping:.03};
  core.select(m);
 }else if(VFX.PRESETS[kind]){
  api.create('sphere','VFX '+kind);
  const m=core.items()[core.items().length-1];
  m.position.set(0,.5,0);m.scale.set(.25,.25,.25);
  m.userData.vfx=Object.assign({seed:1337},VFX.PRESETS[kind]);
  core.select(m);
 }
 Physics.invalidate();
 core.outliner();
 core.save();
 syncFromSel();
 msg.textContent='Added preset: '+kind;
}

$('#pphys').onclick=()=>{syncFromSel();dlg.showModal()};
$('#phclose').onclick=()=>dlg.close();
$('#phapply').onclick=applyToSel;
$('#phcache').onclick=()=>{
 const n=Physics.cacheAll(StudioCore.items(),StudioCore.dur(),StudioCore.fps());
 msg.textContent='Cached '+n+' deterministic frames.';
};
$('#phbake').onclick=()=>{
 const m=StudioCore.sel();
 if(!m||!m.userData.phys||m.userData.phys.type!=='rigid'){msg.textContent='Select a Rigid Body to bake into keyframes.';return;}
 StudioCore.remember();
 const keys=Physics.bakeToKeys(m,StudioCore.items(),0,StudioCore.dur(),StudioCore.fps());
 m.userData.keys=keys;
 m.userData.phys=undefined;
 Physics.invalidate();
 StudioCore.drawTrack();
 StudioCore.save();
 syncFromSel();
 msg.textContent='Baked '+keys.length+' keyframes to Phase 3 timeline!';
};
$('#phexp').onclick=()=>{
 Physics.cacheAll(StudioCore.items(),StudioCore.dur(),StudioCore.fps());
 const blob=new Blob([Physics.exportCache()],{type:'application/json'});
 const a=document.createElement('a');
 a.href=URL.createObjectURL(blob);a.download='physics-cache.json';a.click();
 setTimeout(()=>URL.revokeObjectURL(a.href),1000);
 msg.textContent='Exported physics-cache.json';
};

[wgrav,wqual].forEach(el=>el.onchange=()=>{
 Physics.setConfig({gravity:[0,Number(wgrav.value)||-9.81,0],quality:wqual.value});
 VFX.setQuality(wqual.value);
 StudioCore.save();
});
wfog.oninput=()=>{
 VFX.setCompositing({fogDensity:Number(wfog.value)||0},StudioCore.scene);
 StudioCore.save();
};

dlg.querySelectorAll('[data-preset]').forEach(b=>b.onclick=()=>addPreset(b.dataset.preset));
})();
