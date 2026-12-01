// Screen: send (command lab: template composer, library, probe, sweep, sequences)
// Owner: Stream C. Classic script (shared global scope), see docs/ARCHITECTURE.md
// All write paths go through sendGuard() in js/core/commands.js (armed + confirm).
"use strict";
const F={ chr:'', mode:'resp', tpl:'', vars:{}, name:'', tags:'', bindDev:true, dry:null,
  libFilter:'all',
  sw:{chr:'', tpl:'{v:x}', varName:'x', from:'00', to:'0f', gap:500, stopMask:'', mode:'wnr', dry:null},
  sq:{name:'', steps:[], pick:'', delayMs:500, waitChr:'', waitMask:'', waitTimeout:3000},
  pb:{frame:'empty', win:1500, picks:{}} };

function wChars(){ return S.chars.filter(c=>c.props.write||c.props.wnr); }
function charOpts(sel){
  return wChars().map(c=>`<option value="${c.uuid}" ${sel===c.uuid?'selected':''}>${esc(short(c.uuid))} ${esc(nm(c.uuid))} [${c.props.write?'write':''}${c.props.wnr?' wnr':''}]</option>`).join('')||'<option value="">אין מאפייני כתיבה (התחבר קודם)</option>';
}

/* ============ arm card ============ */
function armCard(){
  return `<div class="card" style="border-color:${S.armed?'var(--warn)':'var(--line)'}"><h2>מצב בדיקה מבוקר</h2>
   <p class="note warn">ברירת המחדל היא קריאה-בלבד. שליחה למאפיין לא מוכר עלולה להפעיל פיזית את המנעול או לשנות הגדרות. כל שליחה דורשת מצב בדיקה פעיל ואישור נוסף. בצע בדיקות רק כשהמנעול מחוץ לעגלה ובטוח להפעלה.</p>
   <div class="row"><button class="b ${S.armed?'r':'g'}" onclick="S.armed=!S.armed;render()">${S.armed?'מצב בדיקה פעיל · לחץ לכיבוי':'הפעל מצב בדיקה'}</button>
   <span class="note">${connected()?'מחובר: '+esc(S.dev.name||S.dev.id.slice(0,8)):'לא מחובר'}</span></div></div>`;
}

/* ============ template composer ============ */
function composerCard(){
  const vars=tplVarNames(F.tpl);
  return `<div class="card"><h2>בנאי פקודות (תבנית)</h2>
   <p class="note">HEX רגיל עם תגיות: <span class="tag">{v:name}</span> משתנה שמוזן בהרצה · <span class="tag">{ctr}</span> מונה עולה · <span class="tag">{sum}</span> סכום · <span class="tag">{xor}</span> · <span class="tag">{len}</span> אורך. ערך משתנה: HEX או dec:NN. המונה מתקדם רק בפקודות שמורות.</p>
   <select onchange="F.chr=this.value">${charOpts(F.chr)}</select>
   <select onchange="F.mode=this.value"><option value="resp" ${F.mode==='resp'?'selected':''}>Write with response</option><option value="wnr" ${F.mode==='wnr'?'selected':''}>Write without response</option></select>
   <textarea class="mono" placeholder="למשל: aa 55 {v:code} {ctr} {sum}" oninput="F.tpl=this.value">${esc(F.tpl)}</textarea>
   ${vars.map(n=>`<input class="mono" placeholder="ערך למשתנה ${esc(n)} (HEX או dec:)" value="${esc(F.vars[n]||'')}" oninput="F.vars['${esc(n)}']=this.value">`).join('')}
   <div class="row"><button class="b g" onclick="uiPreview()">תצוגה מקדימה (לא שולח)</button><button class="b" onclick="uiSendOnce()">שלח</button></div>
   ${F.dry?`<div class="mono ${F.dry.err?'bad':'ok'}" style="margin-top:6px">${esc(F.dry.text)}</div>`:''}
   <div class="item"><input placeholder="שם לשמירה בספרייה" value="${esc(F.name)}" oninput="F.name=this.value">
   <input placeholder="תגיות מופרדות בפסיק (למשל: open, release)" value="${esc(F.tags)}" oninput="F.tags=this.value">
   <label class="note"><input type="checkbox" style="width:auto" ${F.bindDev?'checked':''} onchange="F.bindDev=this.checked"> שייך לבקר המחובר כרגע</label>
   <button class="b g" onclick="uiSaveLib()">שמור בספרייה</button>
   <div class="note">שמירה בשם קיים מעדכנת את אותה פקודה (המונה והסימון "עבד" נשמרים).</div></div></div>`;
}
function uiPreview(){
  try{ const u8=buildPayload(F.tpl,F.vars,0); F.dry={err:false, text:hex(u8)+'  "'+asc(u8)+'" · '+u8.length+'B'}; }
  catch(e){ F.dry={err:true, text:e.message}; }
  render();
}
async function uiSendOnce(){
  if(!F.chr) return toast('בחר מאפיין','bad');
  try{
    const u8=buildPayload(F.tpl,F.vars,0);
    if(!(await sendGuard(short(F.chr)+': '+hex(u8)))) return;
    await writeChar(F.chr,u8,F.mode); toast('נשלח','ok');
  }catch(e){ addLog('ERR',F.chr||'',null,'write: '+e.message); toast('שליחה נכשלה: '+e.message,'bad'); }
}
function uiSaveLib(){
  const name=F.name.trim(); if(!name) return toast('תן שם לפקודה');
  if(!F.chr) return toast('בחר מאפיין','bad');
  let prev=''; try{ prev=hex(buildPayload(F.tpl,F.vars,0)); }catch(e){ return toast('התבנית לא תקינה: '+e.message,'bad'); }
  const rec={name, chr:F.chr, fmt:'hex', data:prev, mode:F.mode,
    tags:F.tags.split(',').map(s=>s.trim()).filter(Boolean),
    dev:(F.bindDev&&S.dev)?S.dev.id:'', tpl:F.tpl, vars:Object.assign({},F.vars), note:''};
  const ex=S.lib.findIndex(x=>x.name===name);
  if(ex>=0){ libNorm(S.lib[ex]); S.lib[ex]=Object.assign(S.lib[ex],rec); } else S.lib.push(libNorm(Object.assign({ok:false,ctr:0},rec)));
  persist(); toast('נשמר: '+name,'ok'); render();
}

/* ============ library ============ */
function libCard(){
  const cur=S.dev?S.dev.id:'';
  const items=S.lib.map((x,i)=>({x:libNorm(x),i})).filter(o=>F.libFilter==='all'||!o.x.dev||o.x.dev===cur);
  return `<div class="card"><h2>ספריית פקודות (${items.length})</h2>
   <div class="row"><select style="width:auto" onchange="F.libFilter=this.value;render()">
    <option value="all" ${F.libFilter==='all'?'selected':''}>כל הבקרים</option>
    <option value="cur" ${F.libFilter==='cur'?'selected':''}>הבקר המחובר + פקודות כלליות</option></select></div>
   ${items.map(o=>{ const x=o.x; const k=x.dev&&S.known[x.dev];
     return `<div class="item"><b>${esc(x.name)}</b> ${x.ok?'<span class="tag r">✔ עבד</span>':''} ${x.tags.map(t=>`<span class="tag">${esc(t)}</span>`).join('')} ${x.dev?`<span class="tag w">${esc((k&&(k.label||k.name))||x.dev.slice(0,10))}</span>`:'<span class="tag n">כללי</span>'}
    <div class="mono note">${esc(short(x.chr).slice(0,8))} · ${esc(x.tpl||x.data)}</div>
    <div class="note">נשלח ${x.runs.sent}× ${x.runs.lastT?'· אחרון '+ts(x.runs.lastT):''} ${x.tpl&&tplUsesCtr(x.tpl)?'· מונה: '+x.ctr:''}</div>
    <div class="row"><button class="b s" onclick="uiRunLib(${o.i})">שלח</button><button class="b s g" onclick="uiEditLib(${o.i})">ערוך</button>
    <label class="note"><input type="checkbox" style="width:auto" ${x.ok?'checked':''} onchange="S.lib[${o.i}].ok=this.checked;persist()"> עבד</label>
    <button class="b s g" onclick="if(confirm('למחוק את ${esc(x.name)}?')){S.lib.splice(${o.i},1);persist();render();}">מחק</button></div></div>`; }).join('')||'<span class="dim">ריק. בנה פקודה למעלה ושמור.</span>'}</div>`;
}
async function uiRunLib(i){
  const x=S.lib[i]; if(!x) return; libNorm(x);
  const missing=tplVarNames(x.tpl||'').filter(n=>!String((x.vars||{})[n]||'').trim());
  if(missing.length) return toast('חסרים ערכים למשתנים: '+missing.join(', ')+'. ערוך ושמור מחדש.','bad');
  try{ if(await cmdSend(x)) toast('נשלח: '+x.name,'ok'); }
  catch(e){ addLog('ERR',x.chr,null,'write: '+e.message); toast('נכשל: '+e.message,'bad'); }
}
function uiEditLib(i){
  const x=S.lib[i]; if(!x) return; libNorm(x);
  F.chr=x.chr; F.mode=x.mode; F.tpl=x.tpl||x.data||''; F.vars=Object.assign({},x.vars);
  F.name=x.name; F.tags=(x.tags||[]).join(', '); F.bindDev=!!x.dev; F.dry=null;
  render(); toast('נטען לעורך');
}

/* ============ ping / probe ============ */
function probeCard(){
  const w=wChars();
  return `<div class="card"><h2>פינג / פרוב</h2>
   <p class="note">פרוב בטוח קודם: קריאות בלבד והאזנה ל-notify, בלי כתיבה בכלל. פרוב כתיבה שולח רק פריימים מינימליים (ריק / 00 / 01), רק למאפיינים שסימנת, ומאחורי מצב בדיקה ואישור. כל תגובה נרשמת עם זמן תגובה (latency).</p>
   <div class="row"><button class="b g" onclick="probeReads()" ${connected()?'':'disabled'}>פרוב קריאות (בטוח, ללא כתיבה)</button>
   ${Probe.active?'<button class="b r" onclick="S.abort=true">עצור</button>':''}</div>
   <div class="note" style="margin-top:8px">פרוב כתיבה, סמן מאפיינים:</div>
   ${w.map(c=>`<label class="note row"><input type="checkbox" style="width:auto" ${F.pb.picks[c.uuid]?'checked':''} onchange="F.pb.picks['${c.uuid}']=this.checked"> <span class="mono">${esc(short(c.uuid))}</span> ${esc(nm(c.uuid))}</label>`).join('')||'<span class="dim">אין מאפייני כתיבה (התחבר קודם)</span>'}
   <div class="row"><select style="width:auto" onchange="F.pb.frame=this.value">
    <option value="empty" ${F.pb.frame==='empty'?'selected':''}>פריים ריק (0 בתים)</option>
    <option value="zero" ${F.pb.frame==='zero'?'selected':''}>בייט אפס (00)</option>
    <option value="one" ${F.pb.frame==='one'?'selected':''}>מינימלי (01)</option></select>
   <input style="width:120px" type="number" value="${F.pb.win}" onchange="F.pb.win=+this.value" title="חלון תגובה (ms)">
   <button class="b" onclick="uiProbeWrites()" ${connected()?'':'disabled'}>התחל פרוב כתיבה</button></div>
   ${probeResults()}</div>`;
}
function probeResults(){
  if(Probe.active) return `<div class="note">רץ ${Probe.i}/${Probe.total}…</div>`;
  if(!Probe.results.length) return '';
  return `<div class="item">${Probe.results.map(r=>`<div class="log mono"><span class="dim">${esc(short(r.chr).slice(0,8))}</span> ${r.kind==='read'?'READ':'TX '+esc(r.frame)} · <b class="${r.ok?'ok':'bad'}">${r.ok?'ok':'נכשל'}</b> · ${r.latMs}ms · ${esc(r.resp||'')}${r.err?' · <span class="bad">'+esc(r.err)+'</span>':''}</div>`).join('')}</div>`;
}
async function uiProbeWrites(){ await probeWrites(Object.keys(F.pb.picks).filter(u=>F.pb.picks[u]), F.pb.frame, F.pb.win); }

/* ============ bounded sweep ============ */
function sweepCard(){
  const s=F.sw;
  return `<div class="card"><h2>סוויפ מוגבל</h2>
   <p class="note">שולח סדרת ערכים עולים למשתנה אחד בתבנית. מוגבל: עד ${SWEEP_MAX} שילוחים, מינימום ${SWEEP_MIN_GAP}ms בין שילוחים. dry-run מראה בדיוק מה יישלח, בלי לשלוח. עצירה קשה בכל רגע, ועצירה אוטומטית אם מתקבלת תגובה תואמת.</p>
   <select onchange="F.sw.chr=this.value">${charOpts(s.chr)}</select>
   <textarea class="mono" style="min-height:50px" oninput="F.sw.tpl=this.value">${esc(s.tpl)}</textarea>
   <div class="row"><input style="width:100px" class="mono" value="${esc(s.varName)}" onchange="F.sw.varName=this.value.trim()" title="שם המשתנה בסוויפ">
   <input style="width:80px" class="mono" value="${esc(s.from)}" onchange="F.sw.from=this.value" title="מ (hex)">
   <input style="width:80px" class="mono" value="${esc(s.to)}" onchange="F.sw.to=this.value" title="עד (hex)">
   <input style="width:110px" type="number" value="${s.gap}" onchange="F.sw.gap=+this.value" title="השהיה בין שילוחים (ms)">
   <select style="width:auto" onchange="F.sw.mode=this.value"><option value="wnr" ${s.mode==='wnr'?'selected':''}>wnr</option><option value="resp" ${s.mode==='resp'?'selected':''}>resp</option></select></div>
   <input class="mono" placeholder="עצור אם התקבלה תגובה (מסכה, למשל 99 ??) · ריק = לא לעצור" value="${esc(s.stopMask)}" oninput="F.sw.stopMask=this.value">
   <div class="row"><button class="b g" onclick="uiSweepDry()">תצוגת dry-run</button>
   <button class="b" onclick="uiSweepRun()" ${Sweep.active?'disabled':''}>התחל סוויפ</button>
   ${Sweep.active?'<button class="b r" onclick="S.abort=true">עצור קשה</button>':''}</div>
   ${Sweep.active?`<div class="note">שולח ${Sweep.i}/${Sweep.total}</div><div class="bar"><i style="width:${Math.round(100*Sweep.i/Math.max(1,Sweep.total))}%"></i></div>`:(Sweep.stop?`<div class="note warn">${esc(Sweep.stop)} · נשלחו ${Sweep.i}/${Sweep.total}</div>`:'')}
   ${s.dry?`<div class="mono note" style="max-height:200px;overflow:auto;direction:ltr;text-align:left">${s.dry.err?'<span class="bad">'+esc(s.dry.err)+'</span>':s.dry.list.slice(0,40).map(h=>esc(h)).join('<br>')+(s.dry.list.length>40?'<br>... עוד '+(s.dry.list.length-40):'')}</div>`:''}</div>`;
}
function uiSweepDry(){ try{ F.sw.dry={list:sweepBuild(F.sw).map(u=>hex(u))}; }catch(e){ F.sw.dry={err:e.message,list:[]}; } render(); }
async function uiSweepRun(){
  if(!F.sw.chr) return toast('בחר מאפיין','bad');
  try{ sweepBuild(F.sw); }catch(e){ return toast(e.message,'bad'); }
  F.sw.dry=null; await sweepRun(F.sw);
}

/* ============ sequences ============ */
function stepDesc(st){
  return st.t==='cmd'?'פקודה: '+st.ref
   : st.t==='delay'?'השהיה '+(+st.ms||0)+'ms'
   : 'המתן לתגובה '+(st.chr?short(st.chr).slice(0,8):'כל מאפיין')+' '+(st.mask||'(כל)')+' עד '+(+st.timeout||3000)+'ms';
}
function seqCard(){
  const q=F.sq;
  return `<div class="card"><h2>רצפי בדיקה</h2>
   <p class="note">רצף = צעדים: פקודה מהספרייה, השהיה, או המתנה לתגובת notify שתואמת מסכה. אישור אחד לכל הרצף. לפני ואחרי כל רצף נשמרת תמונת מצב אוטומטית להשוואה במסך "השוואה".</p>
   <div class="row"><select style="flex:1" onchange="F.sq.pick=this.value">${S.lib.map(x=>`<option value="${esc(x.name)}" ${q.pick===x.name?'selected':''}>${esc(x.name)}</option>`).join('')||'<option value="">אין פקודות בספרייה</option>'}</select>
   <button class="b s g" onclick="uiSeqAddCmd()">+ פקודה</button></div>
   <div class="row"><input style="width:120px" type="number" value="${q.delayMs}" onchange="F.sq.delayMs=+this.value" title="משך השהיה (ms)">
   <button class="b s g" onclick="F.sq.steps.push({t:'delay',ms:Math.max(0,F.sq.delayMs||0)});render()">+ השהיה</button></div>
   <div class="row"><select style="width:auto" onchange="F.sq.waitChr=this.value"><option value="">כל מאפיין</option>${S.chars.map(c=>`<option value="${c.uuid}" ${q.waitChr===c.uuid?'selected':''}>${esc(short(c.uuid))}</option>`).join('')}</select>
   <input class="mono" style="flex:1" placeholder="מסכה (למשל 99 ??)" value="${esc(q.waitMask)}" oninput="F.sq.waitMask=this.value">
   <input style="width:90px" type="number" value="${q.waitTimeout}" onchange="F.sq.waitTimeout=+this.value" title="timeout (ms)">
   <button class="b s g" onclick="F.sq.steps.push({t:'wait',chr:F.sq.waitChr,mask:F.sq.waitMask.trim(),timeout:Math.max(200,F.sq.waitTimeout||3000)});render()">+ המתנה</button></div>
   ${q.steps.length?`<div class="item">${q.steps.map((st,i)=>`<div class="log mono">${i+1}. ${esc(stepDesc(st))} <a href="#" onclick="F.sq.steps.splice(${i},1);render();return false" style="color:var(--bad)">✕</a></div>`).join('')}</div>`:'<div class="dim note">אין צעדים עדיין.</div>'}
   <div class="row"><input style="flex:1" placeholder="שם הרצף" value="${esc(q.name)}" oninput="F.sq.name=this.value"><button class="b g" onclick="uiSeqSave()">שמור רצף</button></div>
   ${SeqRun.active?`<div class="item"><div class="note">רץ: ${esc(SeqRun.name)} · צעד ${SeqRun.step+1}/${SeqRun.total}</div><button class="b r" onclick="S.abort=true">עצור קשה</button></div>`:''}
   ${S.seqs.map((qq,i)=>seqItem(qq,i)).join('')}</div>`;
}
function seqItem(qq,i){
  seqNorm(qq);
  const steps=qq.steps.map(st=>st.t==='cmd'?'▶ '+st.ref:st.t==='delay'?'⏱ '+(+st.ms||0)+'ms':'◔ '+(st.mask||'כל תגובה')).join(' · ');
  const hist=(qq.runs||[]).map(r=>`<div class="item"><span class="${r.ok?'ok':'bad'}">${r.ok?'✔':'✘'}</span> ${new Date(r.t).toLocaleString('he-IL')} · ${r.durMs}ms${r.abort?' · נעצר':''}${r.changed&&r.changed.length?' · שונו '+r.changed.length+' מאפיינים':' · ללא שינוי מצב'}
   ${r.results.map(rs=>`<div class="log mono ${rs.ok?'':'bad'}">${rs.i+1}. ${rs.t}: ${esc(rs.note||'')}</div>`).join('')}</div>`).join('');
  return `<div class="item"><b>${esc(qq.name)}</b><div class="mono note">${esc(steps)}</div>
   <div class="row"><button class="b s" onclick="seqRun(${i})" ${SeqRun.active?'disabled':''}>הרץ</button>
   <button class="b s r" onclick="S.abort=true">עצור</button>
   <button class="b s g" onclick="if(confirm('למחוק את הרצף?')){S.seqs.splice(${i},1);persist();render();}">מחק</button>
   ${qq.runs&&qq.runs.length?'<button class="b s g" onclick="go(\'cmp\')">השוואה</button>':''}</div>
   ${hist?'<details><summary class="note">היסטוריית הרצות ('+qq.runs.length+')</summary>'+hist+'</details>':''}</div>`;
}
function uiSeqAddCmd(){ const n=F.sq.pick||(S.lib[0]&&S.lib[0].name); if(!n) return toast('אין פקודות בספרייה','bad'); F.sq.steps.push({t:'cmd',ref:n}); render(); }
function uiSeqSave(){
  const name=F.sq.name.trim(); if(!name||!F.sq.steps.length) return toast('חסר שם או צעדים','bad');
  const rec={name, steps:F.sq.steps.map(s=>Object.assign({},s))};
  const ex=S.seqs.findIndex(q=>q.name===name);
  rec.runs=ex>=0?(S.seqs[ex].runs||[]):[];
  if(ex>=0) S.seqs[ex]=rec; else S.seqs.push(rec);
  persist(); toast('נשמר: '+name,'ok'); render();
}

/* ============ screen ============ */
function vSend(){
  if(S.selChar&&findChar(S.selChar)){ F.chr=S.selChar; F.sw.chr=S.selChar; }
  S.selChar=null;
  return armCard()+composerCard()+probeCard()+sweepCard()+seqCard()+libCard();
}
registerScreen('send','➤','שליחה',vSend);
