// Command library, template builder, bounded sweep and ping/probe (write paths)
// Owner: Stream C. Classic script (shared global scope), see docs/ARCHITECTURE.md
"use strict";
/* ============ safety gate ============
   Contract: every characteristic write goes through sendGuard().
   Default is read-only: S.armed starts false (store.js) and every write
   path needs the armed flag plus a fresh confirmation. */
async function sendGuard(label, meta){
  if(!connected()){ toast('לא מחובר לבקר','bad'); return false; }
  if(!S.armed){ toast('מצב קריאה-בלבד פעיל. הפעל "מצב בדיקה" קודם.','bad'); return false; }
  return confirm('שליחה פיזית לבקר!\n'+label+(meta?'\n'+meta:'')+'\n\nודא שהמנעול מחוץ לעגלה ובטוח להפעלה.');
}

/* ============ shared async helpers (used by sweep, probe, sequences) ============ */
function sleepAbort(ms){
  return new Promise(res=>{
    const t0=Date.now();
    const iv=setInterval(()=>{
      if(S.abort){ clearInterval(iv); res({aborted:true}); }
      else if(Date.now()-t0>=ms){ clearInterval(iv); res({}); }
    },60);
  });
}
// mask: '99 ?? ff' where ?? or xx matches any byte. Empty mask matches anything.
function maskMatch(hexStr, mask){
  if(!mask||!mask.trim()) return true;
  const a=(hexStr||'').split(' ').filter(Boolean), m=mask.trim().split(/\s+/);
  if(a.length!==m.length) return false;
  for(let i=0;i<m.length;i++){
    const w=m[i].toLowerCase();
    if(w==='??'||w==='xx') continue;
    if((a[i]||'').toLowerCase()!==w) return false;
  }
  return true;
}
// Wait for an RX/READ log entry at/after `since` matching chr+mask. Polls S.logs
// (Bus has no off(), so polling avoids leaking handlers). Resolves {entry}|{timeout}|{aborted}.
function waitForLog(o){
  const t0=Date.now(); const since=o.since!=null?o.since:t0-50;
  return new Promise(res=>{
    const iv=setInterval(()=>{
      if(S.abort){ clearInterval(iv); return res({aborted:true}); }
      const e=S.logs.find(l=>l.t>=since&&(l.kind==='RX'||l.kind==='READ')&&(!o.chr||l.chr===o.chr)&&maskMatch(l.hex,o.mask));
      if(e){ clearInterval(iv); return res({entry:e}); }
      if(Date.now()-t0>=(o.timeout||3000)){ clearInterval(iv); res({timeout:true}); }
    },70);
  });
}

/* ============ template engine ============
   HEX רגיל, ובתוך סוגריים מסולסלים:
   {v:name}  ערך משתנה שמוזן בכל הרצה (HEX, או dec:NN בעשרוני)
   {ctr}     בייט מונה שעולה אוטומטית אחרי כל שליחה (נשמר לכל פקודה שמורה)
   {sum}     בייט סכום (8 ביט) של כל הבייטים שלפניו
   {xor}     בייט XOR של כל הבייטים שלפניו
   {len}     בייט אורך כולל של ההודעה */
function tplVarNames(tpl){
  const out=[]; const re=/\{\s*v\s*:([^{}]+)\}/gi; let m;
  while((m=re.exec(tpl||''))){ const n=m[1].trim(); if(!out.includes(n)) out.push(n); }
  return out;
}
function tplUsesCtr(tpl){ return /\{\s*ctr\s*\}/i.test(tpl||''); }
function parseVarVal(s){
  s=String(s==null?'':s).trim();
  const dm=/^dec\s*:\s*(\d+)$/i.exec(s);
  if(dm){
    let n=+dm[1]; if(n>0xffffffff) throw new Error('dec: גדול מדי');
    const b=[]; do{ b.unshift(n&255); n=Math.floor(n/256); }while(n>0);
    return new Uint8Array(b);
  }
  return parseHex(s);
}
function buildPayload(tpl, vars, ctr){
  if(!tpl||!tpl.trim()) throw new Error('תבנית ריקה');
  const re=/\{([^{}]*)\}/g; let m, last=0; const parts=[];
  while((m=re.exec(tpl))){ parts.push({hex:tpl.slice(last,m.index), tok:m[1].trim().toLowerCase()}); last=m.index+m[0].length; }
  parts.push({hex:tpl.slice(last), tok:null});
  const bytes=[]; const lenSlots=[];
  for(const p of parts){
    const h=p.hex.replace(/0x/gi,'').replace(/[^0-9a-fA-F]/g,'');
    if(h.length%2) throw new Error('HEX לא זוגי ליד: '+p.hex.trim().slice(0,24));
    for(let i=0;i<h.length;i+=2) bytes.push(parseInt(h.substr(i,2),16));
    if(p.tok==null) continue;
    if(/^v\s*:/.test(p.tok)){
      const name=p.tok.slice(p.tok.indexOf(':')+1).trim();
      const raw=(vars||{})[name];
      if(raw==null||!String(raw).trim()) throw new Error('חסר ערך למשתנה '+name);
      const vb=parseVarVal(raw);
      for(const b of vb) bytes.push(b);
    }
    else if(p.tok==='ctr') bytes.push((ctr||0)&255);
    else if(p.tok==='sum'){ let s=0; for(const b of bytes) s=(s+b)&255; bytes.push(s); }
    else if(p.tok==='xor'){ let s=0; for(const b of bytes) s^=b; bytes.push(s); }
    else if(p.tok==='len'){ lenSlots.push(bytes.length); bytes.push(0); }
    else throw new Error('תגית לא מוכרת: {'+p.tok+'}');
  }
  for(const i of lenSlots) bytes[i]=bytes.length&255;
  return new Uint8Array(bytes);
}

/* ============ command library (S.lib) ============
   Entry: {name, chr, fmt, data, mode, ok, tags[], dev, tpl, vars{}, ctr, note, runs{sent,lastT}}
   dev = S.known id של בקר ספציפי, או '' לפקודה כללית. ok = סימון "עבד" ידני. */
function libNorm(x){
  if(!x.tags) x.tags=[];
  if(x.dev===undefined) x.dev='';
  if(x.tpl===undefined) x.tpl='';
  if(!x.vars) x.vars={};
  if(x.ctr===undefined) x.ctr=0;
  if(x.fmt===undefined) x.fmt='hex';
  if(!x.mode) x.mode='resp';
  if(x.ok===undefined) x.ok=false;
  if(!x.runs) x.runs={sent:0,lastT:0};
  return x;
}
function libFind(ref){
  if(typeof ref==='number'){ return S.lib[ref]?{x:libNorm(S.lib[ref]),i:ref}:null; }
  const i=S.lib.findIndex(x=>x.name===ref);
  return i<0?null:{x:libNorm(S.lib[i]),i};
}
// Resolve a library entry to bytes: from template (with counter) or raw data.
function libPayload(x, varsOverride){
  libNorm(x);
  if(x.tpl) return buildPayload(x.tpl, Object.assign({},x.vars,varsOverride||{}), x.ctr);
  return parseData(x.data, x.fmt);
}
// Send a library entry. Goes through sendGuard unless opts.skipGuard (sequence/sweep already guarded).
async function cmdSend(x, opts){
  opts=opts||{};
  const u8=libPayload(x, opts.vars);
  if(!opts.skipGuard && !(await sendGuard(x.name+' → '+short(x.chr)+'  '+hex(u8)))) return false;
  await writeChar(x.chr, u8, x.mode);
  libNorm(x); x.runs.sent++; x.runs.lastT=Date.now();
  if(x.tpl&&tplUsesCtr(x.tpl)) x.ctr=((x.ctr||0)+1)&255;
  persist();
  return true;
}

/* ============ bounded sweep ============
   Sends an ascending value range into one template variable.
   Rate limited (min SWEEP_MIN_GAP ms between sends), bounded to SWEEP_MAX sends,
   hard stop via S.abort, optional auto-stop on a matching response. */
const SWEEP_MAX=256, SWEEP_MIN_GAP=250;
const Sweep={active:false, i:0, total:0, stop:''};
function sweepBuild(o){
  const from=parseInt(String(o.from).replace(/^0x/i,''),16), to=parseInt(String(o.to).replace(/^0x/i,''),16);
  if(isNaN(from)||isNaN(to)||from<0||to>255||from>to) throw new Error('טווח לא תקין (00 עד ff)');
  if(to-from+1>SWEEP_MAX) throw new Error('הסוויפ מוגבל ל-'+SWEEP_MAX+' שילוחים');
  if(!tplVarNames(o.tpl).includes(o.varName)) throw new Error('התבנית חייבת להכיל {v:'+o.varName+'}');
  const out=[];
  for(let v=from;v<=to;v++){ const vars={}; vars[o.varName]=v.toString(16).padStart(2,'0'); out.push(buildPayload(o.tpl,vars,0)); }
  return out;
}
async function sweepRun(o){
  const payloads=sweepBuild(o);
  const gap=Math.max(SWEEP_MIN_GAP,+o.gap||500);
  if(!(await sendGuard(short(o.chr)+' · סוויפ '+payloads.length+' שילוחים',
    'קצב: כל '+gap+'ms · עצירה: כפתור עצור קשה'+(o.stopMask?' או תגובה '+o.stopMask:'')))) return;
  S.abort=false; Object.assign(Sweep,{active:true,total:payloads.length,i:0,stop:''});
  addLog('EVT',o.chr,null,'sweep start '+payloads.length+' pkts, gap '+gap+'ms');
  for(let i=0;i<payloads.length;i++){
    if(S.abort){ Sweep.stop='נעצר ידנית'; break; }
    if(!connected()){ Sweep.stop='התקן התנתק'; break; }
    Sweep.i=i+1; if(S.tab==='send') render();
    const ts=Date.now();
    try{ await writeChar(o.chr,payloads[i],o.mode||'resp'); }
    catch(e){ Sweep.stop='שגיאת כתיבה: '+e.message; addLog('ERR',o.chr,null,'sweep write: '+e.message); break; }
    if(o.stopMask){
      const r=await waitForLog({chr:'',mask:o.stopMask,since:ts,timeout:gap});
      if(r.aborted){ Sweep.stop='נעצר ידנית'; break; }
      if(r.entry){ Sweep.stop='התקבלה תגובה: '+r.entry.hex; break; }
    }else{
      const r=await sleepAbort(gap);
      if(r.aborted){ Sweep.stop='נעצר ידנית'; break; }
    }
  }
  Sweep.active=false;
  addLog('EVT',o.chr,null,'sweep end, '+Sweep.i+'/'+Sweep.total+(Sweep.stop?' · '+Sweep.stop:''));
  if(S.tab==='send') render();
}

/* ============ ping / probe ============
   Safe probes first: reads of readable characteristics + subscribing to
   notifications need no armed flag (read-only). Write probes send only
   empty/minimal frames, only to explicitly picked characteristics,
   behind sendGuard. Every response is logged with latency. */
const PROBE_FRAMES={
  empty:{label:'ריק (0 בתים)', bytes:()=>new Uint8Array(0)},
  zero:{label:'בייט אפס (00)', bytes:()=>new Uint8Array([0])},
  one:{label:'מינימלי (01)', bytes:()=>new Uint8Array([1])}
};
const Probe={active:false, kind:'', i:0, total:0, results:[]};
async function probeReads(){
  if(!connected()) return toast('לא מחובר','bad');
  await listenAll();
  S.abort=false;
  Object.assign(Probe,{active:true,kind:'read',i:0,results:[]});
  const chars=S.chars.filter(c=>c.props.read);
  Probe.total=chars.length;
  addLog('EVT','',null,'probe reads start ('+chars.length+')');
  for(const c of chars){
    if(S.abort) break;
    Probe.i++; if(S.tab==='send') render();
    const t0=performance.now();
    const u8=await readChar(c.uuid); // logs READ or ERR itself
    const ms=Math.round(performance.now()-t0);
    Probe.results.push({chr:c.uuid, kind:'read', frame:'', ok:!!u8, latMs:ms, resp:u8?hex(u8):'', err:u8?'':'קריאה נכשלה'});
    await sleepAbort(120);
  }
  Probe.active=false;
  addLog('EVT','',null,'probe reads end, '+Probe.results.filter(r=>r.ok).length+'/'+Probe.results.length+' הצליחו');
  if(S.tab==='send') render();
}
async function probeWrites(picks, frameKind, windowMs){
  if(!connected()) return toast('לא מחובר','bad');
  if(!picks.length) return toast('לא סומנו מאפיינים לכתיבה','bad');
  const fr=PROBE_FRAMES[frameKind]||PROBE_FRAMES.empty;
  if(!(await sendGuard('פרוב כתיבה: '+picks.length+' מאפיינים · פריים '+fr.label,
    'רק פריימים מינימליים שנבחרו במפורש. המנעול חייב להיות מחוץ לעגלה.'))) return;
  await listenAll();
  S.abort=false;
  Object.assign(Probe,{active:true,kind:'write',i:0,results:[]});
  Probe.total=picks.length;
  const win=Math.max(300,+windowMs||1500);
  addLog('EVT','',null,'probe writes start ('+picks.length+' × '+fr.label+')');
  for(const u of picks){
    if(S.abort||!connected()) break;
    Probe.i++; if(S.tab==='send') render();
    const t0=performance.now(), tms=Date.now();
    let ok=true, err='';
    try{ await writeChar(u, fr.bytes(), 'resp'); }
    catch(e){ ok=false; err=e.name+': '+e.message; addLog('ERR',u,null,'probe write: '+err); }
    const wMs=Math.round(performance.now()-t0);
    let resp='', lat=wMs+' (כתיבה)';
    const r=await waitForLog({chr:'', mask:'', since:tms, timeout:win});
    if(r.entry){ resp=r.entry.hex; lat=(r.entry.t-tms); }
    Probe.results.push({chr:u, kind:'write', frame:hex(fr.bytes())||'(ריק)', ok, latMs:lat, resp:resp||'אין תגובה', err});
  }
  Probe.active=false;
  addLog('EVT','',null,'probe writes end, '+Probe.results.filter(r=>r.ok).length+'/'+Probe.results.length+' נשלחו');
  if(S.tab==='send') render();
}
