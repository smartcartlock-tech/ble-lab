// Screen: hist
// Owner: Stream D. Classic script (shared global scope), see docs/ARCHITECTURE.md
"use strict";
function vHist(){
  const sess={}; S.logs.forEach(l=>{ (sess[l.s]=sess[l.s]||[]).push(l); });
  return `<div class="card"><h2>היסטוריית ניסויים</h2>${Object.entries(sess).reverse().map(([s,a])=>`<details><summary>${new Date(+s).toLocaleString('he-IL')} · ${a.length} רשומות · ${esc(a[0].dev)}</summary>${a.slice(-200).map(l=>`<div class="log mono"><span class="t">${ts(l.t)}</span> <b class="${l.kind}">${l.kind}</b> ${esc(short(l.chr).slice(0,8))} ${l.hex?esc(l.hex):esc(l.note)}</div>`).join('')}</details>`).join('')||'<span class="dim">אין</span>'}
   <button class="b r s" style="margin-top:10px" onclick="if(confirm('למחוק את כל הלוג?')){S.logs=[];persist();render()}">מחק היסטוריה</button></div>`;
}
registerScreen('hist','☰','היסטוריה',vHist);
