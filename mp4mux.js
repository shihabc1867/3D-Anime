/* Minimal MP4 (ISO BMFF) writer for one H.264 video track, plus a reader used to verify the result.
   Samples must be length-prefixed AVC (WebCodecs avc.format = "avc") in decode order, no B-frames. */
(function(g){
'use strict';
const enc=new TextEncoder();
const u32=n=>{const b=new Uint8Array(4);new DataView(b.buffer).setUint32(0,n>>>0);return b};
const u16=n=>{const b=new Uint8Array(2);new DataView(b.buffer).setUint16(0,n);return b};
const cat=a=>{const o=new Uint8Array(a.reduce((s,x)=>s+x.length,0));let p=0;a.forEach(x=>{o.set(x,p);p+=x.length});return o};
const zeros=n=>new Uint8Array(n);
const box=(type,...parts)=>{const body=cat(parts);return cat([u32(body.length+8),enc.encode(type),body])};
const full=(type,flags,...parts)=>box(type,u32(flags),...parts);
function mux({width,height,fps,avcC,samples,timescale=90000}){
 if(!samples.length)throw new Error('No frames to write');
 if(!avcC||!avcC.length)throw new Error('Missing H.264 configuration');
 const delta=Math.round(timescale/fps),dur=delta*samples.length;
 const matrix=cat([u32(0x10000),zeros(12),u32(0x10000),zeros(12),u32(0x40000000)]);
 const keys=[];samples.forEach((s,i)=>{if(s.key)keys.push(i+1)});
 if(!keys.length||keys[0]!==1)throw new Error('The first frame must be a key frame');
 const avc1=box('avc1',zeros(6),u16(1),zeros(16),u16(width),u16(height),u32(0x480000),u32(0x480000),zeros(4),u16(1),zeros(32),u16(0x18),u16(0xffff),box('avcC',avcC));
 const stbl=box('stbl',
  full('stsd',0,u32(1),avc1),
  full('stts',0,u32(1),u32(samples.length),u32(delta)),
  full('stss',0,u32(keys.length),...keys.map(u32)),
  full('stsc',0,u32(1),u32(1),u32(samples.length),u32(1)),
  full('stsz',0,u32(0),u32(samples.length),...samples.map(s=>u32(s.data.length))),
  full('stco',0,u32(1),u32(0)));
 const moovFor=offset=>{
  const st=stbl.slice();
  // patch stco offset (last 4 bytes of stbl)
  new DataView(st.buffer,st.byteOffset).setUint32(st.length-4,offset);
  return box('moov',
   full('mvhd',0,u32(0),u32(0),u32(timescale),u32(dur),u32(0x10000),u16(0x100),zeros(10),matrix,zeros(24),u32(2)),
   box('trak',
    full('tkhd',3,u32(0),u32(0),u32(1),zeros(4),u32(dur),zeros(8),u16(0),u16(0),u16(0),zeros(2),matrix,u32(width<<16),u32(height<<16)),
    box('mdia',
     full('mdhd',0,u32(0),u32(0),u32(timescale),u32(dur),u16(0x55c4),zeros(2)),
     full('hdlr',0,zeros(4),enc.encode('vide'),zeros(12),enc.encode('VideoHandler\0')),
     box('minf',full('vmhd',1,zeros(8)),box('dinf',full('dref',0,u32(1),full('url ',1))),st))))};
 const ftyp=box('ftyp',enc.encode('isom'),u32(512),enc.encode('isomiso2avc1mp41'));
 const moovLen=moovFor(0).length,offset=ftyp.length+moovLen+8;
 const moov=moovFor(offset);
 const total=samples.reduce((s,x)=>s+x.data.length,0),out=new Uint8Array(ftyp.length+moov.length+8+total);
 let p=0;out.set(ftyp,p);p+=ftyp.length;out.set(moov,p);p+=moov.length;
 out.set(u32(total+8),p);out.set(enc.encode('mdat'),p+4);p+=8;
 samples.forEach(s=>{out.set(s.data,p);p+=s.data.length});
 return out}
function parse(u8){
 const dv=new DataView(u8.buffer,u8.byteOffset,u8.length),str=(o,n)=>String.fromCharCode(...u8.subarray(o,o+n));
 const kids=(s,e)=>{const l=[];for(let o=s;o+8<=e;){let size=dv.getUint32(o);if(size<8||o+size>e)throw new Error('Broken box at '+o);l.push({type:str(o+4,4),start:o+8,end:o+size});o+=size}return l};
 const find=(l,t)=>{const b=l.find(x=>x.type===t);if(!b)throw new Error('Missing '+t+' box');return b};
 const top=kids(0,u8.length),moov=find(top,'moov'),mdat=find(top,'mdat');
 const trak=find(kids(moov.start,moov.end),'trak'),mdia=find(kids(trak.start,trak.end),'mdia'),minf=find(kids(mdia.start,mdia.end),'minf'),stbl=find(kids(minf.start,minf.end),'stbl');
 const st=kids(stbl.start,stbl.end),r={};
 r.types=top.map(x=>x.type);
 const mvhd=find(kids(moov.start,moov.end),'mvhd');r.timescale=dv.getUint32(mvhd.start+12);r.duration=dv.getUint32(mvhd.start+16);r.seconds=r.duration/r.timescale;
 const stsz=find(st,'stsz');r.count=dv.getUint32(stsz.start+8);r.sizes=Array.from({length:r.count},(_,i)=>dv.getUint32(stsz.start+12+i*4));
 const stss=find(st,'stss'),kn=dv.getUint32(stss.start+4);r.keyframes=Array.from({length:kn},(_,i)=>dv.getUint32(stss.start+8+i*4));
 const stco=find(st,'stco');r.chunkOffset=dv.getUint32(stco.start+8);
 const stts=find(st,'stts');r.delta=dv.getUint32(stts.start+12);
 const avc1=find(st,'stsd');r.width=dv.getUint16(avc1.start+8+8+24);r.height=dv.getUint16(avc1.start+8+8+26);
 r.mdatStart=mdat.start;r.mdatEnd=mdat.end;r.dataFits=r.chunkOffset>=mdat.start&&r.chunkOffset+r.sizes.reduce((a,b)=>a+b,0)<=mdat.end;
 return r}
const crcT=(()=>{const t=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;t[n]=c>>>0}return t})();
const crc32=u=>{let c=0xffffffff;for(let i=0;i<u.length;i++)c=crcT[(c^u[i])&255]^(c>>>8);return(c^0xffffffff)>>>0};
const le32=n=>{const b=new Uint8Array(4);new DataView(b.buffer).setUint32(0,n>>>0,true);return b},le16=n=>{const b=new Uint8Array(2);new DataView(b.buffer).setUint16(0,n,true);return b};
/* ZIP "store" writer (no compression), used when MP4 is not available */
function zip(files){
 const local=[],central=[];let off=0;
 Object.entries(files).forEach(([name,data])=>{
  const nm=enc.encode(name),crc=crc32(data);
  const lh=cat([le32(0x04034b50),le16(20),le16(0x800),le16(0),le16(0),le16(0x21),le32(crc),le32(data.length),le32(data.length),le16(nm.length),le16(0),nm,data]);
  central.push(cat([le32(0x02014b50),le16(20),le16(20),le16(0x800),le16(0),le16(0),le16(0x21),le32(crc),le32(data.length),le32(data.length),le16(nm.length),le16(0),le16(0),le16(0),le16(0),le32(0),le32(off),nm]));
  local.push(lh);off+=lh.length});
 const cd=cat(central),n=central.length;
 return cat([...local,cd,le32(0x06054b50),le16(0),le16(0),le16(n),le16(n),le32(cd.length),le32(off),le16(0)])}
g.Mp4={mux,parse,zip};
if(typeof module!=='undefined')module.exports=g.Mp4;
})(typeof window==='undefined'?globalThis:window);
