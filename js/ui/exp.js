// Screen: exp
// Owner: Stream D. Classic script (shared global scope), see docs/ARCHITECTURE.md
"use strict";
function vExp(){
  return `<div class="card"><h2>ייצוא</h2><p class="note">${S.logs.length} רשומות. ב-iPhone ייפתח חלון שיתוף (שמור לקבצים / שלח בוואטסאפ).</p>
   <div class="row"><button class="b" onclick="deliver('blelab-log.csv',csv(),'text/csv')">CSV</button><button class="b" onclick="deliver('blelab-profile.json',profileJson(),'application/json')">JSON מלא (פרופיל בקר)</button></div>
   <div class="row" style="margin-top:8px"><button class="b" onclick="copyLog()">העתק לוג (טקסט)</button><button class="b g" onclick="copyText(csv())">העתק CSV</button><button class="b g" onclick="copyText(profileJson())">העתק JSON</button></div></div>
   <div class="card"><h2>תצוגה מקדימה</h2><textarea class="mono" readonly style="min-height:200px">${esc(profileJson().slice(0,4000))}</textarea></div>`;
}
registerScreen('exp','⇩','ייצוא',vExp);
