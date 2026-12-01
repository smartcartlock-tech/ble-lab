// Frame analysis helpers (browser + node). Own-device analysis only.
(function(root){
const A={};
A.bytes=h=>h.trim()?h.trim().split(/\s+/).map(x=>parseInt(x,16)):[];
A.hex=b=>b.map(x=>x.toString(16).padStart(2,'0')).join(' ');
// per-byte variability for frames of the same length
A.varmap=function(frames){
  const by={};frames.forEach(f=>{(by[f.len]=by[f.len]||[]).push(A.bytes(f.hex))});
  return Object.entries(by).map(([len,rows])=>{
    const L=+len,out=[];
    for(let i=0;i<L;i++){const vals=rows.map(r=>r[i]);const set=new Set(vals);
      let cls='const';if(set.size>1){let inc=0;for(let k=1;k<vals.length;k++){const d=(vals[k]-vals[k-1]+256)%256;if(d===1)inc++}cls=(vals.length>2&&inc/(vals.length-1)>.8)?'counter':(set.size<=4?'enum':'varying')}
      out.push({pos:i,cls,distinct:set.size,values:[...set].slice(0,6).map(v=>v.toString(16).padStart(2,'0'))})}
    return {len:L,frames:rows.length,bytes:out};
  });
};
A.timing=function(frames){
  const t=frames.map(f=>f.p!=null?f.p:f.t).filter(x=>x!=null);const gaps=[];for(let i=1;i<t.length;i++)gaps.push(t[i]-t[i-1]);
  if(!gaps.length)return {n:frames.length};
  const s=[...gaps].sort((a,b)=>a-b),med=s[s.length>>1],mean=gaps.reduce((a,b)=>a+b,0)/gaps.length;
  const near=gaps.filter(g=>Math.abs(g-med)<=Math.max(30,med*.1)).length;
  return {n:frames.length,min:s[0],median:med,max:s[s.length-1],mean:Math.round(mean),periodic:near/gaps.length>.7&&gaps.length>3?{period_ms:med}:null};
};
function crc(bytes,w,poly,init,refin,refout,xorout){
  let c=init;const top=w===8?0x80:0x8000,mask=w===8?0xff:0xffff;
  const rb=(b,n)=>{let r=0;for(let i=0;i<n;i++)if(b&(1<<i))r|=1<<(n-1-i);return r};
  for(let b of bytes){if(refin)b=rb(b,8);c^=(w===8?b:b<<8);for(let i=0;i<8;i++)c=(c&top)?((c<<1)^poly)&mask:(c<<1)&mask}
  if(refout)c=rb(c,w);return (c^xorout)&mask;
}
const ALGS={
 sum8:b=>b.reduce((a,x)=>a+x,0)&255, xor8:b=>b.reduce((a,x)=>a^x,0), neg_sum8:b=>(256-b.reduce((a,x)=>a+x,0))&255, sum8_not:b=>(~b.reduce((a,x)=>a+x,0))&255,
 crc8:b=>crc(b,8,0x07,0,false,false,0), crc8_maxim:b=>crc(b,8,0x31,0,true,true,0), crc8_cdma:b=>crc(b,8,0x9b,0xff,false,false,0),
 crc16_ccitt_false:b=>crc(b,16,0x1021,0xffff,false,false,0), crc16_xmodem:b=>crc(b,16,0x1021,0,false,false,0),
 crc16_modbus:b=>crc(b,16,0x8005,0xffff,true,true,0), crc16_ibm:b=>crc(b,16,0x8005,0,true,true,0), crc16_kermit:b=>crc(b,16,0x1021,0,true,true,0),
 sum16:b=>b.reduce((a,x)=>a+x,0)&0xffff
};
A.checksum=function(frames){
  const rows=frames.map(f=>A.bytes(f.hex)).filter(r=>r.length>=3);if(rows.length<3)return {note:'need at least 3 frames of 3+ bytes',hits:[]};
  const hits=[];
  for(const w of [1,2])for(const endian of (w===1?['-']:['be','le']))for(const trail of [0,1])for(const start of [0,1,2]){
    for(const [name,fn] of Object.entries(ALGS)){
      if((/16/.test(name)?2:1)!==w) continue;
      let ok=0,tot=0;
      for(const r of rows){const need=w+trail+start;if(r.length<need+1)continue;tot++;
        const end=r.length-trail,body=r.slice(start,end-w),tail=r.slice(end-w,end);
        const v=fn(body);const got=w===1?tail[0]:(endian==='be'?(tail[0]<<8|tail[1]):(tail[1]<<8|tail[0]));
        if(v===got)ok++}
      if(tot>=3&&ok/tot>=.9)hits.push({alg:name,width:w,endian,skip_start:start,skip_end:trail,fit:ok+'/'+tot})}}
  return {frames:rows.length,hits};
};
A.diff=function(a,b){const x=A.bytes(a),y=A.bytes(b),n=Math.max(x.length,y.length),d=[];for(let i=0;i<n;i++)if(x[i]!==y[i])d.push({pos:i,a:x[i],b:y[i]});return d};

// field interpretations of one frame
A.interp=function(hexs){const b=A.bytes(hexs),o=[];const dv=new DataView(new Uint8Array(b).buffer);
  for(let i=0;i<b.length;i++){const r={pos:i,u8:b[i],bin:b[i].toString(2).padStart(8,'0')};
    if(i+1<b.length){r.u16le=dv.getUint16(i,true);r.u16be=dv.getUint16(i,false)}
    if(i+3<b.length){r.u32le=dv.getUint32(i,true);r.u32be=dv.getUint32(i,false)}o.push(r)}
  return o};
// frequency of first byte (opcode candidates) and of full frames
A.freq=function(frames){const op={},full={};frames.forEach(f=>{const b=A.bytes(f.hex);const k=b.length?b[0].toString(16).padStart(2,'0'):'';op[k]=(op[k]||0)+1;full[f.hex]=(full[f.hex]||0)+1});
  const srt=o=>Object.entries(o).sort((a,b)=>b[1]-a[1]).slice(0,12);return {first_byte:srt(op),frames:srt(full)}};
// does a field equal length? (byte i == total length or length-k)
A.lengthField=function(frames){const res=[];const rows=frames.map(f=>A.bytes(f.hex)).filter(r=>r.length>2);if(rows.length<3)return res;
  const maxp=Math.min(4,Math.min(...rows.map(r=>r.length)));
  for(let p=0;p<maxp;p++)for(let k=0;k<=4;k++){const ok=rows.filter(r=>r[p]===r.length-k).length;if(ok/rows.length>=.9)res.push({pos:p,rule:'byte = frame length - '+k,fit:ok+'/'+rows.length})}return res};
A.report=function(frames){const rx=frames.filter(f=>f.k==='rx'||f.k==='read');const out=['# BLE session analysis','frames rx/read: '+rx.length];
  const by={};rx.forEach(f=>(by[f.chr]=by[f.chr]||[]).push(f));
  Object.entries(by).forEach(([c,fr])=>{out.push('\n## char '+c.slice(4,8)+' ('+fr.length+' frames)');out.push('timing: '+JSON.stringify(A.timing(fr)));out.push('freq: '+JSON.stringify(A.freq(fr)));out.push('length field: '+JSON.stringify(A.lengthField(fr)));out.push('checksum: '+JSON.stringify(A.checksum(fr)));
    A.varmap(fr).forEach(v=>out.push('len '+v.len+': '+v.bytes.map(x=>x.pos+':'+x.cls).join(' ')))});
  return out.join('\n')};
if(typeof module!=='undefined')module.exports=A;else root.A=A;
})(typeof window!=='undefined'?window:globalThis);
