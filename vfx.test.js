// node tests/vfx.test.js — particle effects are exact functions of time
const V=require('../vfx.js');let fails=0;const ok=(c,m)=>{if(!c){fails++;console.log('FAIL',m)}else console.log('pass',m)};
const hash=o=>{let h=2166136261;for(const k of['pos','size','alpha','col'])for(const x of o[k]){h^=Math.round(x*1e4)&0xffffffff;h=Math.imul(h,16777619)}return h>>>0};
Object.keys(V.PRESETS).forEach(p=>{
 const spec={preset:p,seed:3,scale:1},a=V.evaluate(spec,1.7);
 ok(a.pos.every(Number.isFinite)&&a.alpha.every(x=>x>=0&&x<=1)&&a.size.every(x=>x>=0&&x<10)&&a.col.every(x=>x>=0&&x<=1),p+': values are finite and within range');
 V.evaluate(spec,5);V.evaluate(spec,.2);ok(hash(V.evaluate(spec,1.7))===hash(a),p+': scrubbing back to t=1.7 gives the identical frame');
 ok(hash(V.evaluate({...spec,seed:4},1.7))!==hash(a),p+': another seed looks different');
 ok(Math.max(...a.pos.map(Math.abs))<120,p+': particles stay within a sensible distance');
 ok(a.alpha.some(x=>x>0),p+': something is visible at t=1.7')});
const ex={preset:'explosion',seed:1,start:2};
ok(V.evaluate(ex,1.5).alpha.every(x=>x===0),'an explosion is invisible before its start time');
ok(V.evaluate(ex,2.2).alpha.some(x=>x>0),'an explosion is visible right after its start');
ok(V.evaluate(ex,20).alpha.every(x=>x===0),'an explosion has fully faded long after it started');
ok(V.evaluate({preset:'fire',seed:1},.3).alpha.filter(x=>x>0).length>V.evaluate({preset:'fire',seed:1},.0).alpha.filter(x=>x>0).length-1,'a stream is already running at any time (no gap)');
const big=V.layersFor({preset:'explosion',intensity:2,scale:6});ok(big.reduce((s,l)=>s+l.count,0)<=V.MAX_TOTAL,'total particles are capped at '+V.MAX_TOTAL);
const s=V.validateEffect({preset:'nope',scale:-3,intensity:99,seed:'x',blend:'weird'});ok(s.preset==='fire'&&s.scale===.1&&s.intensity===2&&s.seed===1&&s.blend==='auto','bad effect settings become safe values');
const t0=Date.now();for(let i=0;i<30;i++)V.evaluate({preset:'explosion',seed:1,intensity:2},1+i*.04);ok(Date.now()-t0<1500,'30 frames of a heavy explosion evaluate in '+(Date.now()-t0)+' ms');
const add=V.layersFor({preset:'smoke',blend:'add'});ok(add.every(l=>l.blend==='add'),'blend override applies to every layer');
console.log(fails?fails+' FAILED':'ALL PASSED');process.exit(fails?1:0);
