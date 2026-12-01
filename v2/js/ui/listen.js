// Screen: listen (live log, always saved)
// Owner: Stream D. Classic script (shared global scope), see docs/ARCHITECTURE.md
"use strict";
i18nAdd({
  nav_listen:['האזנה','Listen'], lTitle:['האזנה חיה','Live listening'], lAll:['האזן לכל ה-notify','Listen to all notify'], lRead:['קרא הכל','Read all'], lCopy:['העתק לוג','Copy log'],
  lPause:['השהה תצוגה','Pause view'], lResume:['המשך','Resume'], lFilter:['סינון (hex / UUID / טקסט)','Filter (hex / UUID / text)'], lNone:['אין נתונים','No data'],
  lSaved:['נשמר אוטומטית. השהיית תצוגה לא עוצרת שמירה.','Saved automatically. Pausing the view does not stop saving.'],
  lMarks:['סימון רגע (לא שולח כלום)','Mark a moment (sends nothing)'], lMarkNote:['הערת סימון (טלפון שהוקלד, מספר ניסוי...)','Mark note (phone typed, trial number...)'], lMarkBtn:['סמן עם הערה','Mark with note'],
  lSince:['+{0}s מהסימון','+{0}s after MARK'], lShown:['מוצגות {0} אחרונות מתוך {1} בזיכרון','showing last {0} of {1} in memory'], lKinds:['סוגים','Kinds'],
  lState:['מצב לכידה','Capture'], lSession:['סשן','session']
});
navLabel('listen','nav_listen');
const LV = { kinds:{RX:1,TX:1,READ:1,EVT:1,ERR:1} };
function advMissingNote(){
  const none=!Object.values(S.seen).some(r=>r.n>0);
  return none?'<div class="note" style="border:1px solid #c90;padding:6px;border-radius:6px">⚠ אין נתוני פרסום (advertisement) ב-Bluefy: שם היצרן, FCF1 ו-RSSI לא זמינים. הזיהוי נעשה לפי חיבור + מפת GATT + תוכן ה-notify. ללא נתוני פרסום לא ניתן לזהות בקר לפני חיבור.</div>':'';
}
function noRxNote(){
  const n=Object.keys(S.notifying||{}).length; if(!n) return '';
  const rx=S.logs.filter(l=>l.kind==='RX').length; if(rx) return '<div class="note ok">RX התקבלו: '+rx+'</div>';
  return '<div class="note" style="border:1px solid #c33;padding:6px;border-radius:6px">⚠ מאזין ל-'+n+' מאפיינים אבל לא התקבל אף RX. הבקר שותק עד שנשלחת אליו פקודה, או שהוא משרת חיבור אחד בלבד (ייתכן שהטאבלט נחסם בזמן החיבור). זה לא סימן שהכלי תקין או שבור.</div>';
}
function vListen(){
  const kb=Object.keys(LV.kinds).map(k=>`<button class="chip ${LV.kinds[k]?'on':''} ${k}" onclick="LV.kinds['${k}']=LV.kinds['${k}']?0:1;render()">${k}</button>`).join('');
  return `<div class="card"><h2>${T('lTitle')}</h2>
   <div class="row"><button class="b" style="font-size:1.1em;padding:14px" onclick="connectAndListen()">⚡ בחר, התחבר והאזן (36F6 / notify)</button></div>
   ${advMissingNote()}${noRxNote()}
   <div class="row" style="margin-top:6px"><button class="b" onclick="listenAll()">${T('lAll')}</button><button class="b g" onclick="readAll()">${T('lRead')}</button><button class="b s" onclick="copyLog()">${T('lCopy')}</button><button class="b g s" onclick="S.listenOn=!S.listenOn;render()">${S.listenOn?T('lPause'):T('lResume')}</button></div>
   <div class="row" style="margin-top:6px">${kb}</div>
   <input id="flt" placeholder="${T('lFilter')}" class="mono" value="${esc(S.filterText)}" oninput="S.filterText=this.value;renderLiveLog()">
   <div class="note" id="lstat"></div></div>
   <div class="card"><h2>${T('lMarks')}</h2><div class="row"><button class="b mk" onclick="markEvent(T('mRelease'))">● ${T('fabRelease')}</button><button class="b g" onclick="markEvent(T('mOpened'))">${T('fabOpened')}</button></div>
   <div class="row" style="margin-top:6px"><input id="mknote" class="f" placeholder="${T('lMarkNote')}"><button class="b s g" onclick="const v=$('#mknote').value.trim();if(v){markEvent(v);$('#mknote').value=''}">${T('lMarkBtn')}</button></div></div>
   <div class="card" id="live" style="max-height:60vh;overflow:auto"></div>`;
}
function renderLiveLog(){
  const el=$('#live'); if(!el||!S.listenOn) return; const f=S.filterText.toLowerCase();
  const all=S.logs; const rows=[]; let lastMark=0; const mm=new Map();
  // walk oldest to newest so each row knows the last MARK before it
  const sel=all.filter(l=>LV.kinds[l.kind]&&(!f||(l.hex+l.chr+l.ascii+l.note+l.kind).toLowerCase().includes(f)));
  const start=Math.max(0,sel.length-150);
  all.forEach(l=>{ if(l.note.indexOf('MARK:')===0) lastMark=l.t; mm.set(l,lastMark); });
  sel.slice(start).reverse().forEach(l=>{
    const isMark=l.note.indexOf('MARK:')===0, isGap=/^GAP/.test(l.note);
    const rel=(!isMark&&mm.get(l)&&l.t-mm.get(l)<60000)?` <span class="rel">${T('lSince',((l.t-mm.get(l))/1000).toFixed(2))}</span>`:'';
    rows.push(`<div class="log mono${isMark?' mark':''}${isGap?' gap':''}"><span class="t">${ts(l.t)}</span> <b class="${l.kind}">${l.kind}</b> <span class="dim">${esc(short(l.chr).slice(0,8))}</span> ${l.hex?esc(l.hex)+' <span class="dim">'+esc(l.ascii)+'</span>':esc(l.note)}${rel}</div>`);
  });
  el.innerHTML=rows.join('')||`<span class="dim">${T('lNone')}</span>`;
  const st=$('#lstat'); if(st) st.textContent=T('lShown',Math.min(150,sel.length),all.length)+' · '+T('lState')+': '+(Store.ok?'IndexedDB':'localStorage')+(Cap.wl==='on'?' · wake lock':'')+' · '+T('lSession')+' '+new Date(S.session).toLocaleTimeString();
}
registerScreen('listen','◉',T('nav_listen'),vListen,()=>renderLiveLog());
