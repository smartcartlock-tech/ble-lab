// Screen: ads (continuous advertisement logger, RELEASE NOW mark, groups, before/after)
// Owner: Stream D (v2). Classic script (shared global scope).
"use strict";
const ADUI = { win:60000, diffText:'', diffRows:null, diffMark:null, timer:null };
function vAds(){
  const c=caps();
  const noAd=Object.values(AD.G).reduce((a,g)=>a+(g.recv||0),0)===0;
  return `<div class="card"><h2>לוגר פרסומים רציף</h2>${noAd?'<div class="note" style="border:1px solid #c90;padding:6px;border-radius:6px">⚠ לא התקבלו פרסומים (Bluefy לא מספק אותם). אפסים כאן אינם תוצאה. מקור הנתונים הזמין: חיבור + האזנה ל-notify, במסך "האזנה".<br><button class="b" onclick="go(\'listen\');connectAndListen()">⚡ בחר, התחבר והאזן</button></div>':''}
   <p class="note">שומר אוטומטית ל-IndexedDB (שורד רענון). שומר שורה כשהמטען משתנה, או לכל היותר פעם בשנייה לכל התקן. <b>המסך חייב להישאר דולק ו-Bluefy בחזית.</b> כשהדף ברקע iOS עוצר את הלכידה, ואנחנו רושמים GAP.</p>
   <div class="row"><button class="b ${AD.on?'':'g'}" onclick="adToggle()">${AD.on?'● מקליט':'○ מושהה'} (לחץ להחלפה)</button>
   <button class="b g" onclick="adPick('fcs')">+ הוסף בקר (FCS)</button><button class="b g s" onclick="adPick('all')">+ כל התקן</button>${c.lescan?'<button class="b g s" onclick="adLEScan()">סריקה רציפה</button>':''}</div>
   <div class="note">כל "הוסף" פותח את בורר ה-iOS. צריך לבחור כל בקר בנפרד, אין סריקה גורפת של כולם ב-iOS.</div></div>
   <div class="card" style="border-color:var(--bad)"><h2>סימון אירוע</h2>
   <input id="adlabel" placeholder="תווית (למשל: טאבלט 1, קרט 7)" value="">
   <button class="b r" style="width:100%;font-size:20px;padding:18px" onclick="adMark($('#adlabel').value||'RELEASE')">⚑ שחרור נלחץ עכשיו</button>
   <p class="note">לחץ ברגע שאתה לוחץ על "שחרר" בטאבלט. הסימון נכנס ללוג עם חותמת זמן, ואפשר להשוות לפני/אחרי.</p></div>
   <div id="adlive"></div>`;
}
async function adLive(){
  const el=$('#adlive'); if(!el) return;
  const n=await adCount(), now=Date.now(), devs=Object.values(AD.G), gs=adGroups();
  const act=devs.filter(g=>now-g.last<30000).length, fps=new Set(devs.map(g=>g.fp).filter(Boolean)).size;
  let est=''; try{ if(navigator.storage&&navigator.storage.estimate){ const e=await navigator.storage.estimate(); est=' · '+Math.round((e.usage||0)/1024)+' KB'; } }catch(e){}
  const marks=AD.marks.slice(-5).reverse();
  el.innerHTML=`<div class="card"><h2>מצב</h2><div class="grid">
    <div class="stat"><div class="v">${devs.length}</div><div class="l">התקנים (מזהה דפדפן)</div></div>
    <div class="stat"><div class="v">${fps}</div><div class="l">טביעות אצבע ייחודיות</div></div>
    <div class="stat"><div class="v">${act}</div><div class="l">פעילים ב-30 שנ׳</div></div>
    <div class="stat"><div class="v">${n}</div><div class="l">שורות שמורות${est}</div></div></div>
    <p class="note">${AD.db?'שמירה: תקינה':'<span class="bad">IndexedDB לא זמין, רק זיכרון</span>'} · ממתינות: ${AD.q.length} · GAP: ${AD.gaps} · מסך נעול ${AD.wake?'<span class="ok">פעיל</span>':'<span class="warn">לא פעיל, כבה נעילה אוטומטית</span>'} · אחסון עמיד: ${AD.persisted==null?'?':AD.persisted?'כן':'לא'}${AD.err?'<br><span class="bad">'+esc(AD.err)+'</span>':''}</p>
    ${devs.length&&fps&&fps!==devs.length?'<p class="note warn">מספר טביעות האצבע שונה ממספר ההתקנים. או שמזהה הדפדפן השתנה לבקר, או ש-6 הבייטים הראשונים משתנים. תחליט לפי הלוג.</p>':''}</div>
   <div class="card"><h2>קבוצות (לפי סגנון פרסום)</h2>${Object.entries(gs).map(([st,list])=>`<div class="item"><b class="mono">${esc(st)}</b><div class="note">${list.length} התקנים · ${new Set(list.map(g=>g.fp).filter(Boolean)).size} fp ייחודיים</div>
     ${list.sort((a,b)=>b.last-a.last).map(g=>`<div class="mono note" style="margin:3px 0"><span class="${now-g.last<30000?'ok':'dim'}">●</span> ${esc(g.fp||g.id.slice(0,8))} <span class="dim">· ${Math.round((now-g.last)/1000)}s · ${g.rn?Math.round(g.rs/g.rn):'-'} dBm · ${g.recv||g.rows} פרס׳ · ${Object.keys(g.vars).length>1?'<span class="warn">'+Object.keys(g.vars).length+' מטענים שונים</span>':'מטען קבוע'}</span> <button class="b g s" onclick="adUse('${esc(g.id)}')">חבר</button></div>`).join('')}</div>`).join('')||'<span class="dim">אין נתונים עדיין. לחץ "הוסף בקר".</span>'}</div>
   <div class="card"><h2>לפני / אחרי סימון</h2>
    <div class="row"><select id="adwin" onchange="ADUI.win=+this.value" style="width:auto">${[15,30,60,120,300].map(s=>`<option value="${s*1000}" ${ADUI.win===s*1000?'selected':''}>±${s} שנ׳</option>`).join('')}</select>
    <button class="b" onclick="adRunDiff()" ${marks.length?'':'disabled'}>השווה לסימון האחרון</button></div>
    <div class="note">סימונים: ${marks.map(m=>esc(m.note)+' '+ts(m.t)).join(' · ')||'אין'}</div>
    <div id="addiff">${ADUI.diffRows?adDiffHtml():''}</div></div>
   <div class="card"><h2>ייצוא ושליחה</h2><div class="row">
    <button class="b" onclick="adCopySummary()">העתק סיכום (לשלוח לי)</button>
    <button class="b g" onclick="adExport('json')">JSON מלא</button><button class="b g" onclick="adExport('csv')">CSV מלא</button>
    <button class="b g s" onclick="adExportMark()">סביב סימון אחרון</button><button class="b r s" onclick="if(confirm('למחוק את כל הלוג השמור?')) adClear().then(()=>render())">מחק הכל</button></div>
    <p class="note">הכי טוב: ייצא JSON מלא או "העתק סיכום" אחרי כמה שחרורים עם סימון, ושלח בוואטסאפ.</p></div>`;
}
function adDiffHtml(){
  return ADUI.diffRows.map(x=>`<div class="item mono note"><b class="${x.status==='CHANGED'?'bad':x.status==='unchanged'?'dim':'warn'}">${x.status}</b> ${esc(x.name||'?')} ${esc(x.fp||'')} <span class="dim">פרס׳ ${x.nb}/${x.na} · rssi ${x.rb==null?'-':x.rb}/${x.ra==null?'-':x.ra}</span>${x.detail?'<div>'+esc(x.detail)+'</div>':''}</div>`).join('')||'<span class="dim">אין פרסומים בחלון.</span>';
}
async function adRunDiff(){
  const m=AD.marks[AD.marks.length-1]; if(!m) return;
  ADUI.diffMark=m; ADUI.diffRows=await adDiff(m,ADUI.win); ADUI.diffText=adDiffText(m,ADUI.win,ADUI.diffRows);
  const el=$('#addiff'); if(el) el.innerHTML=adDiffHtml();
}
async function adCopySummary(){
  const m=AD.marks[AD.marks.length-1]; let out='BLE-LAB v2 summary '+new Date().toISOString()+'\n'+JSON.stringify(adSummary())+'\n';
  for(const mk of AD.marks.slice(-5)){ out+='\n'+adDiffText(mk,ADUI.win,await adDiff(mk,ADUI.win))+'\n'; }
  copyText(out);
}
function adExportMark(){ const m=AD.marks[AD.marks.length-1]; if(!m) return toast('אין סימון'); adExport('json',m.t-ADUI.win,m.t+ADUI.win); }
function adUse(id){ const d=AD.devs[id]; if(!d) return; S.dev=d; if(!d._bound) _registerDevice0(d); go('scan'); toast('נבחר להתחברות. חבר רק אם אתה צריך GATT, החיבור עלול לחסום את הטאבלט','warn'); }
registerScreen('ads','⚑','לוגר',vAds,()=>{ adLive(); clearInterval(ADUI.timer); ADUI.timer=setInterval(()=>{ if(S.tab==='ads') adLive(); },2000); });
