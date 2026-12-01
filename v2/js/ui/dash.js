// Screen: dash (status, diagnostics, capture health) and the always-visible RELEASE NOW / MARK buttons
// Owner: Stream D. Classic script (shared global scope), see docs/ARCHITECTURE.md
"use strict";
i18nAdd({
  nav_dash:['מצב','Status'], dTitle:['מצב מערכת','System status'], dKnown:['התקנים מוכרים','Known devices'], dSvc:['שירותים / מאפיינים','Services / chars'],
  dLogs:['רשומות שמורות','Saved entries'], dNotify:['האזנות פעילות','Active listens'], dScan:['סריקה והתחברות','Scan & connect'], dDev:['פרטי התקן','Device details'],
  dCap:['בריאות הלכידה','Capture health'], dAuto:['הכול נשמר אוטומטית ל-IndexedDB בזמן אמת. אין צורך לשמור ידנית.','Everything is saved automatically to IndexedDB as it happens. No manual saving.'],
  dDb:['אחסון','Storage'], dDbOk:['IndexedDB פעיל','IndexedDB active'], dDbBad:['IndexedDB לא זמין, גיבוי חלקי ב-localStorage (עד 3000 רשומות)','IndexedDB unavailable, partial fallback in localStorage (3000 entries max)'],
  dPending:['ממתינות לכתיבה','pending write'], dLastFlush:['כתיבה אחרונה','last write'], dPersist:['אחסון קבוע (מונע מחיקה ע"י iOS)','Persistent storage (stops iOS evicting data)'],
  dAskPersist:['בקש אחסון קבוע','Request persistent storage'], dWl:['מניעת כיבוי מסך (Wake Lock)','Screen wake lock'], dWlHelp:['אם לא נתמך ב-Bluefy, הגדר "נעילה אוטומטית: אף פעם" ב-iOS והשאר את המסך דולק.','If Bluefy does not support it, set iOS Auto-Lock to Never and keep the screen on.'],
  dOn:['פעיל','on'], dOff:['כבוי','off'], dUnsup:['לא נתמך','unsupported'], dToggle:['הפעל/כבה','Toggle'],
  dDisc:['ניתוקים','Disconnects'], dGaps:['פערי לכידה (רקע / הקפאה / סגירה)','Capture gaps (background / freeze / reload)'], dNoneYet:['אין','none'],
  dPwa:['מצב אפליקציה','App mode'], dStandalone:['מותקן למסך הבית','installed to Home Screen'], dBrowser:['בדפדפן רגיל','in browser tab'], dSw:['שירות Offline (Service Worker)','Offline support (service worker)'],
  dCaps:['יכולות הדפדפן (נבדק בפועל)','Browser capabilities (actually checked)'], dWebbt:['Web Bluetooth זמין','Web Bluetooth available'], dSecure:['הקשר מאובטח (HTTPS)','Secure context (HTTPS)'],
  dAdv:['קריאת פרסומי BLE (watchAdvertisements)','Advert reading (watchAdvertisements)'], dLescan:['סריקה רציפה (requestLEScan)','Continuous scan (requestLEScan)'], dGetDev:['זיהוי מחדש (getDevices)','Re-identify approved devices (getDevices)'],
  dSafari:['כנראה Safari. ל-Safari באייפון אין Web Bluetooth. פתח את אותה כתובת ב-Bluefy.','Looks like Safari. Safari on iPhone has no Web Bluetooth. Open this URL in Bluefy.'],
  dIosLim:['מגבלות iOS שאי אפשר לעקוף: אין כתובת MAC, בחירת התקן רק דרך חלון הדפדפן, ושירותי GATT רק ל-UUID שהוצהרו מראש. הלכידה נעצרת כשהאפליקציה ברקע או כשהמסך ננעל.','iOS limits that cannot be bypassed: no MAC address, device choice only via the browser chooser, GATT services only for pre-declared UUIDs. Capture stops when the app is in the background or the screen locks.'],
  dInsights:['תובנות אחרונות','Latest insights'], dMsgs:['הודעות','msgs'], dUniq:['ייחודיות','unique'], dLang:['שפה','Language'],
  fabRelease:['שחרור עכשיו','RELEASE NOW'], fabOpened:['ננעל נפתח','LOCK OPENED'], fabHelp:['רק מסמן רגע בלוג, לא שולח כלום','Only marks the moment in the log, sends nothing'],
  mRelease:['RELEASE NOW (נלחץ שחרור בטאבלט)','RELEASE NOW (release pressed on tablet)'], mOpened:['LOCK OPENED (הנעילה נפתחה)','LOCK OPENED (lock physically opened)'],
  dAgo:['לפני {0} שנ׳','{0}s ago'], dNever:['עוד לא','not yet'], dUptime:['זמן ריצה של הסשן','Session uptime']
});
navLabel('dash','nav_dash');
const _dh = {}; // async-filled blocks
function ago(t){ return t?T('dAgo',Math.round((Date.now()-t)/1000)):T('dNever'); }
function vDash(){
  const c=caps(); let a=[]; try{ a=analyze(); }catch(e){}
  const ok=(b,t)=>`<div class="item"><span class="${b?'ok':'bad'}">${b?'✔':'✘'}</span> ${t}</div>`;
  const wlTxt = Cap.wl==='on'?T('dOn'):Cap.wl==='unsupported'?T('dUnsup'):Cap.wl;
  const standalone = (window.matchMedia&&matchMedia('(display-mode: standalone)').matches)||navigator.standalone;
  return `<div class="card"><h2>${T('dTitle')}</h2><div class="grid">
   <div class="stat"><div class="v" id="dcnt">…</div><div class="l">${T('dLogs')}</div></div>
   <div class="stat"><div class="v">${Object.keys(S.known).length}</div><div class="l">${T('dKnown')}</div></div>
   <div class="stat"><div class="v">${S.services.length}/${S.chars.length}</div><div class="l">${T('dSvc')}</div></div>
   <div class="stat"><div class="v">${Object.keys(S.notifying).length}</div><div class="l">${T('dNotify')}</div></div></div>
   <div class="row" style="margin-top:10px"><button class="b" onclick="go('scan')">${T('dScan')}</button>${connected()?`<button class="b g" onclick="go('dev')">${T('dDev')}</button>`:''}
   <button class="b g s" onclick="setLang(LANG==='en'?'he':'en')">${T('dLang')}: ${LANG==='en'?'עברית':'English'}</button></div></div>
   <div class="card"><h2>${T('dCap')}</h2><p class="note">${T('dAuto')}</p>
   ${ok(Store.ok, Store.ok?T('dDbOk'):T('dDbBad')+(Store.err?' ('+esc(Store.err)+')':''))}
   <div class="item note">${T('dPending')}: ${Store.buf.length} · ${T('dLastFlush')}: ${ago(Store.lastFlush)}${Store.err?' · <span class="bad">'+esc(Store.err)+'</span>':''}</div>
   <div class="item">${ok(Cap.persisted===true,T('dPersist'))}<button class="b s g" onclick="navigator.storage&&navigator.storage.persist?navigator.storage.persist().then(p=>{Cap.persisted=p;render()}):toast('n/a')">${T('dAskPersist')}</button> <span class="note mono" id="dquota"></span></div>
   <div class="item"><span class="${Cap.wl==='on'?'ok':'warn'}">${Cap.wl==='on'?'✔':'!'}</span> ${T('dWl')}: <b>${esc(wlTxt)}</b> <button class="b s g" onclick="wlSet(!Cap.wlOn).then(render)">${T('dToggle')}</button><div class="note">${T('dWlHelp')}</div></div>
   <div class="item note">${ok(true,T('dUptime')+': '+Math.round((Date.now()-Cap.startedAt)/1000)+'s')}${T('dPwa')}: ${standalone?T('dStandalone'):T('dBrowser')} · ${T('dSw')}: ${esc(Cap.sw||'…')}</div>
   <div class="item"><b>${T('dDisc')}</b> <span id="ddisc" class="note">…</span></div>
   <div class="item"><b>${T('dGaps')}</b> <span id="dgap" class="note">…</span></div></div>
   <div class="card"><h2>${T('dCaps')}</h2>
   ${ok(c.webbt,T('dWebbt'))}${ok(c.secure,T('dSecure'))}${ok(c.adv,T('dAdv'))}${ok(c.lescan,T('dLescan'))}${ok(c.getDevices,T('dGetDev'))}
   ${!c.webbt?`<p class="warn note">${T('dSafari')}</p>`:''}<p class="note">${T('dIosLim')}</p><div class="note mono">${esc(c.ua)}</div></div>
   ${a.length?`<div class="card"><h2>${T('dInsights')}</h2>`+a.slice(0,3).map(x=>`<div class="item mono">${esc(x.chr.slice(0,8))}: ${x.total} ${T('dMsgs')}, ${x.uniq} ${T('dUniq')} ${x.counter?'<br>'+esc(x.counter):''}</div>`).join('')+'</div>':''}`;
}
async function dashAfter(){
  try{
    const n=await Store.count(); const el=$('#dcnt'); if(el) el.textContent=n;
    if(navigator.storage&&navigator.storage.estimate){ const e=await navigator.storage.estimate(); const q=$('#dquota'); if(q) q.textContent=(e.usage/1048576).toFixed(1)+' / '+(e.quota/1048576).toFixed(0)+' MB'; }
    const ev=await Store.query({kinds:['EVT','ERR'],text:'disconnected'}); const gp=await Store.query({kinds:['EVT'],text:'GAP:'});
    const d=$('#ddisc'); if(d) d.innerHTML=ev.length+(ev.length?'<br>'+ev.slice(-5).reverse().map(x=>tsFull(x.t)).join('<br>'):'');
    const g=$('#dgap'); if(g) g.innerHTML=gp.length+(gp.length?'<br>'+gp.slice(-6).reverse().map(x=>esc(tsFull(x.t)+' '+x.note.slice(5,90))).join('<br>'):'');
  }catch(e){}
}
registerScreen('dash','◈',T('nav_dash'),vDash,dashAfter);

/* ---- floating mark buttons: visible on every screen. They only write a MARK event, they never send to the controller ---- */
(function fab(){
  const d=document.createElement('div'); d.id='fab';
  d.innerHTML=`<button class="fabb rel" id="fabrel"></button><button class="fabb opn" id="fabopn"></button>`;
  document.body.appendChild(d);
  function lbl(){ $('#fabrel').innerHTML='<b>●</b> '+T('fabRelease'); $('#fabopn').textContent=T('fabOpened'); d.title=T('fabHelp'); }
  $('#fabrel').addEventListener('click',()=>{ markEvent(T('mRelease')); });
  $('#fabopn').addEventListener('click',()=>{ markEvent(T('mOpened')); });
  lbl(); window._fabLbl=lbl;
})();
