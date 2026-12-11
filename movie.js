/* movie.js — Phase 10: movie data model (pure, no DOM, no three.js).
   Shots/storyboard, timeline layout with dissolve/dip transitions, frame mapping,
   resume segmentation, audio clip + render-queue records, validation.
   Browser: window.MovieModel   Node: module.exports */
(function (root) {
  'use strict';
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const num = (v, d) => (typeof v === 'number' && isFinite(v)) ? v : d;
  const int = (v, d) => Math.round(num(v, d));
  const str = (v, d, n) => (typeof v === 'string' ? v : d).slice(0, n || 200);
  const hex = (v, d) => (typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v)) ? v.toLowerCase() : d;
  let seq = 0;
  const uid = p => p + Date.now().toString(36) + (seq++).toString(36) + Math.floor(Math.random() * 1296).toString(36);
  const clone = o => JSON.parse(JSON.stringify(o));

  const SHOT_TYPES = ['wide', 'medium', 'close', 'detail', 'over', 'aerial', 'pov', 'other'];
  const TRANS = ['cut', 'dissolve', 'dipblack', 'dipwhite'];
  const AUDIO_KINDS = ['music', 'voice', 'sfx'];
  const JOB_STATES = ['queued', 'running', 'paused', 'done', 'error', 'canceled'];
  const FORMATS = ['mp4', 'webm', 'png', 'wav'];
  const LIMITS = { shots: 200, audio: 24, jobs: 30, audioBytes: 12 * 1024 * 1024, maxFrames: 60 * 60 * 30, maxSide: 3840, noteLen: 600 };

  function normTrans(t) {
    t = t || {}; const type = TRANS.includes(t.type) ? t.type : 'cut';
    return { type, dur: type === 'cut' ? 0 : clamp(num(t.dur, 1), 0.1, 10) };
  }
  function normShot(s, i) {
    s = s || {}; let t0 = Math.max(0, num(s.t0, 0)), t1 = num(s.t1, t0 + 1);
    if (t1 < t0 + 0.04) t1 = t0 + 0.04;
    return {
      id: str(s.id, '', 40) || uid('s'), sceneId: str(s.sceneId, '', 80), name: str(s.name, 'Shot ' + (i + 1), 80), note: str(s.note, '', LIMITS.noteLen),
      type: SHOT_TYPES.includes(s.type) ? s.type : 'wide', cam: int(s.cam, -1) < 0 ? -1 : int(s.cam, -1),
      t0, t1, speed: clamp(num(s.speed, 1), 0.1, 8), trans: normTrans(s.trans)
    };
  }
  function normAudio(a, i) {
    a = a || {}; const dur = Math.max(0, num(a.dur, 0));
    return {
      id: str(a.id, '', 40) || uid('a'), kind: AUDIO_KINDS.includes(a.kind) ? a.kind : 'music', name: str(a.name, 'Audio ' + (i + 1), 80),
      start: Math.max(0, num(a.start, 0)), trim0: Math.max(0, num(a.trim0, 0)), trim1: Math.max(0, num(a.trim1, 0)),
      gain: clamp(num(a.gain, 1), 0, 4), fadeIn: clamp(num(a.fadeIn, 0), 0, 30), fadeOut: clamp(num(a.fadeOut, 0), 0, 30), mute: !!a.mute, solo: !!a.solo,
      dur, mime: str(a.mime, '', 60), data: typeof a.data === 'string' ? a.data : ''
    };
  }
  function normJob(j, i) {
    j = j || {}; const st = JOB_STATES.includes(j.status) ? j.status : 'queued';
    return {
      id: str(j.id, '', 40) || uid('j'), name: str(j.name, 'Render ' + (i + 1), 80), status: st === 'running' ? 'paused' : st,
      fmt: FORMATS.includes(j.fmt) ? j.fmt : 'mp4', w: clamp(int(j.w, 1280), 16, LIMITS.maxSide), h: clamp(int(j.h, 720), 16, LIMITS.maxSide), fps: clamp(int(j.fps, 24), 1, 60),
      bitrate: clamp(num(j.bitrate, 6e6), 2e5, 8e7), alpha: !!j.alpha, audio: j.audio !== false, from: Math.max(0, int(j.from, 0)), to: Math.max(0, int(j.to, 0)),
      progress: clamp(num(j.progress, 0), 0, 1), doneFrames: Math.max(0, int(j.doneFrames, 0)), error: str(j.error, '', 300), note: str(j.note, '', 300),
      resultName: str(j.resultName, '', 120), resultBytes: Math.max(0, num(j.resultBytes, 0)), createdAt: num(j.createdAt, 0)
    };
  }
  function normalize(m) {
    m = (m && typeof m === 'object') ? m : {};
    const out = {
      v: 1, name: str(m.name, 'Movie', 80), fps: clamp(int(m.fps, 24), 1, 60), w: clamp(int(m.w, 1280), 16, LIMITS.maxSide), h: clamp(int(m.h, 720), 16, LIMITS.maxSide),
      fadeIn: clamp(num(m.fadeIn, 0), 0, 10), fadeOut: clamp(num(m.fadeOut, 0), 0, 10), fadeColor: hex(m.fadeColor, '#000000'),
      bg: m.bg === null || m.bg === undefined ? null : hex(m.bg, null),
      shots: (Array.isArray(m.shots) ? m.shots : []).slice(0, LIMITS.shots).map(normShot),
      audio: (Array.isArray(m.audio) ? m.audio : []).slice(0, LIMITS.audio).map(normAudio),
      queue: (Array.isArray(m.queue) ? m.queue : []).slice(0, LIMITS.jobs).map(normJob)
    };
    out.w -= out.w % 2; out.h -= out.h % 2;
    const seen = new Set(); for (const list of [out.shots, out.audio, out.queue]) for (const it of list) { while (seen.has(it.id)) it.id = uid('x'); seen.add(it.id); }
    return out;
  }
  const empty = () => normalize({});
  const isEmpty = m => !m || (!m.shots.length && !m.audio.length && !m.queue.length);
  function audioBytes(m) { let n = 0; for (const a of m.audio) n += Math.floor(a.data.length * 0.75); return n; }

  /* ---------- storyboard operations (return a new movie, never mutate) ---------- */
  function addShot(m, shot, at) { m = clone(m); if (m.shots.length >= LIMITS.shots) throw new Error('At most ' + LIMITS.shots + ' shots'); const s = normShot(Object.assign({}, shot, { id: '' }), m.shots.length); const i = at == null ? m.shots.length : clamp(at, 0, m.shots.length); m.shots.splice(i, 0, s); return normalize(m); }
  function removeShot(m, id) { m = clone(m); m.shots = m.shots.filter(s => s.id !== id); return normalize(m); }
  function moveShot(m, id, to) { m = clone(m); const i = m.shots.findIndex(s => s.id === id); if (i < 0) return m; const [s] = m.shots.splice(i, 1); m.shots.splice(clamp(to, 0, m.shots.length), 0, s); return normalize(m); }
  function duplicateShot(m, id) { m = clone(m); const i = m.shots.findIndex(s => s.id === id); if (i < 0 || m.shots.length >= LIMITS.shots) return m; const c = Object.assign(clone(m.shots[i]), { id: '', name: m.shots[i].name + ' copy' }); m.shots.splice(i + 1, 0, c); return normalize(m); }
  function updateShot(m, id, patch) { m = clone(m); const i = m.shots.findIndex(s => s.id === id); if (i < 0) return m; const p = Object.assign({}, m.shots[i], patch, { id }); if (patch && patch.trans) p.trans = Object.assign({}, m.shots[i].trans, patch.trans); m.shots[i] = p; return normalize(m); }
  /* split at a source time strictly inside the shot: two shots, the second starts with a cut */
  function splitShot(m, id, srcT) {
    m = clone(m); const i = m.shots.findIndex(s => s.id === id); if (i < 0) return m; const s = m.shots[i];
    if (!(srcT > s.t0 + 0.04 && srcT < s.t1 - 0.04) || m.shots.length >= LIMITS.shots) return m;
    const b = Object.assign(clone(s), { id: '', t0: srcT, name: s.name + ' B', trans: { type: 'cut', dur: 0 } }); s.t1 = srcT; s.name = s.name + ' A'; m.shots.splice(i + 1, 0, b); return normalize(m);
  }
  function trimShot(m, id, t0, t1) { return updateShot(m, id, { t0, t1 }); }

  /* ---------- timeline layout (everything in integer frames) ----------
     opts.maxOverlap: maximum dissolve length in frames (memory cap in the exporter). */
  function layout(m, opts) {
    opts = opts || {}; const fps = m.fps, maxOv = opts.maxOverlap > 0 ? Math.floor(opts.maxOverlap) : 1e9;
    const items = []; let pos = 0, prev = null;
    m.shots.forEach((s, k) => {
      const F = Math.max(1, Math.round((s.t1 - s.t0) / s.speed * fps)); let ov = 0, dip = 0, dipColor = null;
      if (prev) {
        const want = Math.round(s.trans.dur * fps);
        if (s.trans.type === 'dissolve') ov = clamp(Math.min(want, maxOv, Math.floor(prev.F / 2), Math.floor(F / 2)), 0, 1e9);
        else if (s.trans.type === 'dipblack' || s.trans.type === 'dipwhite') { dip = Math.min(Math.floor(want / 2), Math.floor(prev.F / 2), Math.floor(F / 2)); dipColor = s.trans.type === 'dipwhite' ? '#ffffff' : '#000000'; }
        pos -= ov;
      }
      const it = { k, shot: s, start: pos, F, overlap: ov, dip, dipColor }; items.push(it); pos += F; prev = it;
    });
    const total = pos, items2 = items;
    return { fps, total, seconds: total / fps, items: items2, fadeIn: Math.round(m.fadeIn * fps), fadeOut: Math.round(m.fadeOut * fps), fadeColor: m.fadeColor, bg: m.bg };
  }
  const srcTime = (it, j) => Math.min(it.shot.t1, it.shot.t0 + j * it.shot.speed / (it.fps || 0 || 1));
  /* info for one output frame i:
     { i, a:{k,shot,j,t}, b:{...}|null, mix (0..1 weight of b), fade:{amt,color}|null }  */
  function frameInfo(L, i) {
    if (i < 0 || i >= L.total || !L.items.length) return null;
    let k = -1; for (let q = L.items.length - 1; q >= 0; q--) if (L.items[q].start <= i) { k = q; break; }
    const it = L.items[k], lay = (x, j) => ({ k: x.k, shotId: x.shot.id, sceneId: x.shot.sceneId, cam: x.shot.cam, j, t: Math.min(x.shot.t1, x.shot.t0 + j * x.shot.speed / L.fps) });
    let a, b = null, mix = 0, fade = null;
    const j = i - it.start;
    if (it.overlap && j < it.overlap) { a = lay(L.items[k - 1], i - L.items[k - 1].start); b = lay(it, j); mix = (j + 1) / (it.overlap + 1); }
    else a = lay(it, j);
    const nx = L.items[k + 1];
    if (it.dip && j < it.dip) fade = { amt: 1 - (j + 1) / (it.dip + 1), color: it.dipColor };
    else if (nx && nx.dip && j >= it.F - nx.dip && !(nx.overlap)) fade = { amt: (j - (it.F - nx.dip) + 1) / (nx.dip + 1), color: nx.dipColor };
    if (L.fadeIn && i < L.fadeIn) { const amt = 1 - (i + 1) / (L.fadeIn + 1); if (!fade || amt > fade.amt) fade = { amt, color: L.fadeColor }; }
    if (L.fadeOut && i >= L.total - L.fadeOut) { const amt = (i - (L.total - L.fadeOut) + 1) / (L.fadeOut + 1); if (!fade || amt > fade.amt) fade = { amt, color: L.fadeColor }; }
    return { i, a, b, mix, fade };
  }
  /* blocks: the exporter's work units — a single frame, or a whole dissolve overlap rendered together */
  function blocks(L, from, to) {
    const out = []; to = Math.min(to == null ? L.total : to, L.total); let i = Math.max(0, from || 0);
    while (i < to) {
      const info = frameInfo(L, i);
      if (info.b) { let e = i; while (e < to && frameInfo(L, e).b && frameInfo(L, e).b.shotId === info.b.shotId) e++; out.push({ from: i, to: e, dissolve: true }); i = e; }
      else { out.push({ from: i, to: i + 1, dissolve: false }); i++; }
    }
    return out;
  }
  /* resume segments: each starts on a fresh key frame; never cuts strictly inside a dissolve block */
  function segments(L, perSeg, from, to) {
    perSeg = Math.max(1, Math.floor(perSeg)); from = Math.max(0, from || 0); to = Math.min(to || L.total, L.total);
    const forbidden = []; for (const it of L.items) if (it.overlap > 1) forbidden.push([it.start, it.start + it.overlap]);
    const bad = c => forbidden.some(([a, b]) => c > a && c < b);
    const cuts = []; let s = from;
    while (s < to) {
      let e = Math.min(to, s + perSeg);
      if (e < to) { while (e < to && bad(e)) e++; }
      cuts.push({ from: s, to: e }); s = e;
    }
    return cuts;
  }
  /* A/B pixel bookkeeping for dissolve memory */
  const maxOverlapFor = (w, h, capBytes) => Math.max(0, Math.floor((capBytes || 96e6) / (w * h * 4)));

  /* ---------- audio placement on the movie timeline ---------- */
  function audioSpan(a) { const len = a.trim1 > a.trim0 ? a.trim1 - a.trim0 : Math.max(0, a.dur - a.trim0); return { start: a.start, len, end: a.start + len }; }
  function audioEnd(m) { let e = 0; for (const a of m.audio) if (!a.mute) e = Math.max(e, audioSpan(a).end); return e; }
  function activeAudio(m) { const solo = m.audio.some(a => a.solo && !a.mute); return m.audio.filter(a => !a.mute && (!solo || a.solo)); }

  /* ---------- validation against the project's scenes ----------
     scenes: [{id,name,dur}]  — returns {errors:[], warnings:[]} */
  function validate(m, scenes) {
    const errors = [], warnings = []; const byId = new Map((scenes || []).map((s, i) => [s.id, { s, i }]));
    if (!m.shots.length) errors.push('The movie has no shots.');
    m.shots.forEach((s, i) => {
      const tag = 'Shot ' + (i + 1) + ' (' + s.name + ')'; const hit = s.sceneId ? byId.get(s.sceneId) : (scenes && scenes.length === 1 ? { s: scenes[0], i: 0 } : null);
      if (!hit) { errors.push(tag + ': its scene no longer exists.'); return; }
      if (hit.s.dur > 0 && s.t0 >= hit.s.dur) errors.push(tag + ': starts at ' + s.t0.toFixed(2) + 's but the scene is only ' + hit.s.dur.toFixed(2) + 's long.');
      else if (hit.s.dur > 0 && s.t1 > hit.s.dur + 1e-6) warnings.push(tag + ': ends after the scene (' + hit.s.dur.toFixed(2) + 's); the last frame will be held.');
    });
    const L = layout(m); if (L.total > LIMITS.maxFrames) errors.push('The movie is longer than the ' + LIMITS.maxFrames + ' frame limit.');
    if (audioBytes(m) > LIMITS.audioBytes) errors.push('Audio is larger than ' + (LIMITS.audioBytes / 1048576) + ' MB.');
    if (audioEnd(m) > L.seconds + 0.05 && L.total) warnings.push('Some audio runs past the end of the movie and will be cut.');
    return { errors, warnings };
  }
  function resolveScene(shot, scenes) { if (shot.sceneId) { const i = scenes.findIndex(s => s.id === shot.sceneId); if (i >= 0) return i; } return scenes.length === 1 ? 0 : -1; }

  function newJob(m, over) { return normJob(Object.assign({ w: m.w, h: m.h, fps: m.fps, createdAt: Date.now() }, over), m.queue.length); }
  function setJob(m, id, patch) { m = clone(m); const i = m.queue.findIndex(j => j.id === id); if (i < 0) return m; m.queue[i] = normJob(Object.assign({}, m.queue[i], patch, { id }), i); return m; }
  const nextJob = m => m.queue.find(j => j.status === 'queued') || null;

  root.MovieModel = { LIMITS, SHOT_TYPES, TRANS, FORMATS, normalize, empty, isEmpty, audioBytes, addShot, removeShot, moveShot, duplicateShot, updateShot, splitShot, trimShot,
    layout, frameInfo, blocks, segments, maxOverlapFor, audioSpan, audioEnd, activeAudio, validate, resolveScene, newJob, setJob, nextJob, normShot, normAudio, normJob, uid, clone };
  if (typeof module !== 'undefined') module.exports = root.MovieModel;
})(typeof window !== 'undefined' ? window : globalThis);
