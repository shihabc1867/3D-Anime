/* movieui.js — Phase 10: Movie Studio screen (storyboard, timeline editor, audio, render queue).
   Talks only to MovieModel / MovieExport / AudioMix / StudioAPI / Foundation. Touch-first. */
(function () {
  'use strict';
  const $ = s => document.querySelector(s), M = window.MovieModel, X = window.MovieExport, A = window.AudioMix;
  let movie = M.empty(), scenes = [], tab = 'shots', selShot = null, selAudio = null, cursor = 0, hist = [], queue = null, env = null, saveT = null, pid = null, zoom = 40, rec = null, wake = null, playing = null;
  const prog = {}, peaks = new Map(), pcmCache = new Map(), started = {}, results = {};
  const COLORS = ['#5aa9ff', '#7bd66f', '#ffa53d', '#c79bff', '#ff6b6b', '#4fd1c5', '#e5c07b', '#f78fb3'];

  function h(t, a, ...kids) {
    const e = document.createElement(t);
    for (const [n, v] of Object.entries(a || {})) { if (n === 'class') e.className = v; else if (n.startsWith('on')) e.addEventListener(n.slice(2), v); else if (v === true) e.setAttribute(n, ''); else if (v !== false && v != null) e.setAttribute(n, v); }
    for (const c of kids.flat(3)) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(String(c)));
    return e;
  }
  const fmt = s => { s = Math.max(0, s); const m = Math.floor(s / 60); return m + ':' + (s - m * 60).toFixed(1).padStart(4, '0'); };
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const field = (label, input) => h('label', { class: 'mvf' }, h('span', null, label), input);
  const numIn = (v, min, max, step, on) => h('input', { type: 'number', inputmode: 'decimal', value: String(+(+v).toFixed(3)), min, max, step, onchange: e => { const x = parseFloat(e.target.value); if (isFinite(x)) on(clamp(x, min, max)); else render(); } });
  const selIn = (opts, v, on) => h('select', { onchange: e => on(e.target.value) }, opts.map(o => { const [val, lab] = Array.isArray(o) ? o : [o, o]; return h('option', { value: val, selected: String(val) === String(v) }, lab); }));
  const btn = (t, on, cls, dis) => h('button', { type: 'button', class: cls || '', onclick: on, disabled: !!dis }, t);

  /* ---------- state ---------- */
  function update(fn, noHist) {
    if (!noHist) { hist.push(JSON.stringify(movie)); if (hist.length > 40) hist.shift(); }
    movie = M.normalize(fn(M.clone(movie))); scheduleSave(); render();
  }
  function scheduleSave() { clearTimeout(saveT); saveT = setTimeout(save, 400); }
  async function save() { clearTimeout(saveT); if (!pid) return; try { await window.Foundation.metaPut('movie:' + pid, movie); } catch (e) { status('⚠ Could not save the movie: ' + (e && e.message || e), true); } }
  function status(t, bad) { const s = $('#mvstatus'); if (s) { s.textContent = t || ''; s.className = bad ? 'bad' : ''; } }
  const layout = () => M.layout(Object.assign({}, movie), { maxOverlap: M.maxOverlapFor(movie.w, movie.h, 96e6) });
  const sceneName = id => { const s = scenes.find(x => x.id === id); return s ? s.name : '(missing scene)'; };
  const sceneIdx = id => Math.max(0, scenes.findIndex(x => x.id === id));
  function newShotFromEditor() {
    const api = window.StudioAPI, act = window.Foundation.sceneActive(), sc = scenes[act] || scenes[0]; const r = api.range(), cam = api.camIndex();
    return { sceneId: sc.id, name: sc.name + ' ' + (movie.shots.length + 1), t0: r[0], t1: Math.max(r[1], r[0] + 0.5), cam: cam, type: cam >= 0 ? 'medium' : 'wide' };
  }

  /* ---------- open / close ---------- */
  async function open() {
    const F = window.Foundation, dlg = $('#movDlg'); if (!dlg) return;
    try { pid = F.projectId(); const raw = await F.metaGet('movie:' + pid); movie = M.normalize(raw); hist = []; await refreshScenes(); env = X.browserEnv(); buildQueue(); selShot = movie.shots[0] ? movie.shots[0].id : null; selAudio = null; cursor = 0; }
    catch (e) { alert('Movie Studio could not start: ' + (e && e.message || e)); return; }
    if (!dlg.open) dlg.showModal(); render(); loadResults();
  }
  async function refreshScenes() { scenes = (await window.Foundation.sceneList()).map(s => { let d = {}; try { d = JSON.parse(s.data); } catch (e) {} return { id: s.id, name: s.name, dur: +d.dur || 5 }; }); }
  async function close() { await save(); stopPlay(); if (rec) { rec.cancel(); rec = null; } $('#movDlg').close(); }
  function buildQueue() {
    queue = X.createQueue(env, { getMovie: () => movie, setMovie: m => { movie = m; }, save, onChange: () => { if (tab === 'render') renderBody(); },
      onProgress: (id, f, t) => { if (f != null) { prog[id] = f; updateProg(id); } if (t) { prog[id + ':t'] = t; updateProg(id); } } });
  }
  async function loadResults() { try { for (const j of movie.queue) if (j.status === 'done') results[j.id] = await env.store.getResults(j.id); } catch (e) {} if (tab === 'render') renderBody(); }

  /* ---------- screen skeleton ---------- */
  function render() {
    const dlg = $('#movDlg'); if (!dlg || !dlg.open) return; const L = layout();
    dlg.replaceChildren(
      h('div', { class: 'cbar' }, h('b', null, 'Movie Studio'), h('span', { class: 'dim', id: 'mvsum' }, movie.shots.length + ' shots · ' + fmt(L.seconds) + ' · ' + L.total + ' frames @ ' + movie.fps + ' fps'), btn('Undo', undo, '', !hist.length), btn('Close', close)),
      h('div', { class: 'cbar mvtabs' }, [['shots', 'Shots'], ['timeline', 'Timeline'], ['audio', 'Audio'], ['render', 'Render & queue']].map(([k, l]) => btn(l, () => { tab = k; render(); }, tab === k ? 'on' : ''))),
      h('div', { id: 'mvstatus', role: 'status' }), h('div', { id: 'mvbody' }));
    renderBody();
  }
  function renderBody() { const b = $('#mvbody'); if (!b) return; b.replaceChildren(tab === 'shots' ? shotsTab() : tab === 'timeline' ? timelineTab() : tab === 'audio' ? audioTab() : renderTab()); if (tab === 'timeline') drawTimeline(); }
  function undo() { if (!hist.length) return; movie = M.normalize(JSON.parse(hist.pop())); scheduleSave(); render(); }

  /* ---------- Shots / storyboard ---------- */
  function shotsTab() {
    const root = h('div', { class: 'mvpage' }), cams = (window.StudioAPI.cameras && window.StudioAPI.cameras()) || [];
    root.append(
      h('div', { class: 'cbar' }, btn('+ Shot from editor', () => { if (movie.shots.length >= M.LIMITS.shots) return status('Shot limit reached.', true); const s = newShotFromEditor(); update(m => M.addShot(m, s)); selShot = movie.shots[movie.shots.length - 1].id; render(); }),
        btn('+ All scenes', () => update(m => { for (const sc of scenes) m = M.addShot(m, { sceneId: sc.id, name: sc.name, t0: 0, t1: sc.dur, type: 'wide' }); return m; })),
        btn('Copy storyboard', copyBoard)),
      h('div', { class: 'mvbox' }, h('b', null, 'Movie'), h('div', { class: 'mvgrid' },
        field('Name', h('input', { value: movie.name, maxlength: 80, onchange: e => update(m => (m.name = e.target.value || 'Movie', m)) })),
        field('Speed (fps)', selIn([12, 24, 30, 60], movie.fps, v => update(m => (m.fps = +v, m)))),
        field('Size', selIn([[0, '1280×720'], [1, '1920×1080'], [2, '854×480'], [3, '720×1280 (vertical)'], [4, '1080×1920 (vertical)'], [5, '720×720 (square)']], sizeIdx(), v => { const [w, hh] = SIZES[+v]; update(m => (m.w = w, m.h = hh, m)); })),
        field('Fade in (s)', numIn(movie.fadeIn, 0, 10, 0.1, v => update(m => (m.fadeIn = v, m)))), field('Fade out (s)', numIn(movie.fadeOut, 0, 10, 0.1, v => update(m => (m.fadeOut = v, m)))),
        field('Fade colour', h('input', { type: 'color', value: movie.fadeColor, onchange: e => update(m => (m.fadeColor = e.target.value, m)) })),
        field('Background', h('span', { class: 'mvrow' }, h('input', { type: 'checkbox', checked: !!movie.bg, onchange: e => update(m => (m.bg = e.target.checked ? '#101820' : null, m)) }), movie.bg ? h('input', { type: 'color', value: movie.bg, onchange: e => update(m => (m.bg = e.target.value, m)) }) : h('span', { class: 'dim' }, 'use each scene\'s own'))))));
    if (!movie.shots.length) root.append(h('p', { class: 'dim' }, 'No shots yet. Open a scene, set the camera and time range you want, then tap “+ Shot from editor”. Or tap “+ All scenes”.'));
    movie.shots.forEach((s, i) => {
      const open = selShot === s.id, miss = scenes.findIndex(x => x.id === s.sceneId) < 0;
      const card = h('div', { class: 'mvshot' + (open ? ' open' : '') + (miss ? ' bad' : '') },
        h('div', { class: 'mvhead', onclick: () => { selShot = open ? null : s.id; renderBody(); } }, h('span', { class: 'mvnum', style: 'background:' + COLORS[sceneIdx(s.sceneId) % COLORS.length] }, i + 1),
          h('b', null, s.name), h('span', { class: 'dim' }, ' ' + s.type + ' · ' + sceneName(s.sceneId) + ' · ' + fmt((s.t1 - s.t0) / s.speed) + (s.trans.type !== 'cut' ? ' · ' + s.trans.type : ''))));
      if (open) card.append(h('div', { class: 'mvgrid' },
        field('Name', h('input', { value: s.name, maxlength: 80, onchange: e => update(m => M.updateShot(m, s.id, { name: e.target.value })) })),
        field('Scene', selIn(scenes.map(sc => [sc.id, sc.name]), s.sceneId, v => update(m => M.updateShot(m, s.id, { sceneId: v })))),
        field('Shot type', selIn(M.SHOT_TYPES, s.type, v => update(m => M.updateShot(m, s.id, { type: v })))),
        field('Camera (0 = free view)', numIn(s.cam + 1, 0, 50, 1, v => update(m => M.updateShot(m, s.id, { cam: v - 1 })))),
        field('From (s)', numIn(s.t0, 0, 3600, 0.1, v => update(m => M.updateShot(m, s.id, { t0: v })))), field('To (s)', numIn(s.t1, 0.1, 3600, 0.1, v => update(m => M.updateShot(m, s.id, { t1: v })))),
        field('Speed ×', selIn([0.25, 0.5, 1, 2, 4], s.speed, v => update(m => M.updateShot(m, s.id, { speed: +v })))),
        field(i ? 'Transition in' : 'Transition (none for first)', selIn([['cut', 'Cut'], ['dissolve', 'Dissolve'], ['dipblack', 'Dip to black'], ['dipwhite', 'Dip to white']], s.trans.type, v => update(m => M.updateShot(m, s.id, { trans: { type: v, dur: s.trans.dur || 1 } })))),
        s.trans.type !== 'cut' ? field('Transition length (s)', numIn(s.trans.dur, 0.1, 10, 0.1, v => update(m => M.updateShot(m, s.id, { trans: { type: s.trans.type, dur: v } })))) : null,
        h('label', { class: 'mvf wide' }, h('span', null, 'Note / dialogue'), h('textarea', { rows: 2, maxlength: M.LIMITS.noteLen, onchange: e => update(m => M.updateShot(m, s.id, { note: e.target.value })) }, s.note))),
        h('div', { class: 'cbar' }, btn('▲', () => update(m => M.moveShot(m, s.id, i - 1)), '', !i), btn('▼', () => update(m => M.moveShot(m, s.id, i + 1)), '', i === movie.shots.length - 1), btn('Duplicate', () => update(m => M.duplicateShot(m, s.id))),
          btn('Split…', () => splitAsk(s)), btn('Use editor time range', () => { const r = window.StudioAPI.range(); update(m => M.updateShot(m, s.id, { t0: r[0], t1: Math.max(r[1], r[0] + 0.1), cam: window.StudioAPI.camIndex() })); }),
          btn('Delete', () => { if (confirm('Delete shot "' + s.name + '"?')) { update(m => M.removeShot(m, s.id)); selShot = null; renderBody(); } }, 'bad')));
      if (miss) card.append(h('div', { class: 'bad' }, 'Its scene was deleted. Choose another scene.'));
      root.append(card);
    });
    if (cams.length) root.append(h('p', { class: 'dim' }, 'Cameras in the open scene: ' + cams.map((c, i) => (i + 1) + ' = ' + c).join(', ')));
    return root;
  }
  const SIZES = [[1280, 720], [1920, 1080], [854, 480], [720, 1280], [1080, 1920], [720, 720]];
  function sizeIdx() { const i = SIZES.findIndex(s => s[0] === movie.w && s[1] === movie.h); return i < 0 ? 0 : i; }
  function splitAsk(s) { const t = parseFloat(prompt('Split at which source time (seconds)? Between ' + s.t0.toFixed(2) + ' and ' + s.t1.toFixed(2), String(+((s.t0 + s.t1) / 2).toFixed(2)))); if (!isFinite(t)) return; const before = movie.shots.length; update(m => M.splitShot(m, s.id, t)); if (movie.shots.length === before) status('Split time must be inside the shot.', true); }
  function copyBoard() {
    const L = layout(); const txt = movie.name + '\n' + L.items.map((it, i) => (i + 1) + '. ' + it.shot.name + ' [' + it.shot.type + '] ' + fmt(it.start / movie.fps) + ' – ' + fmt((it.start + it.F) / movie.fps) + ' · scene ' + sceneName(it.shot.sceneId) + (it.shot.note ? '\n   ' + it.shot.note : '')).join('\n');
    (navigator.clipboard ? navigator.clipboard.writeText(txt).then(() => status('Storyboard copied.'), () => status('Copy was blocked by the browser.', true)) : status('Copy is not available here.', true));
  }

  /* ---------- Timeline (NLE) ---------- */
  function timelineTab() {
    const L = layout(), s = movie.shots.find(x => x.id === selShot), a = movie.audio.find(x => x.id === selAudio), root = h('div', { class: 'mvpage' });
    root.append(h('div', { class: 'cbar' }, btn('−', () => { zoom = Math.max(8, zoom / 1.5); renderBody(); }), btn('+', () => { zoom = Math.min(400, zoom * 1.5); renderBody(); }), h('span', { class: 'dim' }, 'Playhead ' + fmt(cursor) + ' · frame ' + Math.round(cursor * movie.fps)),
      btn('Preview frame', previewFrame), btn('Split at playhead', () => splitAtCursor())));
    root.append(h('div', { class: 'mvtl', id: 'mvtl' }, h('canvas', { id: 'mvcv' })), h('canvas', { id: 'mvprev', class: 'mvprev', width: 320, height: 180 }));
    const sel = h('div', { class: 'mvsel' });
    if (s) { const i = movie.shots.indexOf(s); sel.append(h('div', null, h('b', null, 'Shot ' + (i + 1) + ': ' + s.name), h('span', { class: 'dim' }, ' in ' + s.t0.toFixed(2) + ' out ' + s.t1.toFixed(2))),
      h('div', { class: 'cbar' }, nudge('In −', s, 't0', -0.1), nudge('In +', s, 't0', 0.1), nudge('Out −', s, 't1', -0.1), nudge('Out +', s, 't1', 0.1), btn('◀ Move', () => update(m => M.moveShot(m, s.id, i - 1)), '', !i), btn('Move ▶', () => update(m => M.moveShot(m, s.id, i + 1)), '', i === movie.shots.length - 1), btn('Delete', () => { update(m => M.removeShot(m, s.id)); selShot = null; renderBody(); }, 'bad'))); }
    if (a) sel.append(h('div', null, h('b', null, 'Audio: ' + a.name), h('span', { class: 'dim' }, ' starts ' + a.start.toFixed(2) + ' s')), h('div', { class: 'cbar' }, btn('Earlier', () => update(m => { m.audio.find(x => x.id === a.id).start = Math.max(0, a.start - 0.1); return m; })), btn('Later', () => update(m => { m.audio.find(x => x.id === a.id).start = a.start + 0.1; return m; })), btn('Start at playhead', () => update(m => { m.audio.find(x => x.id === a.id).start = cursor; return m; }))));
    if (!s && !a) sel.append(h('p', { class: 'dim' }, 'Tap a block to select it. Drag a block to reorder shots or move audio. Drag the left/right end of a shot to trim. Tap the ruler to place the playhead.'));
    root.append(sel); return root;
  }
  const nudge = (t, s, key, d) => btn(t, () => update(m => { const x = m.shots.find(q => q.id === s.id); x[key] = Math.max(0, x[key] + d); if (x.t1 < x.t0 + 0.1) x.t1 = x.t0 + 0.1; return m; }));
  function splitAtCursor() {
    const L = layout(), f = Math.round(cursor * movie.fps), it = L.items.find(x => f >= x.start && f < x.start + x.F); if (!it) return status('The playhead is outside the movie.', true);
    const t = it.shot.t0 + (f - it.start) * it.shot.speed / movie.fps; const n = movie.shots.length; update(m => M.splitShot(m, it.shot.id, t)); if (movie.shots.length === n) status('Move the playhead further from the shot edges to split.', true); else selShot = it.shot.id;
  }
  let drag = null;
  function geometry() {
    const L = layout(), lanes = Math.max(1, movie.audio.length), W = Math.max(Math.ceil(L.seconds * zoom) + 80, ($('#mvtl') ? $('#mvtl').clientWidth : 300)), top = 22, shotH = 46, laneH = 24;
    return { L, W, top, shotH, laneH, Hh: top + shotH + 8 + lanes * (laneH + 4) + 6 };
  }
  function drawTimeline() {
    const cv = $('#mvcv'); if (!cv) return; const g = geometry(), L = g.L, dpr = Math.min(2, window.devicePixelRatio || 1); cv.style.width = g.W + 'px'; cv.style.height = g.Hh + 'px'; cv.width = g.W * dpr; cv.height = g.Hh * dpr;
    const x = cv.getContext('2d'); x.scale(dpr, dpr); const css = getComputedStyle(document.documentElement), fg = css.getPropertyValue('--fg') || '#eee', dim = css.getPropertyValue('--dim') || '#999', line = css.getPropertyValue('--line') || '#444', acc = css.getPropertyValue('--accent') || '#fa3';
    x.fillStyle = css.getPropertyValue('--bg') || '#111'; x.fillRect(0, 0, g.W, g.Hh); x.font = '11px system-ui'; x.textBaseline = 'middle';
    const step = zoom >= 80 ? 1 : zoom >= 30 ? 5 : 10; x.fillStyle = dim; x.strokeStyle = line;
    for (let t = 0; t <= L.seconds + 5; t += step) { const px = t * zoom + 4; x.beginPath(); x.moveTo(px, 14); x.lineTo(px, g.top); x.stroke(); x.fillText(fmt(t), px + 3, 8); }
    L.items.forEach((it, k) => {
      const px = it.start / movie.fps * zoom + 4, w = it.F / movie.fps * zoom, d = drag && drag.kind === 'shot' && drag.id === it.shot.id ? drag.dx : 0;
      x.globalAlpha = it.shot.id === selShot ? 1 : 0.78; x.fillStyle = COLORS[sceneIdx(it.shot.sceneId) % COLORS.length]; let X0 = px, WW = w; if (drag && d && drag.id === it.shot.id) { if (drag.zone === 'move') X0 += d; else if (drag.zone === 'trimL') { X0 += d; WW -= d; } else WW += d; }
      x.fillRect(X0, g.top, Math.max(4, WW), g.shotH); x.globalAlpha = 1; x.strokeStyle = it.shot.id === selShot ? acc : line; x.lineWidth = it.shot.id === selShot ? 2 : 1; x.strokeRect(X0, g.top, Math.max(4, WW), g.shotH); x.lineWidth = 1;
      x.fillStyle = '#10141a'; x.fillText((k + 1) + ' ' + it.shot.name, X0 + 5, g.top + 14); x.fillText(it.shot.type, X0 + 5, g.top + 31);
      if (it.overlap) { x.fillStyle = 'rgba(255,255,255,.35)'; x.fillRect(px, g.top, it.overlap / movie.fps * zoom, g.shotH); }
      if (it.dip) { x.fillStyle = it.dipColor === '#ffffff' ? 'rgba(255,255,255,.55)' : 'rgba(0,0,0,.55)'; x.fillRect(px, g.top, it.dip / movie.fps * zoom, g.shotH); const pv = L.items[k - 1]; if (pv) x.fillRect(px - it.dip / movie.fps * zoom, g.top, it.dip / movie.fps * zoom, g.shotH); }
    });
    movie.audio.forEach((a, i) => {
      const sp = M.audioSpan(a), y = g.top + g.shotH + 8 + i * (g.laneH + 4), d = drag && drag.kind === 'audio' && drag.id === a.id ? drag.dx : 0, px = (sp.start * zoom) + 4 + d, w = Math.max(6, sp.len * zoom);
      x.globalAlpha = a.mute ? 0.3 : a.id === selAudio ? 1 : 0.8; x.fillStyle = a.kind === 'voice' ? '#f78fb3' : a.kind === 'sfx' ? '#e5c07b' : '#4fd1c5'; x.fillRect(px, y, w, g.laneH); x.globalAlpha = 1; x.strokeStyle = a.id === selAudio ? acc : line; x.strokeRect(px, y, w, g.laneH);
      const pk = peaks.get(a.id); if (pk) { x.fillStyle = 'rgba(0,0,0,.45)'; const n = Math.floor(w); for (let q = 0; q < n; q++) { const v = pk[Math.floor(q / w * pk.length)] || 0; x.fillRect(px + q, y + g.laneH / 2 - v * g.laneH / 2, 1, Math.max(1, v * g.laneH)); } }
      x.fillStyle = '#10141a'; x.fillText(a.name, px + 4, y + 8);
    });
    const hx = cursor * zoom + 4; x.strokeStyle = acc; x.lineWidth = 2; x.beginPath(); x.moveTo(hx, 0); x.lineTo(hx, g.Hh); x.stroke(); x.lineWidth = 1;
    if (!cv._bound) { cv._bound = true; cv.addEventListener('pointerdown', down); cv.addEventListener('pointermove', move); cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', () => { drag = null; drawTimeline(); }); }
  }
  function hit(px, py) {
    const g = geometry(); if (py < g.top) return { kind: 'ruler' };
    if (py < g.top + g.shotH) for (const it of g.L.items) { const x0 = it.start / movie.fps * zoom + 4, w = it.F / movie.fps * zoom; if (px >= x0 && px <= x0 + w) { const e = Math.min(14, w / 3); return { kind: 'shot', id: it.shot.id, zone: px - x0 < e ? 'trimL' : x0 + w - px < e ? 'trimR' : 'move', x0, w }; } }
    for (let i = 0; i < movie.audio.length; i++) { const sp = M.audioSpan(movie.audio[i]), y = g.top + g.shotH + 8 + i * (g.laneH + 4); if (py >= y && py <= y + g.laneH && px >= sp.start * zoom + 4 && px <= sp.end * zoom + 4) return { kind: 'audio', id: movie.audio[i].id, zone: 'move' }; }
    return { kind: 'none' };
  }
  const pos = e => { const r = e.target.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  function down(e) { const [px, py] = pos(e), h0 = hit(px, py); e.target.setPointerCapture(e.pointerId);
    if (h0.kind === 'ruler' || h0.kind === 'none') { cursor = Math.max(0, (px - 4) / zoom); drag = null; drawTimeline(); const c = document.querySelector('#mvbody .cbar .dim'); if (c) c.textContent = 'Playhead ' + fmt(cursor) + ' · frame ' + Math.round(cursor * movie.fps); return; }
    if (h0.kind === 'shot') { selShot = h0.id; selAudio = null; } else { selAudio = h0.id; selShot = null; } drag = Object.assign({ x: px, dx: 0, moved: false }, h0); drawTimeline(); }
  function move(e) { if (!drag) return; const [px] = pos(e); drag.dx = px - drag.x; if (Math.abs(drag.dx) > 4) drag.moved = true; drawTimeline(); }
  function up(e) {
    const d = drag; drag = null; if (!d) return; if (!d.moved) { renderBody(); return; } const secs = d.dx / zoom;
    if (d.kind === 'shot') {
      const i = movie.shots.findIndex(s => s.id === d.id);
      if (d.zone === 'move') { const L = layout(); const center = L.items[i].start / movie.fps * zoom + L.items[i].F / movie.fps * zoom / 2 + d.dx; let to = 0; L.items.forEach((it, k) => { if (k !== i && it.start / movie.fps * zoom + it.F / movie.fps * zoom / 2 < center) to = k + (k < i ? 1 : 0); }); if (center < L.items[0].start / movie.fps * zoom) to = 0; update(m => M.moveShot(m, d.id, to)); }
      else update(m => { const s = m.shots.find(q => q.id === d.id); if (d.zone === 'trimL') s.t0 = Math.max(0, Math.min(s.t1 - 0.1, s.t0 + secs * s.speed)); else s.t1 = Math.max(s.t0 + 0.1, s.t1 + secs * s.speed); return m; });
    } else update(m => { const a = m.audio.find(q => q.id === d.id); a.start = Math.max(0, Math.round((a.start + secs) * 10) / 10); return m; });
  }
  async function previewFrame() {
    const pc = $('#mvprev'); if (!pc) return; const f = Math.round(cursor * movie.fps), L = layout(); if (f >= L.total) return status('The playhead is past the end of the movie.', true);
    const w = 320, hh = Math.max(2, Math.round(w * movie.h / movie.w / 2) * 2); pc.width = w; pc.height = hh; const x = pc.getContext('2d'); status('Rendering preview…');
    try { await X.render(Object.assign({}, env, { store: X.memStore(), png: async c => { x.drawImage(c, 0, 0, w, hh); return new Uint8Array(1); } }), { id: 'preview', fmt: 'png', w, h: hh, fps: movie.fps, from: f, to: f + 1, audio: false }, movie, {}); status('Preview of frame ' + f + ' (it opens each scene briefly; your editor view is restored).'); }
    catch (e) { status('Preview failed: ' + (e && e.message || e), true); }
  }

  /* ---------- Audio ---------- */
  function audioTab() {
    const root = h('div', { class: 'mvpage' }), total = M.audioBytes(movie);
    root.append(h('div', { class: 'cbar' }, h('label', { class: 'mvfile' }, 'Add sound file', h('input', { type: 'file', accept: 'audio/*', hidden: true, onchange: e => { const f = e.target.files[0]; e.target.value = ''; if (f) addFile(f); } })),
      rec ? btn('■ Stop recording', stopRec, 'bad') : btn('● Record voice-over', startRec, '', !A.canRecord()), btn(playing ? '■ Stop' : '▶ Play mix', playing ? stopPlay : playMix, '', !movie.audio.length)),
      h('p', { class: 'dim' }, (movie.audio.length ? movie.audio.length + ' clips · ' : 'No sound yet · ') + (total / 1048576).toFixed(1) + ' of ' + (M.LIMITS.audioBytes / 1048576) + ' MB used. Sound is stored inside the project backup, so keep clips short or compressed (MP3/M4A/OGG).' + (A.canRecord() ? '' : ' Recording needs microphone support, which this browser does not offer.')));
    movie.audio.forEach(a => {
      const open = selAudio === a.id, card = h('div', { class: 'mvshot' + (open ? ' open' : '') }, h('div', { class: 'mvhead', onclick: () => { selAudio = open ? null : a.id; renderBody(); } }, h('span', { class: 'mvnum', style: 'background:' + (a.kind === 'voice' ? '#f78fb3' : a.kind === 'sfx' ? '#e5c07b' : '#4fd1c5') }, a.kind[0].toUpperCase()), h('b', null, a.name), h('span', { class: 'dim' }, ' ' + fmt(a.dur) + (a.mute ? ' · muted' : ''))));
      if (open) { const up = (k, v) => update(m => { m.audio.find(q => q.id === a.id)[k] = v; return m; });
        card.append(h('div', { class: 'mvgrid' }, field('Name', h('input', { value: a.name, maxlength: 80, onchange: e => up('name', e.target.value) })), field('Type', selIn([['music', 'Music'], ['voice', 'Voice-over'], ['sfx', 'Sound effect']], a.kind, v => up('kind', v))),
          field('Starts at (s)', numIn(a.start, 0, 3600, 0.1, v => up('start', v))), field('Volume', numIn(a.gain, 0, 4, 0.05, v => up('gain', v))), field('Trim start (s)', numIn(a.trim0, 0, a.dur, 0.1, v => up('trim0', v))), field('Trim end (s, 0 = all)', numIn(a.trim1, 0, a.dur, 0.1, v => up('trim1', v))),
          field('Fade in (s)', numIn(a.fadeIn, 0, 30, 0.1, v => up('fadeIn', v))), field('Fade out (s)', numIn(a.fadeOut, 0, 30, 0.1, v => up('fadeOut', v))),
          field('Mute', h('input', { type: 'checkbox', checked: a.mute, onchange: e => up('mute', e.target.checked) })), field('Solo', h('input', { type: 'checkbox', checked: a.solo, onchange: e => up('solo', e.target.checked) }))),
          h('div', { class: 'cbar' }, btn('Start at playhead', () => up('start', cursor)), btn('Delete', () => { if (confirm('Delete "' + a.name + '"?')) { update(m => (m.audio = m.audio.filter(q => q.id !== a.id), m)); selAudio = null; renderBody(); } }, 'bad'))); }
      root.append(card);
    }); return root;
  }
  async function pcmOf(a) { if (pcmCache.has(a.id)) return pcmCache.get(a.id); const d = await A.decode(A.fromB64(a.data)); pcmCache.set(a.id, d); if (pcmCache.size > 6) pcmCache.delete(pcmCache.keys().next().value); return d; }
  async function addClip(u8, mime, name, kind, start) {
    if (movie.audio.length >= M.LIMITS.audio) return status('At most ' + M.LIMITS.audio + ' sound clips.', true);
    if (M.audioBytes(movie) + u8.length > M.LIMITS.audioBytes) return status('Not enough room: sound is limited to ' + (M.LIMITS.audioBytes / 1048576) + ' MB per project. Use a shorter or more compressed file.', true);
    let d; try { d = await A.decode(u8); } catch (e) { return status('This browser could not read that sound file (' + (e && e.message || e) + '). Try MP3, M4A, OGG or WAV.', true); }
    const clip = M.normAudio({ kind, name: name.slice(0, 80), dur: d.dur, mime, data: A.toB64(u8), start }, movie.audio.length); pcmCache.set(clip.id, d); peaks.set(clip.id, A.peaks(d.pcm[0], 400));
    update(m => (m.audio.push(clip), m)); selAudio = clip.id; renderBody(); status('Added “' + clip.name + '” (' + fmt(d.dur) + ').');
  }
  async function addFile(f) { if (f.size > M.LIMITS.audioBytes) return status('That file is larger than ' + (M.LIMITS.audioBytes / 1048576) + ' MB.', true); addClip(new Uint8Array(await f.arrayBuffer()), f.type, f.name.replace(/\.[^.]+$/, ''), 'music', 0); }
  async function startRec() { try { rec = await A.record(); status('Recording… speak now. The voice-over will start at the playhead (' + fmt(cursor) + ').'); recStart = cursor; renderBody(); } catch (e) { rec = null; status(e && e.name === 'NotAllowedError' ? 'Microphone permission was denied. Allow it in the browser’s site settings.' : String(e && e.message || e), true); } }
  let recStart = 0;
  async function stopRec() { const r = rec; rec = null; try { const out = await r.stop(); await addClip(out.u8, out.mime, 'Voice-over ' + (movie.audio.filter(a => a.kind === 'voice').length + 1), 'voice', recStart); } catch (e) { status('Recording failed: ' + (e && e.message || e), true); } renderBody(); }
  async function playMix() {
    try { status('Mixing…'); const L = layout(), secs = Math.min(120, Math.max(L.seconds, M.audioEnd(movie)) || 1), clips = []; for (const a of M.activeAudio(movie)) { const d = await pcmOf(a); clips.push(Object.assign({}, a, { pcm: d.pcm, rate: d.rate })); }
      const m = A.mix(clips, { rate: 44100, seconds: secs }); const AC = window.AudioContext || window.webkitAudioContext, ctx = new AC(), buf = ctx.createBuffer(2, m.L.length, 44100); buf.copyToChannel(m.L, 0); buf.copyToChannel(m.R, 1);
      const src = ctx.createBufferSource(); src.buffer = buf; src.connect(ctx.destination); src.onended = () => { if (playing && playing.src === src) stopPlay(); }; src.start(0, Math.min(cursor, secs - 0.1)); playing = { ctx, src }; status('Playing the audio mix (video is not shown here).'); renderBody(); }
    catch (e) { status('Could not play: ' + (e && e.message || e), true); }
  }
  function stopPlay() { if (!playing) return; try { playing.src.stop(); } catch (e) {} try { playing.ctx.close(); } catch (e) {} playing = null; if (tab === 'audio') renderBody(); }

  /* ---------- Render & queue ---------- */
  const ui = { fmt: 'mp4', size: 'movie', fps: 0, q: 6e6, alpha: false, audio: true, from: 0, to: 0, name: '' };
  function renderTab() {
    const root = h('div', { class: 'mvpage' }), job = jobFromUi();
    root.append(h('div', { class: 'mvbox' }, h('b', null, 'New render'), h('div', { class: 'mvgrid' },
      field('Format', selIn([['mp4', 'MP4 video (H.264 + AAC sound)'], ['png', 'PNG images (ZIP files)'], ['webm', 'WebM video (no sound)'], ['wav', 'Sound only (WAV)']], ui.fmt, v => { ui.fmt = v; if (v !== 'png') ui.alpha = false; renderBody(); })),
      field('Size', selIn([['movie', movie.w + '×' + movie.h + ' (movie size)'], ['half', Math.round(movie.w / 2 / 2) * 2 + '×' + Math.round(movie.h / 2 / 2) * 2 + ' (half)'], ['hd', 'Longest side 1280'], ['fhd', 'Longest side 1920']], ui.size, v => { ui.size = v; renderBody(); })),
      field('Frame rate', selIn([[0, movie.fps + ' (movie)'], 12, 24, 30, 60], ui.fps, v => { ui.fps = +v; renderBody(); })),
      field('Quality', selIn([[2.5e6, 'Small file'], [6e6, 'Balanced'], [12e6, 'High']], ui.q, v => { ui.q = +v; })),
      ui.fmt === 'png' ? field('Transparent background', h('input', { type: 'checkbox', checked: ui.alpha, onchange: e => { ui.alpha = e.target.checked; renderBody(); } })) : null,
      ui.fmt === 'mp4' || ui.fmt === 'wav' ? field('Include sound', h('input', { type: 'checkbox', checked: ui.audio, onchange: e => { ui.audio = e.target.checked; } })) : null,
      field('From frame', numIn(ui.from, 0, 1e6, 1, v => { ui.from = v; })), field('To frame (0 = end)', numIn(ui.to, 0, 1e6, 1, v => { ui.to = v; })),
      field('Name', h('input', { value: ui.name, placeholder: 'Render ' + (movie.queue.length + 1), maxlength: 60, onchange: e => { ui.name = e.target.value; } }))),
      h('div', { id: 'mvcheck' }), h('div', { class: 'cbar' }, btn('Check', runCheck), btn('Add to queue', addJob), btn(queue && queue.isRunning() ? 'Running…' : '▶ Start queue', startQueue, 'on', queue && queue.isRunning()),
        btn('Pause', () => queue.pause(), '', !(queue && queue.isRunning())), btn('Cancel current', () => { if (confirm('Cancel the running render and delete its progress?')) queue.cancel(); }, 'bad', !(queue && queue.isRunning())))));
    root.append(h('p', { class: 'dim' }, 'Keep this screen open while rendering. Rendering saves its progress every few seconds of video, so a paused or interrupted MP4/PNG render continues where it stopped. Opening scenes while rendering clears the editor’s undo history.'));
    if (!movie.queue.length) root.append(h('p', { class: 'dim' }, 'The queue is empty.'));
    movie.queue.forEach(j => root.append(jobCard(j))); return root;
  }
  function jobFromUi() {
    let w = movie.w, hh = movie.h; if (ui.size === 'half') { w = Math.round(w / 4) * 2; hh = Math.round(hh / 4) * 2; } else if (ui.size === 'hd' || ui.size === 'fhd') { const long = ui.size === 'hd' ? 1280 : 1920, k = long / Math.max(w, hh); w = Math.round(w * k / 2) * 2; hh = Math.round(hh * k / 2) * 2; }
    return { name: ui.name || 'Render ' + (movie.queue.length + 1), fmt: ui.fmt, w, h: hh, fps: ui.fps || movie.fps, bitrate: ui.q, alpha: ui.alpha, audio: ui.audio, from: ui.from, to: ui.to };
  }
  async function runCheck() { const box = $('#mvcheck'); box.replaceChildren(h('span', { class: 'dim' }, 'Checking…')); await refreshScenes(); const j = M.normJob(jobFromUi(), 0); let r; try { r = await X.preflight(env, movie, j, scenes); } catch (e) { r = { errors: [String(e && e.message || e)], warnings: [], info: {} }; }
    box.replaceChildren(...r.errors.map(e => h('div', { class: 'bad' }, '✗ ' + e)), ...r.warnings.map(e => h('div', { class: 'warn' }, '! ' + e)), h('div', { class: r.errors.length ? 'bad' : 'dim' }, r.errors.length ? 'Fix the problems above first.' : '✓ Ready: ' + (r.info.frames || 0) + ' frames, ' + fmt(r.info.seconds || 0) + ', about ' + Math.max(1, Math.round((r.info.estBytes || 0) / 1048576)) + ' MB.')); return r; }
  async function addJob() { const r = await runCheck(); if (r.errors.length) return; if (movie.queue.length >= M.LIMITS.jobs) return status('The queue is full. Remove finished jobs first.', true); update(m => (m.queue.push(M.newJob(m, jobFromUi())), m)); status('Added to the queue.'); }
  async function startQueue() { if (!queue || queue.isRunning()) return; if (!movie.queue.some(j => j.status === 'queued')) return status('Nothing is waiting in the queue. Tap “Add to queue” first.', true); await refreshScenes(); await lockScreen(); renderBody(); try { await queue.start(); } finally { unlockScreen(); await loadResults(); renderBody(); } }
  async function lockScreen() { try { if (navigator.wakeLock) { wake = await navigator.wakeLock.request('screen'); } } catch (e) { wake = null; } }
  function unlockScreen() { try { if (wake) wake.release(); } catch (e) {} wake = null; }
  document.addEventListener('visibilitychange', async () => { if (!document.hidden && queue && queue.isRunning()) await lockScreen(); });
  function jobCard(j) {
    const run = queue && queue.runningId() === j.id, p = run ? (prog[j.id] || 0) : j.progress, files = results[j.id] || [];
    const card = h('div', { class: 'mvshot job ' + j.status }, h('div', { class: 'mvhead' }, h('b', null, j.name), h('span', { class: 'dim' }, ' ' + j.fmt.toUpperCase() + ' ' + j.w + '×' + j.h + ' @' + j.fps + ' · ' + (run ? 'rendering' : j.status))),
      h('progress', { max: 1, value: run ? p : (j.status === 'done' ? 1 : (j.doneFrames && j.status !== 'queued' ? p : 0)), id: 'pg-' + j.id }), h('div', { class: 'dim', id: 'pt-' + j.id }, run ? (prog[j.id + ':t'] || '') : ''));
    if (j.status === 'error') card.append(h('div', { class: 'bad' }, j.error)); if (j.note) card.append(h('div', { class: 'warn' }, j.note));
    const bar = h('div', { class: 'cbar' }); if (j.status === 'paused' || j.status === 'canceled' || j.status === 'error') bar.append(btn(j.status === 'paused' ? 'Resume' : 'Retry', () => { if (queue.isRunning()) update(m => M.setJob(m, j.id, { status: 'queued' }), true); else { queue.resume(j.id).then(async () => { unlockScreen(); await loadResults(); renderBody(); }); lockScreen(); renderBody(); } }));
    if (j.status === 'done') for (const f of files) bar.append(btn('Download ' + (files.length > 1 ? f.name.replace(/^.*_frames_/, '') : f.name) + ' (' + (f.blob.size / 1048576).toFixed(1) + ' MB)', () => download(f.name, f.blob), 'on'));
    if (j.status === 'done' && !files.length) bar.append(h('span', { class: 'warn' }, 'The finished file is no longer stored on this device; render again.'));
    if (!run) bar.append(btn('Remove', async () => { if (confirm('Remove "' + j.name + '" and its stored files?')) { await queue.remove(j.id); delete results[j.id]; renderBody(); } }, 'bad')); card.append(bar); return card;
  }
  function updateProg(id) { const p = $('#pg-' + id); if (p) p.value = prog[id] || 0; const t = $('#pt-' + id); if (t) { if (!started[id]) started[id] = Date.now(); const f = prog[id] || 0, el = (Date.now() - started[id]) / 1000; t.textContent = (prog[id + ':t'] || '') + ' — ' + Math.round(f * 100) + '%' + (f > 0.03 && el > 3 ? ' · about ' + fmt(el / f - el) + ' left' : ''); } }
  function download(name, blob) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); }

  function bind() { const b = $('#pmovie'); if (b) b.onclick = () => { const p = $('#panel'); if (p && p.open) p.close(); open(); }; }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bind); else bind();
  window.MovieUI = { open, close, _state: () => ({ movie, scenes }) };
})();
