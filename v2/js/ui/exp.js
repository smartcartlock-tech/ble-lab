// Screen: exp (export by time range, share sheet, import)
// Owner: Stream D. Classic script (shared global scope), see docs/ARCHITECTURE.md
"use strict";
i18nAdd({
  nav_exp:['ייצוא','Export'], xTitle:['ייצוא','Export'], xInfo:['ב-iPhone ייפתח חלון שיתוף (שמור לקבצים / וואטסאפ). הקובץ נבנה מכל ההיסטוריה השמורה, לא רק מהזיכרון.','On iPhone the share sheet opens (Save to Files / WhatsApp). The file is built from the full saved history, not just memory.'],
  xRange:['טווח זמן','Time range'], xAll:['הכול','Everything'], xLast:['X דקות אחרונות','Last X minutes'], xSess:['ניסוי אחד','One session'], xCustom:['טווח מותאם','Custom range'], xMarks:['סביב סימוני MARK (±שניות)','Around MARK events (± seconds)'],
  xMin:['דקות','Minutes'], xSec:['שניות לפני/אחרי','Seconds before/after'], xPick:['בחר ניסוי','Pick a session'], xFrom:['מ-','From'], xTo:['עד','To'],
  xKinds:['סוגי רשומות','Entry kinds'], xFmt:['פורמט','Format'], xCsv:['CSV','CSV'], xJson:['JSON מלא (גם ליבוא חוזר)','Full JSON (also re-importable)'], xMd:['דוח Markdown (לשליחה לניתוח)','Markdown report (to send for analysis)'], xWs:['טקסט ל-Wireshark','Wireshark text (text2pcap)'],
  xShare:['שתף','Share'], xCopy:['העתק','Copy'], xCount:['{0} רשומות בטווח','{0} entries in range'], xImport:['ייבוא ייצוא קודם','Import an earlier export'], xImpInfo:['קובץ JSON או CSV של BLE Lab. כפילויות מדולגות.','BLE Lab JSON or CSV file. Duplicates are skipped.'],
  xImpDone:['יובאו {0}, כפילויות {1}, לא תקינות {2}','Imported {0}, duplicates {1}, invalid {2}'], xImpFail:['ייבוא נכשל: {0}','Import failed: {0}'], xBusy:['מכין…','Building…'], xEmpty:['אין רשומות בטווח','No entries in range'],
  xWsNote:['ל-Wireshark: ערכי GATT גולמיים, לא מסגרות BLE מלאות. לא נבדק מול Wireshark אמיתי.','Wireshark: raw GATT values, not full BLE frames. Not tested against real Wireshark.']
});
navLabel('exp','nav_exp');
const XR = { mode:'all', mins:30, sess:null, from:'', to:'', sec:15, fmt:'md', kinds:{RX:1,TX:1,READ:1,EVT:1,ERR:1} };
async function xRange(){
  const r={};
  const ks=Object.keys(XR.kinds).filter(k=>XR.kinds[k]); if(ks.length<5) r.kinds=ks;
  if(XR.mode==='last'){ r.from=Date.now()-XR.mins*60000; }
  else if(XR.mode==='session'){ r.sessions=[XR.sess]; }
  else if(XR.mode==='custom'){ if(XR.from) r.from=new Date(XR.from).getTime(); if(XR.to) r.to=new Date(XR.to).getTime(); }
  else if(XR.mode==='marks'){ const all=await Store.query({text:'MARK:',kinds:['EVT']}); r.windows=all.map(m=>[m.t-XR.sec*1000,m.t+XR.sec*1000]); if(!r.windows.length) r.from=r.to=0; }
  return r;
}
// windows support: query each window, merge by id
const _q=Store.query.bind(Store);
Store.query=async function(o){ if(o&&o.windows){ const m=new Map(); for(const w of o.windows){ const p=Object.assign({},o,{windows:null,from:w[0],to:w[1]}); (await _q(p)).forEach(r=>m.set(r.id,r)); } return [...m.values()].sort((a,b)=>a.t-b.t); } return _q(o); };
function vExp(){
  const opt=(v,t)=>`<option value="${v}" ${XR.mode===v?'selected':''}>${t}</option>`;
  const kb=Object.keys(XR.kinds).map(k=>`<button class="chip ${XR.kinds[k]?'on':''} ${k}" onclick="XR.kinds['${k}']=XR.kinds['${k}']?0:1;render()">${k}</button>`).join('');
  const fm=(v,t)=>`<label class="item row"><input type="radio" name="xf" style="width:auto" ${XR.fmt===v?'checked':''} onchange="XR.fmt='${v}';render()"> ${t}</label>`;
  return `<div class="card"><h2>${T('xTitle')}</h2><p class="note">${T('xInfo')}</p>
   <label class="note">${T('xRange')}</label><select onchange="XR.mode=this.value;render()">${opt('all',T('xAll'))}${opt('last',T('xLast'))}${opt('session',T('xSess'))}${opt('marks',T('xMarks'))}${opt('custom',T('xCustom'))}</select>
   ${XR.mode==='last'?`<label class="note">${T('xMin')}</label><input type="number" min="1" value="${XR.mins}" onchange="XR.mins=+this.value||30;xCount()">`:''}
   ${XR.mode==='marks'?`<label class="note">${T('xSec')}</label><input type="number" min="1" value="${XR.sec}" onchange="XR.sec=+this.value||15;xCount()">`:''}
   ${XR.mode==='session'?`<select id="xsess" onchange="XR.sess=+this.value;xCount()"></select>`:''}
   ${XR.mode==='custom'?`<label class="note">${T('xFrom')}<input type="datetime-local" value="${XR.from}" onchange="XR.from=this.value;xCount()"></label><label class="note">${T('xTo')}<input type="datetime-local" value="${XR.to}" onchange="XR.to=this.value;xCount()"></label>`:''}
   <label class="note">${T('xKinds')}</label><div class="row">${kb}</div>
   <div class="note" id="xcnt" style="margin-top:6px">…</div></div>
   <div class="card"><h2>${T('xFmt')}</h2>${fm('md',T('xMd'))}${fm('json',T('xJson'))}${fm('csv',T('xCsv'))}${fm('wireshark',T('xWs'))}
   ${XR.fmt==='wireshark'?`<p class="note warn">${T('xWsNote')}</p>`:''}
   <div class="row" style="margin-top:8px"><button class="b" id="xshare" onclick="xGo('share')">${T('xShare')}</button><button class="b g" onclick="xGo('copy')">${T('xCopy')}</button></div></div>
   <div class="card"><h2>${T('xImport')}</h2><p class="note">${T('xImpInfo')}</p><input type="file" accept=".json,.csv,.txt,application/json,text/csv" onchange="xImport(this)"><div class="note" id="ximp"></div></div>`;
}
async function xCount(){ const e=$('#xcnt'); if(!e) return; try{ const n=(await rangeRows(await xRange())).length; e.textContent=T('xCount',n); }catch(x){ e.textContent=String(x); } }
async function xGo(mode){ const b=$('#xshare'); if(b) b.disabled=true; try{ const r=await xRange(); const n=(await rangeRows(r)).length; if(!n){ toast(T('xEmpty')); return; } toast(T('xBusy')); await exportRange(XR.fmt,r,mode); }catch(e){ toast(e.message,'bad'); } finally{ if(b) b.disabled=false; } }
async function xImport(inp){ const f=inp.files[0]; if(!f) return; const el=$('#ximp');
  try{ const r=await importText(await f.text(), f.name); el.textContent=T('xImpDone',r.added,r.dup,r.bad); el.className='note ok'; xCount(); }
  catch(e){ el.textContent=T('xImpFail',e.message); el.className='note bad'; } inp.value=''; }
async function xAfter(){
  xCount();
  const sel=$('#xsess'); if(sel){ const ss=await Store.sessions(); if(XR.sess==null&&ss.length) XR.sess=ss[0].id; sel.innerHTML=ss.map(m=>`<option value="${m.id}" ${m.id===XR.sess?'selected':''}>${new Date(m.start).toLocaleString()} · ${m.n||0}${m.tags&&m.tags.length?' · '+esc(m.tags.join(',')):''}</option>`).join(''); xCount(); }
}
registerScreen('exp','⇩',T('nav_exp'),vExp,xAfter);
applyLang();
