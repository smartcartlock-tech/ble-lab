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
function vStart(){
  const mine=mineList();
  const wiz = W.step===0 ? `<button class="b" style="width:100%;font-size:16px" onclick="wizFind()">1. מצא את הבקר שלי</button><p class="note">החזק את הטלפון צמוד לבקר שלך (כמה ס״מ). בחלון שייפתח בחר את ההתקן עם ה-RSSI החזק ביותר (קרוב ל-0, למשל -45 במקום -85).</p>`
   : W.step>=1 ? (()=>{ const r=S.seen[W.id]||{}; const a=avgRs(r); return `<div class="stat"><div class="v ${a>-60?'ok':'warn'}">${a==null?'מודד…':a+' dBm'}</div><div class="l">RSSI ממוצע ${W.step===1?'(מודד 8 שניות, אל תזיז)':''}</div></div>
     <div class="mono note" style="margin:6px 0">שם: ${esc((S.dev&&S.dev.name)||'—')}<br>טביעת אצבע (בייטים ראשונים של Polaris IND): ${esc(r.fp||'לא נקלטה')}<br>${Object.entries(r.mfg||{}).map(([k,v])=>k+': '+esc(v)).join('<br>')}</div>
     ${W.step===2?`<p class="note">${a!=null&&a>-65?'<span class="ok">הקליטה חזקה, סביר שזה הבקר שלך.</span>':'<span class="warn">הקליטה חלשה. קרב את הטלפון ונסה שוב.</span>'} כדי לוודא: הרחק את הטלפון, ה-RSSI אמור לרדת.</p>
     <input id="wname" placeholder="שם לבקר (למשל: בקר 1)"><div class="row"><button class="b" onclick="wizSave()">שמור כ"שלי"</button><button class="b g" onclick="W.step=0;render()">נסה מחדש</button></div>`:''}`; })() : '';
  const nDev=Object.keys(Ident.d).length, grp=Ident.groups(), w=Ident.watch;
  const status=`<div class="card"><h2>מצב כללי</h2><div class="grid"><div class="stat"><div class="v">${nDev}</div><div class="l">התקנים בטבלה</div></div><div class="stat"><div class="v">${grp.length}</div><div class="l">קבוצות טביעת אצבע${grp[0]?' (הגדולה: '+grp[0].ids.length+')':''}</div></div><div class="stat"><div class="v ${w.on?'ok':'warn'}">${w.on?'פעיל':'כבוי'}</div><div class="l">מעקב פרסומים</div></div><div class="stat"><div class="v">${S.logs.length}</div><div class="l">שורות בלוג (נשמר אוטומטית)</div></div></div>
   <div class="row" style="margin-top:8px"><button class="b g" style="min-height:44px" onclick="go('scan')">טבלת התקנים</button><button class="b g" style="min-height:44px" onclick="scRestore()">שחזר התקנים שמורים</button></div></div>`;
  return status+`<div class="card"><h2>התחלה מהירה</h2>
   <p class="note">שלב אחד אחרי השני. פתח את הדף ב-Bluefy.</p>${wiz}</div>
   ${mine.length?`<div class="card"><h2>הבקרים שלי</h2>${mine.map(k=>`<div class="item"><b>★ ${esc(k.label||k.name)}</b><div class="mono note">${esc(k.fp||'ללא טביעת אצבע, זיהוי לפי שם בלבד')}</div><button class="b s" onclick="pickMine('${esc(k.id)}')">אתר ובחר</button> <button class="b s g" onclick="delete S.known['${esc(k.id)}'].mine;persist();render()">הסר</button></div>`).join('')}
     <p class="note">"אתר ובחר" מסנן את חלון הבחירה כך שיראה רק את הבקר שלך (לפי טביעת האצבע), גם כשיש הרבה FCS בסביבה.</p></div>`:''}
   <div class="card"><h2>שאר הצעדים</h2>
    <div class="item">2. <button class="b s" onclick="connect()" ${S.dev?'':'disabled'}>התחבר</button> ואז מסך "התקן" ימפה את השירותים.</div>
    <div class="item">3. <button class="b s" onclick="listenAll()" ${connected()?'':'disabled'}>האזן לכל</button> <button class="b s g" onclick="readAll()" ${connected()?'':'disabled'}>קרא הכל</button> ואז מסך "האזנה".</div>
    <div class="item">4. <button class="b s" onclick="copyLog()">העתק לוג</button> <button class="b s g" onclick="go('exp')">CSV / JSON</button></div></div>
   <div class="card"><h2>כל התקן שנקלט</h2><p class="note">כל "סרוק" מוסיף התקן לרשימה, עם מה שהוא משדר.</p><button class="b g" onclick="go('scan')">למסך הסריקה</button></div>`;
}
registerScreen('start','★','התחלה',vStart);
