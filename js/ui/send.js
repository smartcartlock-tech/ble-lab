// Screen: send
// Owner: Stream C. Classic script (shared global scope), see docs/ARCHITECTURE.md
"use strict";
function vSend(){
  const w=S.chars.filter(c=>c.props.write||c.props.wnr);
  return `<div class="card" style="border-color:${S.armed?'var(--warn)':'var(--line)'}"><h2>מצב בדיקה מבוקר</h2>
   <p class="note warn">שליחה למאפיין לא מוכר עלולה להפעיל פיזית את המנעול או לשנות הגדרות. כל שליחה דורשת מצב בדיקה פעיל ואישור. בצע בדיקות כשהמנעול מחוץ לעגלה ובטוח להפעלה.</p>
   <div class="row"><button class="b ${S.armed?'r':'g'}" onclick="S.armed=!S.armed;render()">${S.armed?'מצב בדיקה פעיל (לחץ לכיבוי)':'הפעל מצב בדיקה'}</button></div></div>
   <div class="card"><h2>שליחת פקודה</h2>
   <select id="sch">${w.map(c=>`<option value="${c.uuid}" ${S.selChar===c.uuid?'selected':''}>${esc(short(c.uuid))} ${esc(nm(c.uuid))} [${c.props.write?'write':''}${c.props.wnr?' wnr':''}]</option>`).join('')||'<option>אין מאפייני כתיבה (התחבר קודם)</option>'}</select>
   <select id="sfmt"><option value="hex">HEX</option><option value="ascii">ASCII</option></select>
   <input id="sdata" class="mono" placeholder="למשל: 01 A0 FF  או  OPEN\\r\\n">
   <select id="smode"><option value="resp">Write with response</option><option value="wnr">Write without response</option></select>
   <div class="row"><button class="b" onclick="doSend()">שלח</button><input id="sname" placeholder="שם לשמירה בספרייה" style="flex:1"><button class="b g" onclick="saveLib()">שמור</button></div></div>
   <div class="card"><h2>ספריית פקודות</h2>${S.lib.map((x,i)=>`<div class="item"><b>${esc(x.name)}</b> <span class="mono note">${esc(short(x.chr).slice(0,8))} ${x.fmt} ${esc(x.data)}</span><div class="row"><button class="b s" onclick="runLib(${i})">שלח</button><button class="b s g" onclick="S.lib.splice(${i},1);persist();render()">מחק</button><label class="note"><input type="checkbox" ${x.ok?'checked':''} style="width:auto" onchange="S.lib[${i}].ok=this.checked;persist()"> עבד</label></div></div>`).join('')||'<span class="dim">ריק</span>'}</div>
   <div class="card"><h2>רצפי בדיקה</h2><p class="note">שורה לכל צעד: שם פקודה מהספרייה, פסיק, השהיה במילישניות. לדוגמה: open,500</p>
   <input id="qname" placeholder="שם הרצף"><textarea id="qsteps" class="mono" placeholder="open,500&#10;close,0"></textarea><button class="b g" onclick="saveSeq()">שמור רצף</button>
   ${S.seqs.map((q,i)=>`<div class="item"><b>${esc(q.name)}</b> <span class="mono note">${esc(q.steps.join(' | '))}</span><div class="row"><button class="b s" onclick="runSeq(${i})">הרץ</button><button class="b s r" onclick="S.abort=true">עצור</button><button class="b s g" onclick="S.seqs.splice(${i},1);persist();render()">מחק</button></div></div>`).join('')}</div>`;
}
async function sendGuard(label){
  if(!connected()){ toast('לא מחובר','bad'); return false; }
  if(!S.armed){ toast('הפעל מצב בדיקה קודם','bad'); return false; }
  return confirm('לשלוח ל-'+label+'?\nוודא שהמנעול בטוח להפעלה פיזית.');
}
async function doSend(){
  const chr=$('#sch').value, fmt=$('#sfmt').value, mode=$('#smode').value;
  try{ const u8=parseData($('#sdata').value,fmt); if(!(await sendGuard(short(chr)+': '+hex(u8)))) return; await writeChar(chr,u8,mode); toast('נשלח','ok'); }catch(e){ addLog('ERR',chr,null,'write: '+e.name+' '+e.message); toast('שליחה נכשלה: '+e.message,'bad'); }
}
function saveLib(){ const name=$('#sname').value.trim(); if(!name) return toast('תן שם'); try{ parseData($('#sdata').value,$('#sfmt').value); }catch(e){ return toast(e.message,'bad'); } S.lib.push({name,chr:$('#sch').value,fmt:$('#sfmt').value,data:$('#sdata').value,mode:$('#smode').value,ok:false}); persist(); render(); }
async function runLib(i,skipGuard){ const x=S.lib[i]; try{ const u8=parseData(x.data,x.fmt); if(!skipGuard && !(await sendGuard(x.name+' ('+hex(u8)+')'))) return false; await writeChar(x.chr,u8,x.mode); if(!skipGuard) toast('נשלח','ok'); return true; }catch(e){ addLog('ERR',x.chr,null,'write: '+e.message); toast('נכשל: '+e.message,'bad'); return false; } }
function saveSeq(){ const name=$('#qname').value.trim(); const steps=$('#qsteps').value.split('\n').map(s=>s.trim()).filter(Boolean); if(!name||!steps.length) return toast('חסר שם או צעדים'); S.seqs.push({name,steps}); persist(); render(); }
async function runSeq(i){
  const q=S.seqs[i]; if(!(await sendGuard('הרצף "'+q.name+'" ('+q.steps.length+' צעדים)'))) return; S.abort=false; addLog('EVT','',null,'sequence start '+q.name);
  for(const st of q.steps){ if(S.abort){ toast('נעצר'); break; } const [n,d]=st.split(','); const idx=S.lib.findIndex(x=>x.name===n.trim()); if(idx<0){ toast('צעד לא נמצא: '+n,'bad'); break; } if(!(await runLib(idx,true))) break; await new Promise(r=>setTimeout(r,Math.max(0,parseInt(d)||0))); }
  addLog('EVT','',null,'sequence end '+q.name); toast('הרצף הסתיים','ok');
}
registerScreen('send','➤','שליחה',vSend);
