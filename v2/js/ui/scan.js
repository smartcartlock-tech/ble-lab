// Screen: scan
// Owner: Stream A. Classic script (shared global scope), see docs/ARCHITECTURE.md
"use strict";
function vScan(){
  return `<div class="card"><h2>איתור התקן</h2>
   <p class="note warn">בסביבה יש כמה בקרים (נצפו כמה התקני FCS). חבר רק את ההתקן שלך. בדוק לפי RSSI חזק כשהטלפון צמוד אליו.</p><p class="note">לחיצה פותחת חלון בחירה של הדפדפן עם כל התקני ה-BLE הקרובים. בחר את הבקר. הרשימה למטה מתעדכנת עם RSSI ופרסומים כל עוד הדפדפן תומך.</p>
   <select id="preset"><option value="fcs">ברירת מחדל: שם FCS או שירות FEE7 (הבקרים שנצפו)</option><option value="fee7">רק שירות FEE7</option><option value="fcf1">רק שירות FCF1</option><option value="mfg">יצרן 0x0501 (Polaris IND)</option><option value="all">כל ההתקנים</option></select>
   <input id="prefix" placeholder="או סינון לפי תחילת שם (עוקף את הבחירה)" class="mono">
   <div class="row"><button class="b" onclick="pickDevice()">⌖ סרוק / בחר התקן</button>${S.dev?'<button class="b g" onclick="connect()">התחבר</button>':''}</div></div>
   <div class="card"><h2>התקנים שנצפו בסשן</h2><div id="scanlist"></div></div>
   <div class="card"><h2>התקנים מוכרים (נשמרו)</h2>${Object.values(S.known).map(k=>`<div class="item"><b>${esc(k.name||'(ללא שם)')}</b> <span class="dim mono">${esc(k.id.slice(0,12))}…</span><br><span class="note">נראה ${k.count} פעמים, אחרון ${k.last?new Date(k.last).toLocaleString('he-IL'):''}</span><input placeholder="הערה" value="${esc(k.note||'')}" onchange="S.known['${esc(k.id)}'].note=this.value;persist()"></div>`).join('')||'<span class="dim">אין עדיין</span>'}</div>
   <div class="card"><h2>UUID מותאמים אישית</h2><p class="note">אם יודע (או מצאת) UUID של שירות, הוסף כאן. ה-UUID המפורסמים בפרסום של הבקר נוספים אוטומטית. השינוי נכנס לתוקף בסריקה הבאה.</p>
   <input id="newuuid" class="mono" placeholder="0xFFE0 או 128-bit UUID"><button class="b g s" onclick="addUuid()">הוסף</button>
   <div style="margin-top:6px">${S.customUuids.map(u=>`<span class="tag">${esc(u)}</span>`).join('')||'<span class="dim">אין</span>'}</div></div>`;
}
function addUuid(){ const v=$('#newuuid').value; const c=canon(v); if(!c) return toast('UUID לא תקין','bad'); if(!S.customUuids.includes(c)) S.customUuids.push(c); persist(); render(); }
function renderScanList(){
  const el=$('#scanlist'); if(!el) return;
  const arr=Object.values(S.seen).sort((a,b)=>(b.rssi??-999)-(a.rssi??-999));
  el.innerHTML=arr.map(r=>`<div class="item"><b>${S.known[r.id]&&S.known[r.id].mine?'★ '+esc(S.known[r.id].label)+' · ':''}${esc(r.name||'(ללא שם)')}</b> <span class="mono dim">${esc(r.id.slice(0,14))}</span>
   <div>RSSI: <b class="${r.rssi>-60?'ok':r.rssi>-80?'warn':'bad'}">${r.rssi==null?'—':r.rssi+' dBm'}</b> ${r.tx!=null?'· Tx '+r.tx:''} · פרסומים: ${r.n}</div>
   <div>${r.uuids.map(u=>`<span class="tag">${esc(short(u))}</span>`).join('')}</div>
   ${Object.entries(r.mfg).map(([k,v])=>`<div class="mono note">mfg ${k}: ${esc(v)}</div>`).join('')}
   <div class="row" style="margin-top:6px"><button class="b s" onclick="S.dev=S.seen['${esc(r.id)}'].dev;connect()">התחבר</button></div></div>`).join('')||'<span class="dim">עדיין לא נבחר התקן בסשן. לחץ סרוק.</span>';
}
registerScreen('scan','⌖','סריקה',vScan,()=>renderScanList());
