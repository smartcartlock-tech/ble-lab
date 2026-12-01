// Screen: QR identification (scan a QR/label, find the matching BLE controller, print own labels)
// Owner: Stream E. Classic script (shared global scope). Read-only: never writes to a characteristic.
"use strict";
const Q = {cam:null, camBusy:false, key:null, finding:false, timer:null, wide:{}, wideOn:false, verify:null, sheet:LS.get('qr.sheet',[]), msg:''};
(function(){ const st=document.createElement('style'); st.textContent=`
.qrvid{width:100%;max-height:46vh;background:#000;border-radius:12px;object-fit:cover}
.qrbig{font-size:26px;font-weight:700;letter-spacing:1px}
.qrv-strong{border:2px solid var(--ok)}.qrv-likely{border:2px solid var(--warn)}.qrv-none{border:2px solid var(--line)}
.qrsheet{display:grid;grid-template-columns:repeat(auto-fill,minmax(120px,1fr));gap:8px}
.qrl{background:#fff;color:#000;border-radius:6px;padding:6px;text-align:center;font:700 13px sans-serif;direction:ltr}
.qrl svg{width:100%;height:auto;display:block}
@media print{body *{visibility:hidden}#qrprint,#qrprint *{visibility:visible}#qrprint{position:absolute;top:0;left:0;width:100%}body{background:#fff}.qrl{border:1px dashed #999;break-inside:avoid}}`; document.head.appendChild(st); })();

function vQr(){
  return `<div class="card"><h2>סריקת QR / מדבקה</h2>
  <p class="note">הבקרים נושאים מדבקה עם מספר וקוד QR (נבדקו שתי דוגמאות: <span class="mono">YSL-4-066</span>, <span class="mono">YSL-4-861</span>, כלומר סדרה-קבוצה-מספר עגלה). ה-QR לא מכיל כתובת Bluetooth. הקישור לבקר ב-BLE נלמד ומאומת כאן.</p>
  <video id="qrvid" class="qrvid hid" playsinline muted></video>
  <div class="row"><button class="b" onclick="qrCamToggle()" id="qrcamb">📷 סרוק במצלמה</button>
   <label class="b g">🖼 צלם / בחר תמונה<input type="file" accept="image/*" style="display:none" onchange="qrFile(this)"></label></div>
  <div id="qrmsg" class="note"></div>
  <textarea id="qrpaste" class="mono" placeholder="או הדבק / הקלד את תוכן ה-QR או את המספר שעל המדבקה (למשל YSL-4-066)" style="min-height:48px"></textarea>
  <button class="b g s" onclick="qrManual()">השתמש בטקסט</button></div>
  <div id="qrres"></div><div id="qrlive"></div>
  <div class="card"><h2>בקרים רשומים</h2><div id="qrreg"></div></div>
  <div class="card"><h2>הדפסת מדבקות QR משלי</h2>
   <p class="note">לבקרים שאתה מזהה בעצמך. הקוד מכיל רק את המזהה (למשל SCL-0001). מדבקה ב-e-ink של היצרן עלולה להתחלף, לכן מדבקה שלך יציבה יותר.</p>
   <input id="qrgid" class="mono" placeholder="מזהה"><input id="qrglb" placeholder="כיתוב (למשל: מדף ימין, עגלה 66)">
   <div class="row"><button class="b" onclick="qrGenAdd()">הוסף לגיליון</button><button class="b g" onclick="qrPrint()">🖨 הדפס</button><button class="b g" onclick="qrPng()">תמונת PNG</button><button class="b g" onclick="qrSheetClear()">נקה גיליון</button></div>
   <div id="qrprint" style="margin-top:8px"></div><div id="qrpng"></div></div>`;
}
function qrSay(t,cls){ Q.msg=t; const m=$('#qrmsg'); if(m){ m.textContent=t; m.className='note '+(cls||''); } }

/* ---------- decode ---------- */
async function qrDecodeSource(src, w, h){ // src: ImageData-like via canvas
  if('BarcodeDetector' in window){ try{ const d=new BarcodeDetector({formats:['qr_code']}); const r=await d.detect(src); if(r&&r[0]&&r[0].rawValue) return r[0].rawValue; }catch(e){} }
  return null;
}
function qrJsqr(cv, both){ const c=cv.getContext('2d',{willReadFrequently:true}); const id=c.getImageData(0,0,cv.width,cv.height); const r=jsQR(id.data,id.width,id.height,{inversionAttempts:both?'attemptBoth':'dontInvert'}); return r&&r.data?r.data:null; }
function qrDrawScaled(img, iw, ih, maxw){ const k=maxw/iw; const cv=document.createElement('canvas'); cv.width=Math.round(iw*k); cv.height=Math.round(ih*k); const g=cv.getContext('2d'); g.imageSmoothingQuality='high'; g.drawImage(img,0,0,cv.width,cv.height); return cv; }
function qrRot(cv, r){ if(!r) return cv; const o=document.createElement('canvas'); const sw=r!==2; o.width=sw?cv.height:cv.width; o.height=sw?cv.width:cv.height; const g=o.getContext('2d'); g.translate(o.width/2,o.height/2); g.rotate(r*Math.PI/2); g.drawImage(cv,-cv.width/2,-cv.height/2); return o; }
function qrBinarize(src, thr){ const cv=document.createElement('canvas'); cv.width=src.width; cv.height=src.height; const c=cv.getContext('2d',{willReadFrequently:true}); c.drawImage(src,0,0); const id=c.getImageData(0,0,cv.width,cv.height); const d=id.data; let lo=255,hi=0; const g=new Uint8Array(d.length/4); for(let i=0,j=0;i<d.length;i+=4,j++){ const v=(d[i]*.3+d[i+1]*.59+d[i+2]*.11)|0; g[j]=v; if(v<lo)lo=v; if(v>hi)hi=v; } const t=thr==null?(lo+hi)/2:lo+(hi-lo)*thr; for(let i=0,j=0;i<d.length;i+=4,j++){ const v=g[j]>t?255:0; d[i]=d[i+1]=d[i+2]=v; } c.putImageData(id,0,0); return cv; }
async function qrDecodeImage(img, iw, ih){
  const hit=await qrDecodeSource(img); if(hit) return hit;
  // 1) whole image at several sizes and 4 rotations (jsQR is orientation-sensitive on marginal codes)
  const t0=Date.now();
  for(const mw of [1000,900,800,1200,700,1400,600,1800,500]){ const base=qrDrawScaled(img,iw,ih,mw);
    for(const rot of [0,1,2,3]){ const cv=qrRot(base,rot); let t=qrJsqr(cv,true); if(t) return t; t=qrJsqr(qrBinarize(cv),true); if(t) return t; await new Promise(r=>setTimeout(r,0)); } }
  // 2) overlapping tiles (a QR that is small in the frame), upscaled, with contrast stretch
  for(const frac of [0.5,0.34,0.22]){
    const tw=Math.round(iw*frac), th=Math.round(ih*frac), sx=Math.max(1,Math.round(tw/2)), sy=Math.max(1,Math.round(th/2));
    for(let y=0;y+th<=ih+sy-1;y+=sy) for(let x=0;x+tw<=iw+sx-1;x+=sx){
      const cx=Math.min(x,iw-tw), cy=Math.min(y,ih-th); const k=Math.min(4,Math.max(1,700/tw)); const cv=document.createElement('canvas'); cv.width=Math.round(tw*k); cv.height=Math.round(th*k); cv.getContext('2d').drawImage(img,cx,cy,tw,th,0,0,cv.width,cv.height);
      let t=qrJsqr(cv,true); if(t) return t;
      for(const thr of [0.5,0.4,0.6]){ t=qrJsqr(qrBinarize(cv,thr),true); if(t) return t; }
      await new Promise(r=>setTimeout(r,0)); if(Date.now()-t0>12000) return null;
    }
  }
  return null;
}
async function qrFile(inp){
  const f=inp.files&&inp.files[0]; if(!f) return; qrSay('מפענח תמונה…');
  try{
    let img, iw, ih;
    if(window.createImageBitmap){ try{ img=await createImageBitmap(f); iw=img.width; ih=img.height; }catch(e){} }
    if(!img){ img=await new Promise((ok,no)=>{ const i=new Image(); i.onload=()=>ok(i); i.onerror=no; i.src=URL.createObjectURL(f); }); iw=img.naturalWidth; ih=img.naturalHeight; }
    const t=await qrDecodeImage(img,iw,ih);
    if(t) qrHandle(t,'photo'); else qrSay('לא נמצא קוד QR קריא בתמונה. התקרב כך שה-QR תופס רבע מהתמונה, בלי השתקפות, או הקלד את המספר מהמדבקה בתיבה למטה.','warn');
  }catch(e){ qrSay('קריאת התמונה נכשלה: '+e.message,'bad'); }
  inp.value='';
}
function qrManual(){ const v=($('#qrpaste')||{}).value||''; if(!v.trim()) return toast('הדבק טקסט קודם'); qrHandle(v.trim(),'manual'); }

/* ---------- camera ---------- */
async function qrCamToggle(){ if(Q.cam) return qrCamStop(); await qrCamStart(); }
function qrCamStop(){ if(Q.cam){ Q.cam.getTracks().forEach(t=>t.stop()); Q.cam=null; } const v=$('#qrvid'); if(v){ v.srcObject=null; v.classList.add('hid'); } const b=$('#qrcamb'); if(b) b.textContent='📷 סרוק במצלמה'; }
async function qrCamStart(){
  if(!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia){ qrSay('הדפדפן הזה לא חושף מצלמה לדפים (getUserMedia חסר). השתמש ב"צלם / בחר תמונה" או הקלד את המספר.','warn'); return; }
  try{
    Q.cam=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1280},height:{ideal:720}},audio:false});
    qrAttachVideo(); qrSay('כוון את המצלמה ל-QR על המדבקה…'); qrLoop();
  }catch(e){
    Q.cam=null;
    qrSay((e.name==='NotAllowedError'||e.name==='SecurityError'?'המצלמה נחסמה (Bluefy או iOS לא נתנו הרשאה). אפשר לאשר בהגדרות Bluefy > מצלמה. ':'המצלמה לא עובדת ('+e.name+'). ')+'חלופה: "צלם / בחר תמונה" או הקלדה ידנית.','warn');
    addLog('ERR','',null,'qr camera: '+e.name+' '+e.message);
  }
}
function qrAttachVideo(){ const v=$('#qrvid'); if(!v||!Q.cam) return; v.srcObject=Q.cam; v.classList.remove('hid'); v.setAttribute('playsinline',''); v.muted=true; v.play().catch(()=>{}); const b=$('#qrcamb'); if(b) b.textContent='⏹ עצור מצלמה'; }
async function qrLoop(){
  const stream=Q.cam; let n=0; const cv=document.createElement('canvas');
  while(Q.cam===stream && stream){
    const v=$('#qrvid'); if(!v||!document.body.contains(v)){ await new Promise(r=>setTimeout(r,300)); if(S.tab!=='qr'){ qrCamStop(); return; } continue; }
    if(v.readyState>=2 && v.videoWidth){
      try{
        let t=null; if('BarcodeDetector' in window){ try{ const r=await new BarcodeDetector({formats:['qr_code']}).detect(v); if(r[0]) t=r[0].rawValue; }catch(e){} }
        if(!t){ const k=Math.min(1,800/v.videoWidth); cv.width=Math.round(v.videoWidth*k); cv.height=Math.round(v.videoHeight*k); cv.getContext('2d',{willReadFrequently:true}).drawImage(v,0,0,cv.width,cv.height); t=qrJsqr(cv,(n++%4)===3); }
        if(t){ qrCamStop(); qrHandle(t,'camera'); return; }
      }catch(e){}
    }
    await new Promise(r=>setTimeout(r,140));
  }
}

/* ---------- handle a scanned/typed code ---------- */
function qrHandle(text, src){
  const p=QR.parse(text); const e=QR.upsert(p,'scan'); Q.key=e.key; Q.finding=false; Q.verify=null;
  qrSay('נקרא ('+src+'): '+p.primary,'ok'); addLog('EVT','',null,'QR '+src+': '+text.slice(0,60)+' -> '+e.key);
  if(navigator.vibrate) try{ navigator.vibrate(60); }catch(x){}
  qrPaint();
}
function qrCur(){ return Q.key && QR.REG[Q.key]; }
function qrPaint(){
  qrPaintRes(); qrPaintReg(); qrPaintSheet(); qrPaintLive();
}
function qrPaintRes(){
  const el=$('#qrres'); if(!el) return; const e=qrCur(); if(!e){ el.innerHTML=''; return; }
  const p=QR.parsedOf(e);
  el.innerHTML=`<div class="card"><h2>קוד שנסרק</h2>
   <div class="qrbig mono">${esc(e.primary)}</div>
   <div class="note">סוג: ${esc(QR.describe(p))}${p.series?' · סדרה '+esc(p.series)+' · קבוצה '+esc(p.group)+' · מספר עגלה <b>'+esc(p.numStr)+'</b>':''} · נסרק ${e.scans||0} פעמים</div>
   ${p.cands.length>1?'<div class="note mono">מזהים נוספים: '+p.cands.filter(c=>c.norm!==e.key).map(c=>esc(c.raw)).join(' · ')+'</div>':''}
   <input placeholder="כיתוב (למשל: מדף ימין)" value="${esc(e.label||'')}" onchange="QR.REG['${e.key}'].label=this.value;QR.save()">
   <input placeholder="הערה" value="${esc(e.note||'')}" onchange="QR.REG['${e.key}'].note=this.value;QR.save()">
   ${e.ble?`<div class="note ok">מקושר ל-BLE: <b>${esc(e.ble.name||'(ללא שם)')}</b> <span class="mono">${esc(e.ble.id.slice(0,10))}…</span> · ${new Date(e.ble.at).toLocaleString('he-IL')}<br>${Object.keys(e.ble.mfg||{}).map(k=>'mfg '+k+': <span class="mono">'+esc(e.ble.mfg[k])+'</span>').join('<br>')}</div>`:'<div class="note warn">עוד לא מקושר לבקר BLE.</div>'}
   <p class="note">שלב הבא: הצמד את הטלפון לבקר הזה (RSSI חזק), לחץ "מצא את הבקר", ובחלון הבחירה של Bluefy בחר את ההתקן הקרוב. ב-Bluefy אין נתוני פרסום, לכן הכלי מתחבר מיד, מאזין ל-notify (36F6) ומציג מה הבקר שולח. ההתאמה נלמדת מהתוכן שנקלט ומאישור ידני שלך. לחץ על הכפתור שחרור באותו בקר/טאבלט כדי לראות אם הבקר הנכון מגיב.</p>
   <div class="row"><button class="b" onclick="qrFind()">⌖ מצא את הבקר</button>${navigator.bluetooth&&navigator.bluetooth.requestLEScan?'<button class="b g" onclick="qrWide()">סריקה רחבה (אם נתמך)</button>':''}${e.ble?'<button class="b g s" onclick="QR.unlink(\''+e.key+'\');qrPaint()">נתק קישור</button>':''}</div></div>`;
}
function qrPaintReg(){
  const el=$('#qrreg'); if(!el) return; const L=QR.list();
  const rules=QR.rules(), diffs=QR.diffBytes();
  el.innerHTML=(L.map(e=>`<div class="item"><b class="mono">${esc(e.primary)}</b> ${esc(e.label||'')} ${e.ble?'<span class="tag r">מקושר '+esc(e.ble.name||'')+'</span>':'<span class="tag w">לא מקושר</span>'}
   <div class="row" style="margin-top:4px"><button class="b g s" onclick="Q.key='${e.key}';qrPaint();window.scrollTo(0,0)">בחר</button><button class="b g s" onclick="if(confirm('למחוק?')){QR.remove('${e.key}');if(Q.key==='${e.key}')Q.key=null;qrPaint()}">מחק</button></div></div>`).join('')||'<span class="dim">עוד לא נסרק דבר.</span>')
   +(rules.length?`<div class="note ok" style="margin-top:8px"><b>נלמד חוק זיהוי:</b> ${rules.map(r=>esc(r.group)+' היסט '+r.offset+' ('+esc(r.enc)+', '+r.len+' בתים), מ-'+r.units+' בקרים').join(' · ')}. בקר נוסף יזוהה אוטומטית לפי המספר שלו.</div>`:'')
   +(diffs.length?'<div class="note" style="margin-top:8px">בתים שמשתנים בין בקרים מקושרים (מועמדים למזהה יחידה): '+diffs.map(d=>esc(d.group)+': '+(d.varying.length?d.varying.map(v=>'#'+v.pos).join(', '):'אין שינוי, כל היחידות זהות')+' ('+d.units+' יחידות)').join(' · ')+'</div>':'<div class="note" style="margin-top:8px">קשר לפחות 2 בקרים כדי שהכלי ילמד איפה המספר נמצא בפרסום.</div>');
}
function qrPaintSheet(){
  const el=$('#qrprint'); if(!el) return; if(typeof qrcode!=='function'){ el.textContent='מחולל QR לא נטען'; return; }
  el.innerHTML='<div class="qrsheet">'+Q.sheet.map(s=>{ const q=qrcode(0,'M'); q.addData(s.id); q.make(); return '<div class="qrl">'+q.createSvgTag({cellSize:4,margin:4,scalable:true})+'<div>'+esc(s.id)+'</div><div style="font-weight:400">'+esc(s.label||'')+'</div></div>'; }).join('')+'</div>'||'';
  const g=$('#qrgid'); if(g&&!g.value) g.placeholder='מזהה, למשל '+QR.suggestId();
}
function qrGenAdd(){
  const idv=($('#qrgid').value||'').trim()||QR.suggestId(); const lb=($('#qrglb').value||'').trim();
  if(idv.length>40) return toast('מזהה ארוך מדי','bad'); if(Q.sheet.some(s=>QR.norm(s.id)===QR.norm(idv))) return toast('המזהה כבר בגיליון','bad');
  Q.sheet.push({id:idv,label:lb}); LS.set('qr.sheet',Q.sheet);
  const p=QR.parse(idv); const e=QR.upsert(p,'gen'); if(lb&&!e.label){ e.label=lb; QR.save(); }
  $('#qrgid').value=''; $('#qrglb').value=''; addLog('EVT','',null,'QR label created: '+idv); qrPaint();
}
function qrSheetClear(){ if(confirm('לנקות את גיליון המדבקות? (הרישום נשמר)')){ Q.sheet=[]; LS.set('qr.sheet',Q.sheet); qrPaint(); const p=$('#qrpng'); if(p) p.innerHTML=''; } }
function qrPrint(){ if(!Q.sheet.length) return toast('הגיליון ריק'); window.print(); }
function qrPng(){
  if(!Q.sheet.length) return toast('הגיליון ריק');
  const cell=240, cols=3, rows=Math.ceil(Q.sheet.length/cols), cv=document.createElement('canvas'); cv.width=cols*cell; cv.height=rows*(cell+50); const c=cv.getContext('2d'); c.fillStyle='#fff'; c.fillRect(0,0,cv.width,cv.height);
  Q.sheet.forEach((s,i)=>{ const q=qrcode(0,'M'); q.addData(s.id); q.make(); const n=q.getModuleCount(), m=4, k=Math.floor((cell-20)/(n+2*m)); const ox=(i%cols)*cell+(cell-k*(n+2*m))/2, oy=Math.floor(i/cols)*(cell+50)+10;
    c.fillStyle='#000'; for(let r=0;r<n;r++) for(let cc=0;cc<n;cc++) if(q.isDark(r,cc)) c.fillRect(ox+(cc+m)*k, oy+(r+m)*k, k, k);
    c.font='bold 22px sans-serif'; c.textAlign='center'; c.fillText(s.id,(i%cols)*cell+cell/2,oy+k*(n+2*m)+24); if(s.label){ c.font='16px sans-serif'; c.fillText(s.label,(i%cols)*cell+cell/2,oy+k*(n+2*m)+44); } });
  $('#qrpng').innerHTML='<p class="note">לחיצה ארוכה על התמונה, ואז שמירה / שיתוף.</p><img style="width:100%;background:#fff;border-radius:8px" src="'+cv.toDataURL('image/png')+'">';
}

/* ---------- find flow ---------- */
async function qrFind(){
  const e=qrCur(); if(!e) return;
  if(!navigator.bluetooth){ toast('Web Bluetooth לא זמין. פתח ב-Bluefy.','bad'); return; }
  try{
    const opt={optionalServices: typeof allServiceUuids==='function'?allServiceUuids():[0xfee7,0xfcf1]};
    opt.filters=[{namePrefix:'FCS'},{services:[0xfee7]},{manufacturerData:[{companyIdentifier:0x0501}]}];
    const d=await navigator.bluetooth.requestDevice(opt);
    if(typeof registerDevice==='function') registerDevice(d); else { S.dev=d; S.seen[d.id]=S.seen[d.id]||{id:d.id,name:d.name||'',rssi:null,uuids:[],mfg:{},sd:{},n:0,dev:d}; }
    S.dev=d; Q.finding=true; Q.t0=Date.now(); Q.verify=null; addLog('EVT','',null,'QR find: chose '+(d.name||d.id)+' for '+e.primary);
    qrPaintLive(); qrTick(); qrVerify();
  }catch(x){ if(x&&x.name!=='NotFoundError') toast('בחירה נכשלה: '+errText(x),'bad'); }
}
function qrTick(){ clearInterval(Q.timer); Q.timer=setInterval(()=>{ if(S.tab!=='qr'||!document.getElementById('qrlive')){ clearInterval(Q.timer); return; } qrPaintLive(true); },800); }
function qrPaintLive(soft){
  const el=$('#qrlive'); if(!el) return; const e=qrCur();
  if(Q.wideOn||Object.keys(Q.wide).length){ qrPaintWide(el,e); return; }
  if(!Q.finding||!e||!S.dev){ el.innerHTML=''; return; }
  const rec=S.seen[S.dev.id]; if(!rec){ el.innerHTML=''; return; }
  const p=QR.parsedOf(e), sc=QR.score(p,rec,e), r=QR.avgRssi(rec,5), pct=r==null?0:Math.max(0,Math.min(100,Math.round((r+100)*100/60)));
  const hasAds=rec.n>0, secs=Math.round((Date.now()-Q.t0)/1000);
  const label={strong:'התאמה חזקה',likely:'סביר',none:'לא אומת'}[sc.verdict];
  if(soft && el.dataset.k===JSON.stringify([sc.score,r,rec.n,Q.verify&&Q.verify.done])) return; el.dataset.k=JSON.stringify([sc.score,r,rec.n,Q.verify&&Q.verify.done]);
  el.innerHTML=`<div class="card qrv-${sc.verdict}"><h2>בדיקת התאמה: ${esc(S.dev.name||'(ללא שם)')} ← ${esc(e.primary)}</h2>
   <div class="qrbig ${sc.verdict==='strong'?'ok':sc.verdict==='likely'?'warn':'dim'}">${label}</div>
   <div class="note">RSSI עכשיו: <b>${r==null?'אין נתון':r+' dBm'}</b> (${rec.n} פרסומים, ${secs} שניות)</div><div class="bar"><i style="width:${pct}%"></i></div>
   <div class="note">מצמדים את הטלפון למדבקה: אמור להגיע ל-(-50) ומעלה. זה לא מזהה יחידה לבד. בין כמה בקרים הצמודים זה לזה הוא רק רמז.</div>
   ${hasAds?'':'<div class="note warn">לא התקבלו פרסומים מהדפדפן (watchAdvertisements לא פעיל או לא נתמך ב-Bluefy). בלי זה אין RSSI ובתים להשוואה, ונשאר אישור ידני או חיבור.</div>'}
   ${sc.reasons.map(x=>'<div class="note ok">✔ '+esc(x)+'</div>').join('')||(hasAds?'<div class="note warn">אף סימן בפרסום לא מכיל את המספר או המזהה מה-QR. אשר ידנית אם אתה בטוח שזה הבקר.</div>':'')}
   ${Object.entries(rec.mfg||{}).map(([k,v])=>'<div class="mono note">mfg '+k+': '+esc(v)+'</div>').join('')}${Object.entries(rec.sd||{}).map(([k,v])=>'<div class="mono note">sd '+esc(short(k))+': '+esc(v)+'</div>').join('')}
   ${Q.verify?qrVerifyHtml():''}
   <div class="row" style="margin-top:8px"><button class="b" onclick="qrConfirm()">✔ זה הבקר, שמור קישור</button><button class="b g" onclick="qrVerify()">התחבר ואמת (קריאה בלבד)</button><button class="b g s" onclick="Q.finding=false;qrPaintLive()">סגור</button></div></div>`;
}
function qrConfirm(){
  const e=qrCur(), rec=S.dev&&S.seen[S.dev.id]; if(!e||!rec) return;
  QR.link(e.key,rec); try{ const rx=S.logs.filter(l=>l.kind==='RX'&&l.t>=(Q.verify&&Q.verify.t0||0)).slice(-5).map(l=>({chr:l.chr,hex:l.hex,t:l.t})); e.ble.rx=rx; e.ble.gatt=S.services.map(s=>s.uuid); e.ble.confirmed='manual'; QR.save(); }catch(_){} addLog('EVT','',null,'QR linked '+e.primary+' -> '+(rec.name||rec.id)+' mfg '+JSON.stringify(rec.mfg||{})); toast('הקישור נשמר','ok'); qrPaint();
}
async function qrVerify(){
  const e=qrCur(); if(!e||!S.dev) return; const p=QR.parsedOf(e); Q.verify={t0:Date.now(),done:false,hits:[],read:[]}; qrPaintLive();
  try{
    if(!connected()) await connect();
    if(!connected()) throw new Error('החיבור נכשל');
    // read-only: standard identity characteristics if present
    for(const u of ['00002a25-0000-1000-8000-00805f9b34fb','00002a23-0000-1000-8000-00805f9b34fb','00002a24-0000-1000-8000-00805f9b34fb','00002a29-0000-1000-8000-00805f9b34fb','00002a00-0000-1000-8000-00805f9b34fb']){ if(S.chars.find(c=>c.uuid===u&&c.props.read)){ const v=await readChar(u); if(v) Q.verify.read.push(short(u)+': '+asc(v)+' ('+hex(v)+')'); } }
    try{ await listenAll(); }catch(_){}
    Q.verify.rxFrom=Date.now();
    await new Promise(r=>setTimeout(r,2500));
    Q.verify.hits=QR.searchLogs(p,Q.verify.t0);
  }catch(x){ Q.verify.err=errText(x); }
  Q.verify.done=true; qrPaintLive();
}
function qrVerifyHtml(){ const v=Q.verify; if(!v.done) return '<div class="note">מתחבר וקורא…</div>';
  return (v.err?'<div class="note bad">'+esc(v.err)+'</div>':'')+(v.read.length?'<div class="note">נקרא: '+v.read.map(x=>'<div class="mono">'+esc(x)+'</div>').join('')+'</div>':'<div class="note warn">אין מאפייני זהות סטנדרטיים לקריאה (2A25 וכו׳). רשום כאן גם מה שהבקר משדר ב-RX בלשונית האזנה.</div>')
   +(v.hits.length?v.hits.map(h=>'<div class="note ok">✔ המזהה '+esc(h.c)+' נמצא בנתון שנקרא ('+esc(short(h.chr))+', '+h.how+')</div>').join(''):'<div class="note">המזהה מה-QR לא נמצא בנתונים שנקראו.</div>'); }

/* ---------- wide scan (only if the browser offers requestLEScan) ---------- */
async function qrWide(){
  const e=qrCur(); if(!e) return;
  try{
    Q.wide={}; Q.wideOn=true; Q.finding=false;
    const h=ev=>{ const id=ev.device&&ev.device.id; if(!id) return; const r=Q.wide[id]||(Q.wide[id]={id,name:ev.name||ev.device.name||'',rssi:null,rs:[],mfg:{},sd:{},n:0}); r.rssi=ev.rssi; r.rs.push(ev.rssi); r.n++; if(ev.manufacturerData) ev.manufacturerData.forEach((v,k)=>{ r.mfg['0x'+k.toString(16).padStart(4,'0')]=hex(dv2u8(v)); }); if(ev.serviceData) ev.serviceData.forEach((v,k)=>{ r.sd[k]=hex(dv2u8(v)); }); };
    navigator.bluetooth.addEventListener('advertisementreceived',h);
    const scan=await navigator.bluetooth.requestLEScan({acceptAllDevices:true,keepRepeatedDevices:true});
    qrTick(); setTimeout(()=>{ try{ scan.stop(); }catch(x){} navigator.bluetooth.removeEventListener('advertisementreceived',h); Q.wideOn=false; qrPaintLive(); },15000);
  }catch(x){ Q.wideOn=false; Q.wide={}; toast('סריקה רחבה לא נתמכת: '+x.message,'bad'); }
}
function qrPaintWide(el,e){
  const p=QR.parsedOf(e); const arr=Object.values(Q.wide).map(r=>({r,s:QR.score(p,r,e),a:QR.avgRssi(r,5)})).sort((a,b)=>b.s.score-a.s.score||(b.a??-999)-(a.a??-999)).slice(0,6);
  el.innerHTML=`<div class="card"><h2>סריקה רחבה ${Q.wideOn?'(רצה, 15 שניות)':'(הסתיימה)'}</h2><p class="note">כל ההתקנים שנשמעו, מדורגים לפי התאמה ואז RSSI. מבוסס רק על מה שהדפדפן חושף.</p>`+
   (arr.map(x=>`<div class="item"><b>${esc(x.r.name||'(ללא שם)')}</b> <span class="mono dim">${esc(x.r.id.slice(0,10))}</span> RSSI ${x.a} · התאמה: ${x.s.verdict}<br>${x.s.reasons.map(t=>'<span class="note ok">✔ '+esc(t)+'</span>').join('<br>')}<div class="mono note">${Object.entries(x.r.mfg).map(([k,v])=>k+': '+esc(v)).join(' | ')}</div></div>`).join('')||'<span class="dim">אין עדיין</span>')+
   `<div class="row"><button class="b g s" onclick="Q.wide={};Q.wideOn=false;qrPaintLive()">סגור</button></div></div>`;
}
registerScreen('qr','▦','QR',vQr,()=>{ qrAttachVideo(); qrPaint(); if(Q.finding) qrTick(); if(Q.msg) qrSay(Q.msg); });
