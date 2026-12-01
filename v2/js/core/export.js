// Export, import, copy, share
// Owner: Stream D. Classic script (shared global scope), see docs/ARCHITECTURE.md
"use strict";
/* ============ legacy sync helpers (other screens call these; they work on the in-memory tail S.logs) ============ */
function csvOf(rows){ const h=['time_iso','session','device','kind','characteristic','len','hex','ascii','note']; const q=v=>'"'+String(v).replace(/"/g,'""')+'"';
  return [h.join(',')].concat(rows.map(l=>[new Date(l.t).toISOString(),l.s,l.dev,l.kind,l.chr,l.len,l.hex,l.ascii,l.note].map(q).join(','))).join('\n'); }
function csv(){ return csvOf(S.logs); }
function profileJson(){
  return JSON.stringify({exported:new Date().toISOString(), device:S.dev?{id:S.dev.id,name:S.dev.name}:null,
    services:S.services.map(s=>({uuid:s.uuid,name:nm(s.uuid),chars:s.chars.map(c=>({uuid:c.uuid,name:nm(c.uuid),props:Object.keys(c.props).filter(k=>c.props[k])}))})),
    knownDevices:S.known, advertisements:Object.values(S.seen).map(({dev,...r})=>r), analysis:analyze(), library:S.lib, sequences:S.seqs, snapshots:S.snaps, log:S.logs},null,1);
}
async function deliver(name, text, mime){
  try{
    const f=new File([text],name,{type:mime});
    if(navigator.canShare&&navigator.canShare({files:[f]})){ await navigator.share({files:[f],title:name}); return; }
  }catch(e){ if(e.name==='AbortError') return; }
  try{ const a=document.createElement('a'); a.href=URL.createObjectURL(new Blob([text],{type:mime})); a.download=name; document.body.appendChild(a); a.click(); a.remove(); toast(T('saved'),'ok'); }
  catch(e){ toast(T('dlFail'),'bad'); }
}
async function copyText(t){ try{ await navigator.clipboard.writeText(t); toast(T('copied'),'ok'); }catch(e){ toast(T('copyFail'),'bad'); } }
function logText(){ return S.logs.map(l=>ts(l.t)+' '+l.kind+' '+(l.chr?short(l.chr).slice(0,8)+' ':'')+(l.hex?l.hex+'  "'+l.ascii+'"':l.note)).join('\n'); }

i18nAdd({
  saved:['הקובץ נשמר/הורד','File saved/downloaded'], dlFail:['הורדה נכשלה, השתמש בהעתק','Download failed, use copy'],
  copied:['הועתק','Copied'], copyFail:['העתקה נכשלה','Copy failed'],
  rptTitle:['דוח BLE Lab','BLE Lab report'], rptRange:['טווח','Range'], rptSessions:['ניסויים (sessions)','Sessions'],
  rptKinds:['רשומות לפי סוג','Entries by kind'], rptChars:['מאפיינים (characteristics)','Characteristics'],
  rptMarks:['סימוני MARK וחלון התגובה אחריהם','MARK events and the response window after each'],
  rptProblems:['ניתוקים, פערי לכידה ושגיאות','Disconnects, capture gaps and errors'], rptDevices:['התקנים','Devices'],
  rptNone:['אין','none']
});

/* ============ range handling ============ */
// range = {from, to, sessions[], kinds[], text}. Everything is read from IndexedDB, not from the in-memory tail.
async function rangeRows(range){ return Store.query(Object.assign({}, range||{})); }
function iso(t){ return new Date(t).toISOString(); }
function tsFull(t){ const d=new Date(t); const p=(n,l=2)=>String(n).padStart(l,'0'); return d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate())+' '+p(d.getHours())+':'+p(d.getMinutes())+':'+p(d.getSeconds())+'.'+p(d.getMilliseconds(),3); }
function stamp(){ return new Date().toISOString().replace(/[:T]/g,'-').slice(0,19); }

/* ============ formats ============ */
// Full JSON. This is also the import format.
async function buildJson(range){
  const rows = await rangeRows(range);
  const sess = (await Store.sessions()).filter(m=>rows.some(r=>r.s===m.id));
  const ann = await Store.annAll();
  let analysis=[]; try{ analysis=analyze(); }catch(e){}
  return JSON.stringify({format:'blelab-export', version:2, exported:iso(Date.now()), lang:LANG, range:range||{},
    device:S.dev?{id:S.dev.id,name:S.dev.name}:null,
    services:S.services.map(s=>({uuid:s.uuid,name:nm(s.uuid),chars:s.chars.map(c=>({uuid:c.uuid,name:nm(c.uuid),props:Object.keys(c.props).filter(k=>c.props[k])}))})),
    sessions:sess, knownDevices:S.known, advertisements:Object.values(S.seen).map(({dev,...r})=>r), analysis,
    library:S.lib, sequences:S.seqs, snapshots:S.snaps, qr:(typeof QR!=='undefined'?QR.exportData():null),
    annotations:rows.filter(r=>ann[r.id]).map(r=>({t:r.t,s:r.s,kind:r.kind,chr:r.chr,hex:r.hex,star:ann[r.id].star,note:ann[r.id].note})),
    log:rows.map(({id,imp,...r})=>r)}, null, 1);
}
async function buildCsv(range){ return csvOf(await rangeRows(range)); }
// Wireshark: text2pcap import. One packet per entry. Timestamp, offset, hex bytes. Direction and characteristic go into '#' comment lines (text2pcap ignores them).
// NOTE: these are raw GATT values, not full BLE link-layer frames, so Wireshark shows them as user-defined data (DLT 147). Not tested against a real Wireshark here.
async function buildWireshark(range){
  const rows = (await rangeRows(range)).filter(r=>r.hex);
  const out = ['# BLE Lab export for Wireshark (text2pcap). '+rows.length+' packets, generated '+iso(Date.now()),
    '# Import: text2pcap -t "%Y-%m-%d %H:%M:%S." -l 147 this-file.txt out.pcap   (then open out.pcap; DLT 147 = USER0)',
    '# Each packet is a raw GATT value (RX = notify/indicate, READ = read response, TX = write). Direction and UUID are in the comment line above each packet.',''];
  rows.forEach(r=>{ const b=r.hex.split(' '); out.push('# '+r.kind+' '+(r.chr||'')+' session '+r.s+' dev '+r.dev+(r.note?' '+r.note:''));
    for(let o=0;o<b.length;o+=16) out.push((o===0?tsFull(r.t)+' ':'')+o.toString(16).padStart(6,'0')+' '+b.slice(o,o+16).join(' '));
    out.push(''); });
  return out.join('\n');
}
async function buildMarkdown(range){
  const rows = await rangeRows(range); const sess = (await Store.sessions()).filter(m=>rows.some(r=>r.s===m.id)); const ann=await Store.annAll();
  const L=[]; const code=s=>'`'+String(s).replace(/`/g,"'")+'`';
  L.push('# '+T('rptTitle')); L.push('');
  L.push('- '+T('rptRange')+': '+(rows.length?iso(rows[0].t)+' → '+iso(rows[rows.length-1].t):T('rptNone'))+', '+rows.length+' entries');
  L.push('- exported: '+iso(Date.now())+' · '+navigator.userAgent.slice(0,100)); L.push('');
  L.push('## '+T('rptSessions')); L.push('');
  sess.forEach(m=>{ L.push('- '+iso(m.start)+' (id '+m.id+') dev '+code(m.dev||'?')+', '+rows.filter(r=>r.s===m.id).length+' entries'+(m.tags&&m.tags.length?', tags: '+m.tags.join(', '):'')+(m.note?', note: '+m.note.replace(/\n/g,' '):'')); });
  L.push(''); L.push('## '+T('rptDevices')); L.push('');
  const kn=Object.values(S.known); if(!kn.length) L.push('- '+T('rptNone')); kn.forEach(k=>L.push('- '+code(k.label||k.name||'?')+' id '+code((k.id||'').slice(0,12))+(k.fp?' fp '+code(k.fp):'')+(k.note?' note: '+k.note:'')+(k.mine?' (mine)':'')));
  L.push(''); L.push('## '+T('rptKinds')); L.push('');
  const kinds={}; rows.forEach(r=>kinds[r.kind]=(kinds[r.kind]||0)+1); L.push(Object.entries(kinds).map(([k,v])=>k+': '+v).join(' · ')||T('rptNone'));
  L.push(''); L.push('## '+T('rptChars')); L.push('');
  const by={}; rows.filter(r=>r.hex&&r.chr).forEach(r=>{ const o=by[r.chr]=by[r.chr]||{n:0,u:{},kinds:{},len:{}}; o.n++; o.u[r.hex]=(o.u[r.hex]||0)+1; o.kinds[r.kind]=1; o.len[r.len]=1; });
  const ch=Object.entries(by); if(!ch.length) L.push(T('rptNone'));
  ch.forEach(([u,o])=>{ const top=Object.entries(o.u).sort((a,b)=>b[1]-a[1]).slice(0,8);
    L.push('### '+code(short(u))+' '+nm(u)); L.push('- '+o.n+' msgs, '+Object.keys(o.u).length+' unique, kinds '+Object.keys(o.kinds).join('/')+', lengths '+Object.keys(o.len).join(','));
    top.forEach(([h,c])=>L.push('  - '+c+'× '+code(h))); L.push(''); });
  try{ const a=analyze(); if(a.length){ L.push('### analyze()'); a.forEach(x=>L.push('- '+code(short(x.chr))+': '+x.total+' msgs, '+x.uniq+' unique'+(x.counter?' · '+x.counter:''))); L.push(''); } }catch(e){}
  L.push('## '+T('rptMarks')); L.push('');
  const marks=rows.filter(r=>r.note.indexOf('MARK:')===0);
  if(!marks.length) L.push(T('rptNone'));
  marks.forEach(mk=>{ L.push('### '+mk.note+' @ '+tsFull(mk.t));
    const w=rows.filter(r=>r.t>=mk.t-2000&&r.t<=mk.t+30000&&r!==mk&&r.s===mk.s&&r.note.indexOf('MARK:')!==0);
    if(!w.length) L.push('(no entries within -2s..+30s)'); w.slice(0,60).forEach(r=>L.push('- '+((r.t-mk.t)>=0?'+':'')+((r.t-mk.t)/1000).toFixed(3)+'s '+r.kind+' '+code(short(r.chr).slice(0,8))+' '+(r.hex?code(r.hex)+' "'+r.ascii+'"':r.note)));
    if(w.length>60) L.push('- … '+(w.length-60)+' more'); L.push(''); });
  L.push('## '+T('rptProblems')); L.push('');
  const pr=rows.filter(r=>r.kind==='ERR'||/disconnected|GAP|connected in|WAKELOCK/.test(r.note));
  if(!pr.length) L.push(T('rptNone')); pr.slice(0,200).forEach(r=>L.push('- '+tsFull(r.t)+' '+r.kind+' '+r.note));
  const st=rows.filter(r=>ann[r.id]); if(st.length){ L.push(''); L.push('## Starred / noted entries'); L.push(''); st.forEach(r=>L.push('- '+tsFull(r.t)+' '+(ann[r.id].star?'★ ':'')+r.kind+' '+code(r.hex||r.note)+(ann[r.id].note?' — '+ann[r.id].note:''))); }
  return L.join('\n');
}
const FORMATS = {
  csv:{name:()=>'blelab-'+stamp()+'.csv', mime:'text/csv', build:buildCsv},
  json:{name:()=>'blelab-'+stamp()+'.json', mime:'application/json', build:buildJson},
  md:{name:()=>'blelab-report-'+stamp()+'.md', mime:'text/markdown', build:buildMarkdown},
  wireshark:{name:()=>'blelab-wireshark-'+stamp()+'.txt', mime:'text/plain', build:buildWireshark}
};
async function exportRange(fmt, range, mode){ // mode: 'share' | 'copy'
  const f=FORMATS[fmt]; const text=await f.build(range);
  if(mode==='copy') return copyText(text);
  return deliver(f.name(), text, f.mime);
}

/* ============ import ============ */
function parseCsv(text){
  const rows=[]; let r=[],f='',q=false;
  for(let i=0;i<text.length;i++){ const c=text[i];
    if(q){ if(c==='"'){ if(text[i+1]==='"'){f+='"';i++;} else q=false; } else f+=c; }
    else if(c==='"') q=true; else if(c===','){ r.push(f); f=''; } else if(c==='\n'||c==='\r'){ if(c==='\r'&&text[i+1]==='\n') i++; r.push(f); f=''; if(r.length>1||r[0]!=='') rows.push(r); r=[]; } else f+=c; }
  if(f!==''||r.length){ r.push(f); rows.push(r); }
  return rows;
}
// Accepts a BLE Lab JSON export (v2 or the older profile JSON with "log") or a BLE Lab CSV.
async function importText(text, name){
  let logs, sessions=[];
  const t=text.trim();
  if(t[0]==='{'||t[0]==='['){
    const j=JSON.parse(t); logs=Array.isArray(j)?j:(j.log||j.logs); sessions=j.sessions||[];
    try{ if(j.qr&&j.qr.qrRegistry&&typeof QR!=='undefined'){ Object.keys(j.qr.qrRegistry).forEach(k=>{ if(!QR.REG[k]) QR.REG[k]=j.qr.qrRegistry[k]; }); QR.save(); } }catch(e){}
    if(!Array.isArray(logs)) throw new Error(T('impNoLog'));
  } else {
    const rows=parseCsv(t); const h=rows.shift()||[]; const ix=n=>h.indexOf(n);
    if(ix('time_iso')<0||ix('hex')<0) throw new Error(T('impBadCsv'));
    logs=rows.map(r=>({t:Date.parse(r[ix('time_iso')]), s:+r[ix('session')]||0, dev:r[ix('device')], kind:r[ix('kind')], chr:r[ix('characteristic')], len:+r[ix('len')]||0, hex:r[ix('hex')], ascii:r[ix('ascii')], note:r[ix('note')]}));
  }
  const res=await Store.importLogs(logs, sessions);
  // keep the in-memory tail consistent with what is now in the database
  const tail=await Store.query({desc:true,limit:3000}); const mine=new Set(S.logs.map(_key));
  const older=tail.reverse().filter(x=>!mine.has(_key(x))).map(({id,imp,...r})=>r); S.logs.push(...older); S.logs.sort((a,b)=>a.t-b.t);
  return res;
}
i18nAdd({impNoLog:['הקובץ לא מכיל לוג','File has no log array'], impBadCsv:['CSV לא בפורמט של BLE Lab','CSV is not in BLE Lab format']});
