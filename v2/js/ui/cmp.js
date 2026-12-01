// Screen: cmp — MARK before/after diff (log-based) + snapshot diff (connection-based)
// Owner: Stream B (per task split). Classic script (shared global scope), see docs/ARCHITECTURE.md
// Read-only over the device: snap() only reads. MARK is an EVT log entry, never a write.
"use strict";
// module state (kept off S to respect the frozen S shape)
const CM={win:10,label:''};
function vCmp(){
  const s=S.snaps; const opts=s.map((x,i)=>`<option value="${i}">${esc(x.label)} (${new Date(x.t).toLocaleTimeString('he-IL')})</option>`).join('');
  const win=CM.win;
  const marks=markDiff(S.logs,win);
  return `<div class="card"><h2>סימון MARK בלוג</h2><p class="note">לחץ ברגע שקורה משהו פיזי (למשל שחרור מנעול). הסימון נשמר בלוג כאירוע בלבד — הוא לא שולח כלום לבקר. אחר כך רואים כאן מה השתנה בלוג סביב הסימון.</p>
   <input id="mklabel" placeholder="תווית (ברירת מחדל: RELEASE NOW)" value="${esc(CM.label)}">
   <button class="b" style="width:100%;font-size:16px" onclick="markNow()">📍 סמן עכשיו</button></div>
   <div class="card"><h2>לפני / אחרי MARK</h2>
   <div class="row"><span class="note">חלון:</span>${[5,10,20].map(w=>`<button class="b s ${win===w?'':'g'}" onclick="CM.win=${w};render()">${w}</button>`).join('')}<span class="note">רשומות לכל צד</span></div>
   ${marks.length?marks.slice().reverse().map(m=>`<div class="item"><b>${esc(m.note)}</b> <span class="dim mono">${ts(m.t)}</span> <span class="note">(${m.nB} לפני / ${m.nA} אחרי)</span>
     ${m.changed.length?m.changed.map(c=>`<div class="mono note"><b class="warn">${esc(short(c.chr).slice(0,8))}</b> השתנה (${c.nB}→${c.nA})<br>לפני: ${esc(c.before||'—')}<br>אחרי: ${diffHex(c.before,c.after)}</div>`).join(''):'<div class="note dim">לא נראה שינוי בחלון הזה.</div>'}
     ${m.gone.length?`<div class="note dim">שתיקה אחרי הסימון: ${m.gone.map(c=>esc(short(c).slice(0,8))).join(', ')}</div>`:''}
     ${m.stable.length?`<div class="note dim">יציבים: ${m.stable.map(c=>esc(short(c).slice(0,8))).join(', ')}</div>`:''}</div>`).join(''):'<span class="dim">אין עדיין MARK בלוג. סמן למעלה בזמן פעולה פיזית בבקר.</span>'}</div>
   <div class="card"><h2>צילום מצב של מאפיינים</h2><p class="note">צלם מצב (קריאת כל המאפיינים הניתנים לקריאה + הערך האחרון שהגיע ב-notify), בצע פעולה בבקר, צלם שוב והשווה.</p>
   <input id="snl" placeholder="תווית (למשל: לפני פתיחה)"><button class="b" onclick="snap()">📸 צלם מצב</button></div>
   <div class="card"><h2>השוואת צילומים</h2><select id="ca">${opts}</select><select id="cb">${opts}</select><button class="b g" onclick="doCmp()">השווה</button><div id="cres" style="margin-top:8px"></div></div>`;
}
function markNow(){
  const label=(($('#mklabel')||{}).value||'').trim()||'RELEASE NOW';
  CM.label=(($('#mklabel')||{}).value||'').trim();
  addLog('EVT','',null,'MARK: '+label);
  toast('סומן: '+label,'ok');
  render();
}
async function snap(){
  if(!connected()) return toast('לא מחובר','bad'); const vals={};
  for(const c of S.chars){ if(c.props.read){ const u8=await readChar(c.uuid); if(u8) vals[c.uuid]=hex(u8); } else { const l=[...S.logs].reverse().find(l=>l.chr===c.uuid&&l.hex); if(l) vals[c.uuid]=l.hex+' (notify)'; } }
  S.snaps.push({label:$('#snl').value||'snap '+(S.snaps.length+1),t:Date.now(),vals}); persist(); toast('נשמר','ok'); render();
}
function doCmp(){ const a=S.snaps[+$('#ca').value], b=S.snaps[+$('#cb').value]; if(!a||!b) return; const keys=[...new Set([...Object.keys(a.vals),...Object.keys(b.vals)])];
  $('#cres').innerHTML=keys.map(k=>{ const same=a.vals[k]===b.vals[k]; return `<div class="item mono ${same?'dim':''}"><b>${esc(short(k).slice(0,8))}</b> ${same?'ללא שינוי':'<span class="warn">שונה</span>'}<br>A: ${esc(a.vals[k]||'—')}<br>B: ${same?esc(b.vals[k]||'—'):diffHex(a.vals[k],b.vals[k])}</div>`; }).join(''); }
registerScreen('cmp','⇄','השוואה',vCmp);
