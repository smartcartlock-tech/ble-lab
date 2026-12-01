// Screen: proto — protocol analysis over the log (read-only, no device I/O)
// Owner: Stream B. Classic script (shared global scope), see docs/ARCHITECTURE.md
"use strict";
// module state for this screen
const PV={src:'live', impLogs:[], impFmt:'', impSkipped:0, impText:''};
function protoLogs(){ return PV.src==='imp'&&PV.impLogs.length ? PV.impLogs : S.logs; }

function vProto(){
  const logs=protoLogs();
  const rx=analyzeLogs(logs,['RX','READ']);
  const tx=analyzeLogs(logs,['TX']);
  const pairs=pairRR(logs);
  const marks=markDiff(logs,10);
  const pairing = S.logs.filter(l=>l.kind==='ERR'&&/auth|encrypt|insufficient|permission|NotAllowed|Security/i.test(l.note));
  const charCard=x=>`<div class="card"><h2 class="mono">${esc(short(x.chr)||'(ללא מאפיין)')} ${esc(nm(x.chr))}</h2>
    <div>הודעות: <b>${x.total}</b> · ייחודיות: <b>${x.uniq}</b> · מרווח ממוצע: ${x.avg==null?'—':x.avg+'ms'}</div>
    <div>אורכים: ${Object.entries(x.lens).map(([l,n])=>`<span class="tag">${l}B×${n}</span>`).join('')}</div>
    ${x.mask?`<div class="mono" style="margin-top:6px">${esc(x.mask)}</div>`:''}
    ${x.structure.map(h=>`<div class="note">◦ ${esc(h)}</div>`).join('')}
    ${x.seqs.map(s=>`<div class="warn note">מונה/רצף בבייט ${s.pos}${s.w===2?'-'+(s.pos+1)+(s.le?' LE':' BE'):''} (צעד ${s.step}, ${s.dir==='up'?'עולה':'יורד'})</div>`).join('')}
    ${x.checksums.map(c=>`<div class="${c.strong?'ok':'warn'} note">checksum אפשרי: ${esc(c.name)} — ${esc(c.where)} · ${c.rate}% התאמה${c.strong?' ✔':''}</div>`).join('')}
    ${x.timestamps.map(t=>`<div class="note">◦ ${esc(t)}</div>`).join('')}
    ${x.rep.length?'<div class="note">הודעות חוזרות:</div>'+x.rep.map(([h,n])=>`<div class="mono note">${n}× ${esc(h)}</div>`).join(''):''}</div>`;
  return `<div class="card"><h2>ניתוח פרוטוקול</h2>
   <p class="note">הכל נגזר מהלוג בלבד (קריאות + notify + שליחות מתועדות). אין כאן אימות מול חומרה. מסכה: ?? = בייט משתנה, ערך = בייט קבוע. ככל שיש יותר דגימות, ההשערות טובות יותר.</p>
   <div class="row">
    <button class="b s ${PV.src==='live'?'':'g'}" onclick="protoSetSrc('live')">לוג חי (${S.logs.length})</button>
    <button class="b s ${PV.src==='imp'?'':'g'}" onclick="protoSetSrc('imp')" ${PV.impLogs.length?'':'disabled'}>ייבוא (${PV.impLogs.length})</button>
    <button class="b s" onclick="protoExportNotes()">⇩ מסמך הערות (md)</button>
    <button class="b s g" onclick="copyText(protocolNotes(protoLogs()))">העתק הערות</button>
   </div></div>
   <div class="card"><h2>ייבוא לוג (הדבקה / קובץ)</h2>
    <p class="note">מקבל: JSON/CSV מהייצוא של הכלי, לוג טקסט של הכלי, או btsnoop שהומר לטקסט (btmon / Wireshark / nRF — שורות עם Handle ו-Value). הייבוא לא נוגע בלוג החי; הניתוח רץ עליו בנפרד דרך הכפתור "ייבוא" למעלה.</p>
    <textarea id="imptext" class="mono" placeholder="הדבק כאן לוג…" oninput="PV.impText=this.value">${esc(PV.impText)}</textarea>
    <div class="row"><button class="b" onclick="protoImportText()">נתח טקסט מודבק</button><input type="file" id="impfile" accept=".txt,.log,.json,.csv,text/*" style="flex:1" onchange="protoImportFile(this)"></div>
    ${PV.impFmt?`<div class="ok note">יובא: ${PV.impLogs.length} רשומות (פורמט: ${esc(PV.impFmt)}${PV.impSkipped?', דולגו '+PV.impSkipped+' שורות':''})</div>`:''}</div>
   <div class="card"><h2>זוגות בקשה/תגובה (TX → RX)</h2>
    ${pairs.length?pairs.map(p=>`<div class="item mono"><b>${esc(short(p.tx).slice(0,8))}</b> → <b>${esc(short(p.rx).slice(0,8))}</b> · ${p.n}× · השהיה ממוצעת <b>${p.avg}ms</b> (min ${p.min}, max ${p.max})<br><span class="dim">TX ${esc(p.txSample)}<br>RX ${esc(p.rxSample)}</span></div>`).join(''):'<span class="dim">לא נמצאו זוגות. שליחות מתועדות (TX) נדרשות כדי לזהות תגובות.</span>'}</div>
   ${rx.length?'<div class="card"><h2>RX / READ — מהבקר</h2></div>'+rx.map(charCard).join(''):''}
   ${tx.length?'<div class="card"><h2>TX — פקודות שנשלחו</h2></div>'+tx.map(charCard).join(''):''}
   ${!rx.length&&!tx.length?'<div class="card dim">אין עדיין נתונים במקור שנבחר. התחבר, לחץ "קרא הכל" ו"האזן לכל ה-notify", והפעל את הבקר — או ייבא לוג למעלה.</div>':''}
   ${marks.length?`<div class="card"><h2>אירועי MARK</h2><p class="note">${marks.length} סימנים בלוג. פירוט לפני/אחרי במסך "השוואה".</p><button class="b s g" onclick="go('cmp')">למסך ההשוואה</button></div>`:''}
   <div class="card"><h2>אבטחה ו-Pairing</h2>
    <p class="note">iOS מבצע Pairing/Bonding בעצמו כשמאפיין דורש הצפנה: יקפוץ חלון מערכת לאישור או הקשת קוד. הדף לא יכול לראות מצב bonding ישירות, אלא רק להסיק משגיאות.</p>
    ${pairing.length?pairing.slice(-5).map(l=>`<div class="warn note mono">${esc(l.chr.slice(0,8))} ${esc(l.note)}</div>`).join(''):'<div class="ok note">לא נרשמו שגיאות הרשאה/הצפנה.</div>'}
    <div class="note">מאפיינים שהקריאה בהם נכשלה: ${S.logs.filter(l=>l.kind==='ERR'&&/^read/.test(l.note)).map(l=>'<span class="tag w">'+esc(short(l.chr))+'</span>').join('')||'אין'}</div></div>
   <div class="card"><h2>אם לא נחשפו שירותים</h2><p class="note">הצהר על UUID בסרגל "סריקה". הדף מוסיף אוטומטית UUID שהבקר מפרסם. אם הבקר לא מפרסם אותם, צריך לדעת את ה-UUID (מהקושחה, מהחברה שבנתה, או מאפליקציית nRF Connect שמגלה הכל). זו מגבלה של Web Bluetooth, ולא של הכלי.</p></div>`;
}
function protoSetSrc(s){ PV.src=s; render(); }
function protoImportText(){
  const t=($('#imptext')||{}).value||PV.impText;
  if(!t||!t.trim()) return toast('אין טקסט לייבא','bad');
  try{
    const r=parseImport(t);
    if(!r.entries.length) return toast('לא זוהו רשומות בטקסט','bad');
    PV.impLogs=r.entries; PV.impFmt=r.fmt; PV.impSkipped=r.skipped; PV.src='imp';
    toast('יובאו '+r.entries.length+' רשומות','ok'); render();
  }catch(e){ toast('ייבוא נכשל: '+e.message,'bad'); }
}
function protoImportFile(inp){
  const f=inp.files&&inp.files[0]; if(!f) return;
  const rd=new FileReader();
  rd.onload=()=>{ try{
    const r=parseImport(String(rd.result||''));
    if(!r.entries.length){ toast('לא זוהו רשומות בקובץ','bad'); return; }
    PV.impLogs=r.entries; PV.impFmt=r.fmt+' (קובץ)'; PV.impSkipped=r.skipped; PV.src='imp';
    toast('יובאו '+r.entries.length+' רשומות מהקובץ','ok'); render();
  }catch(e){ toast('ייבוא נכשל: '+e.message,'bad'); } };
  rd.readAsText(f);
}
function protoExportNotes(){ deliver('blelab-protocol-notes.md', protocolNotes(protoLogs()), 'text/markdown'); }
registerScreen('proto','⌬','פרוטוקול',vProto);
