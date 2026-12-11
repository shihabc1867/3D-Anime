/* movmux.js — Phase 10: MP4 muxer with one H.264 video track and an optional AAC audio track,
   plus a reader that verifies the result. No dependencies. Samples are kept as Blob parts so the
   browser can keep them on disk. Browser: window.MovMux   Node: module.exports */
(function (root) {
  'use strict';
  const enc = new TextEncoder();
  const u32 = n => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
  const u16 = n => [(n >>> 8) & 255, n & 255];
  const cc = s => Array.from(enc.encode(s));
  function cat(parts) { let n = 0; for (const p of parts) n += p.length; const o = new Uint8Array(n); let k = 0; for (const p of parts) { o.set(p, k); k += p.length; } return o; }
  function box(type, ...payload) { const body = cat(payload.map(p => p instanceof Uint8Array ? p : Uint8Array.from(p))); return cat([Uint8Array.from([...u32(body.length + 8), ...cc(type)]), body]); }
  const full = (type, ver, flags, ...payload) => box(type, [ver, (flags >> 16) & 255, (flags >> 8) & 255, flags & 255], ...payload);
  const MATRIX = [].concat(u32(0x00010000), u32(0), u32(0), u32(0), u32(0x00010000), u32(0), u32(0), u32(0), u32(0x40000000));
  const blobOf = u8 => typeof Blob !== 'undefined' ? new Blob([u8]) : u8;
  const MOVIE_TS = 90000;

  function esds(asc, bitrate) {
    const dsi = [0x05, asc.length, ...asc];
    const dcd = [0x04, 13 + dsi.length, 0x40, 0x15, 0, 0, 0, ...u32(bitrate || 0), ...u32(bitrate || 0), ...dsi];
    const es = [0x03, 3 + dcd.length + 3, 0, 2, 0, ...dcd, 0x06, 0x01, 0x02];
    return full('esds', 0, 0, es);
  }

  function create(opt) {
    const W = opt.width | 0, H = opt.height | 0, fps = opt.fps, desc = opt.avcC, au = opt.audio || null;
    if (!(W > 0 && H > 0 && W % 2 === 0 && H % 2 === 0)) throw new Error('MovMux: width and height must be positive even numbers');
    if (!(fps > 0)) throw new Error('MovMux: fps must be positive');
    if (!(desc instanceof Uint8Array) || desc.length < 7 || desc[0] !== 1) throw new Error('MovMux: avcC record (from the encoder) is required');
    if (au && (!(au.sampleRate >= 8000) || !(au.channels >= 1 && au.channels <= 2) || !(au.asc instanceof Uint8Array) || au.asc.length < 2)) throw new Error('MovMux: audio needs sampleRate, channels and the AAC AudioSpecificConfig');
    const frameTicks = Math.round(MOVIE_TS / fps), frameSize = au ? (au.frameSize || 1024) : 0;
    const vSizes = [], vKeys = [], aSizes = [], vParts = [], aParts = [];
    let vBytes = 0, aBytes = 0, lastTs = -1;
    return {
      videoCount: () => vSizes.length, audioCount: () => aSizes.length, bytes: () => vBytes + aBytes,
      addVideo(data, isKey, tsUs) {
        if (!(data instanceof Uint8Array) || data.length < 5) throw new Error('MovMux: empty video sample');
        if (tsUs !== undefined) { if (vSizes.length && tsUs <= lastTs) throw new Error('MovMux: video frames arrived out of order (B-frames are not supported)'); lastTs = tsUs; }
        const len = (data[0] << 24 | data[1] << 16 | data[2] << 8 | data[3]) >>> 0;
        if (len === 0 || len + 4 > data.length) throw new Error('MovMux: video sample is not in AVCC format');
        vSizes.push(data.length); if (isKey) vKeys.push(vSizes.length); vParts.push(blobOf(data)); vBytes += data.length;
      },
      addAudio(data) {
        if (!au) throw new Error('MovMux: this file has no audio track');
        if (!(data instanceof Uint8Array) || data.length < 1) throw new Error('MovMux: empty audio sample');
        aSizes.push(data.length); aParts.push(blobOf(data)); aBytes += data.length;
      },
      finish() {
        const n = vSizes.length; if (!n) throw new Error('MovMux: no video frames were added');
        if (!vKeys.length || vKeys[0] !== 1) throw new Error('MovMux: the first frame must be a key frame');
        const total = vBytes + aBytes, big = total + 8 > 0xFFFFFFFF;
        const ftyp = box('ftyp', cc('isom'), u32(512), cc('isom'), cc('iso2'), cc('avc1'), cc('mp41'));
        const mdatHead = big ? Uint8Array.from([...u32(1), ...cc('mdat'), 0, 0, 0, 0, ...u32(total + 16)]) : Uint8Array.from([...u32(total + 8), ...cc('mdat')]);
        const vOff = ftyp.length + mdatHead.length, aOff = vOff + vBytes, vDur = n * frameTicks;
        const co = (off, ...x) => big || off > 0xFFFFFFFF ? full('co64', 0, 0, u32(1), u32(Math.floor(off / 4294967296)), u32(off >>> 0)) : full('stco', 0, 0, u32(1), u32(off));
        // video
        const avc1 = box('avc1', new Array(6).fill(0), u16(1), u16(0), u16(0), u32(0), u32(0), u32(0), u16(W), u16(H), u32(0x00480000), u32(0x00480000), u32(0), u16(1), new Array(32).fill(0), u16(0x0018), u16(0xFFFF), box('avcC', desc));
        const vstbl = box('stbl', full('stsd', 0, 0, u32(1), avc1), full('stts', 0, 0, u32(1), u32(n), u32(frameTicks)), full('stss', 0, 0, u32(vKeys.length), ...vKeys.map(u32)),
          full('stsc', 0, 0, u32(1), u32(1), u32(n), u32(1)), full('stsz', 0, 0, u32(0), u32(n), ...vSizes.map(u32)), co(vOff));
        const vtrak = box('trak', full('tkhd', 0, 3, u32(0), u32(0), u32(1), u32(0), u32(vDur), u32(0), u32(0), u16(0), u16(0), u16(0), u16(0), MATRIX, u32(W << 16), u32(H << 16)),
          box('mdia', full('mdhd', 0, 0, u32(0), u32(0), u32(MOVIE_TS), u32(vDur), u16(0x55c4), u16(0)), full('hdlr', 0, 0, u32(0), cc('vide'), u32(0), u32(0), u32(0), cc('VideoHandler'), [0]),
            box('minf', full('vmhd', 0, 1, u16(0), u16(0), u16(0), u16(0)), box('dinf', full('dref', 0, 0, u32(1), full('url ', 0, 1))), vstbl)));
        let atrak = new Uint8Array(0), movieDur = vDur;
        if (au) {
          const an = aSizes.length, sr = au.sampleRate, aSamples = an * frameSize, aMovie = Math.round(aSamples / sr * MOVIE_TS);
          movieDur = Math.max(vDur, aMovie);
          const mp4a = box('mp4a', new Array(6).fill(0), u16(1), u16(0), u16(0), u32(0), u16(au.channels), u16(16), u16(0), u16(0), u32(sr << 16), esds(au.asc, au.bitrate));
          const astbl = box('stbl', full('stsd', 0, 0, u32(1), mp4a), full('stts', 0, 0, u32(1), u32(an), u32(frameSize)), full('stsc', 0, 0, u32(1), u32(1), u32(an), u32(1)),
            full('stsz', 0, 0, u32(0), u32(an), ...aSizes.map(u32)), co(aOff));
          atrak = box('trak', full('tkhd', 0, 3, u32(0), u32(0), u32(2), u32(0), u32(aMovie), u32(0), u32(0), u16(0), u16(0), u16(0x0100), u16(0), MATRIX, u32(0), u32(0)),
            box('mdia', full('mdhd', 0, 0, u32(0), u32(0), u32(sr), u32(aSamples), u16(0x55c4), u16(0)), full('hdlr', 0, 0, u32(0), cc('soun'), u32(0), u32(0), u32(0), cc('SoundHandler'), [0]),
              box('minf', full('smhd', 0, 0, u16(0), u16(0)), box('dinf', full('dref', 0, 0, u32(1), full('url ', 0, 1))), astbl)));
        }
        const mvhd = full('mvhd', 0, 0, u32(0), u32(0), u32(MOVIE_TS), u32(movieDur), u32(0x00010000), u16(0x0100), [0, 0], u32(0), u32(0), MATRIX, new Array(24).fill(0), u32(au ? 3 : 2));
        const moov = box('moov', mvhd, vtrak, atrak);
        const all = [ftyp, mdatHead, ...vParts, ...aParts, moov];
        return typeof Blob !== 'undefined' ? new Blob(all, { type: 'video/mp4' }) : cat(all.map(p => p instanceof Uint8Array ? p : p));
      }
    };
  }

  /* ---- reader / verifier (two tracks) ---- */
  function readBoxes(u8, start, end) {
    const out = []; let p = start; const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    while (p + 8 <= end) {
      let size = dv.getUint32(p); const type = String.fromCharCode(u8[p + 4], u8[p + 5], u8[p + 6], u8[p + 7]); let hdr = 8;
      if (size === 1) { size = dv.getUint32(p + 8) * 4294967296 + dv.getUint32(p + 12); hdr = 16; } else if (size === 0) size = end - p;
      if (size < hdr || p + size > end) throw new Error('Broken MP4: box ' + type + ' at ' + p + ' has size ' + size);
      out.push({ type, start: p, body: p + hdr, end: p + size }); p += size;
    }
    return out;
  }
  function parse(u8) {
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), res = { ok: false, problems: [], tracks: [] };
    const find = (l, t) => l.find(b => b.type === t), kids = b => readBoxes(u8, b.body, b.end);
    let top; try { top = readBoxes(u8, 0, u8.length); } catch (e) { res.problems.push(e.message); return res; }
    const moov = find(top, 'moov'), mdat = find(top, 'mdat');
    if (!find(top, 'ftyp')) res.problems.push('no ftyp'); if (!moov) res.problems.push('no moov'); if (!mdat) res.problems.push('no mdat');
    if (res.problems.length) return res;
    for (const trak of kids(moov).filter(b => b.type === 'trak')) {
      const mdia = find(kids(trak), 'mdia'), mdhd = find(kids(mdia), 'mdhd'), hd = find(kids(mdia), 'hdlr'), stbl = find(kids(find(kids(mdia), 'minf')), 'stbl');
      const sb = kids(stbl), g = t => find(sb, t), tr = {};
      tr.handler = String.fromCharCode(u8[hd.body + 8], u8[hd.body + 9], u8[hd.body + 10], u8[hd.body + 11]);
      tr.timescale = dv.getUint32(mdhd.body + 12); tr.duration = dv.getUint32(mdhd.body + 16); tr.seconds = tr.duration / tr.timescale;
      const stsd = g('stsd'), ent = readBoxes(u8, stsd.body + 8, stsd.end)[0]; tr.codec = ent.type;
      if (tr.handler === 'vide') { tr.width = dv.getUint16(ent.body + 24); tr.height = dv.getUint16(ent.body + 26); }
      else { tr.channels = dv.getUint16(ent.body + 16); tr.sampleRate = dv.getUint32(ent.body + 24) >>> 16; }
      const stts = g('stts'), ne = dv.getUint32(stts.body + 4); let samples = 0; for (let i = 0; i < ne; i++) samples += dv.getUint32(stts.body + 8 + i * 8);
      tr.sampleCount = samples;
      const stsz = g('stsz'), cnt = dv.getUint32(stsz.body + 8); if (cnt !== samples) res.problems.push(tr.handler + ': stsz count ' + cnt + ' != stts count ' + samples);
      const sizes = []; for (let i = 0; i < cnt; i++) sizes.push(dv.getUint32(stsz.body + 12 + i * 4));
      const co = g('stco') || g('co64'); const first = co.type === 'stco' ? dv.getUint32(co.body + 8) : dv.getUint32(co.body + 8) * 4294967296 + dv.getUint32(co.body + 12);
      let sum = 0; for (const s of sizes) sum += s;
      if (first < mdat.body || first + sum > mdat.end) res.problems.push(tr.handler + ': samples are outside mdat');
      if (tr.handler === 'vide') {
        const stss = g('stss'); tr.keyFrames = stss ? dv.getUint32(stss.body + 4) : 0;
        let p = first, bad = 0; for (const s of sizes) { if (p + 4 <= u8.length) { const L = dv.getUint32(p); if (L === 0 || L + 4 > s) bad++; } p += s; }
        if (bad) res.problems.push(bad + ' video samples have a bad NAL length');
      }
      res.tracks.push(tr);
    }
    res.video = res.tracks.find(t => t.handler === 'vide'); res.audio = res.tracks.find(t => t.handler === 'soun');
    if (!res.video) res.problems.push('no video track');
    res.fileBytes = u8.length; res.ok = res.problems.length === 0; return res;
  }

  /* ---- AAC helper: split an ADTS stream into raw frames + AudioSpecificConfig (used by tests and fallbacks) ---- */
  function adtsSplit(u8) {
    const frames = []; let p = 0, asc = null, rate = 0, ch = 0;
    while (p + 7 <= u8.length) {
      if (u8[p] !== 0xFF || (u8[p + 1] & 0xF0) !== 0xF0) throw new Error('adts: lost sync at ' + p);
      const prot = u8[p + 1] & 1, obj = ((u8[p + 2] >> 6) & 3) + 1, fi = (u8[p + 2] >> 2) & 15, chn = ((u8[p + 2] & 1) << 2) | (u8[p + 3] >> 6);
      const len = ((u8[p + 3] & 3) << 11) | (u8[p + 4] << 3) | (u8[p + 5] >> 5), hdr = prot ? 7 : 9;
      if (!asc) { asc = Uint8Array.from([(obj << 3) | (fi >> 1), ((fi & 1) << 7) | (chn << 3)]); ch = chn; rate = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000][fi]; }
      if (len < hdr || p + len > u8.length) break;
      frames.push(u8.subarray(p + hdr, p + len)); p += len;
    }
    return { frames, asc, sampleRate: rate, channels: ch };
  }

  /* ---- store-only ZIP (PNG sequence fallback) ---- */
  const CRC=(()=>{const t=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xEDB88320^(c>>>1):c>>>1;t[n]=c>>>0}return t})();
  function crc32(u8){let c=0xFFFFFFFF;for(let i=0;i<u8.length;i++)c=CRC[(c^u8[i])&255]^(c>>>8);return(c^0xFFFFFFFF)>>>0}
  const le32=n=>[n&255,(n>>>8)&255,(n>>>16)&255,(n>>>24)&255],le16=n=>[n&255,(n>>>8)&255];
  function zip(){
   const parts=[],central=[];let offset=0,count=0;
   return{
    add(name,data){
     if(!/^[A-Za-z0-9._\-\/]+$/.test(name)||name.startsWith('/')||name.split('/').some(x=>x===''||x==='..'))throw new Error('zip: unsafe file name '+name);
     const nm=enc.encode(name),crc=crc32(data),n=data.length;
     if(n>0xFFFFFFF0||offset>0xFFFFFFF0)throw new Error('zip: files larger than 4 GB are not supported');
     const head=Uint8Array.from([...le32(0x04034b50),...le16(20),...le16(0x0800),...le16(0),...le16(0),...le16(0x21),...le32(crc),...le32(n),...le32(n),...le16(nm.length),...le16(0),...nm]);
     central.push(Uint8Array.from([...le32(0x02014b50),...le16(20),...le16(20),...le16(0x0800),...le16(0),...le16(0),...le16(0x21),...le32(crc),...le32(n),...le32(n),...le16(nm.length),...le16(0),...le16(0),...le16(0),...le16(0),...le32(0),...le32(offset),...nm]));
     parts.push(blobOf(head),blobOf(data));offset+=head.length+n;count++},
    finish(){
     let cl=0;for(const c of central)cl+=c.length;
     const end=Uint8Array.from([...le32(0x06054b50),...le16(0),...le16(0),...le16(count),...le16(count),...le32(cl),...le32(offset),...le16(0)]);
     const all=[...parts,...central.map(blobOf),blobOf(end)];
     return typeof Blob!=='undefined'?new Blob(all,{type:'application/zip'}):cat(all)}}}
  
  
  const api = { create, parse, adtsSplit, zip, crc32, MOVIE_TS };
  root.MovMux = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
