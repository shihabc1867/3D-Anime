/* Pure logic of the AI bridge: no DOM. Tested in Node (tests/bridge.test.js). */
(function(g){
'use strict';
const API=typeof ApiManifest!=='undefined'?ApiManifest:require('./apimanifest.js');
const NAME=/^[\w-]{1,30}\.js$/;
/* ---------- reading an AI reply ---------- */
function parseReply(text,currentFile){
 const out={files:[],notes:'',problems:[]};
 text=String(text||'').replace(/\r\n/g,'\n');
 if(text.length>1000000){out.problems.push('The reply is too large (limit 1 MB).');return out}
 const re=/```([^\n`]*)\n([\s\S]*?)```/g;let m,last=0,idx=0,notes=[],unnamed=[];
 while((m=re.exec(text))){
  idx++;const before=text.slice(last,m.index);notes.push(before);last=re.lastIndex;
  const info=m[1].trim(),lang=(info.split(/\s+/)[0]||'').toLowerCase().replace(/:.*/,'');
  let code=m[2];
  if(lang&&!['js','javascript','jsx','mjs','file','filename'].includes(lang)&&!/\.js\b/.test(info)){out.problems.push('Block '+idx+' is "'+lang+'", not JavaScript, and was ignored.');continue}
  let name,raw=/(?:file(?:name)?|name|path)\s*[:=]\s*(.+)$/i.exec(info);
  if(raw)name=raw[1].trim().replace(/^["']|["']$/g,'');else name=(/([\w./-]+\.js)\b/.exec(info)||[])[1];
  if(!name){const f=/^\s*\/\/\s*(?:file(?:name)?|path)\s*:\s*([\w./-]+\.js)\s*$/im.exec(code.split('\n')[0]||'');if(f)name=f[1]}
  if(!name){const near=before.slice(-240).split('\n').filter(l=>l.trim()).slice(-2).join(' '),all=[...near.matchAll(/([\w./-]+\.js)\b/g)];if(all.length)name=all[all.length-1][1]}
  if(name){name=name.split('/').pop();if(!NAME.test(name)){out.problems.push('File name "'+name+'" is not allowed (use letters, numbers, - or _ and end with .js).');continue}}
  if(code.length>200000){out.problems.push('Block '+idx+' is larger than 200 KB and was ignored.');continue}
  (name?out.files:unnamed).push({name,code:code.replace(/\n$/,'')+'\n'})}
 notes.push(text.slice(last));
 if(unnamed.length===1&&currentFile){out.files.push({name:currentFile,code:unnamed[0].code,guessed:true});out.problems.push('The code block had no file name, so it is treated as '+currentFile+'.')}
 else if(unnamed.length){out.problems.push(unnamed.length+' code block(s) have no file name, so they were ignored. Ask the AI to start each block with: ```js file: name.js')}
 if(!idx&&!out.files.length)out.problems.push('No code block found. Ask the AI to reply with fenced code blocks (```js file: main.js).');
 const byName=new Map();out.files.forEach(f=>{if(byName.has(f.name))out.problems.push(f.name+' appears twice; the last one is used.');byName.set(f.name,f)});
 out.files=[...byName.values()];
 if(out.files.length>20){out.problems.push('More than 20 files; only the first 20 are used.');out.files.length=20}
 out.notes=notes.join('\n').replace(/\n{3,}/g,'\n\n').trim().slice(0,1200);
 return out}
/* ---------- line diff ---------- */
function diffLines(a,b){
 const A=a.split('\n'),B=b.split('\n');
 if(A[A.length-1]==='')A.pop();if(B[B.length-1]==='')B.pop();
 let s=0;while(s<A.length&&s<B.length&&A[s]===B[s])s++;
 let ea=A.length,eb=B.length;while(ea>s&&eb>s&&A[ea-1]===B[eb-1]){ea--;eb--}
 const x=A.slice(s,ea),y=B.slice(s,eb);
 let mid;
 if(x.length*y.length>4e6){mid=[...x.map(t=>({t:'-',s:t})),...y.map(t=>({t:'+',s:t}))]}
 else{
  const n=x.length,m=y.length,L=Array.from({length:n+1},()=>new Uint16Array(m+1));
  for(let i=n-1;i>=0;i--)for(let j=m-1;j>=0;j--)L[i][j]=x[i]===y[j]?L[i+1][j+1]+1:Math.max(L[i+1][j],L[i][j+1]);
  mid=[];let i=0,j=0;
  while(i<n&&j<m){if(x[i]===y[j]){mid.push({t:' ',s:x[i]});i++;j++}else if(L[i+1][j]>=L[i][j+1]){mid.push({t:'-',s:x[i++]})}else mid.push({t:'+',s:y[j++]})}
  while(i<n)mid.push({t:'-',s:x[i++]});while(j<m)mid.push({t:'+',s:y[j++]})}
 return[...A.slice(0,s).map(t=>({t:' ',s:t})),...mid,...A.slice(ea).map(t=>({t:' ',s:t}))]}
const diffStats=ops=>({added:ops.filter(o=>o.t==='+').length,removed:ops.filter(o=>o.t==='-').length});
function diffText(ops,ctx=2){
 const keep=new Array(ops.length).fill(false);
 ops.forEach((o,i)=>{if(o.t!==' ')for(let k=Math.max(0,i-ctx);k<=Math.min(ops.length-1,i+ctx);k++)keep[k]=true});
 const out=[];let skipped=0;
 ops.forEach((o,i)=>{if(keep[i]){if(skipped){out.push({t:'…',s:skipped+' unchanged lines'});skipped=0}out.push(o)}else skipped++});
 if(skipped)out.push({t:'…',s:skipped+' unchanged lines'});return out}
/* ---------- compatibility check ---------- */
const JS_GLOBALS=new Set('Math JSON Number String Array Object Boolean Symbol Date Set Map WeakMap WeakSet Promise RegExp Error TypeError RangeError SyntaxError parseFloat parseInt isNaN isFinite Float32Array Float64Array Int32Array Uint8Array Uint16Array Uint32Array Infinity NaN undefined console BigInt structuredClone encodeURIComponent decodeURIComponent'.split(' '));
const KEYWORDS=new Set('if for while switch catch function return typeof new delete void await async yield class super import export else do try with in of instanceof throw case default var let const'.split(' '));
const FORBIDDEN={document:'The page (DOM) is not available inside scripts.',window:'There is no window in scripts.',fetch:'Network access is blocked in scripts.',XMLHttpRequest:'Network access is blocked in scripts.',localStorage:'Storage is not available in scripts.',indexedDB:'Storage is not available in scripts.',setInterval:'Timers are not supported; use onFrame.',setTimeout:'Timers are not supported; use onFrame and time().',requestAnimationFrame:'Use onFrame instead.',alert:'Dialogs are not available; use log().',prompt:'Dialogs are not available; use param() for inputs.',import:'ES imports are not supported; use require("file.js").',THREE:'Three.js is not exposed to scripts; use add(), mesh() and camera.'};
function mask(code){return code.replace(/\/\/.*|\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`/g,s=>s.replace(/[^\n]/g,' '))}
function lev(a,b){const d=Array.from({length:a.length+1},(_,i)=>[i,...Array(b.length).fill(0)]);for(let j=1;j<=b.length;j++)d[0][j]=j;
 for(let i=1;i<=a.length;i++)for(let j=1;j<=b.length;j++)d[i][j]=Math.min(d[i-1][j]+1,d[i][j-1]+1,d[i-1][j-1]+(a[i-1]===b[j-1]?0:1));return d[a.length][b.length]}
const suggest=(w,list)=>{const lw=w.toLowerCase(),inc=list.filter(x=>x.length>=3&&lw.includes(x.toLowerCase())).sort((p,q)=>q.length-p.length)[0];if(inc)return inc;const best=list.map(x=>[x,lev(w.toLowerCase(),x.toLowerCase())]).sort((p,q)=>p[1]-q[1])[0];return best&&best[1]<=Math.max(2,Math.floor(w.length/3))?best[0]:null};
function checkCompat(code){
 const errors=[],warnings=[],text=mask(code),lineAt=i=>text.slice(0,i).split('\n').length;
 const mem=API.members(),paths=API.paths(),globalsOk=new Set(API.GLOBALS.map(g=>g[0].split('.')[0]));
 const declared=new Set(['require','exports','module','update']);
 const grab=s=>(s.match(/[A-Za-z_$][\w$]*/g)||[]).forEach(w=>declared.add(w));
 for(const m of text.matchAll(/\bfunction\s*\*?\s*([A-Za-z_$][\w$]*)/g))declared.add(m[1]);
 for(const m of text.matchAll(/\b(?:const|let|var)\s+([^=;]+?)(?==|;|\bof\b|\bin\b|\n)/g))grab(m[1]);
 for(const m of text.matchAll(/\(([^()]*)\)\s*=>/g))grab(m[1]);
 for(const m of text.matchAll(/function\s*[\w$]*\s*\(([^()]*)\)/g))grab(m[1]);
 for(const m of text.matchAll(/([A-Za-z_$][\w$]*)\s*=>/g))declared.add(m[1]);
 for(const m of text.matchAll(/\bcatch\s*\(\s*([\w$]+)/g))declared.add(m[1]);
 for(const m of text.matchAll(/(?:^|[{,;\n])\s*(?:static\s+|async\s+|get\s+|set\s+)?([A-Za-z_$][\w$]*)\s*\([^()]*\)\s*\{/g))declared.add(m[1]);
 for(const m of text.matchAll(/\bclass\s+([A-Za-z_$][\w$]*)/g))declared.add(m[1]);
 // M.a.b paths
 for(const m of text.matchAll(/(?<![.\w$])M((?:\.[A-Za-z_$][\w$]*)+)/g)){
  const parts=m[1].slice(1).split('.');let prefix='M',ok=true;
  for(const p of parts){const list=mem[prefix]||[];if(!list.includes(p)){errors.push({line:lineAt(m.index),msg:'M.'+parts.join('.')+' does not exist.'+(suggest(p,list)?' Did you mean '+prefix+'.'+suggest(p,list)+'?':' Available in '+prefix+': '+list.join(', '))});ok=false;break}
   if(!mem[prefix+'.'+p])break;prefix+='.'+p}}
 // scene.x / camera.x
 for(const root of['scene','camera'])for(const m of text.matchAll(new RegExp('(?<![.\\w$])'+root+'\\.([A-Za-z_$][\\w$]*)','g')))
  if(!mem[root].includes(m[1]))errors.push({line:lineAt(m.index),msg:root+'.'+m[1]+' does not exist.'+(suggest(m[1],mem[root])?' Did you mean '+root+'.'+suggest(m[1],mem[root])+'?':' Available: '+mem[root].join(', '))});
 // forbidden names
 for(const[name,why]of Object.entries(FORBIDDEN))for(const m of text.matchAll(new RegExp('(?<![.\\w$])'+name+'\\b','g')))errors.push({line:lineAt(m.index),msg:name+' is not available. '+why});
 // bare calls
 const known=[...globalsOk,...JS_GLOBALS];
 for(const m of text.matchAll(/(?<![.\w$])([A-Za-z_$][\w$]*)\s*\(/g)){
  const w=m[1];if(KEYWORDS.has(w)||declared.has(w)||JS_GLOBALS.has(w)||globalsOk.has(w)||FORBIDDEN[w])continue;
  const s=suggest(w,[...globalsOk]);
  errors.push({line:lineAt(m.index),msg:w+'() is not a Studio function and is not defined in this file.'+(s?' Did you mean '+s+'()?':'')})}
 // advice
 if(/\bMath\.random\s*\(/.test(text))warnings.push({line:lineAt(text.search(/\bMath\.random\s*\(/)),msg:'Math.random() is not repeatable, so exported video can differ. Use random() with seed().'});
 if(/\bDate\.now\s*\(|\bperformance\.now\s*\(|new\s+Date\b/.test(text))warnings.push({line:lineAt(text.search(/Date\.now|performance\.now|new\s+Date/)),msg:'Real-time clocks make exports differ from preview. Use the t given to onFrame.'});
 if(/\bupdate\s*\(/.test(text)&&/function\s+update\b/.test(text))warnings.push({line:lineAt(text.search(/function\s+update\b/)),msg:'Old-style update(t, dt) still works, but onFrame((t, dt, frame) => {...}) is preferred.'});
 const seen=new Set();const uniq=a=>a.filter(e=>{const k=e.line+e.msg;if(seen.has(k))return false;seen.add(k);return true});
 return{errors:uniq(errors).sort((a,b)=>a.line-b.line),warnings:uniq(warnings)}}
/* ---------- context for the AI ---------- */
function buildContext(c){
 const L=[],fmt=a=>'['+a.map(x=>Math.round(x*1000)/1000).join(', ')+']';
 L.push('# 3D Studio project context','',
  'Project: '+c.projectName+' | Animation: '+c.dur+' s, '+c.fps+' fps, range '+c.range[0]+'–'+c.range[1]+' s',
  'Viewport camera: theta '+c.camera.theta.toFixed(2)+', phi '+c.camera.phi.toFixed(2)+', dist '+c.camera.dist.toFixed(1)+', target '+fmt(c.camera.target),'');
 L.push('## Scene objects ('+c.objects.length+')');
 c.objects.slice(0,60).forEach(o=>L.push('- "'+o.name+'" ('+o.type+') position '+fmt(o.position)+' rotation '+fmt(o.rotation)+' scale '+fmt(o.scale)+' color '+o.color+(o.opacity<1?' opacity '+o.opacity:'')+(o.keys?'; '+o.keys+' keyframes':'')+(o.script?'; created by a script':'')));
 if(c.objects.length>60)L.push('- … and '+(c.objects.length-60)+' more objects (not listed)');
 L.push('');
 if(c.includeScripts){
  L.push('## Scripts');let budget=30000;
  c.files.forEach(f=>{
   const lines=f.code.split('\n').length;
   let code=f.code;if(f.name!==c.current&&code.length>budget){code=code.slice(0,Math.max(0,budget))+'\n// … (file truncated for size)'}
   budget-=code.length;
   L.push('### '+f.name+' ('+lines+' lines'+(f.name===c.current?', open in the editor':'')+')','```js file: '+f.name,code.replace(/\n$/,''),'```','')});
  const versions=Object.entries(c.hist||{}).map(([n,h])=>n+': '+h.length).join(', ');
  if(versions)L.push('Saved versions per file: '+versions,'')}
 const errs=(c.runs||[]).filter(r=>r.result==='error').slice(-3);
 L.push('## Recent runs');
 if(!(c.runs||[]).length)L.push('- No runs yet.');
 (c.runs||[]).slice(-5).forEach(r=>L.push('- '+new Date(r.at).toLocaleString()+': '+r.result+(r.message?' — '+r.message:'')));
 if(errs.length)L.push('','Most recent error: '+errs[errs.length-1].message);
 L.push('',
 '## Studio script API — these are the ONLY functions and fields that exist','',API.describeText(),'',
 '## How scripts run',
 '- Scripts run in a sandboxed Worker: no DOM, no network, no storage. Files can load each other only with require("name.js").',
 '- The entry file is main.js. Frame n is evaluated at t = n / fps(), in order from frame 0. Keep results a function of t so preview and exported video match.',
 '- Use random()/seed(), not Math.random(). Rotation is in radians. Limits: 600 objects, 1 second per frame, 300 particles.',
 '','## Reply format (important)',
 'Reply with the COMPLETE new content of every file you change, one fenced block per file. Start each block with a fence line that names the file:','```js file: main.js','(full file here)','```',
 'Do not use any function that is not listed above. Put short explanations outside the code blocks.','',
 '## My request',c.request||'(describe what you want here)');
 return L.join('\n')}
g.BridgeCore={parseReply,diffLines,diffStats,diffText,checkCompat,buildContext};
if(typeof module!=='undefined')module.exports=g.BridgeCore;
})(typeof window==='undefined'?globalThis:window);
