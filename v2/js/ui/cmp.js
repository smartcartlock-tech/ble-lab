// Screen: cmp
// Owner: Stream C. Classic script (shared global scope), see docs/ARCHITECTURE.md
"use strict";
function vCmp(){
  const s=S.snaps; const opts=s.map((x,i)=>`<option value="${i}">${esc(x.label)} (${new Date(x.t).toLocaleTimeString('he-IL')})</option>`).join('');
  return `<div class="card"><h2>לפני / אחרי</h2><p class="note">צלם מצב (קריאת כל המאפיינים הניתנים לקריאה + הערך האחרון שהגיע ב-notify), בצע פעולה בבקר, צלם שוב והשווה.</p>
   <input id="snl" placeholder="תווית (למשל: לפני פתיחה)"><button class="b" onclick="snap()">📸 צלם מצב</button></div>
   <div class="card"><h2>השוואה</h2><select id="ca">${opts}</select><select id="cb">${opts}</select><button class="b g" onclick="doCmp()">השווה</button><div id="cres" style="margin-top:8px"></div></div>`;
}
async function snap(){
  if(!connected()) return toast('לא מחובר','bad'); const vals={};
  for(const c of S.chars){ if(c.props.read){ const u8=await readChar(c.uuid); if(u8) vals[c.uuid]=hex(u8); } else { const l=[...S.logs].reverse().find(l=>l.chr===c.uuid&&l.hex); if(l) vals[c.uuid]=l.hex+' (notify)'; } }
  S.snaps.push({label:$('#snl').value||'snap '+(S.snaps.length+1),t:Date.now(),vals}); persist(); toast('נשמר','ok'); render();
}
function doCmp(){ const a=S.snaps[+$('#ca').value], b=S.snaps[+$('#cb').value]; if(!a||!b) return; const keys=[...new Set([...Object.keys(a.vals),...Object.keys(b.vals)])];
  $('#cres').innerHTML=keys.map(k=>{ const same=a.vals[k]===b.vals[k]; return `<div class="item mono ${same?'dim':''}"><b>${esc(short(k).slice(0,8))}</b> ${same?'ללא שינוי':'<span class="warn">שונה</span>'}<br>A: ${esc(a.vals[k]||'—')}<br>B: ${same?esc(b.vals[k]||'—'):diffHex(a.vals[k],b.vals[k])}</div>`; }).join(''); }
registerScreen('cmp','⇄','השוואה',vCmp);
