// Screen: dev (one controller: identity, notes, stability, timeline, GATT map)
// Owner: Stream A. Classic script (shared global scope), see docs/ARCHITECTURE.md
"use strict";
const Stab = {running:false, abort:false, n:10, text:''};
function stabSummary(r){
  const s = r.stab && r.stab[r.stab.length - 1]; if(!s) return 'לא נבדק';
  return s.ok + '/' + s.n + ' הצליחו · חציון ' + (s.med == null ? '—' : s.med + 'ms') + ' · ' + new Date(s.t).toLocaleString('he-IL') + (s.errs.length ? ' · שגיאות: ' + s.errs.slice(0, 3).join(' | ') : '');
}
function devPick(id){ const d = Watch.devs[id] || (S.seen[id] && S.seen[id].dev); if(!d) return toast('אין הפניה להתקן, בחר אותו שוב בסריקה','bad'); S.dev = d; render(); }
function devSet(field, v){ const id = S.dev.id; const k = S.known[id] || (S.known[id] = {id, name:S.dev.name || '', first:Date.now(), count:0, uuids:[], note:''}); k[field] = v; persist(); }
function devMine(){ const id = S.dev.id, r = Ident.rec(id, S.dev.name); const k = S.known[id] || (S.known[id] = {id, name:S.dev.name || '', first:Date.now(), count:0, uuids:[], note:''});
  if(k.mine) delete k.mine; else { k.mine = true; k.label = k.label || ($('#dlabel') || {}).value || 'בקר'; if(r.mfg) k.fp = r.mfg.split(' ').slice(0, 6).join(' '); } persist(); render(); }
function vDev(){
  const opts = Object.values(Ident.d).map(r => `<option value="${esc(r.id)}" ${S.dev&&S.dev.id===r.id?'selected':''}>${esc((S.known[r.id]&&S.known[r.id].label)||r.name||r.id.slice(0,10))} · ${esc(r.id.slice(0,6))}</option>`).join('');
  const picker = opts ? `<div class="card"><h2>בחר התקן מהטבלה</h2><select onchange="devPick(this.value)"><option value="">—</option>${opts}</select></div>` : '';
  if(!S.dev) return picker + '<div class="card">בחר התקן במסך הסריקה.</div>';
  const r = Ident.rec(S.dev.id, S.dev.name), k = S.known[S.dev.id] || {}, st = Ident.stats(r), st60 = Ident.stats(r, 60000);
  const chg = r.chg.map((c, i) => c ? i + ':' + c : '').filter(Boolean).join(' ');
  return picker + `<div class="card"><h2>${k.mine?'★ ':''}${esc(k.label||S.dev.name||'(ללא שם)')}</h2>
   <div class="mono note">id: ${esc(S.dev.id)}<br>שם: ${esc(S.dev.name||'—')}</div>
   <input id="dlabel" placeholder="שם לבקר (למשל: בקר 3, חניון צפוני)" value="${esc(k.label||'')}" onchange="devSet('label',this.value)">
   <textarea placeholder="הערות (מיקום, מספר סידורי על המדבקה, התנהגות)" onchange="devSet('note',this.value)">${esc(k.note||'')}</textarea>
   <div class="row"><button class="b ${k.mine?'g':''}" style="min-height:44px" onclick="devMine()">${k.mine?'הסר סימון "שלי"':'★ סמן כבקר שלי'}</button></div></div>
   <div class="card"><h2>זהות ופרסום</h2>
   <div class="mono note">mfg 0x0501: ${esc(r.mfg||'—')}<br>service data FCF1: ${esc(r.sd||'—')}<br>טביעת אצבע (${Ident.cfg.fpLen||'הכל'} בייטים): ${esc(Ident.fpOf(r))}<br>UUIDs מפורסמים: ${esc(r.uuids.map(short).join(' ')||'—')}<br>Tx power: ${r.tx==null?'—':r.tx}<br>${Object.entries(r.mfgAll).filter(([a])=>a!=='0x0501').map(([a,v])=>'mfg '+a+': '+esc(v)).join('<br>')}</div>
   <div class="note">בייטים שהשתנו בזמן (מיקום:מספר שינויים, סימן למונה/רנדום): <span class="mono">${chg||'אין שינוי שנצפה'}</span></div>
   <div class="row">${spark(r)} ${trendHtml(r)}</div>
   <div class="mono note">RSSI כללי: ${st?st.avg+' (min '+st.min+', max '+st.max+', sd '+st.sd+', n '+st.n+')':'—'}<br>דקה אחרונה: ${st60?st60.avg+' (sd '+st60.sd+', n '+st60.n+')':'—'}</div></div>
   <div class="card"><h2>חיבור</h2>
   <div class="row">${connected()?'<button class="b g" onclick="readAll()">קרא הכל</button><button class="b g" onclick="listenAll()">האזן לכל ה-notify</button><button class="b r" onclick="disconnect()">נתק</button>':'<button class="b" style="min-height:44px" onclick="connect()">התחבר</button>'}</div>
   <p class="note" style="margin-top:8px">בדיקת יציבות: חיבור, ניתוק, חוזר. קריאה בלבד, לא שולח דבר לבקר.</p>
   <div class="row"><select id="stabn" style="width:auto">${[5,10,20].map(n=>`<option ${Stab.n===n?'selected':''}>${n}</option>`).join('')}</select><button class="b g" style="min-height:44px" onclick="stability()" ${Stab.running?'disabled':''}>הרץ בדיקת יציבות</button>${Stab.running?'<button class="b r s" onclick="Stab.abort=true">עצור</button>':''}</div>
   <div id="stab" class="note mono">${esc(Stab.text||stabSummary(r))}</div></div>
   <div class="card"><h2>ציר זמן חיבורים (${r.tl.length})</h2>${r.tl.slice(-30).reverse().map(e=>`<div class="item mono note"><b class="${e.kind==='connected'?'ok':e.kind==='disconnected'?'warn':'bad'}">${esc(e.kind)}</b> ${esc(new Date(e.t).toLocaleTimeString('he-IL'))} ${esc(e.note)}</div>`).join('')||'<span class="dim">אין אירועים</span>'}</div>
   <div class="card"><h2>פרופיל בקר (JSON)</h2><p class="note">נשמר אוטומטית בדפדפן. כאן אפשר לשתף אותו.</p><div class="row"><button class="b g" style="min-height:44px" onclick="scCopyProfile('${esc(S.dev.id)}')">העתק</button><button class="b g" style="min-height:44px" onclick="scProfile('${esc(S.dev.id)}')">שמור / שתף קובץ</button></div></div>
   ${S.services.map(s=>`<div class="card"><h2>${esc(short(s.uuid))} ${esc(nm(s.uuid))}</h2><div class="mono note">${esc(s.uuid)}</div>${s.err?'<div class="bad note">'+esc(s.err)+'</div>':''}
   ${s.chars.map(c=>charCard(c)).join('')}</div>`).join('')||(connected()?'<div class="card warn">לא נחשפו שירותים. סביר שה-UUID של השירות לא ברשימה שהדף הצהיר עליה. ראה "פרוטוקול".</div>':'')}`;
}
function charCard(c){
  const tags=Object.keys(c.props).filter(k=>c.props[k]).map(k=>`<span class="tag ${k==='write'||k==='wnr'?'w':k==='notify'||k==='indicate'?'n':'r'}">${k}</span>`).join('');
  const last=[...S.logs].reverse().find(l=>l.chr===c.uuid&&l.hex);
  return `<div class="item"><div class="mono">${esc(short(c.uuid))} <span class="dim">${esc(nm(c.uuid))}</span></div><div class="mono note">${esc(c.uuid)}</div><div>${tags}</div>
   ${c.descs.length?'<div class="note">descriptors: '+c.descs.map(d=>esc(short(d.uuid))).join(', ')+'</div>':''}
   ${last?`<div class="mono">${esc(last.hex)}<br><span class="dim">"${esc(last.ascii)}"</span></div>`:''}
   <div class="row" style="margin-top:6px">${c.props.read?`<button class="b s g" onclick="readChar('${c.uuid}').then(render)">קרא</button>`:''}${(c.props.notify||c.props.indicate)?`<button class="b s ${S.notifying[c.uuid]?'':'g'}" onclick="toggleNotify('${c.uuid}')">${S.notifying[c.uuid]?'מאזין ✔':'האזן'}</button>`:''}${(c.props.write||c.props.wnr)?`<button class="b s g" onclick="S.selChar='${c.uuid}';go('send')">שלח…</button>`:''}</div></div>`;
}
async function stability(){
  if(!S.dev || Stab.running) return; const el = $('#stab'); const n = +($('#stabn') || {value:Stab.n}).value || 10; Stab.n = n; Stab.running = true; Stab.abort = false;
  const dev = S.dev, r = Ident.rec(dev.id, dev.name), times = [], errs = []; let ok = 0;
  const upd = t => { Stab.text = t; const e = $('#stab'); if(e && S.dev === dev) e.textContent = t; };
  upd('רץ…'); addLog('EVT', '', null, 'stability start n=' + n);
  try{ if(dev.gatt.connected) dev.gatt.disconnect(); }catch(e){}
  await new Promise(x => setTimeout(x, 400));
  for(let i = 0; i < n && !Stab.abort; i++){
    const t = performance.now();
    try{ const srv = await dev.gatt.connect(); const ms = Math.round(performance.now() - t); S.server = srv; times.push(ms); ok++; addLog('EVT', '', null, 'stab ' + (i + 1) + '/' + n + ' ok ' + ms + 'ms'); Ident.tl(dev.id, 'connected', 'stab ' + ms + 'ms'); await new Promise(x => setTimeout(x, 300)); try{ dev.gatt.disconnect(); }catch(e){} }
    catch(e){ times.push('ERR'); errs.push(e.name + ': ' + e.message); addLog('ERR', '', null, 'stab ' + (i + 1) + '/' + n + ' ' + e.name + ' ' + e.message); Ident.tl(dev.id, 'connect_error', 'stab ' + e.name); }
    upd('ניסיון ' + (i + 1) + '/' + n + ': ' + times.join(', '));
    await new Promise(x => setTimeout(x, 600));
  }
  const nums = times.filter(x => typeof x === 'number').sort((a, b) => a - b); const med = nums.length ? nums[Math.floor(nums.length / 2)] : null;
  const run = {t:Date.now(), n:times.length, ok, med, min:nums[0] ?? null, max:nums[nums.length - 1] ?? null, times, errs, aborted:Stab.abort};
  r.stab.push(run); Ident.tl(dev.id, 'stability', ok + '/' + times.length + ' med ' + med + 'ms'); Ident.saveNow();
  addLog('EVT', '', null, 'stability ' + ok + '/' + times.length + ' ' + times.join(','));
  Stab.running = false; upd('הצליחו ' + ok + '/' + times.length + ' · זמני חיבור ms: ' + times.join(', ')); if(S.tab === 'dev') render();
}
registerScreen('dev','▤','התקן',vDev);
