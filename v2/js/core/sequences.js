// Sequences: command steps with delays and wait-for-response conditions,
// run history, abort, and automatic before/after state snapshots.
// Owner: Stream C. Classic script (shared global scope), see docs/ARCHITECTURE.md
"use strict";
/* צעדים:
   {t:'cmd',   ref:'שם פקודה בספרייה'}
   {t:'delay', ms:500}
   {t:'wait',  chr:'', mask:'', timeout:3000}   chr ריק = כל מאפיין. במסכה ?? = בייט כלשהו.
   תאימות לאחור: מחרוזות ישנות "name,500" מומרות לצעד פקודה + השהיה. */
function seqNorm(q){
  if(!Array.isArray(q.steps)) q.steps=[];
  q.steps=q.steps.flatMap(st=>{
    if(typeof st!=='string') return [st];
    const i=st.lastIndexOf(',');
    const ms=i>0?parseInt(st.slice(i+1).trim(),10):NaN;
    const name=(i>0?st.slice(0,i):st).trim();
    const out=[{t:'cmd',ref:name}];
    if(!isNaN(ms)&&ms>0) out.push({t:'delay',ms});
    return out;
  });
  if(!Array.isArray(q.runs)) q.runs=[];
  return q;
}
const SeqRun={active:false, name:'', step:-1, total:0, status:''};

/* תמונת מצב: כל הקריא + הערך האחרון שהגיע ב-notify לכל מאפיין.
   אותו מבנה של מסך ההשוואה (S.snaps), כדי שאפשר להשוות שם. */
async function snapState(label){
  if(!connected()) return null;
  const vals={};
  for(const c of S.chars){
    if(c.props.read){ const u8=await readChar(c.uuid); if(u8) vals[c.uuid]=hex(u8); }
    else { const l=[...S.logs].reverse().find(l=>l.chr===c.uuid&&l.hex); if(l) vals[c.uuid]=l.hex+' (notify)'; }
  }
  const s={label,t:Date.now(),vals};
  S.snaps.push(s); persist();
  return s;
}
function snapDiff(a,b){
  if(!a||!b) return [];
  const keys=[...new Set([...Object.keys(a.vals),...Object.keys(b.vals)])];
  return keys.filter(k=>a.vals[k]!==b.vals[k]).map(k=>({chr:k, a:a.vals[k]||'', b:b.vals[k]||''}));
}

/* הרצת רצף: sendGuard אחד לכל הרצף, עצירה קשה עם S.abort,
   והיסטוריית הרצות נשמרת בתוך הרצף (q.runs, עד 20 אחרונות). */
async function seqRun(idx){
  const q=S.seqs[idx]; if(!q) return; seqNorm(q);
  if(!q.steps.length) return toast('הרצף ריק','bad');
  const cmds=q.steps.filter(s=>s.t==='cmd').length;
  if(!(await sendGuard('הרצף "'+q.name+'": '+cmds+' פקודות ב-'+q.steps.length+' צעדים'))) return;
  S.abort=false; Object.assign(SeqRun,{active:true,name:q.name,total:q.steps.length,step:-1,status:'רץ'});
  addLog('EVT','',null,'sequence start '+q.name);
  const t0=Date.now();
  const run={t:t0, durMs:0, ok:true, abort:false, results:[], changed:[]};
  const before=await snapState('לפני: '+q.name);
  let stop='';
  for(let i=0;i<q.steps.length;i++){
    SeqRun.step=i; if(S.tab==='send') render();
    if(S.abort){ stop='נעצר ידנית'; run.abort=true; run.ok=false; break; }
    const st=q.steps[i]; const rec={i, t:st.t, ok:true, note:''};
    try{
      if(st.t==='cmd'){
        if(!connected()) throw new Error('התקן התנתק');
        const f=libFind(st.ref); if(!f) throw new Error('פקודה לא נמצאה: '+st.ref);
        const u8=libPayload(f.x);
        await writeChar(f.x.chr, u8, f.x.mode);
        f.x.runs.sent++; f.x.runs.lastT=Date.now();
        if(f.x.tpl&&tplUsesCtr(f.x.tpl)) f.x.ctr=((f.x.ctr||0)+1)&255;
        rec.note=f.x.name+': '+hex(u8);
      }else if(st.t==='delay'){
        const r=await sleepAbort(Math.max(0,+st.ms||0));
        rec.note=(+st.ms||0)+'ms';
        if(r.aborted){ rec.ok=false; rec.note='aborted'; run.results.push(rec); stop='נעצר ידנית'; run.abort=true; run.ok=false; break; }
      }else if(st.t==='wait'){
        const st0=Date.now()-30;
        const r=await waitForLog({chr:st.chr||'', mask:st.mask||'', since:st0, timeout:Math.max(200,+st.timeout||3000)});
        if(r.aborted){ rec.ok=false; rec.note='aborted'; run.results.push(rec); stop='נעצר ידנית'; run.abort=true; run.ok=false; break; }
        if(r.timeout){ rec.ok=false; rec.note='timeout '+(+st.timeout||3000)+'ms'; run.results.push(rec); run.ok=false; stop='timeout: לא התקבלה תגובה תואמת'; break; }
        rec.note='התקבל: '+r.entry.hex;
      }else{ rec.note='צעד לא מוכר: '+st.t; }
    }catch(e){
      rec.ok=false; rec.note=e.message; run.results.push(rec); run.ok=false; stop=e.message;
      addLog('ERR','',null,'sequence step: '+e.message); break;
    }
    run.results.push(rec);
  }
  const after=await snapState('אחרי: '+q.name);
  run.changed=snapDiff(before,after);
  run.durMs=Date.now()-t0;
  q.runs.unshift(run); if(q.runs.length>20) q.runs.length=20;
  persist();
  Object.assign(SeqRun,{active:false,status:stop||(run.ok?'הסתיים בהצלחה':'נכשל')});
  addLog('EVT','',null,'sequence end '+q.name+(stop?' · '+stop:'')+' · '+(run.changed.length?('שונו '+run.changed.length+' מאפיינים'):'ללא שינוי מצב'));
  if(S.tab==='send') render();
  toast(stop||(run.ok?'הרצף הסתיים':'הרצף נכשל'), run.ok?'ok':'bad');
}
