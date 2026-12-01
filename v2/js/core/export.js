// Export, copy, share
// Owner: Stream D. Classic script (shared global scope), see docs/ARCHITECTURE.md
"use strict";
/* ============ export ============ */
function csv(){ const h=['time_iso','session','device','kind','characteristic','len','hex','ascii','note']; const q=v=>'"'+String(v).replace(/"/g,'""')+'"'; return [h.join(',')].concat(S.logs.map(l=>[new Date(l.t).toISOString(),l.s,l.dev,l.kind,l.chr,l.len,l.hex,l.ascii,l.note].map(q).join(','))).join('\n'); }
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
  try{ const a=document.createElement('a'); a.href=URL.createObjectURL(new Blob([text],{type:mime})); a.download=name; document.body.appendChild(a); a.click(); a.remove(); toast('הקובץ נשמר/הורד','ok'); }
  catch(e){ toast('הורדה נכשלה, השתמש בהעתק','bad'); }
}
async function copyText(t){ try{ await navigator.clipboard.writeText(t); toast('הועתק','ok'); }catch(e){ toast('העתקה נכשלה','bad'); } }


function logText(){ return S.logs.map(l=>ts(l.t)+' '+l.kind+' '+(l.chr?short(l.chr).slice(0,8)+' ':'')+(l.hex?l.hex+'  "'+l.ascii+'"':l.note)).join('\n'); }
