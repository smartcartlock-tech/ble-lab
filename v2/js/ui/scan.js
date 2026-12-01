// Screen: scan (nearby table, fingerprint groups, compare)
// Owner: Stream A. Classic script (shared global scope), see docs/ARCHITECTURE.md
"use strict";
const Sc = {a:null, b:null, minRssi:-110, onlyFcs:false};
function spark(r){
  const a = r.rs.slice(-60); if(a.length < 2) return '<span class="dim note">—</span>';
  const W = 120, H = 30, lo = -100, hi = -30, n = a.length;
  const pts = a.map((x, i) => (i * (W - 2) / (n - 1) + 1).toFixed(1) + ',' + (H - 2 - Math.max(0, Math.min(1, (x[1] - lo) / (hi - lo))) * (H - 4)).toFixed(1)).join(' ');
  return `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" style="direction:ltr;background:#09101b;border-radius:6px"><polyline fill="none" stroke="#22d3ee" stroke-width="1.5" points="${pts}"/></svg>`;
}
function trendHtml(r){ const t = Ident.trend(r); return t === 'closer' ? '<b class="ok">▲ מתקרב</b>' : t === 'farther' ? '<b class="warn">▼ מתרחק</b>' : t === 'same' ? '<span class="dim">＝ יציב</span>' : '<span class="dim">…</span>'; }
function rowsSorted(){
  const now = Date.now();
  return Object.values(Ident.d).filter(r => (!Sc.onlyFcs || Ident.isFcs(r))).sort((x, y) => {
    const xr = x.rs.length ? x.rs[x.rs.length - 1][1] : -999, yr = y.rs.length ? y.rs[y.rs.length - 1][1] : -999;
    const xs = now - x.last > 30000, ys = now - y.last > 30000; if(xs !== ys) return xs ? 1 : -1; return yr - xr; });
}
function vScan(){
  const w = Ident.watch, cap = caps();
  return `<div class="card"><h2>איתור והוספת התקנים</h2>
   <p class="note warn">iOS לא נותן כתובת MAC והחלון נותן התקן אחד בכל פעם. כדי לבנות טבלה של הרבה בקרים: לחץ "הוסף התקן" שוב ושוב, בכל פעם בחר בקר אחר. כל התקן שנבחר נצפה ברצף (watchAdvertisements) ונכנס לטבלה.</p>
   <select id="preset"><option value="fcs">ברירת מחדל: שם FCS או שירות FEE7 (הבקרים שנצפו)</option><option value="fee7">רק שירות FEE7</option><option value="fcf1">רק שירות FCF1</option><option value="mfg">יצרן 0x0501 (Polaris IND)</option><option value="all">כל ההתקנים</option></select>
   <input id="prefix" placeholder="או סינון לפי תחילת שם (עוקף את הבחירה)" class="mono">
   <div class="row"><button class="b" style="min-height:48px" onclick="scAdd()">＋ הוסף התקן לטבלה</button>${S.dev?'<button class="b g" style="min-height:48px" onclick="connect()">התחבר לנבחר</button>':''}<button class="b g" style="min-height:48px" onclick="scRestore()">שחזר התקנים שהדפדפן זוכר</button></div>
   <div class="note" style="margin-top:6px">מעקב פרסומים: <b class="${w.on?'ok':'warn'}">${w.on?'פעיל':'לא פעיל'}</b> · הפעלות מחדש: ${w.restarts} · watchAdvertisements: ${cap.adv?'נתמך':'<span class="bad">לא נתמך</span>'} · requestLEScan: ${cap.lescan?'נתמך':'לא נתמך'}</div>
   <div class="row" style="margin-top:6px"><label class="note"><input type="checkbox" style="width:auto" ${Ident.cfg.logEvt?'checked':''} onchange="Ident.cfg.logEvt=this.checked;Ident.save()"> רשום פרסומים ללוג (EVT)</label> <label class="note"><input type="checkbox" style="width:auto" ${Ident.cfg.watch?'checked':''} onchange="Ident.cfg.watch=this.checked;Ident.save()"> הפעל מחדש מעקב שנעצר</label></div></div>
   <div class="card"><h2>קבוצות לפי טביעת אצבע</h2>
   <div class="row"><span class="note">אורך תחילית (בייטים של 0x0501):</span><select id="fplen" style="width:auto" onchange="Ident.cfg.fpLen=+this.value;Ident.save();renderScanList()">${[0,2,3,4,6,8,10].map(n=>`<option value="${n}" ${Ident.cfg.fpLen===n?'selected':''}>${n||'הכל'}</option>`).join('')}</select></div>
   <div id="scgroups"></div></div>
   <div class="card"><h2>התקנים קרובים</h2><div class="row"><label class="note"><input type="checkbox" style="width:auto" ${Sc.onlyFcs?'checked':''} onchange="Sc.onlyFcs=this.checked;renderScanList()"> רק התקנים דמויי FCS</label></div><div id="scanlist"></div></div>
   <div id="cmp2"></div>
   <div class="card"><h2>טבלת בייטים (השוואת טביעות בין התקנים)</h2><p class="note">ירוק = זהה אצל כל ההתקנים (סביר: סוג/יצרן). אדום = שונה בין התקנים (סביר: מזהה ייחודי או מונה). הבדל בין קבוצות יופיע בעמודה "ערכים".</p><div id="bytetab"></div></div>
   <div class="card"><h2>התקנים מוכרים (נשמרו)</h2>${Object.values(S.known).map(k=>`<div class="item"><b>${k.mine?'★ '+esc(k.label||''):''} ${esc(k.name||'(ללא שם)')}</b> <span class="dim mono">${esc(k.id.slice(0,12))}…</span><br><span class="note">נראה ${k.count} פעמים, אחרון ${k.last?new Date(k.last).toLocaleString('he-IL'):''}</span><input placeholder="הערה" value="${esc(k.note||'')}" onchange="S.known['${esc(k.id)}'].note=this.value;persist()"></div>`).join('')||'<span class="dim">אין עדיין</span>'}</div>
   <div class="card"><h2>UUID מותאמים אישית</h2><p class="note">אם יודע (או מצאת) UUID של שירות, הוסף כאן. ה-UUID המפורסמים בפרסום של הבקר נוספים אוטומטית. השינוי נכנס לתוקף בסריקה הבאה.</p>
   <input id="newuuid" class="mono" placeholder="0xFFE0 או 128-bit UUID"><button class="b g s" onclick="addUuid()">הוסף</button>
   <div style="margin-top:6px">${S.customUuids.map(u=>`<span class="tag">${esc(u)}</span>`).join('')||'<span class="dim">אין</span>'}</div></div>`;
}
async function scAdd(){
  const keep = S.dev && S.dev.gatt && S.dev.gatt.connected ? S.dev : null;
  await pickDevice(); if(keep) S.dev = keep; render();
}
async function scRestore(){ const n = await Watch.restore(); toast(n ? 'שוחזרו ' + n + ' התקנים' : 'הדפדפן לא זוכר התקנים (או שאין תמיכה ב-getDevices)', n ? 'ok' : undefined); render(); }
function addUuid(){ const v=$('#newuuid').value; const c=canon(v); if(!c) return toast('UUID לא תקין','bad'); if(!S.customUuids.includes(c)) S.customUuids.push(c); persist(); render(); }
function scMine(id){ const r = Ident.d[id]; const k = S.known[id] || (S.known[id] = {id, name:r.name, first:Date.now(), count:0, uuids:[], note:''});
  if(k.mine){ delete k.mine; } else { const nmv = prompt('שם לבקר', k.label || 'בקר ' + (mineList().length + 1)); if(nmv === null) return; k.mine = true; k.label = nmv; k.fp = r.mfg ? r.mfg.split(' ').slice(0, 6).join(' ') : k.fp; }
  persist(); renderScanList(); }
function scConnect(id){ const r = S.seen[id]; const d = (r && r.dev) || (Watch.devs[id]); if(!d) return toast('אין הפניה להתקן, בחר אותו שוב','bad'); S.dev = d; connect(); }
function scCmp(id){ if(Sc.a === id){ Sc.a = null; } else if(Sc.b === id){ Sc.b = null; } else if(!Sc.a) Sc.a = id; else Sc.b = id; renderScanList(); }
function scProfile(id){ const p = Ident.profile(id); if(p) deliver('profile-' + (p.label || p.name || id.slice(0, 8)).replace(/[^\w\u0590-\u05ff-]+/g, '_') + '.json', JSON.stringify(p, null, 1), 'application/json'); }
function scAllProfiles(){ deliver('controllers-' + new Date().toISOString().slice(0, 10) + '.json', JSON.stringify(Ident.allProfiles(), null, 1), 'application/json'); }
function scCopyProfile(id){ copyText(JSON.stringify(Ident.profile(id), null, 1)); }
function renderCompare(){
  const el = $('#cmp2'); if(!el) return; const A = Ident.d[Sc.a], B = Ident.d[Sc.b];
  if(!A || !B){ el.innerHTML = `<div class="card"><h2>השוואת שני התקנים</h2><p class="note">סמן "השווה" בשורה של שני התקנים בטבלה. נבחרו: ${Sc.a?'1':'0'}${Sc.b?'+1':''}/2.</p></div>`; return; }
  const row = (lbl, x, y) => `<div class="item"><b>${lbl}</b> ${x === y ? '<span class="dim">זהה</span>' : '<span class="warn">שונה</span>'}<div class="mono">A: ${esc(x || '—')}</div><div class="mono">B: ${x === y ? esc(y || '—') : diffHex(x || '', y || '')}</div></div>`;
  const sa = Ident.stats(A), sb = Ident.stats(B), nameOf = r => (S.known[r.id] && S.known[r.id].label) || r.name || r.id.slice(0, 8);
  el.innerHTML = `<div class="card"><h2>השוואה: ${esc(nameOf(A))} מול ${esc(nameOf(B))}</h2>
   ${row('mfg 0x0501', A.mfg, B.mfg)}${row('service data FCF1', A.sd, B.sd)}${row('UUIDs', A.uuids.map(short).join(' '), B.uuids.map(short).join(' '))}
   ${row('שם', A.name, B.name)}${row('Tx power', String(A.tx), String(B.tx))}
   <div class="item"><b>RSSI</b><div class="mono">A: ${sa ? sa.avg + ' dBm (min ' + sa.min + ', max ' + sa.max + ', sd ' + sa.sd + ', n ' + sa.n + ')' : '—'}<br>B: ${sb ? sb.avg + ' dBm (min ' + sb.min + ', max ' + sb.max + ', sd ' + sb.sd + ', n ' + sb.n + ')' : '—'}</div></div>
   <div class="item"><b>יציבות חיבור</b><div class="mono">A: ${stabSummary(A)}<br>B: ${stabSummary(B)}</div></div>
   <button class="b g s" onclick="Sc.a=Sc.b=null;renderScanList()">נקה בחירה</button></div>`;
}
let _scT = 0, _scQ = 0;
function renderScanList(){
  const el = $('#scanlist'); if(!el) return;
  const now = Date.now(); if(now - _scT < 700){ if(!_scQ) _scQ = setTimeout(() => { _scQ = 0; renderScanList(); }, 700); return; } _scT = now;
  const arr = rowsSorted(); const gs = $('#scgroups');
  if(gs){ const g = Ident.groups(); gs.innerHTML = `<div class="stat" style="margin:6px 0"><div class="v">${Object.keys(Ident.d).length}</div><div class="l">התקנים בטבלה (${arr.filter(r=>Ident.isFcs(r)).length} דמויי FCS) · ${g.length} קבוצות</div></div>` +
    g.map(x => `<div class="item"><span class="tag" style="font-size:13px">${x.ids.length} התקנים</span> <span class="mono">${esc(x.key)}</span>${x.withSd?` <span class="note">(FCF1 ב-${x.withSd})</span>`:''}</div>`).join('') || '<span class="dim">עדיין אין התקנים</span>'; }
  el.innerHTML = arr.map(r => {
    const k = S.known[r.id] || {}, last = r.rs.length ? r.rs[r.rs.length - 1][1] : null, stale = now - r.last > 30000;
    return `<div class="item" style="${stale?'opacity:.55':''}"><div class="row"><b class="f">${k.mine?'★ '+esc(k.label)+' · ':''}${esc(r.name||'(ללא שם)')}</b><b style="font-size:20px;direction:ltr;unicode-bidi:isolate" class="${last>-60?'ok':last>-80?'warn':'bad'}">${last==null?'—':last}</b></div>
   <div class="mono note">${esc(r.id.slice(0,14))} · פרסומים ${r.n} · לפני ${r.last?Math.round((now-r.last)/1000):'?'}ש׳${stale?' (לא נשמע)':''}</div>
   <div class="row">${spark(r)} ${trendHtml(r)}</div>
   <div class="mono note">mfg: ${esc(r.mfg||'—')}${r.sd?'<br>fcf1: '+esc(r.sd):''}</div>
   <div>${r.uuids.map(u=>`<span class="tag">${esc(short(u))}</span>`).join('')}</div>
   <div class="row" style="margin-top:6px"><button class="b s" style="min-height:40px" onclick="scConnect('${esc(r.id)}')">התחבר</button><button class="b s g" style="min-height:40px" onclick="scMine('${esc(r.id)}')">${k.mine?'הסר ★':'סמן כשלי'}</button><button class="b s ${Sc.a===r.id||Sc.b===r.id?'':'g'}" style="min-height:40px" onclick="scCmp('${esc(r.id)}')">${Sc.a===r.id?'A ✔':Sc.b===r.id?'B ✔':'השווה'}</button><button class="b s g" style="min-height:40px" onclick="scProfile('${esc(r.id)}')">פרופיל JSON</button></div></div>`; }).join('') || '<span class="dim">עדיין אין התקנים. לחץ "הוסף התקן לטבלה".</span>';
  if(arr.length) el.innerHTML += '<div style="margin-top:8px"><button class="b g s" onclick="scAllProfiles()">ייצא פרופיל לכל הבקרים (JSON)</button></div>';
  renderCompare();
  const bt = $('#bytetab'); if(bt){ const ids = arr.map(r => r.id); const m = Ident.byteTable(ids, 'mfg'), s = Ident.byteTable(ids, 'sd');
    const tbl = (nmx, t) => t.length ? `<div class="mono note"><b>${nmx}</b></div><div class="mono" style="direction:ltr">${t.map(x=>`<span class="tag ${x.constant?'r':'w'}" title="${esc(x.vals.join(','))}">${x.pos}:${x.constant?esc(x.vals[0]||''):x.vals.length+'ערכים'}</span>`).join('')}</div>` : '';
    bt.innerHTML = (tbl('mfg 0x0501', m) + tbl('service data FCF1', s)) || '<span class="dim">אין נתונים עדיין</span>'; }
}
registerScreen('scan','⌖','סריקה',vScan,()=>{ _scT = 0; renderScanList(); });
