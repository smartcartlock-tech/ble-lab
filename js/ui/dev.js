// Screen: dev
// Owner: Stream A. Classic script (shared global scope), see docs/ARCHITECTURE.md
"use strict";
function vDev(){
  if(!S.dev) return '<div class="card">בחר התקן במסך הסריקה.</div>';
  const r=S.seen[S.dev.id]||{};
  return `<div class="card"><h2>${esc(S.dev.name||'(ללא שם)')}</h2>
   <div class="mono note">id: ${esc(S.dev.id)}<br>RSSI: ${r.rssi==null?'—':r.rssi}</div>
   <div class="row" style="margin-top:8px">${connected()?'<button class="b" onclick="readAll()">קרא הכל</button><button class="b g" onclick="listenAll()">האזן לכל ה-notify</button><button class="b r" onclick="disconnect()">נתק</button>':'<button class="b" onclick="connect()">התחבר</button>'}</div>
   <div class="row" style="margin-top:8px"><button class="b g s" onclick="stability()">בדיקת יציבות (10 חיבורים)</button></div><div id="stab" class="note mono"></div></div>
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
  const el=$('#stab'); if(!S.dev) return; let ok=0,times=[]; el.textContent='רץ…';
  try{ if(S.dev.gatt.connected) S.dev.gatt.disconnect(); }catch(e){}
  for(let i=0;i<10;i++){ const t=performance.now(); try{ S.server=await S.dev.gatt.connect(); times.push(Math.round(performance.now()-t)); ok++; S.dev.gatt.disconnect(); }catch(e){ times.push('ERR'); } await new Promise(r=>setTimeout(r,500)); el.textContent='ניסיון '+(i+1)+'/10: '+times.join(', '); }
  el.textContent='הצליחו '+ok+'/10 · זמני חיבור ms: '+times.join(', '); addLog('EVT','',null,'stability '+ok+'/10 '+times.join(','));
}
registerScreen('dev','▤','התקן',vDev);
