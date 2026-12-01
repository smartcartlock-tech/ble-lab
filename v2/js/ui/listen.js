// Screen: listen
// Owner: Stream D. Classic script (shared global scope), see docs/ARCHITECTURE.md
"use strict";
function vListen(){
  return `<div class="card"><h2>האזנה חיה</h2><div class="row"><button class="b" onclick="listenAll()">האזן לכל ה-notify</button><button class="b g" onclick="readAll()">קרא הכל</button><button class="b s" onclick="copyLog()">העתק לוג</button><button class="b g s" onclick="S.listenOn=!S.listenOn;render()">${S.listenOn?'השהה תצוגה':'המשך'}</button></div>
   <input id="flt" placeholder="סינון (hex / UUID / טקסט)" class="mono" value="${esc(S.filterText)}" oninput="S.filterText=this.value;renderLiveLog()"></div>
   <div class="card" id="live" style="max-height:60vh;overflow:auto"></div>`;
}
function renderLiveLog(){
  const el=$('#live'); if(!el||!S.listenOn) return; const f=S.filterText.toLowerCase();
  const rows=S.logs.filter(l=>!f||(l.hex+l.chr+l.ascii+l.note+l.kind).toLowerCase().includes(f)).slice(-120).reverse();
  el.innerHTML=rows.map(l=>`<div class="log mono"><span class="t">${ts(l.t)}</span> <b class="${l.kind}">${l.kind}</b> <span class="dim">${esc(short(l.chr).slice(0,8))}</span> ${l.hex?esc(l.hex)+' <span class="dim">'+esc(l.ascii)+'</span>':esc(l.note)}</div>`).join('')||'<span class="dim">אין נתונים</span>';
}
registerScreen('listen','◉','האזנה',vListen,()=>renderLiveLog());
