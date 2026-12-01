// Protocol analysis (read-only over logs)
// Owner: Stream B. Classic script (shared global scope), see docs/ARCHITECTURE.md
// Public API kept from step 0: analyze(), detectCounter(rows), diffHex(a,b).
// New: analyzeLogs(logs), detectSequences, guessChecksums, guessTimestamps,
//      pairRR, guessStructure, markDiff, protocolNotes, parseImport.
// Everything here is statistical guessing over recorded log entries. Nothing
// in this file ever talks to a device.
"use strict";

/* ============ basic grouping ============ */
// arr = log entries of one characteristic (any kinds). Returns per-char analysis.
function analyze(){ return analyzeLogs(S.logs); }

function analyzeLogs(logs, kinds){
  kinds = kinds || ['RX','READ'];
  const by = {};
  (logs||[]).filter(l=>kinds.indexOf(l.kind)>=0 && l.hex).forEach(l=>{ (by[l.chr]=by[l.chr]||[]).push(l); });
  return Object.entries(by).map(([chr,arr])=> chrAnalysis(chr, arr));
}

function chrAnalysis(chr, arr){
  const uniq={}; arr.forEach(l=>uniq[l.hex]=(uniq[l.hex]||0)+1);
  const lens={}; arr.forEach(l=>lens[l.len]=(lens[l.len]||0)+1);
  const topLen=+Object.entries(lens).sort((a,b)=>b[1]-a[1])[0][0];
  const same=arr.filter(l=>l.len===topLen).map(l=>l.hex.split(' '));
  let mask='';
  if(same.length>1) mask=maskRows(same);
  const iv=[]; for(let i=1;i<arr.length;i++) iv.push(arr[i].t-arr[i-1].t);
  const avg=iv.length?Math.round(iv.reduce((a,b)=>a+b,0)/iv.length):null;
  const rep=Object.entries(uniq).filter(([,n])=>n>1).sort((a,b)=>b[1]-a[1]).slice(0,5);
  return {
    chr, total:arr.length, uniq:Object.keys(uniq).length, lens, mask, avg, rep,
    counter: detectCounter(same),               // legacy string, kept for dash/export
    seqs: detectSequences(same),                // [{pos,step,dir}] byte + word counters
    checksums: guessChecksums(same),            // [{name,where,rate}]
    timestamps: guessTimestamps(arr),           // [string]
    structure: guessStructure(arr)              // [string] header/len/opcode hints
  };
}

// rows: array of equal-length arrays of hex strings -> mask with ?? for variable bytes
function maskRows(rows){
  if(rows.length<2) return '';
  return rows[0].map((_,i)=> rows.every(r=>r[i]===rows[0][i]) ? rows[0][i] : '??').join(' ');
}

/* ============ counters / sequences ============ */
// Legacy: kept exactly for callers from step 0.
function detectCounter(rows){
  if(rows.length<3) return '';
  const out=[]; const n=rows[0].length;
  for(let i=0;i<n;i++){
    const vals=rows.map(r=>parseInt(r[i],16)); let inc=0;
    for(let j=1;j<vals.length;j++) if(((vals[j]-vals[j-1])&255)===1) inc++;
    if(inc>=vals.length-1-Math.floor(vals.length/5)&&inc>1) out.push(i);
  }
  return out.length?'ייתכן מונה/רצף בבייט '+out.join(','):'';
}

// Richer: per-position constant-step up/down counters, 8-bit and 16-bit (LE/BE).
function detectSequences(rows){
  if(rows.length<3) return [];
  const out=[]; const n=rows[0].length;
  const need=rows.length-1-Math.floor(rows.length/5);
  for(let i=0;i<n;i++){
    const vals=rows.map(r=>parseInt(r[i],16));
    for(const step of [1,2,4,8,16]){
      let up=0,dn=0;
      for(let j=1;j<vals.length;j++){ const d=(vals[j]-vals[j-1])&255; if(d===step)up++; if(d===(256-step)&255)dn++; }
      if(up>=need) out.push({pos:i,step:step,dir:'up',w:1});
      else if(dn>=need) out.push({pos:i,step:step,dir:'down',w:1});
    }
  }
  // 16-bit counters over adjacent byte pairs
  for(let i=0;i+1<n;i++){
    for(const le of [true,false]){
      const vals=rows.map(r=> le ? parseInt(r[i],16)|(parseInt(r[i+1],16)<<8) : (parseInt(r[i],16)<<8)|parseInt(r[i+1],16));
      let up=0; for(let j=1;j<vals.length;j++) if(((vals[j]-vals[j-1])&0xffff)===1) up++;
      if(up>=need&&up>1) out.push({pos:i,step:1,dir:'up',w:2,le:le});
    }
  }
  return out;
}

/* ============ CRC / checksum ============ */
function crc8(bytes, poly, init, refin, refout, xorout){
  let c=init&0xff;
  if(refin){
    const rp=ref8(poly);
    for(const b of bytes){ c^=b; for(let k=0;k<8;k++) c = (c&1)?((c>>>1)^rp):(c>>>1); }
  } else {
    for(const b of bytes){ c^=b; for(let k=0;k<8;k++) c = (c&0x80)?(((c<<1)&0xff)^poly):((c<<1)&0xff); }
  }
  if(refout!==refin) c=ref8(c);
  return (c^xorout)&0xff;
}
function crc16(bytes, poly, init, refin, refout, xorout){
  let c=init&0xffff;
  if(refin){
    const rp=ref16(poly);
    for(const b of bytes){ c^=b; for(let k=0;k<8;k++) c = (c&1)?((c>>>1)^rp):(c>>>1); }
  } else {
    for(const b of bytes){ c^=(b<<8); for(let k=0;k<8;k++) c = (c&0x8000)?(((c<<1)&0xffff)^poly):((c<<1)&0xffff); }
  }
  if(refout!==refin) c=ref16(c);
  return (c^xorout)&0xffff;
}
function ref8(v){ let r=0; for(let i=0;i<8;i++){ r=(r<<1)|((v>>>i)&1); } return r; }
function ref16(v){ let r=0; for(let i=0;i<16;i++){ r=(r<<1)|((v>>>i)&1); } return r; }

const CRC8_SETS=[
  {name:'CRC-8 (poly 07, init 00)', p:0x07,i:0x00,ri:false,ro:false,x:0x00},
  {name:'CRC-8 (poly 07, init FF)', p:0x07,i:0xFF,ri:false,ro:false,x:0x00},
  {name:'CRC-8/MAXIM-DALLAS (31)', p:0x31,i:0x00,ri:true,ro:true,x:0x00},
  {name:'CRC-8/ROHC (07,FF,ref)', p:0x07,i:0xFF,ri:true,ro:true,x:0x00},
  {name:'CRC-8/ITU (07, xorout 55)', p:0x07,i:0x00,ri:false,ro:false,x:0x55}
];
const CRC16_SETS=[
  {name:'CRC-16/CCITT-FALSE (1021,FFFF)', p:0x1021,i:0xFFFF,ri:false,ro:false,x:0x0000},
  {name:'CRC-16/XMODEM (1021,0000)', p:0x1021,i:0x0000,ri:false,ro:false,x:0x0000},
  {name:'CRC-16/MODBUS (8005,FFFF,ref)', p:0x8005,i:0xFFFF,ri:true,ro:true,x:0x0000},
  {name:'CRC-16/IBM-ARC (8005,0000,ref)', p:0x8005,i:0x0000,ri:true,ro:true,x:0x0000},
  {name:'CRC-16/X25 (1021,FFFF,ref,xor FFFF)', p:0x1021,i:0xFFFF,ri:true,ro:true,x:0xFFFF}
];

// rows: equal-length hex-string arrays. Returns matches [{name,where,rate,strong}].
function guessChecksums(rows){
  const out=[];
  if(rows.length<3) return out;
  const n=rows[0].length; if(n<3) return out;
  const data=rows.map(r=>r.map(x=>parseInt(x,16)));
  const chkPositions=[n-1,n-2]; // last byte, or byte before a trailer
  for(const cp of chkPositions){
    if(cp<2) continue;
    for(const start of [0,1,2]){
      if(start>=cp) continue;
      const range=data.map(r=>r.slice(start,cp));
      const chk=data.map(r=>r[cp]);
      // sum8 / negated sum8 / xor8
      const algs=[
        {name:'sum8', f:b=>b.reduce((a,x)=>(a+x)&255,0)},
        {name:'(256-sum8) & FF', f:b=>(256-b.reduce((a,x)=>(a+x)&255,0))&255},
        {name:'xor8', f:b=>b.reduce((a,x)=>a^x,0)}
      ];
      CRC8_SETS.forEach(s=>algs.push({name:s.name, f:b=>crc8(b,s.p,s.i,s.ri,s.ro,s.x)}));
      for(const a of algs){
        let hit=0; for(let i=0;i<range.length;i++) if(a.f(range[i])===chk[i]) hit++;
        const rate=hit/range.length;
        if(rate>=0.6) out.push({name:a.name, where:'בייט '+cp+' מעל הבייטים '+start+'..'+(cp-1), rate:Math.round(rate*100), strong:rate===1});
      }
      // crc16 occupying cp..cp+1 (only when cp is n-2, i.e. two trailer bytes)
      if(cp===n-2){
        CRC16_SETS.forEach(s=>{
          for(const le of [true,false]){
            let hit=0;
            for(let i=0;i<range.length;i++){
              const v=crc16(range[i],s.p,s.i,s.ri,s.ro,s.x);
              const lo=v&255, hi=(v>>>8)&255;
              const b0=data[i][cp], b1=data[i][cp+1];
              if((le&&b0===lo&&b1===hi)||(!le&&b0===hi&&b1===lo)) hit++;
            }
            const rate=hit/range.length;
            if(rate>=0.6) out.push({name:s.name+(le?' LE':' BE'), where:'בייטים '+cp+'-'+(cp+1)+' מעל '+start+'..'+(cp-1), rate:Math.round(rate*100), strong:rate===1});
          }
        });
      }
    }
  }
  out.sort((a,b)=>b.rate-a.rate);
  return out.slice(0,6);
}

/* ============ timestamp / uptime detector ============ */
// arr: entries with .t and .hex (one characteristic). Looks for byte fields that
// behave like epoch seconds or an uptime counter in ms/10ms/100ms/s.
function guessTimestamps(arr){
  const out=[];
  const rows=arr.filter(l=>l.hex).map(l=>({t:l.t, b:l.hex.split(' ').map(x=>parseInt(x,16))}));
  if(rows.length<3) return out;
  const n=rows[0].b.length;
  // epoch: 4-byte u32 close to entry time in seconds
  for(let i=0;i+3<n;i++){
    for(const le of [true,false]){
      let ok=0;
      for(const r of rows){
        const b=r.b; const v= le ? (b[i]|b[i+1]<<8|b[i+2]<<16|b[i+3]<<24)>>>0 : (((b[i]<<24)|(b[i+1]<<16)|(b[i+2]<<8)|b[i+3])>>>0);
        if(Math.abs(v - Math.round(r.t/1000)) < 120) ok++;
      }
      if(ok>=rows.length-1&&ok>=2) out.push('ייתכן timestamp (epoch שניות) בבייטים '+i+'..'+(i+3)+(le?' LE':' BE'));
    }
  }
  // uptime counter: value grows linearly with t at a fixed unit
  for(const w of [2,4]){
    for(let i=0;i+w-1<n;i++){
      for(const le of [true,false]){
        const vals=rows.map(r=>{ const b=r.b; let v=0; for(let k=0;k<w;k++) v = le ? v+(b[i+k]<<(8*k)) : (v<<8)|b[i+k]; return v>>>0; });
        for(const unit of [1,10,100,1000]){
          // fit v ≈ (t - t0)/unit using first point as anchor, allow counter wrap reset? keep simple
          const t0=rows[0].t - vals[0]*unit;
          let ok=0; let maxerr=0;
          for(let j=0;j<rows.length;j++){ const est=(rows[j].t-t0)/unit; const err=Math.abs(est-vals[j]); maxerr=Math.max(maxerr,err); if(err<Math.max(3,vals[j]*0.02)) ok++; }
          if(ok>=rows.length-1&&rows.length>=3&&maxerr<Math.max(50,vals[vals.length-1]*0.05))
            out.push('ייתכן מונה זמן-ריצה ('+(unit===1?'ms':unit===1000?'שניות':unit+'ms יחידות')+') בבייטים '+i+'..'+(i+w-1)+(le?' LE':' BE'));
        }
      }
    }
  }
  return out.slice(0,4);
}

/* ============ request/response pairing ============ */
// Every TX followed by the next RX/READ on a different characteristic, within
// `winMs` and before the next TX. Aggregated per chr pair with latency stats.
function pairRR(logs, winMs){
  winMs=winMs||3000;
  const es=(logs||[]).filter(l=>l.hex&&(l.kind==='TX'||l.kind==='RX'||l.kind==='READ'));
  const pairs={};
  for(let i=0;i<es.length;i++){
    if(es[i].kind!=='TX') continue;
    for(let j=i+1;j<es.length;j++){
      if(es[j].kind==='TX') break;
      const dt=es[j].t-es[i].t; if(dt>winMs) break;
      if(es[j].chr===es[i].chr) continue;
      const k=es[i].chr+'>'+es[j].chr;
      const p=pairs[k]||(pairs[k]={tx:es[i].chr,rx:es[j].chr,n:0,min:1e9,max:0,sum:0,txSample:es[i].hex,rxSample:es[j].hex});
      p.n++; p.min=Math.min(p.min,dt); p.max=Math.max(p.max,dt); p.sum+=dt;
      break;
    }
  }
  return Object.values(pairs).map(p=>({tx:p.tx,rx:p.rx,n:p.n,min:p.min,max:p.max,avg:Math.round(p.sum/p.n),txSample:p.txSample,rxSample:p.rxSample}))
    .sort((a,b)=>b.n-a.n);
}

/* ============ command structure heuristics ============ */
// arr: all hex entries of one characteristic (lengths may vary).
// Returns Hebrew hint strings: constant header, length byte, opcode, checksum note.
function guessStructure(arr){
  const hints=[];
  const rows=arr.map(l=>l.hex.split(' '));
  if(rows.length<2) return hints;
  const minLen=Math.min.apply(null,rows.map(r=>r.length));
  // constant header prefix (over common prefix of all lengths)
  let hdr=0; while(hdr<minLen && rows.every(r=>r[hdr]===rows[0][hdr])) hdr++;
  if(hdr>0) hints.push('כותרת קבועה: '+rows[0].slice(0,hdr).join(' '));
  // length byte: value equals row length or length-const across ALL rows
  const lens=new Set(rows.map(r=>r.length));
  if(lens.size>1){
    for(let i=0;i<minLen;i++){
      const vs=rows.map(r=>parseInt(r[i],16));
      for(const off of [0,1,2,3]){
        if(rows.every((r,k)=>vs[k]===r.length-off)){ hints.push('בייט '+i+' נראה כמו שדה אורך'+(off?' (אורך-'+off+')':'')); i=minLen; break; }
      }
    }
  }
  // opcode: first position after header with a small set of distinct values
  const topLen=+Object.entries(rows.reduce((m,r)=>(m[r.length]=(m[r.length]||0)+1,m),{})).sort((a,b)=>b[1]-a[1])[0][0];
  const same=rows.filter(r=>r.length===topLen);
  if(same.length>=3){
    for(let i=hdr;i<topLen-1;i++){
      const vals=new Set(same.map(r=>r[i]));
      if(vals.size>=2&&vals.size<=8&&vals.size<same.length){
        hints.push('בייט '+i+' משתנה עם '+vals.size+' ערכים בלבד ('+Array.from(vals).slice(0,8).join('/')+') — מועמד opcode');
        break;
      }
    }
  }
  return hints;
}

/* ============ MARK before/after diff ============ */
// Marks are EVT entries whose note starts with "MARK" (see cmp.js markNow()).
// For each mark: which characteristics changed around it.
function markDiff(logs, win){
  win=win||10;
  const es=(logs||[]);
  const marks=[];
  es.forEach((l,idx)=>{ if(l.kind==='EVT'&&/^MARK/i.test(l.note||'')) marks.push({idx:idx,t:l.t,note:l.note}); });
  return marks.map(m=>{
    const before=es.slice(Math.max(0,m.idx-win),m.idx).filter(l=>l.hex);
    const after=es.slice(m.idx+1,m.idx+1+win).filter(l=>l.hex);
    const gb={},ga={};
    before.forEach(l=>{ (gb[l.chr]=gb[l.chr]||[]).push(l); });
    after.forEach(l=>{ (ga[l.chr]=ga[l.chr]||[]).push(l); });
    const chrs=[...new Set([...Object.keys(gb),...Object.keys(ga)])];
    const changed=[],stable=[],gone=[];
    chrs.forEach(c=>{
      const b=gb[c],a=ga[c];
      if(b&&!a){ gone.push(c); return; }
      if(!b&&a){ changed.push({chr:c,before:'',after:a[0].hex,nB:0,nA:a.length}); return; }
      const lb=b[b.length-1].hex, fa=a[0].hex;
      const sb=new Set(b.map(l=>l.hex)), sa=new Set(a.map(l=>l.hex));
      const sameSet = sb.size===sa.size && [...sb].every(x=>sa.has(x));
      if(!sameSet||lb!==fa) changed.push({chr:c,before:lb,after:fa,nB:b.length,nA:a.length});
      else stable.push(c);
    });
    return {t:m.t,note:m.note,changed:changed,stable:stable,gone:gone,nB:before.length,nA:after.length};
  });
}

/* ============ auto protocol notes document ============ */
function protocolNotes(logs, devName){
  logs=logs||S.logs;
  const rx=analyzeLogs(logs,['RX','READ']);
  const tx=analyzeLogs(logs,['TX']);
  const pairs=pairRR(logs);
  const marks=markDiff(logs,10);
  const L=[];
  L.push('# הערות פרוטוקול — BLE Lab');
  L.push('');
  L.push('נוצר: '+new Date().toLocaleString('he-IL'));
  L.push('התקן: '+(devName||(S.dev&&(S.dev.name||S.dev.id))||'לא ידוע'));
  L.push('רשומות: '+logs.length+' ('+logs.filter(l=>l.kind==='RX').length+' RX, '+logs.filter(l=>l.kind==='TX').length+' TX, '+logs.filter(l=>l.kind==='READ').length+' READ)');
  L.push('');
  L.push('> כל מה שכתוב כאן הוא השערה סטטיסטית מהלוג בלבד. אין כאן אימות מול חומרה או מסמכי יצרן.');
  L.push('');
  const sect=(title,arr)=>{
    L.push('## '+title);
    if(!arr.length){ L.push('אין נתונים.'); L.push(''); return; }
    arr.forEach(x=>{
      L.push('### '+x.chr+(nm(x.chr)?' — '+nm(x.chr):''));
      L.push('- הודעות: '+x.total+', ייחודיות: '+x.uniq+(x.avg!=null?', מרווח ממוצע '+x.avg+'ms':''));
      L.push('- אורכים: '+Object.entries(x.lens).map(([l,n])=>l+'B×'+n).join(', '));
      if(x.mask) L.push('- מסכה (?? = משתנה): `'+x.mask+'`');
      x.seqs.forEach(s=>L.push('- מונה/רצף: בייט '+s.pos+(s.w===2?'-'+(s.pos+1)+(s.le?' LE':' BE'):'')+' צעד '+s.step+' '+(s.dir==='up'?'עולה':'יורד')));
      if(x.counter) L.push('- '+x.counter);
      x.checksums.forEach(c=>L.push('- checksum אפשרי: '+c.name+' — '+c.where+' ('+c.rate+'% התאמה'+(c.strong?', מושלם':'')+')'));
      x.timestamps.forEach(t=>L.push('- '+t));
      x.structure.forEach(h=>L.push('- '+h));
      if(x.rep.length){ L.push('- חוזרות:'); x.rep.forEach(([h,n])=>L.push('  - '+n+'× `'+h+'`')); }
      L.push('');
    });
  };
  sect('מאפיינים — RX/READ (מהבקר)', rx);
  sect('מאפיינים — TX (מהטלפון/המסך)', tx);
  L.push('## זוגות בקשה/תגובה');
  if(!pairs.length) L.push('לא נמצאו זוגות TX→RX.');
  pairs.forEach(p=>L.push('- `'+short(p.tx).slice(0,8)+'` → `'+short(p.rx).slice(0,8)+'`: '+p.n+' פעמים, השהיה ממוצעת '+p.avg+'ms (min '+p.min+', max '+p.max+')'));
  L.push('');
  L.push('## אירועי MARK (לפני/אחרי)');
  if(!marks.length) L.push('אין MARK בלוג. במסך "השוואה" אפשר לסמן למשל RELEASE NOW.');
  marks.forEach(m=>{
    L.push('### '+m.note+' ('+new Date(m.t).toLocaleTimeString('he-IL')+')');
    L.push('חלון: '+m.nB+' רשומות לפני, '+m.nA+' אחרי.');
    if(m.changed.length){ L.push('השתנו:'); m.changed.forEach(c=>L.push('- `'+short(c.chr).slice(0,8)+'`: `'+c.before+'` ← `'+c.after+'`')); }
    else L.push('לא נראה שינוי בחלון.');
    if(m.stable.length) L.push('יציבים: '+m.stable.map(c=>short(c).slice(0,8)).join(', '));
    L.push('');
  });
  return L.join('\n');
}

/* ============ import: pasted/uploaded log text ============ */
// Parses several shapes into frozen-schema entries. Never touches S; the caller
// decides what to do with the result. Returns {fmt, entries, skipped}.
function parseImport(text){
  text=String(text||'').trim();
  if(!text) return {fmt:'empty', entries:[], skipped:0};
  // 1) JSON (our profile export or a bare array of entries)
  try{
    const j=JSON.parse(text);
    const arr=Array.isArray(j)?j:(j.log||j.logs||[]);
    if(arr.length&&arr[0]&&(arr[0].hex!==undefined||arr[0].kind!==undefined)){
      const es=[]; let sk=0;
      arr.forEach((o,i)=>{
        try{
          const kind=['RX','TX','READ','EVT','ERR'].indexOf(o.kind)>=0?o.kind:'RX';
          let t=typeof o.t==='number'?o.t:Date.parse(o.t||o.time_iso||o.time||'');
          if(!isFinite(t)) t=i;
          if(kind==='EVT'||kind==='ERR'){ // event/error entries may carry no payload
            const note=String(o.note||''); if(!note&&!o.hex){ sk++; return; }
            es.push({t:t,s:typeof o.s==='number'?o.s:0,dev:String(o.dev||o.device||'import'),kind:kind,chr:String(o.chr||o.characteristic||''),hex:'',ascii:'',len:0,note:note||'import'});
            return;
          }
          const u8=parseHex(String(o.hex||''));
          if(!u8.length){ sk++; return; }
          es.push({t:t, s:typeof o.s==='number'?o.s:0, dev:String(o.dev||o.device||'import'),
            kind:kind, chr:String(o.chr||o.characteristic||''), hex:hex(u8), ascii:asc(u8), len:u8.length,
            note:'import'+(o.note?': '+o.note:'')});
        }catch(e){ sk++; }
      });
      if(es.length) return {fmt:'json', entries:es, skipped:sk};
    }
  }catch(e){}
  // 2) CSV (our export: time_iso,session,device,kind,characteristic,len,hex,ascii,note)
  const lines=text.split(/\r?\n/).filter(l=>l.trim());
  if(/kind/i.test(lines[0])&&/hex/i.test(lines[0])&&lines[0].indexOf(',')>0){
    const rows=csvRows(text);
    const h=rows[0].map(x=>x.toLowerCase());
    const ix={t:h.indexOf('time_iso')>=0?h.indexOf('time_iso'):0, s:h.indexOf('session'), dev:h.indexOf('device'), kind:h.indexOf('kind'), chr:h.indexOf('characteristic'), hex:h.indexOf('hex'), note:h.indexOf('note')};
    const es=[]; let sk=0;
    rows.slice(1).forEach((r,i)=>{
      try{
        const kind=['RX','TX','READ','EVT','ERR'].indexOf((r[ix.kind]||'').toUpperCase())>=0?r[ix.kind].toUpperCase():'RX';
        let t=Date.parse(r[ix.t]||''); if(!isFinite(t)) t=i;
        let u8=null; try{ u8=parseHex(r[ix.hex]||''); }catch(e){}
        if(!u8||!u8.length){
          if((kind==='EVT'||kind==='ERR')&&ix.note>=0&&r[ix.note]){ es.push({t:t,s:ix.s>=0?(+r[ix.s]||0):0,dev:ix.dev>=0?r[ix.dev]:'import',kind:kind,chr:ix.chr>=0?String(r[ix.chr]||''):'',hex:'',ascii:'',len:0,note:r[ix.note]}); return; }
          sk++; return;
        }
        es.push({t:t, s:ix.s>=0?(+r[ix.s]||0):0, dev:ix.dev>=0?r[ix.dev]:'import',
          kind:kind, chr:ix.chr>=0?String(r[ix.chr]||''):'', hex:hex(u8), ascii:asc(u8), len:u8.length,
          note:'import'+(ix.note>=0&&r[ix.note]?': '+r[ix.note]:'')});
      }catch(e){ sk++; }
    });
    if(es.length) return {fmt:'csv', entries:es, skipped:sk};
  }
  // 3) our plain log text: "12:34:56.789 RX fec71234 aa bb cc  "ascii""
  const reLog=/^(\d{1,2}):(\d{2}):(\d{2})\.(\d{3})\s+(RX|TX|READ|EVT|ERR)\s*(?:(\S+)\s+)?(.*)$/;
  if(reLog.test(lines[0])){
    const es=[]; let sk=0;
    lines.forEach((l,i)=>{
      const m=reLog.exec(l); if(!m){ sk++; return; }
      const kind=m[5];
      const t=(((+m[1])*3600)+((+m[2])*60)+(+m[3]))*1000+(+m[4]);
      if(kind==='EVT'||kind==='ERR'){
        const note=((m[6]?m[6]+' ':'')+(m[7]||'')).trim();
        if(!note){ sk++; return; }
        es.push({t:t,s:0,dev:'import',kind:kind,chr:'',hex:'',ascii:'',len:0,note:note});
        return;
      }
      const hm=/^\s*((?:[0-9a-fA-F]{2}\s+)*[0-9a-fA-F]{2})\s*(?:"(.*)"\s*)?$/.exec(m[7]||'');
      let u8=null; if(hm){ try{ u8=parseHex(hm[1]); }catch(e){} }
      if(!u8||!u8.length){ sk++; return; }
      es.push({t:t,s:0,dev:'import',kind:kind,chr:m[6]||'',hex:hex(u8),ascii:asc(u8),len:u8.length,note:'import'});
    });
    if(es.length) return {fmt:'logtext', entries:es, skipped:sk};
  }
  // 4) btsnoop converted to text (btmon / Wireshark / nRF export): lines with
  //    "Handle: 0x..." and/or "Value: xx xx xx"
  const es=[]; let sk=0; let lastHandle=''; let pending='';
  const reH=/Handle:\s*(0x[0-9a-fA-F]+)/i, reV=/Value:\s*((?:[0-9a-fA-F]{2}[\s,]+)*[0-9a-fA-F]{2})/;
  lines.forEach(l=>{
    if(/command|write|sent/i.test(l)) pending='TX';
    else if(/event|notif|indicat|read resp|rcvd|receive/i.test(l)) pending='RX';
    const mh=reH.exec(l); if(mh) lastHandle=mh[1];
    const mv=reV.exec(l);
    if(mv){
      try{
        const u8=parseHex(mv[1]); if(!u8.length) return;
        const kind=/notif|indicat|read resp|rcvd|receive/i.test(l)?'RX':/write|command|sent/i.test(l)?'TX':(pending||'RX');
        es.push({t:es.length, s:0, dev:'import', kind:kind, chr:lastHandle, hex:hex(u8), ascii:asc(u8), len:u8.length, note:'import'});
        pending='';
      }catch(e){ sk++; }
    }
  });
  if(es.length) return {fmt:'btsnoop-text', entries:es, skipped:sk};
  // 5) generic fallback: any line with >=2 hex byte pairs
  lines.forEach(l=>{
    const mv=/\b((?:[0-9a-fA-F]{2}\s+){1,}[0-9a-fA-F]{2})\b/.exec(l);
    if(mv){ try{ const u8=parseHex(mv[1]); if(u8.length>=2) es.push({t:es.length,s:0,dev:'import',kind:'RX',chr:'',hex:hex(u8),ascii:asc(u8),len:u8.length,note:'import'}); }catch(e){ sk++; } }
    else sk++;
  });
  return {fmt:es.length?'generic-hex':'unknown', entries:es, skipped:sk};
}

// minimal CSV row parser (quoted fields, escaped quotes)
function csvRows(text){
  const rows=[]; let row=[],cur='',q=false;
  for(let i=0;i<text.length;i++){
    const c=text[i];
    if(q){ if(c==='"'){ if(text[i+1]==='"'){cur+='"';i++;} else q=false; } else cur+=c; }
    else if(c==='"') q=true;
    else if(c===','){ row.push(cur); cur=''; }
    else if(c==='\n'||c==='\r'){ if(cur||row.length){ row.push(cur); rows.push(row); row=[]; cur=''; } if(c==='\r'&&text[i+1]==='\n') i++; }
    else cur+=c;
  }
  if(cur||row.length){ row.push(cur); rows.push(row); }
  return rows;
}

/* ============ hex diff (kept from step 0 for cmp.js) ============ */
function diffHex(a,b){
  const A=(a||'').split(' '),B=(b||'').split(' '); const n=Math.max(A.length,B.length); let o='';
  for(let i=0;i<n;i++){ const x=A[i]||'--',y=B[i]||'--'; o+= x===y? x+' ' : '<span class="chg">'+y+'</span> '; }
  return o;
}
