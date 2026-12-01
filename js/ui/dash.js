// Screen: dash
// Owner: Stream D. Classic script (shared global scope), see docs/ARCHITECTURE.md
"use strict";
function vDash(){
  const c=caps(), a=analyze();
  const ok=(b,t)=>`<div class="item"><span class="${b?'ok':'bad'}">${b?'✔':'✘'}</span> ${t}</div>`;
  return `<div class="card"><h2>מצב מערכת</h2><div class="grid">
   <div class="stat"><div class="v">${Object.keys(S.known).length}</div><div class="l">התקנים מוכרים</div></div>
   <div class="stat"><div class="v">${S.services.length}/${S.chars.length}</div><div class="l">שירותים / מאפיינים</div></div>
   <div class="stat"><div class="v">${S.logs.length}</div><div class="l">רשומות לוג</div></div>
   <div class="stat"><div class="v">${Object.keys(S.notifying).length}</div><div class="l">האזנות פעילות</div></div></div>
   <div class="row" style="margin-top:10px"><button class="b" onclick="go('scan')">סריקה והתחברות</button>${connected()?'<button class="b g" onclick="go(\'dev\')">פרטי התקן</button>':''}</div></div>
   <div class="card"><h2>יכולות הדפדפן הזה (נבדק בפועל)</h2>
   ${ok(c.webbt,'Web Bluetooth זמין')}${ok(c.secure,'הקשר מאובטח (HTTPS)')}${ok(c.adv,'קריאת פרסומי BLE (RSSI, UUID מפורסמים) ל-watchAdvertisements')}${ok(c.lescan,'סריקה רציפה (requestLEScan)')}${ok(c.getDevices,'זיהוי מחדש של התקנים שאושרו (getDevices)')}
   ${!c.webbt?'<p class="warn note">זה כנראה Safari. ל-Safari באייפון אין Web Bluetooth בכלל. פתח את אותה כתובת באפליקציית Bluefy (בחינם ב-App Store).</p>':''}
   <p class="note">מגבלות iOS שאי אפשר לעקוף בדפדפן: אין כתובת MAC (רק מזהה פנימי של iOS), הבחירה בהתקן היא דרך חלון בחירה של הדפדפן ולא סריקה חופשית, ושירותי GATT נחשפים רק אם ה-UUID שלהם ברשימה שהדף מצהיר עליה מראש.</p></div>
   ${a.length?'<div class="card"><h2>תובנות אחרונות</h2>'+a.slice(0,3).map(x=>`<div class="item mono">${esc(x.chr.slice(0,8))}: ${x.total} הודעות, ${x.uniq} ייחודיות ${x.counter?'<br>'+esc(x.counter):''}</div>`).join('')+'</div>':''}`;
}
registerScreen('dash','◈','מצב',vDash);
