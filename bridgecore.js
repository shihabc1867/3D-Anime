/* AI bridge, pure logic (no DOM): builds the text you send to an AI, reads the AI's reply, diffs it and checks it against the real Studio API.
   Nothing here runs any code. Tested in Node (tests/bridgecore.test.js, tests/bridgemodel.test.js). */
(function(g){
'use strict';
const API=typeof ApiManifest!=='undefined'?ApiManifest:require('./apimanifest.js');
const NAME_RE=/^[\w-]{1,30}\.js$/,MAX_FILE=200000,MAX_CTX=60000;

/* ---------- context sent to the AI ---------- */
function buildContext(o){
 const L=[],objs=o.objects||[],files=o.files||[];
 L.push('# Task for you, the AI assistant');
 L.push('I am making a 3D animation in "3D Studio", a free web app on my phone. Animations are written as small JavaScript files that run inside a sandbox in the app. Please write or change those files for me.');
 L.push('');
 L.push('## Rules');
 L.push('- Use ONLY the functions listed under "Studio API" below. Do not invent functions. If something is not possible with them, say so instead of guessing.');
 L.push('- Reply with complete files, not fragments. Put each file in its own code block whose first line is exactly: ```js file: NAME.js');
 L.push('- File names use letters, digits, - or _ and end with .js (at most 30 characters, at most 20 files in the project). main.js runs first. Other files are loaded with require("name.js") and share things with exports.name = value.');
 L.push('- Animation must be repeatable: use onFrame((t, dt, frame) => { ... }) and the value t (seconds). Use random() and not Math.random(). Do not use Date, timers, the page (document, window), the network or imports. The same script must give the same picture every time.');
 L.push('- Give each slider a name with param("name", default, min, max).');
 L.push('- After the code blocks, write one or two plain sentences saying what you changed.');
 L.push('');
 L.push('## Studio API');
 L.push(API.docText());
 L.push('');
 L.push('## My project');
 L.push('Name: '+(o.projectName||'Project'));
 L.push('Length: '+o.dur+' s, '+o.fps+' frames per second, render range '+(o.range?o.range[0]+' to '+o.range[1]+' s':'whole animation'));
 if(o.camera)L.push('Preview camera: angle '+fx(o.camera.theta)+', tilt '+fx(o.camera.phi)+', distance '+fx(o.camera.dist)+', looking at ['+(o.camera.target||[]).map(fx).join(', ')+']');
 L.push('Objects in the scene ('+objs.length+'):');
 objs.slice(0,60).forEach(m=>L.push('- "'+m.name+'" ('+m.type+') at ['+(m.position||[]).map(fx).join(', ')+'], colour '+m.color+(m.keys?', '+m.keys+' keyframes':'')+(m.script?', made by a script':'')));
 if(objs.length>60)L.push('- ... and '+(objs.length-60)+' more');
 L.push('');
 const errs=(o.runs||[]).filter(r=>r.result==='error'&&r.message).slice(-3);
 if(o.includeScripts!==false){
  L.push('## My scripts (the open file is '+(o.current||'main.js')+')');
  let used=0;
  files.forEach(f=>{
   const hist=o.hist&&o.hist[f.name]?o.hist[f.name].length:0;
   let code=f.code;if(used+code.length>MAX_CTX){code=code.slice(0,Math.max(0,MAX_CTX-used))+'\n// ... cut: the file is too long to send';}
   used+=code.length;
   L.push('```js file: '+f.name);L.push(code.replace(/\n$/,''));L.push('```');
   if(hist)L.push('('+f.name+' has '+hist+' saved versions in the app)')})}
 else L.push('## My scripts\n(not included, please write new files)');
 L.push('');
 if(errs.length){L.push('## Last errors from running my script');errs.forEach(r=>L.push('- '+r.message));L.push('')}
 L.push('## What I want');
 L.push((o.request||'').trim()||'(write your request here)');
 return L.join('\n')}
const fx=v=>Number.isFinite(v)?+(+v).toFixed(2):v;

/* ---------- reading the AI's reply ---------- */
function parseReply(text,current){
 const out={files:[],notes:'',problems:[]},src=String(text||'').replace(/\r\n?/g,'\n'),lines=src.split('\n');
 const blocks=[],prose=[];let i=0;
 while(i<lines.length){
  const m=/^\s*```\s*([^\n]*)$/.exec(lines[i]);
  if(!m){prose.push(lines[i]);i++;continue}
  const head=m[1].trim(),body=[];i++;
  while(i<lines.length&&!/^\s*```\s*$/.test(lines[i])){body.push(lines[i]);i++}
  const closed=i<lines.length;if(closed)i++;
  blocks.push({head,body:body.join('\n'),closed})}
 out.notes=prose.join(' ').replace(/\s+/g,' ').trim().slice(0,600);
 const js=[];let other=0;
 blocks.forEach(b=>{
  const lang=(/^([A-Za-z0-9+#-]*)/.exec(b.head)||['',''])[1].toLowerCase();
  if(lang&&lang!=='js'&&lang!=='javascript'&&lang!=='mjs'){other++;return}
  let name=null;const hm=/(?:file(?:name)?|name)\s*[:=]\s*["']?([^\s"']+)/i.exec(b.head);if(hm)name=hm[1];
  let body=b.body;
  if(!name){const fm=/^\s*\/\/\s*file(?:name)?\s*:\s*([^\s]+)\s*\n/i.exec(body);if(fm){name=fm[1];body=body.slice(fm[0].length)}}
  if(!b.closed)out.problems.push('A code block was not closed with ```, so the end of the reply may be missing.');
  js.push({name,code:body.replace(/\s+$/,'')+'\n'})});
 const named=js.filter(b=>b.name),unnamed=js.filter(b=>!b.name);
 const seen=new Map();
 named.forEach(b=>{
  if(!NAME_RE.test(b.name)){out.problems.push('"'+b.name.slice(0,40)+'" is not a valid file name. Use letters, digits, - or _ and end with .js.');return}
  if(b.code.length>MAX_FILE){out.problems.push(b.name+' is too large ('+b.code.length+' characters).');return}
  if(seen.has(b.name))out.problems.push(b.name+' appears twice in the reply; the last one is used.');
  seen.set(b.name,b.code)});
 seen.forEach((code,name)=>out.files.push({name,code}));
 if(unnamed.length){
  if(named.length)out.problems.push(unnamed.length+' code block(s) have no file name and were ignored.');
  else if(unnamed.length===1){
   if(unnamed[0].code.length>MAX_FILE)out.problems.push('The code block is too large.');
   else{out.files.push({name:current||'main.js',code:unnamed[0].code,guessed:true});out.problems.push('The code block has no file name, so it replaces the file you have open ('+(current||'main.js')+').')}}
  else out.problems.push('There are '+unnamed.length+' code blocks and no file name, so I cannot tell where each belongs. Ask the AI to start each block with: ```js file: NAME.js')}
 if(!out.files.length&&!out.problems.length)out.problems.push(js.length||other?'The reply has no JavaScript code block.':'No code block found in the reply. Paste the whole answer, including the lines that start with ```.');
 return out}

/* ---------- diff ---------- */
function diffLines(a,b){
 const sp=v=>v===''?[]:String(v).replace(/\n$/,'').split('\n'),x=sp(a),y=sp(b);
 let s=0;while(s<x.length&&s<y.length&&x[s]===y[s])s++;
 let e=0;while(e<x.length-s&&e<y.length-s&&x[x.length-1-e]===y[y.length-1-e])e++;
 const A=x.slice(s,x.length-e),B=y.slice(s,y.length-e),ops=[];
 for(let i=0;i<s;i++)ops.push({t:' ',s:x[i]});
 if(A.length*B.length>2500000){A.forEach(l=>ops.push({t:'-',s:l}));B.forEach(l=>ops.push({t:'+',s:l}))}
 else{
  const n=A.length,m=B.length,d=Array.from({length:n+1},()=>new Uint32Array(m+1));
  for(let i=n-1;i>=0;i--)for(let j=m-1;j>=0;j--)d[i][j]=A[i]===B[j]?d[i+1][j+1]+1:Math.max(d[i+1][j],d[i][j+1]);
  let i=0,j=0;
  while(i<n&&j<m){if(A[i]===B[j]){ops.push({t:' ',s:A[i]});i++;j++}else if(d[i+1][j]>=d[i][j+1]){ops.push({t:'-',s:A[i]});i++}else{ops.push({t:'+',s:B[j]});j++}}
  while(i<n)ops.push({t:'-',s:A[i++]});while(j<m)ops.push({t:'+',s:B[j++]})}
 for(let i=x.length-e;i<x.length;i++)ops.push({t:' ',s:x[i]});
 return ops}
const diffStats=ops=>({added:ops.filter(o=>o.t==='+').length,removed:ops.filter(o=>o.t==='-').length});
function diffText(ops,ctx){
 const keep=new Array(ops.length).fill(false);
 ops.forEach((o,i)=>{if(o.t!==' ')for(let k=Math.max(0,i-ctx);k<=Math.min(ops.length-1,i+ctx);k++)keep[k]=true});
 const out=[];let skip=0;
 ops.forEach((o,i)=>{if(keep[i]){if(skip){out.push({t:'…',s:skip+' unchanged lines'});skip=0}out.push(o)}else skip++});
 if(skip&&out.length)out.push({t:'…',s:skip+' unchanged lines'});
 return out}

/* ---------- is the code made only of things Studio really has? ---------- */
// replace comments and the inside of strings by spaces, keep line breaks and length
function clean(code){
 let o='',i=0;const n=code.length;
 const blank=s=>s.replace(/[^\n]/g,' ');
 while(i<n){
  const c=code[i],d=code[i+1];
  if(c==='/'&&d==='/'){let j=code.indexOf('\n',i);if(j<0)j=n;o+=blank(code.slice(i,j));i=j}
  else if(c==='/'&&d==='*'){let j=code.indexOf('*/',i+2);j=j<0?n:j+2;o+=blank(code.slice(i,j));i=j}
  else if(c==='"'||c==="'"||c==='`'){let j=i+1;while(j<n&&code[j]!==c){if(code[j]==='\\')j++;else if(c!=='`'&&code[j]==='\n')break;j++}
   j=Math.min(n,j+1);o+=c+blank(code.slice(i+1,j-1))+(code[j-1]===c?c:'');i=j}
  else{o+=c;i++}}
 return o}
const FORBIDDEN={
 document:'the page is not available: scripts run in a sandbox. Create things with add(), mesh() or curve().',window:'the page is not available: scripts run in a sandbox.',self:'not available in the sandbox.',globalThis:'not available in the sandbox.',
 fetch:'the network is blocked.',XMLHttpRequest:'the network is blocked.',WebSocket:'the network is blocked.',importScripts:'not available; use require("file.js") for your own files.',
 indexedDB:'storage is blocked.',localStorage:'storage is blocked.',sessionStorage:'storage is blocked.',navigator:'not available in the sandbox.',
 eval:'not allowed.',setTimeout:'timers are not allowed; animate with onFrame((t) => { ... }).',setInterval:'timers are not allowed; animate with onFrame((t) => { ... }).',requestAnimationFrame:'use onFrame((t) => { ... }) instead.',
 alert:'not available; use log("text").',prompt:'not available; use param("name", default, min, max) for inputs.',confirm:'not available.',
 THREE:'Three.js is not available inside scripts. Use add(), mesh() and curve().',postMessage:'not available.',Worker:'not available.'};
const KEYWORDS=new Set(['if','for','while','switch','catch','function','return','typeof','new','await','async','else','do','try','throw','delete','void','in','of','instanceof','yield','super','case','default','with','class','import','export','let','const','var']);
function ids(s){return s.match(/[A-Za-z_$][\w$]*/g)||[]}
function declared(c){
 const d=new Set();
 let m;
 const decl=/\b(?:const|let|var)\s+([^;\n]+)/g;
 while((m=decl.exec(c))){
  let depth=0,part='';const parts=[];
  for(const ch of m[1]){if('([{'.includes(ch))depth++;else if(')]}'.includes(ch))depth--;if(ch===','&&depth<=0){parts.push(part);part=''}else part+=ch}
  parts.push(part);
  parts.forEach(p=>{p=p.trim();if(/^[\[{]/.test(p)){ids(p.split('=')[0]).forEach(x=>d.add(x));const mm=/^[\[{][^\]}]*[\]}]/.exec(p);if(mm)ids(mm[0]).forEach(x=>d.add(x))}else{const k=/^[A-Za-z_$][\w$]*/.exec(p);if(k)d.add(k[0])}})}
 const dd=/\b(?:const|let|var)\s*[\[{]([^\]}]*)[\]}]/g;while((m=dd.exec(c)))ids(m[1]).forEach(x=>d.add(x));
 const fn=/\b(?:function|class)\s*\*?\s*([A-Za-z_$][\w$]*)/g;while((m=fn.exec(c)))d.add(m[1]);
 const pr=/\bfunction\s*[\w$]*\s*\(([^()]*)\)/g;while((m=pr.exec(c)))ids(m[1]).forEach(x=>d.add(x));
 const ar=/\(([^()]*)\)\s*=>/g;while((m=ar.exec(c)))ids(m[1]).forEach(x=>d.add(x));
 const ar1=/([A-Za-z_$][\w$]*)\s*=>/g;while((m=ar1.exec(c)))d.add(m[1]);
 const ct=/\bcatch\s*\(\s*([A-Za-z_$][\w$]*)/g;while((m=ct.exec(c)))d.add(m[1]);
 const me=/(?:^|[\s,{};])(?:async\s+|static\s+|get\s+|set\s+)?([A-Za-z_$][\w$]*)\s*\(([^()]*)\)\s*\{/g;while((m=me.exec(c))){if(!KEYWORDS.has(m[1])){d.add(m[1]);ids(m[2]).forEach(x=>d.add(x))}}
 return d}
const lineAt=(c,pos)=>{let n=1;for(let i=0;i<pos;i++)if(c.charCodeAt(i)===10)n++;return n};
function checkCompat(code){
 const errors=[],warnings=[],c=clean(String(code)),seen=new Set();
 const err=(line,msg)=>{const k=line+msg;if(!seen.has(k)){seen.add(k);errors.push({line,msg})}};
 const warn=(line,msg)=>{const k=line+msg;if(!seen.has(k)){seen.add(k);warnings.push({line,msg})}};
 let m;
 const decl=declared(c);
 // 1. things the sandbox does not have
 const fb=/(^|[^\w$.])([A-Za-z_$][\w$]*)\b/g;
 while((m=fb.exec(c))){const n=m[2];if(FORBIDDEN[n]&&!decl.has(n))err(lineAt(c,m.index+m[1].length),n+' - '+FORBIDDEN[n])}
 const imp=/^\s*(import\s[^\n]*from|import\s*["'`]|export\s+(?:default|const|let|var|function|class)\b)/gm;
 while((m=imp.exec(c)))err(lineAt(c,m.index),'import / export statements are not available. Use require("file.js") and exports.name = value.');
 // 2. not repeatable
 const nd=/\bMath\s*\.\s*random\b/g;while((m=nd.exec(c)))warn(lineAt(c,m.index),'Math.random() changes on every run, so preview and exported video would differ. Use random() instead.');
 const dt=/\b(?:Date\s*\.\s*now|performance\s*\.\s*now|new\s+Date)\b/g;while((m=dt.exec(c)))warn(lineAt(c,m.index),'Real clock time makes the animation unrepeatable. Use t from onFrame((t) => ...) or time().');
 // 3. members of M, scene, camera must exist
 const mem=/(^|[^\w$.])(M|scene|camera)((?:\s*\.\s*[A-Za-z_$][\w$]*)+)/g;
 while((m=mem.exec(c))){
  const parts=[m[2]].concat(m[3].split('.').map(s=>s.trim()).filter(Boolean));
  let path='';
  for(let k=0;k<parts.length;k++){
   const next=path?path+'.'+parts[k]:parts[k],nd=API.node(next);
   if(nd===undefined){
    const sug=API.suggest(next),full=next;
    err(lineAt(c,m.index+m[1].length),full+' does not exist in Studio.'+(sug?' Did you mean '+sug+'?':'')+(API.children(path).length?' Available here: '+API.children(path).slice(0,12).join(', ')+'.':''));
    break}
   if(Array.isArray(nd))break;
   path=next}}
 // 4. functions that are called but never defined
 const call=/(^|[^\w$.])([A-Za-z_$][\w$]*)\s*\(/g;
 while((m=call.exec(c))){
  const n=m[2];if(KEYWORDS.has(n)||decl.has(n)||FORBIDDEN[n]||API.BUILTIN.includes(n)||Object.prototype.hasOwnProperty.call(API.TREE,n))continue;
  // method shorthand such as  move(x){...}  is a definition
  let depth=0,j=m.index+m[0].length-1;for(;j<c.length;j++){if(c[j]==='(')depth++;else if(c[j]===')'){depth--;if(!depth)break}}
  if(/^\s*\{/.test(c.slice(j+1,j+40)))continue;
  const l=lineAt(c,m.index+m[1].length),sug=API.suggest(n);
  err(l,n+'() is not a Studio function and is not defined in this file.'+(sug?' Did you mean '+sug+'?':''))}
 // 5. time helpers are functions
 ['time','frame','fps'].forEach(n=>{if(decl.has(n))return;const re=new RegExp('(^|[^\\w$.])'+n+'\\b(?!\\s*\\()','g');while((m=re.exec(c)))warn(lineAt(c,m.index+m[1].length),n+' is a function here: write '+n+'().')});
 errors.sort((a,b)=>a.line-b.line);warnings.sort((a,b)=>a.line-b.line);
 return{errors,warnings}}

const BridgeCore={buildContext,parseReply,diffLines,diffStats,diffText,checkCompat,NAME_RE};
g.BridgeCore=BridgeCore;
if(typeof module!=='undefined')module.exports=BridgeCore;
})(typeof window!=='undefined'?window:globalThis);
