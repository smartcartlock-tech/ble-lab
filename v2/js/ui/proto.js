// Screen: proto
// Owner: Stream B. Classic script (shared global scope), see docs/ARCHITECTURE.md
"use strict";
function vProto(){
  const a=analyze();
  const pairing = S.logs.filter(l=>l.kind==='ERR'&&/auth|encrypt|insufficient|permission|NotAllowed|Security/i.test(l.note));
  return `<div class="card"><h2>ניתוח פרוטוקול</h2><p class="note">מבוסס על כל מה שנקלט (קריאות + notify). ככל שיש יותר דגימות, כך הניתוח טוב יותר. מסכה: ?? = בייט משתנה, ערך = בייט קבוע.</p></div>
   ${a.map(x=>`<div class="card"><h2 class="mono">${esc(short(x.chr))} ${esc(nm(x.chr))}</h2>
    <div>הודעות: <b>${x.total}</b> · ייחודיות: <b>${x.uniq}</b> · מרווח ממוצע: ${x.avg==null?'—':x.avg+'ms'}</div>
    <div>אורכים: ${Object.entries(x.lens).map(([l,n])=>`<span class="tag">${l}B×${n}</span>`).join('')}</div>
    ${x.mask?`<div class="mono" style="margin-top:6px">${esc(x.mask)}</div>`:''}
    ${x.counter?`<div class="warn note">${esc(x.counter)}</div>`:''}
    ${x.rep.length?'<div class="note">הודעות חוזרות:</div>'+x.rep.map(([h,n])=>`<div class="mono note">${n}× ${esc(h)}</div>`).join(''):''}</div>`).join('')||'<div class="card dim">אין עדיין נתונים. התחבר, לחץ "קרא הכל" ו"האזן לכל ה-notify", ואז הפעל את הבקר (למשל פתח/סגור מהאפליקציה המקורית אם יש).</div>'}
   <div class="card"><h2>אבטחה ו-Pairing</h2>
    <p class="note">iOS מבצע Pairing/Bonding בעצמו כשמאפיין דורש הצפנה: יקפוץ חלון מערכת לאישור או הקשת קוד. הדף לא יכול לראות מצב bonding ישירות, אלא רק להסיק משגיאות.</p>
    ${pairing.length?pairing.slice(-5).map(l=>`<div class="warn note mono">${esc(l.chr.slice(0,8))} ${esc(l.note)}</div>`).join(''):'<div class="ok note">לא נרשמו שגיאות הרשאה/הצפנה.</div>'}
    <div class="note">מאפיינים שהקריאה בהם נכשלה: ${S.logs.filter(l=>l.kind==='ERR'&&/^read/.test(l.note)).map(l=>'<span class="tag w">'+esc(short(l.chr))+'</span>').join('')||'אין'}</div></div>
   <div class="card"><h2>אם לא נחשפו שירותים</h2><p class="note">הצהר על UUID בסרגל "סריקה". הדף מוסיף אוטומטית UUID שהבקר מפרסם. אם הבקר לא מפרסם אותם, צריך לדעת את ה-UUID (מהקושחה, מהחברה שבנתה, או מאפליקציית nRF Connect שמגלה הכל). זו מגבלה של Web Bluetooth, ולא של הכלי.</p></div>`;
}
registerScreen('proto','⌬','פרוטוקול',vProto);
