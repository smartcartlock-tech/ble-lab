// Quick start and "find mine" wizard
// Owner: Stream A. Classic script (shared global scope), see docs/ARCHITECTURE.md
"use strict";
function copyLog(){ if(!S.logs.length) return toast('הלוג ריק'); copyText(logText()); }
function mineList(){ return Object.values(S.known).filter(k=>k.mine); }
function fpBytes(fp){ return new Uint8Array(fp.split(' ').map(x=>parseInt(x,16))); }
const W={step:0};
async function wizFind(){
  if(!navigator.bluetooth) return toast('צריך Bluefy (אין Web Bluetooth)','bad');
  try{
    const d=await navigator.bluetooth.requestDevice({filters:[{namePrefix:'FCS'},{services:[0xfee7]}],optionalServices:allServiceUuids()});
    registerDevice(d); const r=S.seen[d.id]; r.rs=[]; W.id=d.id; W.step=1; W.t0=Date.now(); render();
    const iv=setInterval(()=>{ if(W.step!==1){clearInterval(iv);return;} if(Date.now()-W.t0>8000){ clearInterval(iv); W.step=2; } render(); },1000);
  }catch(e){ if(e.name!=='NotFoundError') toast('נכשל: '+e.message,'bad'); }
}
function wizSave(){
  const r=S.seen[W.id], k=S.known[W.id]; if(!k) return; const nm=($('#wname')||{}).value||'הבקר שלי';
  k.mine=true; k.label=nm; if(r&&r.fp) k.fp=r.fp; persist(); W.step=0; toast('נשמר כשלך: '+nm,'ok'); render();
}
function avgRs(r){ return r&&r.rs&&r.rs.length? Math.round(r.rs.reduce((a,b)=>a+b,0)/r.rs.length):null; }
async function pickMine(id){
  const k=S.known[id]; if(!k) return;
  try{
    const f = k.fp ? [{manufacturerData:[{companyIdentifier:0x0501,dataPrefix:fpBytes(k.fp)}]}] : [{namePrefix:k.name||'FCS'}];
    const d=await navigator.bluetooth.requestDevice({filters:f,optionalServices:allServiceUuids()});
    registerDevice(d); toast('נבחר: '+(d.name||d.id.slice(0,8)),'ok'); render();
  }catch(e){ if(e.name!=='NotFoundError') toast('נכשל: '+e.message,'bad'); else toast('לא נמצא. קרב את הטלפון לבקר.','bad'); }
}
function wfStep(n,title,state,body){ return `<div class="card"><h2>${n}. ${title} <span class="tag ${state==='done'?'r':'w'}">${state==='done'?'בוצע':state==='todo'?'ממתין':state}</span></h2>${body}</div>`; }
function vStart(){
  const qn=(typeof QR!=='undefined')?QR.list():[]; const linked=qn.filter(e=>e.ble).length;
  const conn=connected(), nl=Object.keys(S.notifying||{}).length, rx=S.logs.filter(l=>l.kind==='RX').length;
  const noAds=!Object.values(S.seen).some(r=>r.n>0);
  const head=`<div class="card"><h2>זרימת עבודה מונחית</h2>
   <p class="note">QR ← מציאת בקר ← חיבור וזיהוי ← האזנה ← מצב ← מעבדת פקודות ← פרופיל והיסטוריה ← ייצוא וייבוא. פתח ב-Bluefy, מסך פתוח, בחזית.</p>
   ${noAds?'<div class="note" style="border:1px solid #c90;padding:6px;border-radius:6px">⚠ ב-Bluefy אין נתוני פרסום (נבדק על בקרים אמיתיים). הזיהוי נעשה לפי חיבור + GATT + תוכן notify. אין כאן נתוני דמה. הכלי נבדק על דמה בלבד ועדיין לא על הבקרים עצמם מקצה לקצה.</div>':''}
   <div class="grid"><div class="stat"><div class="v">${qn.length}</div><div class="l">עגלות ב-QR (${linked} מקושרות)</div></div><div class="stat"><div class="v ${conn?'ok':'warn'}">${conn?'מחובר':'לא מחובר'}</div><div class="l">${esc((S.dev&&S.dev.name)||'—')}</div></div><div class="stat"><div class="v">${nl}</div><div class="l">מאפייני notify מאזינים</div></div><div class="stat"><div class="v">${rx}</div><div class="l">הודעות RX שנקלטו</div></div></div></div>`;
  const b=(t,f,c)=>`<button class="b ${c||''}" style="min-height:44px" onclick="${f}">${t}</button>`;
  return head
   +wfStep(1,'סריקת QR וזיהוי מספר עגלה',qn.length?'done':'todo',b('▦ פתח סריקת QR',"go('qr')")+'<p class="note">סרוק את המדבקה בעגלה. נקרא מספר עגלה (סדרה-קבוצה-מספר).</p>')
   +wfStep(2,'מציאת הבקר התואם',linked?'done':'todo',b('⌖ מצא את הבקר (בחר FCS)',"go('qr')")+'<p class="note">בלי נתוני פרסום: בחר את ה-FCS הקרוב, הכלי מתחבר ומאזין מיד, ואתה מאשר התאמה.</p>')
   +wfStep(3,'חיבור וזיהוי',conn?'done':'todo',b('⚡ בחר, התחבר והאזן','connectAndListen()')+b('מסך התקן',"go('dev')",'g'))
   +wfStep(4,'האזנה בזמן אמת',rx?'done':'todo',b('מסך האזנה',"go('listen')")+b('● שחרור עכשיו','markEvent(T(\'mRelease\'))','mk')+'<p class="note">לחץ על שחרור בטאבלט ואז כאן "שחרור עכשיו" כדי לסמן את הרגע. הכל נשמר אוטומטית.</p>')
   +wfStep(5,'מצב הבקר',conn?'done':'todo',b('לוח מצב',"go('dash')")+b('פרוטוקול / ניתוח',"go('proto')",'g'))
   +wfStep(6,'מעבדת פקודות (כתיבה, מוגנת)','todo',b('מעבדת פקודות',"go('send')")+'<p class="note">כל כתיבה דורשת הפעלת מצב כתיבה ואישור. מומלץ להתחיל רק בהאזנה.</p>')
   +wfStep(7,'שמירת פרופיל והיסטוריית בדיקות','todo',b('היסטוריה',"go('hist')")+b('השוואה',"go('cmp')",'g')+b('לוג פרסומים',"go('ads')",'g'))
   +wfStep(8,'ייצוא וייבוא חוזר','todo',b('ייצוא / ייבוא',"go('exp')")+'<p class="note">ה-JSON כולל גם את רישום ה-QR.</p>');
}
registerScreen('start','★','התחלה',vStart);
