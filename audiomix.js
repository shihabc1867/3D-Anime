/* audiomix.js — Phase 10: audio for the movie.
   Pure part (testable in Node): resample, place/trim/gain/fade, mix, master guard, WAV encode, peaks, base64.
   Browser part (needs the device): decode a file, record a voice-over, encode AAC with WebCodecs AudioEncoder.
   Browser: window.AudioMix   Node: module.exports */
(function (root) {
  'use strict';
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  function toB64(u8) { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); }
  function fromB64(b64) { const s = atob(b64), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; }

  /* linear resample of one channel */
  function resample(x, from, to) {
    if (from === to) return x; const n = Math.max(1, Math.round(x.length * to / from)), y = new Float32Array(n), r = from / to;
    for (let i = 0; i < n; i++) { const p = i * r, k = Math.floor(p), f = p - k, a = x[Math.min(k, x.length - 1)], b = x[Math.min(k + 1, x.length - 1)]; y[i] = a + (b - a) * f; }
    return y;
  }
  /* clip.pcm = [Float32Array L, Float32Array R?] at clip.rate; clip fields as MovieModel audio items.
     opts: {rate, seconds}. Returns {L,R,rate,peak,scaled}. */
  function mix(clips, opts) {
    const rate = opts.rate, N = Math.max(1, Math.round(opts.seconds * rate)), L = new Float32Array(N), R = new Float32Array(N);
    for (const c of clips) {
      if (!c.pcm || !c.pcm[0] || c.mute) continue;
      const src0 = resample(c.pcm[0], c.rate, rate), src1 = c.pcm[1] ? resample(c.pcm[1], c.rate, rate) : src0;
      const off0 = Math.round((c.trim0 || 0) * rate), end = c.trim1 > c.trim0 ? Math.min(src0.length, Math.round(c.trim1 * rate)) : src0.length;
      const len = Math.max(0, end - off0), at = Math.round((c.start || 0) * rate), fi = Math.round((c.fadeIn || 0) * rate), fo = Math.round((c.fadeOut || 0) * rate), g = c.gain == null ? 1 : c.gain;
      for (let i = 0; i < len; i++) {
        const o = at + i; if (o < 0) continue; if (o >= N) break;
        let a = g; if (fi && i < fi) a *= i / fi; if (fo && i >= len - fo) a *= (len - i) / fo;
        L[o] += src0[off0 + i] * a; R[o] += src1[off0 + i] * a;
      }
    }
    let peak = 0; for (let i = 0; i < N; i++) { const a = Math.abs(L[i]), b = Math.abs(R[i]); if (a > peak) peak = a; if (b > peak) peak = b; }
    let scaled = false; if (peak > 0.98) { const k = 0.98 / peak; for (let i = 0; i < N; i++) { L[i] *= k; R[i] *= k; } scaled = true; }
    return { L, R, rate, peak, scaled };
  }
  const isSilent = m => m.peak < 1e-5;

  function wav(L, R, rate) {
    const n = L.length, ch = R ? 2 : 1, bytes = n * ch * 2, b = new Uint8Array(44 + bytes), dv = new DataView(b.buffer);
    const w = (o, s) => { for (let i = 0; i < s.length; i++) b[o + i] = s.charCodeAt(i); };
    w(0, 'RIFF'); dv.setUint32(4, 36 + bytes, true); w(8, 'WAVE'); w(12, 'fmt '); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, ch, true); dv.setUint32(24, rate, true);
    dv.setUint32(28, rate * ch * 2, true); dv.setUint16(32, ch * 2, true); dv.setUint16(34, 16, true); w(36, 'data'); dv.setUint32(40, bytes, true);
    let p = 44; for (let i = 0; i < n; i++) { dv.setInt16(p, Math.round(clamp(L[i], -1, 1) * 32767), true); p += 2; if (R) { dv.setInt16(p, Math.round(clamp(R[i], -1, 1) * 32767), true); p += 2; } }
    return b;
  }
  /* min/max bars for a waveform display */
  function peaks(x, buckets) {
    const out = new Float32Array(buckets); if (!x || !x.length) return out; const step = x.length / buckets;
    for (let i = 0; i < buckets; i++) { let m = 0; const a = Math.floor(i * step), b = Math.max(a + 1, Math.floor((i + 1) * step)); for (let j = a; j < b && j < x.length; j++) { const v = Math.abs(x[j]); if (v > m) m = v; } out[i] = m; }
    return out;
  }
  function chunkFrames(L, R, from, count) { /* planar f32 for AudioData, zero padded */
    const out = new Float32Array(count * 2); for (let i = 0; i < count; i++) { const k = from + i; out[i] = k < L.length ? L[k] : 0; out[count + i] = k < R.length ? R[k] : 0; } return out;
  }

  /* ---------------- browser-only helpers ---------------- */
  const hasDecode = () => typeof AudioContext !== 'undefined' || typeof webkitAudioContext !== 'undefined';
  async function decode(u8, wantRate) {
    const AC = root.AudioContext || root.webkitAudioContext; if (!AC) throw new Error('This browser cannot decode audio.');
    const ctx = new AC(); try {
      const buf = await ctx.decodeAudioData(u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength));
      const pcm = []; for (let c = 0; c < Math.min(2, buf.numberOfChannels); c++) pcm.push(Float32Array.from(buf.getChannelData(c)));
      return { pcm, rate: buf.sampleRate, dur: buf.duration };
    } finally { try { ctx.close(); } catch (e) {} }
  }
  const canRecord = () => !!(typeof navigator !== 'undefined' && navigator.mediaDevices && navigator.mediaDevices.getUserMedia && typeof MediaRecorder !== 'undefined');
  /* returns {stop():Promise<{u8,mime}>, cancel()} — microphone permission is requested here */
  async function record() {
    if (!canRecord()) throw new Error('Recording needs microphone access and MediaRecorder, which this browser does not offer.');
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    const prefer = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm'], mime = prefer.find(t => MediaRecorder.isTypeSupported(t)) || '';
    const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined), parts = []; rec.ondataavailable = e => { if (e.data && e.data.size) parts.push(e.data); }; rec.start(250);
    const release = () => stream.getTracks().forEach(t => t.stop());
    return {
      stop: () => new Promise((res, rej) => { rec.onstop = async () => { release(); try { const b = new Blob(parts, { type: rec.mimeType || mime }); res({ u8: new Uint8Array(await b.arrayBuffer()), mime: b.type }); } catch (e) { rej(e); } }; rec.onerror = e => { release(); rej(e.error || new Error('recording failed')); }; try { rec.stop(); } catch (e) { release(); rej(e); } }),
      cancel: () => { try { rec.onstop = null; rec.stop(); } catch (e) {} release(); }
    };
  }
  async function aacSupport(rate, ch, bitrate) {
    if (typeof AudioEncoder === 'undefined' || typeof AudioData === 'undefined') return { ok: false, why: 'WebCodecs AudioEncoder is not available in this browser.' };
    try { const r = await AudioEncoder.isConfigSupported({ codec: 'mp4a.40.2', sampleRate: rate, numberOfChannels: ch, bitrate: bitrate || 128000 }); return r && r.supported ? { ok: true } : { ok: false, why: 'This device has no AAC encoder for ' + rate + ' Hz.' }; }
    catch (e) { return { ok: false, why: 'AAC check failed: ' + (e && e.message || e) }; }
  }
  /* encode mixed stereo to raw AAC frames; returns {frames:[Uint8Array], asc, frameSize, rate, channels} */
  async function encodeAAC(m, bitrate, onProgress, shouldStop) {
    const rate = m.rate, ch = 2, frames = []; let asc = null, err = null;
    const enc = new AudioEncoder({ output: (chunk, meta) => { const u = new Uint8Array(chunk.byteLength); chunk.copyTo(u); frames.push(u); if (meta && meta.decoderConfig && meta.decoderConfig.description && !asc) { const d = meta.decoderConfig.description; asc = new Uint8Array(d instanceof ArrayBuffer ? d : d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength)); } }, error: e => { err = e; } });
    enc.configure({ codec: 'mp4a.40.2', sampleRate: rate, numberOfChannels: ch, bitrate: bitrate || 128000 });
    const CH = 1024 * 8, total = m.L.length;
    for (let p = 0; p < total; p += CH) {
      if (shouldStop && shouldStop()) { try { enc.close(); } catch (e) {} throw new Error('cancelled'); }
      if (err) throw err; const n = Math.min(CH, total - p), data = chunkFrames(m.L, m.R, p, n);
      const ad = new AudioData({ format: 'f32-planar', sampleRate: rate, numberOfFrames: n, numberOfChannels: ch, timestamp: Math.round(p / rate * 1e6), data }); enc.encode(ad); ad.close();
      while (enc.encodeQueueSize > 8) await new Promise(r => setTimeout(r, 4)); if (onProgress) onProgress(Math.min(1, (p + n) / total));
    }
    await enc.flush(); try { enc.close(); } catch (e) {} if (err) throw err;
    if (!asc) { /* some builds omit the description: build a standard AAC-LC config */ const fi = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000].indexOf(rate); if (fi < 0) throw new Error('AAC: unsupported sample rate ' + rate); asc = Uint8Array.from([(2 << 3) | (fi >> 1), ((fi & 1) << 7) | (ch << 3)]); }
    if (!frames.length) throw new Error('The AAC encoder produced no audio.');
    return { frames, asc, frameSize: 1024, rate, channels: ch, bitrate: bitrate || 128000 };
  }

  const api = { toB64, fromB64, resample, mix, isSilent, wav, peaks, chunkFrames, hasDecode, decode, canRecord, record, aacSupport, encodeAAC };
  root.AudioMix = api; if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
