/* movieexport.js — Phase 10: renders the movie (all shots, transitions, audio) to MP4 / PNG-ZIP / WebM / WAV.
   Everything the browser provides is injected through `env`, so the pipeline is testable without a GPU.
   Browser: window.MovieExport   Node: module.exports */
(function (root) {
  'use strict';
  class Stopped extends Error { constructor(kind) { super(kind === 'pause' ? 'Paused' : 'Cancelled'); this.kind = kind; } }
  const even = n => n - (n % 2);
  function fnv(str, h) { h = h || 0x811c9dc5; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h >>> 0; }

  /* ---------- H.264 profile/level choice ---------- */
  function codecCandidates(w, h, fps) {
    const mb = Math.ceil(w / 16) * Math.ceil(h / 16), mbps = mb * fps;
    const lv = [[0x1F, 3600, 108000], [0x28, 8192, 245760], [0x2A, 8704, 522240], [0x32, 22080, 589824], [0x33, 36864, 983040], [0x34, 36864, 2073600]].find(l => mb <= l[1] && mbps <= l[2]) || [0x34];
    const L = lv[0].toString(16).toUpperCase().padStart(2, '0');
    return ['avc1.6400' + L, 'avc1.4D00' + L, 'avc1.42E0' + L];
  }
  async function pickEncoder(env, w, h, fps, bitrate) {
    if (!env.VideoEncoder || !env.VideoFrame) throw new Error('This browser has no WebCodecs video encoder.');
    const tried = [];
    for (const codec of codecCandidates(w, h, fps)) {
      try { const cfg = { codec, width: w, height: h, bitrate, framerate: fps, latencyMode: 'realtime' }; const r = await env.VideoEncoder.isConfigSupported(cfg); if (r && r.supported) return cfg; tried.push(codec); }
      catch (e) { tried.push(codec + ' (' + (e && e.message || e) + ')'); }
    }
    throw new Error('No H.264 encoder on this device for ' + w + '×' + h + ' at ' + fps + ' fps (tried ' + tried.join(', ') + '). Try a smaller size.');
  }

  /* ---------- alpha by difference matting: render on black and on white ----------
     C_black = C·a ; C_white = C·a + (1-a)·255  ⇒  a = 1 − (W−B)/255, C = B/a   (RGBA, 8 bit) */
  function matte(blk, wht, out) {
    for (let i = 0; i < blk.length; i += 4) {
      const d = ((wht[i] - blk[i]) + (wht[i + 1] - blk[i + 1]) + (wht[i + 2] - blk[i + 2])) / 3, a = Math.min(1, Math.max(0, 1 - d / 255));
      if (a < 0.002) { out[i] = out[i + 1] = out[i + 2] = out[i + 3] = 0; continue; }
      out[i] = Math.min(255, Math.round(blk[i] / a)); out[i + 1] = Math.min(255, Math.round(blk[i + 1] / a)); out[i + 2] = Math.min(255, Math.round(blk[i + 2] / a)); out[i + 3] = Math.round(a * 255);
    }
    return out;
  }

  /* ---------- storage for resume + finished files (IndexedDB, separate DB so the project DB is never touched) ---------- */
  function memStore() {
    const segs = new Map(), res = new Map();
    return {
      async putSeg(r) { segs.set(r.job + ':' + r.idx, r); }, async getSegs(job) { return [...segs.values()].filter(r => r.job === job); },
      async putResult(job, name, blob) { res.set(job + ':' + name, { job, name, blob }); }, async getResults(job) { return [...res.values()].filter(r => r.job === job); },
      async clearJob(job) { for (const k of [...segs.keys()]) if (k.startsWith(job + ':')) segs.delete(k); }, async clearResults(job) { for (const k of [...res.keys()]) if (k.startsWith(job + ':')) res.delete(k); }
    };
  }
  function idbStore() {
    let dbp = null; const open = () => dbp || (dbp = new Promise((ok, no) => { const r = indexedDB.open('studio3d-movie', 1); r.onupgradeneeded = () => { r.result.createObjectStore('segs', { keyPath: 'key' }); r.result.createObjectStore('results', { keyPath: 'key' }); }; r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }));
    const run = async (store, mode, fn) => { const db = await open(); return new Promise((ok, no) => { const t = db.transaction(store, mode), r = fn(t.objectStore(store)); t.oncomplete = () => ok(r && r.result); t.onabort = t.onerror = () => no(t.error || new Error('storage failed')); }); };
    const range = job => IDBKeyRange.bound(job + ':', job + ':￿');
    return {
      putSeg: r => run('segs', 'readwrite', s => s.put(Object.assign({ key: r.job + ':' + r.idx }, r))), getSegs: job => run('segs', 'readonly', s => s.getAll(range(job))),
      putResult: (job, name, blob) => run('results', 'readwrite', s => s.put({ key: job + ':' + name, job, name, blob })), getResults: job => run('results', 'readonly', s => s.getAll(range(job))),
      clearJob: job => run('segs', 'readwrite', s => s.delete(range(job))), clearResults: job => run('results', 'readwrite', s => s.delete(range(job)))
    };
  }
  function browserEnv() {
    const w = root;
    return {
      api: w.StudioAPI, found: w.Foundation, Mux: w.MovMux, Model: w.MovieModel, Audio: w.AudioMix, VideoEncoder: w.VideoEncoder, VideoFrame: w.VideoFrame, store: idbStore(),
      newCanvas: (W, H) => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c; },
      png: c => new Promise((ok, no) => c.toBlob(async b => b ? ok(new Uint8Array(await b.arrayBuffer())) : no(new Error('PNG encoding failed')), 'image/png')),
      sleep: ms => new Promise(r => setTimeout(r, ms)), MediaRecorder: w.MediaRecorder, storage: navigator.storage
    };
  }

  /* ---------- planning / pre-flight ---------- */
  function planOf(env, movie, job) {
    const M = env.Model, m2 = Object.assign({}, movie, { fps: job.fps, w: job.w, h: job.h }), cap = M.maxOverlapFor(job.w, job.h, 96e6);
    const L = M.layout(m2, { maxOverlap: cap }), from = Math.min(job.from || 0, L.total), to = job.to > 0 ? Math.min(job.to, L.total) : L.total;
    return { m2, L, from, to, cap, frames: Math.max(0, to - from) };
  }
  function segFramesFor(job) { return job.fmt === 'png' ? 60 : Math.max(1, Math.round(job.fps * 5)); }
  async function preflight(env, movie, job, scenes) {
    const M = env.Model, errors = [], warnings = [], info = {};
    const v = M.validate(movie, scenes); errors.push(...v.errors); warnings.push(...v.warnings);
    const p = planOf(env, movie, job); info.frames = p.frames; info.seconds = p.frames / job.fps; info.total = p.L.total;
    if (!p.frames) errors.push('Nothing to render: the frame range is empty.');
    if (p.L.items.some(it => it.shot.trans.type === 'dissolve' && it.k > 0 && it.overlap === p.cap && it.overlap < Math.round(it.shot.trans.dur * job.fps))) warnings.push('Some dissolves were shortened to ' + p.cap + ' frames so they fit in memory at ' + job.w + '×' + job.h + '.');
    if (job.alpha && job.fmt !== 'png') errors.push('Transparent background works only with PNG sequences (MP4 and WebM cannot store alpha).');
    if (job.alpha && job.fmt === 'png') warnings.push('Transparent PNG renders every frame twice (on black and on white), so it takes about twice as long.');
    if (job.fmt === 'mp4') { try { info.cfg = await pickEncoder(env, job.w, job.h, job.fps, job.bitrate); } catch (e) { errors.push(e.message); } }
    if (job.fmt === 'webm' && !(env.MediaRecorder && env.MediaRecorder.isTypeSupported && env.MediaRecorder.isTypeSupported('video/webm'))) errors.push('This browser cannot record WebM.');
    if (job.fmt === 'webm') warnings.push('WebM records in real time: if this device renders slower than the frame rate the video plays too fast, and it has no audio. Use MP4 when possible.');
    const hasAudio = M.activeAudio(movie).length > 0;
    if (hasAudio && job.audio && job.fmt === 'mp4') { const s = await env.Audio.aacSupport(48000, 2, 128000); if (!s.ok) warnings.push(s.why + ' The MP4 will have no audio; use WAV to export the sound separately.'); info.aac = s.ok; }
    if (hasAudio && job.fmt === 'png') warnings.push('PNG sequences have no sound.');
    if (hasAudio && job.fmt === 'webm') warnings.push('WebM export has no audio.');
    if (job.fmt === 'wav' && !hasAudio) errors.push('There is no audio to export.');
    info.estBytes = job.fmt === 'mp4' || job.fmt === 'webm' ? job.bitrate / 8 * info.seconds * 1.15 : job.fmt === 'png' ? p.frames * job.w * job.h * 1.2 : info.seconds * 48000 * 4;
    try { if (env.storage && env.storage.estimate) { const e = await env.storage.estimate(); if (e && e.quota) { const free = e.quota - (e.usage || 0); if (free < info.estBytes * 2.2) warnings.push('Storage looks tight: about ' + Math.round(info.estBytes * 2.2 / 1048576) + ' MB needed while rendering, ' + Math.round(free / 1048576) + ' MB free.'); } } } catch (e) {}
    return { errors, warnings, info };
  }
  function signature(env, movie, job, scenes) {
    const parts = { j: [job.fmt, job.w, job.h, job.fps, job.bitrate, job.alpha, job.from, job.to, job.audio], m: [movie.fadeIn, movie.fadeOut, movie.fadeColor, movie.bg, movie.shots] };
    let h = fnv(JSON.stringify(parts)); for (const s of scenes) h = fnv(s.id + '|' + s.data, h); return h.toString(16);
  }

  /* ---------- the renderer ---------- */
  async function render(env, jobIn, movie, hooks) {
    hooks = hooks || {}; const M = env.Model, api = env.api, found = env.found, store = env.store, notes = [];
    const stop = () => { const s = hooks.stop && hooks.stop(); if (s) throw new Stopped(s === 'pause' ? 'pause' : 'cancel'); };
    const job = M.normJob(jobIn, 0); job.w = even(job.w); job.h = even(job.h); const W = job.w, H = job.h, fps = job.fps;
    const scenes = await found.sceneList(), parsed = scenes.map(s => { let d = {}; try { d = JSON.parse(s.data); } catch (e) {} return { id: s.id, name: s.name, dur: +d.dur || 0, data: s.data }; });
    const pre = await preflight(env, movie, job, parsed); if (pre.errors.length) throw new Error(pre.errors.join(' '));
    notes.push(...pre.warnings);
    const P = planOf(env, movie, job), L = P.L, sig = signature(env, movie, job, parsed), status = t => hooks.status && hooks.status(t);
    const progress = (done, total) => hooks.progress && hooks.progress(total ? done / total : 1, done, total);

    // audio first (cheap, and an early failure beats a late one)
    const wantAudio = job.audio && (job.fmt === 'mp4' || job.fmt === 'wav') && M.activeAudio(movie).length > 0;
    let mixed = null;
    async function buildMix() {
      status('Mixing audio…'); const clips = [];
      for (const a of M.activeAudio(movie)) { if (!a.data) continue; stop(); const d = await env.Audio.decode(env.Audio.fromB64(a.data)); clips.push(Object.assign({}, a, { pcm: d.pcm, rate: d.rate, start: a.start - P.from / fps })); }
      const m = env.Audio.mix(clips, { rate: 48000, seconds: P.frames / fps }); if (m.scaled) notes.push('Audio was too loud and was turned down automatically to avoid distortion.');
      if (env.Audio.isSilent(m)) notes.push('The mixed audio is silent in this time range.'); return m;
    }

    if (job.fmt === 'wav') { mixed = await buildMix(); const u8 = env.Audio.wav(mixed.L, mixed.R, mixed.rate); return { files: [{ name: safe(movie.name) + '.wav', blob: new Blob([u8], { type: 'audio/wav' }) }], notes }; }

    // ---- scene / camera state handling ----
    const orig = { scene: found.sceneActive(), cam: api.camIndex(), t: api.time() }; let curScene = orig.scene, switched = false, startedExport = false;
    const bgMovie = movie.bg || null;
    async function ensureScene(i, shot) {
      if (i === curScene) return;
      await found.openScene(i); curScene = i; switched = true; api.markers(false); if (bgMovie) api.background(bgMovie); await env.sleep(0);
    }
    const canv = env.newCanvas(W, H), cx = canv.getContext('2d'), tmpC = env.newCanvas(W, H), tx = tmpC.getContext('2d'), blkC = job.alpha ? env.newCanvas(W, H) : null, whtC = job.alpha ? env.newCanvas(W, H) : null;
    const bx = blkC && blkC.getContext('2d', { willReadFrequently: true }), wx = whtC && whtC.getContext('2d', { willReadFrequently: true }), pool = [];
    const shotName = id => { const s = movie.shots.find(x => x.id === id); return s ? s.name : '?'; };
    async function pass(layer) {
      const sIdx = M.resolveScene({ sceneId: layer.sceneId }, scenes); if (sIdx < 0) throw new Error('Shot "' + shotName(layer.shotId) + '": its scene no longer exists.');
      await ensureScene(sIdx); if (!api.useCamera(layer.cam)) throw new Error('Shot "' + shotName(layer.shotId) + '": camera ' + (layer.cam + 1) + ' no longer exists in its scene.');
      api.setTime(layer.t); return api.renderFrame();
    }
    async function draw(layer, ctx2d) {
      if (!job.alpha) { const c = await pass(layer); ctx2d.globalCompositeOperation = 'source-over'; ctx2d.globalAlpha = 1; ctx2d.drawImage(c, 0, 0, W, H); return; }
      api.background('#000000'); let c = await pass(layer); bx.drawImage(c, 0, 0, W, H); api.background('#ffffff'); c = await pass(layer); wx.drawImage(c, 0, 0, W, H); api.background(bgMovie);
      const b = bx.getImageData(0, 0, W, H), w = wx.getImageData(0, 0, W, H), out = ctx2d.createImageData(W, H); matte(b.data, w.data, out.data); ctx2d.putImageData(out, 0, 0);
    }
    function fadeOn(ctx2d, f) { if (!f || !(f.amt > 0)) return; if (job.alpha) { ctx2d.globalCompositeOperation = 'destination-out'; ctx2d.fillStyle = 'rgba(0,0,0,' + f.amt + ')'; ctx2d.fillRect(0, 0, W, H); ctx2d.globalCompositeOperation = 'source-over'; } else { ctx2d.globalAlpha = f.amt; ctx2d.fillStyle = f.color; ctx2d.fillRect(0, 0, W, H); ctx2d.globalAlpha = 1; } }
    /* produce frames [from,to) in order, composited on `canv`; calls sink(i) for each */
    async function produce(from, to, sink) {
      for (const b of M.blocks(L, from, to)) {
        stop();
        if (!b.dissolve) { const f = M.frameInfo(L, b.from); cx.clearRect(0, 0, W, H); await draw(f.a, cx); fadeOn(cx, f.fade); await sink(b.from); continue; }
        const n = b.to - b.from; for (let k = 0; k < n; k++) { if (!pool[k]) { const c = env.newCanvas(W, H); pool[k] = { c, x: c.getContext('2d') }; } pool[k].x.clearRect(0, 0, W, H); await draw(M.frameInfo(L, b.from + k).a, pool[k].x); stop(); }
        for (let k = 0; k < n; k++) {
          const f = M.frameInfo(L, b.from + k); tx.clearRect(0, 0, W, H); await draw(f.b, tx);
          cx.clearRect(0, 0, W, H); cx.globalAlpha = 1; cx.drawImage(pool[k].c, 0, 0); cx.globalAlpha = f.mix; cx.drawImage(tmpC, 0, 0); cx.globalAlpha = 1; fadeOn(cx, f.fade); await sink(b.from + k); stop();
        }
      }
    }

    const result = { files: [], notes }; let encoder = null;
    try {
      api.beginExport(W, H, fps); startedExport = true; api.markers(false); if (bgMovie) api.background(bgMovie);
      const plan = M.segments(L, segFramesFor(job), P.from, P.to), have = new Map((await store.getSegs(job.id)).filter(r => r.sig === sig).map(r => [r.idx, r]));
      for (const r of await store.getSegs(job.id)) if (r.sig !== sig) { await store.clearJob(job.id); have.clear(); notes.push('The movie or scenes changed since the last pause, so rendering restarted from the beginning.'); break; }
      let doneFrames = 0; for (const [i, s] of plan.entries()) if (have.has(i) && have.get(i).from === s.from && have.get(i).to === s.to) doneFrames += s.to - s.from; else have.delete(i);
      if (doneFrames) status('Resuming — ' + doneFrames + ' frames already done'); progress(doneFrames, P.frames);

      if (job.fmt === 'mp4') {
        const cfg = pre.info.cfg; let avcC = null, cur = null, failure = null, lastTs = -1;
        const mk = () => new env.VideoEncoder({
          output: (chunk, meta) => { try { if (meta && meta.decoderConfig && meta.decoderConfig.description && !avcC) { const d = meta.decoderConfig.description; avcC = new Uint8Array(d instanceof ArrayBuffer ? d.slice(0) : d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength)); }
            const u = new Uint8Array(chunk.byteLength); chunk.copyTo(u); if (cur) { cur.sizes.push(u.length); cur.keys.push(chunk.type === 'key'); cur.ts.push(chunk.timestamp); cur.parts.push(u); } } catch (e) { failure = e; } },
          error: e => { failure = e; }
        });
        encoder = mk(); encoder.configure(cfg);
        for (const [idx, seg] of plan.entries()) {
          if (have.has(idx)) continue; stop(); cur = { sizes: [], keys: [], ts: [], parts: [] }; let first = true;
          status('Rendering frames ' + seg.from + '–' + seg.to + ' of ' + P.to);
          await produce(seg.from, seg.to, async i => {
            if (failure) throw failure; while (encoder.encodeQueueSize > 6) { await env.sleep(2); if (failure) throw failure; stop(); }
            const vf = new env.VideoFrame(canv, { timestamp: Math.round(i * 1e6 / fps), duration: Math.round(1e6 / fps) }); try { encoder.encode(vf, { keyFrame: first }); } finally { vf.close(); } first = false;
            doneFrames++; progress(doneFrames, P.frames);
          });
          await encoder.flush(); if (failure) throw failure;
          if (cur.sizes.length !== seg.to - seg.from) throw new Error('The encoder returned ' + cur.sizes.length + ' frames instead of ' + (seg.to - seg.from) + '.');
          if (!cur.keys[0]) throw new Error('The encoder did not start the segment with a key frame.'); if (!avcC) throw new Error('The encoder gave no H.264 header (avcC).');
          for (let k = 1; k < cur.ts.length; k++) if (cur.ts[k] <= cur.ts[k - 1]) throw new Error('This device\'s encoder reorders frames (B-frames), which the MP4 writer does not support. Try a smaller size or the PNG sequence.');
          const rec = { job: job.id, idx, sig, from: seg.from, to: seg.to, sizes: cur.sizes, keys: cur.keys, ts: cur.ts, avcC, blob: new Blob(cur.parts) }; cur = null; await store.putSeg(rec); have.set(idx, rec);
          if (hooks.checkpoint) await hooks.checkpoint(doneFrames);
        }
        try { encoder.close(); } catch (e) {} encoder = null;
        // audio
        let aac = null; if (wantAudio) {
          mixed = await buildMix(); const sup = await env.Audio.aacSupport(48000, 2, 128000);
          if (!sup.ok) notes.push(sup.why + ' The MP4 has no audio.'); else if (!env.Audio.isSilent(mixed)) { status('Encoding audio…'); aac = await env.Audio.encodeAAC(mixed, 128000, p => hooks.progress && hooks.progress(1, 0, 0), () => { try { stop(); return false; } catch (e) { return true; } }); }
        }
        status('Writing MP4…'); const segs = plan.map((_, i) => have.get(i)); let mux = null;
        for (const s of segs) { if (!s) throw new Error('A rendered segment is missing from storage.'); if (mux) { const a = s.avcC, b = segs[0].avcC; if (a.length !== b.length || a.some((v, i) => v !== b[i])) throw new Error('This device produced different video headers after resuming. Render again in one go (do not pause), or use a smaller size.'); }
          else mux = env.Mux.create({ width: W, height: H, fps, avcC: s.avcC, audio: aac ? { sampleRate: aac.rate, channels: 2, asc: aac.asc, bitrate: aac.bitrate, frameSize: 1024 } : null });
          const buf = new Uint8Array(await s.blob.arrayBuffer()); let p = 0; for (let k = 0; k < s.sizes.length; k++) { mux.addVideo(buf.subarray(p, p + s.sizes[k]), s.keys[k], s.ts[k]); p += s.sizes[k]; } }
        if (aac) { const frames = Math.min(aac.frames.length, Math.ceil(P.frames / fps * aac.rate / 1024) + 1); for (let k = 0; k < frames; k++) mux.addAudio(aac.frames[k]); }
        const blob = mux.finish(); result.files.push({ name: safe(movie.name) + '.mp4', blob, mime: 'video/mp4' }); result.stats = { frames: P.frames, bytes: blob.size, audio: !!aac };
        await store.clearJob(job.id);
      } else if (job.fmt === 'png') {
        const plan2 = plan; let doneF = doneFrames;
        for (const [idx, seg] of plan2.entries()) {
          if (have.has(idx)) continue; stop(); const z = env.Mux.zip(); status('Rendering frames ' + seg.from + '–' + seg.to + ' of ' + P.to);
          await produce(seg.from, seg.to, async i => { const u8 = await env.png(canv); z.add('frame_' + String(i + 1).padStart(6, '0') + '.png', u8); doneF++; progress(doneF, P.frames); });
          const blob = z.finish(); await store.putSeg({ job: job.id, idx, sig, from: seg.from, to: seg.to, blob }); have.set(idx, { blob }); if (hooks.checkpoint) await hooks.checkpoint(doneF);
        }
        plan2.forEach((s, i) => result.files.push({ name: safe(movie.name) + '_frames_' + String(s.from + 1).padStart(6, '0') + '-' + String(s.to).padStart(6, '0') + '.zip', blob: have.get(i).blob, mime: 'application/zip' }));
        result.stats = { frames: P.frames, parts: plan2.length, bytes: result.files.reduce((n, f) => n + f.blob.size, 0) }; await store.clearJob(job.id);
      } else if (job.fmt === 'webm') {
        const types = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'], type = types.find(t => env.MediaRecorder.isTypeSupported(t)), stream = canv.captureStream(0), track = stream.getVideoTracks()[0], parts = [];
        const rec = new env.MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: job.bitrate }); rec.ondataavailable = e => { if (e.data && e.data.size) parts.push(e.data); }; const ended = new Promise(r => { rec.onstop = r; });
        rec.start(500); const t0 = Date.now(); let done = 0, next = t0;
        try { await produce(P.from, P.to, async () => { track.requestFrame(); done++; progress(done, P.frames); next += 1000 / fps; const wait = next - Date.now(); if (wait > 0) await env.sleep(wait); }); } finally { try { rec.stop(); } catch (e) {} }
        await ended; const real = (Date.now() - t0) / 1000, want = P.frames / fps; if (real > want * 1.15) notes.push('This device rendered slower than real time, so the WebM plays about ' + (real / want).toFixed(1) + '× too fast. Use MP4 for exact timing.');
        const blob = new Blob(parts, { type: type.split(';')[0] }); result.files.push({ name: safe(movie.name) + '.webm', blob, mime: 'video/webm' }); result.stats = { frames: P.frames, bytes: blob.size };
      }
      return result;
    } finally {
      try { if (encoder) encoder.close(); } catch (e) {}
      if (startedExport) {
        try { if (switched || curScene !== orig.scene) await found.openScene(orig.scene); } catch (e) { notes.push('Could not return to your original scene: ' + (e && e.message || e)); }
        try { api.endExport(); api.markers(true); api.background(null); api.useCamera(orig.cam); api.setTime(orig.t); } catch (e) { notes.push('Could not fully restore the editor view: ' + (e && e.message || e)); }
      }
    }
  }
  const safe = n => String(n || 'movie').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '_').slice(0, 60) || 'movie';

  /* ---------- queue: runs queued jobs one after another; persists status through hooks.save ---------- */
  function createQueue(env, io) {
    /* io: { getMovie(), setMovie(m) async, onChange(), onProgress(jobId, frac, text) } */
    const M = env.Model; let running = null, stopFlag = false, stopKind = null;
    const patch = async (id, p) => { io.setMovie(M.setJob(io.getMovie(), id, p)); if (io.save) await io.save(); if (io.onChange) io.onChange(); };
    async function runOne(job) {
      running = job.id; stopFlag = false; stopKind = null; await patch(job.id, { status: 'running', error: '' }); let last = 0;
      try {
        const res = await render(env, job, io.getMovie(), {
          stop: () => stopFlag ? stopKind : false, status: t => io.onProgress && io.onProgress(job.id, null, t),
          progress: (f, d) => { const now = Date.now(); if (now - last > 400) { last = now; io.onProgress && io.onProgress(job.id, f, null); } },
          checkpoint: async d => patch(job.id, { doneFrames: d })
        });
        for (const f of res.files) await env.store.putResult(job.id, f.name, f.blob);
        await patch(job.id, { status: 'done', progress: 1, resultName: res.files.map(f => f.name).join(', '), resultBytes: res.files.reduce((n, f) => n + f.blob.size, 0), note: res.notes.join(' ') });
        return res;
      } catch (e) {
        if (e instanceof Stopped) { if (e.kind === 'pause') await patch(job.id, { status: 'paused' }); else { await env.store.clearJob(job.id); await patch(job.id, { status: 'canceled', doneFrames: 0, progress: 0 }); } }
        else await patch(job.id, { status: 'error', error: String(e && e.message || e).slice(0, 300) });
      } finally { running = null; }
    }
    async function start() { if (running) return; for (;;) { const j = M.nextJob(io.getMovie()); if (!j || stopFlag) break; await runOne(j); if (stopFlag) break; } }
    return { start, isRunning: () => !!running, runningId: () => running, pause() { stopFlag = true; stopKind = 'pause'; }, cancel() { stopFlag = true; stopKind = 'cancel'; },
      async resume(id) { await patch(id, { status: 'queued' }); return start(); },
      async remove(id) { await env.store.clearJob(id); await env.store.clearResults(id); io.setMovie(Object.assign({}, io.getMovie(), { queue: io.getMovie().queue.filter(j => j.id !== id) })); if (io.save) await io.save(); if (io.onChange) io.onChange(); } };
  }

  const api = { Stopped, codecCandidates, pickEncoder, matte, memStore, idbStore, browserEnv, preflight, planOf, signature, render, createQueue, safe, segFramesFor };
  root.MovieExport = api; if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
