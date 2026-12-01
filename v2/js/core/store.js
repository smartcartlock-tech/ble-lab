// State, persistence, log entries
// Owner: Stream D (storage), contract frozen. Classic script (shared global scope), see docs/ARCHITECTURE.md
"use strict";
/* ============ state & storage ============ */
const LS = {
  get(k, d){ try { const v = localStorage.getItem('blelab.'+k); return v ? JSON.parse(v) : d; } catch(e){ return d; } },
  set(k, v){ try { localStorage.setItem('blelab.'+k, JSON.stringify(v)); } catch(e){} }
};
const S = {
  tab:'start', dev:null, server:null, chars:[], services:[],
  seen:{}, // id -> advert info
  known: LS.get('known', {}), lib: LS.get('lib', []), seqs: LS.get('seqs', []), customUuids: LS.get('uuids', []),
  logs: LS.get('logs', []), session: Date.now(), notifying:{}, snaps: LS.get('snaps', []),
  armed:false, abort:false, selChar:null, listenOn:true, filterText:''
};
function persist(){ LS.set('known',S.known); LS.set('lib',S.lib); LS.set('seqs',S.seqs); LS.set('uuids',S.customUuids); LS.set('logs',S.logs.slice(-3000)); LS.set('snaps',S.snaps.slice(-30)); }
function addLog(kind, chr, u8, extra){
  const e = {t:Date.now(), s:S.session, dev:S.dev?(S.dev.name||S.dev.id):'', kind, chr:chr||'', hex:u8?hex(u8):'', ascii:u8?asc(u8):'', len:u8?u8.length:0, note:extra||''};
  S.logs.push(e); if(S.logs.length>6000) S.logs.splice(0,500);
  if(S.tab==='listen') renderLiveLog();
  Bus.emit('log', e);
  clearTimeout(addLog._p); addLog._p=setTimeout(persist,1500);
}
