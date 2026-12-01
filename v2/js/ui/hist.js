// Screen: hist (sessions, search/filter over the whole saved history, tags and notes)
// Owner: Stream D. Classic script (shared global scope), see docs/ARCHITECTURE.md
"use strict";
i18nAdd({
  nav_hist:['היסטוריה','History'], hSess:['ניסויים שמורים','Saved sessions'], hEntries:['{0} רשומות','{0} entries'], hTags:['תגיות (מופרדות בפסיק)','Tags (comma separated)'], hNote:['הערה לניסוי','Session note'],
  hView:['הצג','View'], hExport:['ייצא','Export'], hDel:['מחק','Delete'], hDelQ:['למחוק את הניסוי הזה ואת כל הרשומות שלו?','Delete this session and all its entries?'],
  hSearch:['חיפוש וסינון בכל ההיסטוריה','Search & filter all history'], hQ:['חיפוש (hex / טקסט / UUID / התקן)','Search (hex / text / UUID / device)'], hOnlyMarks:['רק MARK','MARK only'], hStar:['רק מסומנים ★','Starred only'],
  hFrom:['מתאריך','From'], hTo:['עד תאריך','To'], hMore:['טען עוד','Load more'], hNone:['אין תוצאות','No results'], hAll:['כל הניסויים','All sessions'], hBack:['כל הניסויים','All sessions'],
  hWipe:['מחק את כל ההיסטוריה','Delete all history'], hWipeQ:['למחוק את כל ההיסטוריה? אי אפשר לשחזר.','Delete ALL history? Cannot be undone.'], hCurrent:['(נוכחי)','(current)'],
  hAnnNote:['הערה לרשומה','Entry note'], hFound:['נמצאו {0}','{0} found'], hImp:['מיובא','imported']
});
navLabel('hist','nav_hist');
const H = { q:'', kinds:{RX:1,TX:1,READ:1,EVT:1,ERR:1}, sess:null, from:'', to:'', marks:false, star:false, limit:100, open:null };
function vHist(){
  const kb=Object.keys(H.kinds).map(k=>`<button class="chip ${H.kinds[k]?'on':''} ${k}" onclick="H.kinds['${k}']=H.kinds['${k}']?0:1;H.limit=100;render()">${k}</button>`).join('');
  return `<div class="card"><h2>${T('hSearch')}</h2>
   <input id="hq" class="mono" placeholder="${T('hQ')}" value="${esc(H.q)}" oninput="H.q=this.value;H.limit=100;clearTimeout(H._t);H._t=setTimeout(histList,250)">
   <div class="row" style="margin-top:6px">${kb}<button class="chip ${H.marks?'on':''}" onclick="H.marks=!H.marks;render()">${T('hOnlyMarks')}</button><button class="chip ${H.star?'on':''}" onclick="H.star=!H.star;render()">${T('hStar')}</button></div>
   <div class="row" style="margin-top:6px"><label class="note f">${T('hFrom')}<input type="datetime-local" value="${H.from}" onchange="H.from=this.value;H.limit=100;histList()"></label><label class="note f">${T('hTo')}<input type="datetime-local" value="${H.to}" onchange="H.to=this.value;H.limit=100;histList()"></label></div>
   ${H.sess!=null?`<div class="row" style="margin-top:6px"><span class="tag n">session ${H.sess}</span><button class="b s g" onclick="H.sess=null;render()">${T('hBack')}</button></div>`:''}</div>
   <div class="card"><h2 id="hcount">${T('hSess')}</h2><div id="hsess">…</div></div>
   <div class="card"><div id="hlist">…</div><button class="b g" id="hmore" style="display:none;margin-top:8px" onclick="H.limit+=100;histList()">${T('hMore')}</button></div>
   <button class="b r s" onclick="if(confirm(T('hWipeQ'))){Store.clearAll().then(render)}">${T('hWipe')}</button>`;
}
async function histSessions(){
  const ss=await Store.sessions(); const el=$('#hsess'); if(!el) return;
  el.innerHTML=ss.map(m=>`<div class="item"><b>${new Date(m.start).toLocaleString(LANG==='en'?'en-GB':'he-IL')}</b> ${m.id===S.session?T('hCurrent'):''} <span class="dim">· ${T('hEntries',m.n||0)} · ${esc(m.dev||'')}</span>
    <input placeholder="${T('hTags')}" value="${esc((m.tags||[]).join(', '))}" onchange="Store.sessionPatch(${m.id},{tags:this.value.split(',').map(x=>x.trim()).filter(Boolean)})">
    <input placeholder="${T('hNote')}" value="${esc(m.note||'')}" onchange="Store.sessionPatch(${m.id},{note:this.value})">
    <div class="row"><button class="b s" onclick="H.sess=${m.id};H.limit=100;render()">${T('hView')}</button><button class="b s g" onclick="XR.mode='session';XR.sess=${m.id};go('exp')">${T('hExport')}</button><button class="b s r" onclick="if(confirm(T('hDelQ'))){Store.delSession(${m.id}).then(render)}">${T('hDel')}</button></div></div>`).join('')||`<span class="dim">${T('hNone')}</span>`;
}
async function histList(){
  const el=$('#hlist'); if(!el) return;
  const o={desc:true, limit:H.limit+1, kinds:Object.keys(H.kinds).filter(k=>H.kinds[k]), text:H.q.trim()};
  if(H.sess!=null) o.sessions=[H.sess];
  if(H.from) o.from=new Date(H.from).getTime(); if(H.to) o.to=new Date(H.to).getTime();
  if(H.marks) o.text='MARK:';
  let rows=await Store.query(o); const ann=await Store.annAll();
  if(H.star) rows=rows.filter(r=>ann[r.id]&&ann[r.id].star);
  const more=rows.length>H.limit; rows=rows.slice(0,H.limit);
  const c=$('#hcount'); if(c) c.textContent=T('hSess')+' · '+T('hFound',rows.length+(more?'+':''));
  el.innerHTML=rows.map(l=>{ const a=ann[l.id]||{};
    return `<div class="log mono${l.note.indexOf('MARK:')===0?' mark':''}${/^GAP/.test(l.note)?' gap':''}" onclick="H.open=H.open===${l.id}?null:${l.id};histList()"><span class="t">${esc(tsFull(l.t))}</span> <b class="${l.kind}">${l.kind}</b> <span class="dim">${esc(short(l.chr).slice(0,8))}</span> ${a.star?'★ ':''}${l.hex?esc(l.hex)+' <span class="dim">'+esc(l.ascii)+'</span>':esc(l.note)}${a.note?'<div class="note">✎ '+esc(a.note)+'</div>':''}${l.imp?' <span class="tag">'+T('hImp')+'</span>':''}</div>
    ${H.open===l.id?`<div class="item row" onclick="event.stopPropagation()"><button class="b s g" onclick="Store.annPut(${l.id},{star:${!a.star}}).then(histList)">${a.star?'★':'☆'}</button><input class="f" placeholder="${T('hAnnNote')}" value="${esc(a.note||'')}" onchange="Store.annPut(${l.id},{note:this.value}).then(histList)"><span class="note mono">s ${l.s} · ${esc(l.dev)} · ${esc(l.chr)}</span></div>`:''}`; }).join('')||`<span class="dim">${T('hNone')}</span>`;
  const m=$('#hmore'); if(m) m.style.display=more?'':'none';
}
registerScreen('hist','☰',T('nav_hist'),vHist,()=>{ histSessions(); histList(); });
