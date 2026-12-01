// State, persistence, log entries, continuous capture
// Owner: Stream D (storage), contract frozen. Classic script (shared global scope), see docs/ARCHITECTURE.md
// Log entry schema and the shape of S are unchanged. Log entries are now written continuously to IndexedDB
// (store "logs"); S.logs is only the in-memory tail (last 6000) used by the live views and by analyze().
"use strict";
/* ============ small localStorage helper (settings, known devices, library) ============ */
const LS = {
  get(k, d){ try { const v = localStorage.getItem('blelab.'+k); return v ? JSON.parse(v) : d; } catch(e){ return d; } },
  set(k, v){ try { localStorage.setItem('blelab.'+k, JSON.stringify(v)); return true; } catch(e){ return false; } },
  del(k){ try { localStorage.removeItem('blelab.'+k); } catch(e){} }
};

/* ============ i18n (Hebrew default, English toggle). Each file adds its own pairs: i18nAdd({key:['עברית','English']}) ============ */
const I18N = {};
let LANG = LS.get('lang', 'he');
function i18nAdd(o){ Object.assign(I18N, o); }
function T(k, ...a){
  const p = I18N[k]; let s = p ? (p[LANG==='en' ? 1 : 0] || p[0]) : k;
  a.forEach((v,i)=>{ s = s.split('{'+i+'}').join(v); });
  return s;
}
const NAVKEYS = {}; // screen key -> i18n key, set by each ui file via navLabel()
function navLabel(key, i18nKey){ NAVKEYS[key] = i18nKey; }
function applyLang(){
  document.documentElement.lang = LANG; document.documentElement.dir = LANG==='en' ? 'ltr' : 'rtl';
  Screens.forEach(s=>{ if(NAVKEYS[s.key]) s.label = T(NAVKEYS[s.key]); }); if(window._fabLbl) window._fabLbl();
}
function setLang(l){ LANG = l; LS.set('lang', l); applyLang(); if(typeof render==='function') render(); }

/* ============ shared state S (shape frozen) ============ */
const S = {
  tab:'start', dev:null, server:null, chars:[], services:[],
  seen:{}, // id -> advert info
  known: LS.get('known', {}), lib: LS.get('lib', []), seqs: LS.get('seqs', []), customUuids: LS.get('uuids', []),
  logs: [], session: Date.now(), notifying:{}, snaps: LS.get('snaps', []),
  armed:false, abort:false, selChar:null, listenOn:true, filterText:''
};
function persist(){
  LS.set('known',S.known); LS.set('lib',S.lib); LS.set('seqs',S.seqs); LS.set('uuids',S.customUuids); LS.set('snaps',S.snaps.slice(-30));
  Store.flush();
}

/* ============ IndexedDB store ============ */
const VALID_KIND = {RX:1,TX:1,READ:1,EVT:1,ERR:1};
const Store = { ok:false, db:null, buf:[], err:'', lastFlush:0, flushed:0, ready:null, flushing:null };
Store.ready = new Promise(res=>{
  try{
    if(!window.indexedDB){ Store.err='no indexedDB'; return res(false); }
    const r = indexedDB.open('blelab', 1);
    r.onupgradeneeded = ()=>{ const d=r.result;
      const l=d.createObjectStore('logs',{keyPath:'id',autoIncrement:true}); l.createIndex('t','t'); l.createIndex('s','s');
      d.createObjectStore('sessions',{keyPath:'id'}); d.createObjectStore('ann',{keyPath:'id'}); };
    r.onsuccess = ()=>{ Store.db=r.result; Store.ok=true; Store.db.onclose=()=>{Store.ok=false; Store.err='db closed';}; res(true); };
    r.onerror = ()=>{ Store.err='open failed: '+(r.error&&r.error.name); res(false); };
    r.onblocked = ()=>{ Store.err='open blocked'; };
  }catch(e){ Store.err='open threw: '+e.name; res(false); }
});
const rq = r => new Promise((res,rej)=>{ r.onsuccess=()=>res(r.result); r.onerror=()=>rej(r.error); });
const txDone = t => new Promise((res,rej)=>{ t.oncomplete=()=>res(true); t.onerror=()=>rej(t.error); t.onabort=()=>rej(t.error||new Error('abort')); });

Store.add = function(e){
  Store.buf.push(e);
  clearTimeout(Store._t); Store._t = setTimeout(()=>Store.flush(), 400);
};
// Write buffered entries. Safe to call often. Resolves when written (or when storage is unavailable).
Store.flush = function(){
  if(Store.flushing) return Store.flushing.then(()=>Store.buf.length?Store.flush():true);
  Store.flushing = (async()=>{
    const ok = await Store.ready;
    if(!ok){ // fallback: keep the tail in localStorage only (old behaviour, capped)
      if(!LS.set('logs', S.logs.slice(-3000))) Store.err='localStorage full'; Store.buf.length=0; return;
    }
    if(!Store.buf.length) return;
    const batch = Store.buf.splice(0, Store.buf.length);
    try{
      const t = Store.db.transaction(['logs','sessions'],'readwrite');
      const lg = t.objectStore('logs'), ss = t.objectStore('sessions');
      batch.forEach(e=>lg.add(Object.assign({}, e)));
      const sid = S.session, cnt = batch.filter(e=>e.s===sid).length;
      const g = ss.get(sid);
      g.onsuccess = ()=>{ const m = g.result || {id:sid, start:sid, tags:[], note:'', n:0, dev:''};
        m.end = Date.now(); m.n += cnt; const d = batch.map(e=>e.dev).filter(Boolean).pop(); if(d) m.dev = d; ss.put(m); };
      await txDone(t);
      Store.flushed += batch.length; Store.lastFlush = Date.now(); LS.del('pend'); Store.err = '';
    }catch(e){ Store.buf.unshift(...batch); Store.err = 'write failed: '+(e&&e.name||e); }
  })().finally(()=>{ Store.flushing=null; });
  return Store.flushing;
};
function _match(v, o){
  if(o.sessions && !o.sessions.includes(v.s)) return false;
  if(o.kinds && o.kinds.length && !o.kinds.includes(v.kind)) return false;
  if(o.dev && !String(v.dev).toLowerCase().includes(o.dev.toLowerCase())) return false;
  if(o.chr && v.chr!==o.chr) return false;
  if(o.text){ const f=o.text.toLowerCase(); if(!(v.hex+' '+v.chr+' '+v.ascii+' '+v.note+' '+v.kind+' '+v.dev).toLowerCase().includes(f)) return false; }
  return true;
}
// query({from,to,sessions[],kinds[],dev,chr,text,limit,skip,desc}) -> entries with .id
Store.query = async function(o){
  o = o || {};
  await Store.ready; await Store.flush();
  if(!Store.ok){ let a=S.logs.map((l,i)=>Object.assign({id:i+1},l)).filter(v=>(o.from==null||v.t>=o.from)&&(o.to==null||v.t<=o.to)&&_match(v,o));
    if(o.desc) a.reverse(); if(o.skip) a=a.slice(o.skip); return o.limit?a.slice(0,o.limit):a; }
  return new Promise((res,rej)=>{
    const out=[]; let skip=o.skip||0;
    const idx = Store.db.transaction('logs').objectStore('logs').index('t');
    const range = (o.from!=null||o.to!=null) ? IDBKeyRange.bound(o.from!=null?o.from:0, o.to!=null?o.to:8.64e15) : null;
    const r = idx.openCursor(range, o.desc?'prev':'next');
    r.onsuccess = ()=>{ const c=r.result; if(!c){ res(out); return; }
      if(_match(c.value,o)){ if(skip>0) skip--; else out.push(c.value); }
      if(o.limit && out.length>=o.limit){ res(out); return; } c.continue(); };
    r.onerror = ()=>rej(r.error);
  });
};
Store.count = async function(){ const ok=await Store.ready; if(!ok) return S.logs.length; await Store.flush(); return rq(Store.db.transaction('logs').objectStore('logs').count()); };
Store.sessions = async function(){ const ok=await Store.ready; if(!ok) return [{id:S.session,start:S.session,end:Date.now(),n:S.logs.length,tags:[],note:'',dev:''}];
  await Store.flush(); const a = await rq(Store.db.transaction('sessions').objectStore('sessions').getAll()); return a.sort((x,y)=>y.start-x.start); };
Store.sessionPatch = async function(id, patch){ const ok=await Store.ready; if(!ok) return; await Store.flush();
  const t=Store.db.transaction('sessions','readwrite'), st=t.objectStore('sessions'); const m=(await rq(st.get(id)))||{id,start:id,end:id,tags:[],note:'',n:0,dev:''};
  st.put(Object.assign(m,patch)); await txDone(t); };
Store.annAll = async function(){ const ok=await Store.ready; if(!ok) return {}; const a=await rq(Store.db.transaction('ann').objectStore('ann').getAll()); const m={}; a.forEach(x=>m[x.id]=x); return m; };
Store.annPut = async function(id, patch){ const ok=await Store.ready; if(!ok) return; const t=Store.db.transaction('ann','readwrite'), st=t.objectStore('ann');
  const m=Object.assign((await rq(st.get(id)))||{id,star:false,note:''}, patch); if(!m.star&&!m.note) st.delete(id); else st.put(m); await txDone(t); };
Store.clearAll = async function(){ S.logs.length=0; Store.buf.length=0; LS.del('logs'); LS.del('pend'); const ok=await Store.ready; if(!ok) return;
  const t=Store.db.transaction(['logs','sessions','ann'],'readwrite'); ['logs','sessions','ann'].forEach(n=>t.objectStore(n).clear()); await txDone(t); };
Store.delSession = async function(id){ const ok=await Store.ready; if(!ok) return; await Store.flush();
  const t=Store.db.transaction(['logs','sessions'],'readwrite'); const ix=t.objectStore('logs').index('s'); const c=ix.openKeyCursor(IDBKeyRange.only(id));
  c.onsuccess=()=>{ const k=c.result; if(k){ t.objectStore('logs').delete(k.primaryKey); k.continue(); } }; t.objectStore('sessions').delete(id); await txDone(t);
  for(let i=S.logs.length-1;i>=0;i--) if(S.logs[i].s===id) S.logs.splice(i,1); };
const _key = l => [l.t,l.s,l.kind,l.chr,l.hex,l.note].join('|');
// Import entries (from an earlier export). Skips exact duplicates. Returns {added, dup, bad}.
Store.importLogs = async function(arr, sessions){
  const ok = await Store.ready; if(!ok) throw new Error('IndexedDB not available');
  await Store.flush();
  const clean=[]; let bad=0;
  (arr||[]).forEach(x=>{
    if(!x || typeof x.t!=='number' || !VALID_KIND[x.kind]){ bad++; return; }
    clean.push({t:x.t, s:typeof x.s==='number'?x.s:0, dev:String(x.dev||''), kind:x.kind, chr:String(x.chr||''), hex:String(x.hex||''), ascii:String(x.ascii||''), len:+x.len||0, note:String(x.note||''), imp:1});
  });
  if(!clean.length) return {added:0,dup:0,bad};
  let mn=Infinity,mx=0; clean.forEach(x=>{ if(x.t<mn)mn=x.t; if(x.t>mx)mx=x.t; });
  const have = new Set((await Store.query({from:mn,to:mx})).map(_key));
  const fresh = clean.filter(x=>{ const k=_key(x); if(have.has(k)) return false; have.add(k); return true; });
  const t=Store.db.transaction(['logs','sessions'],'readwrite'); const lg=t.objectStore('logs'), ss=t.objectStore('sessions');
  fresh.forEach(x=>lg.add(x));
  // make sure each imported session exists in the sessions store
  const by={}; fresh.forEach(x=>{ (by[x.s]=by[x.s]||[]).push(x); });
  const meta={}; (sessions||[]).forEach(m=>{ if(m&&m.id!=null) meta[m.id]=m; });
  Object.keys(by).forEach(id=>{ id=+id; const a=by[id]; const g=ss.get(id);
    g.onsuccess=()=>{ const m=g.result||Object.assign({id,start:Math.min(...a.map(x=>x.t)),tags:[],note:'',n:0,dev:a[0].dev},meta[id]||{});
      m.n=(g.result?g.result.n:0)+a.length; m.end=Math.max(m.end||0,...a.map(x=>x.t)); m.id=id; if(!g.result&&meta[id]){ m.tags=meta[id].tags||[]; m.note=meta[id].note||''; } ss.put(m); }; });
  await txDone(t);
  return {added:fresh.length, dup:clean.length-fresh.length, bad};
};

/* ============ addLog (contract) ============ */
function addLog(kind, chr, u8, extra){
  const e = {t:Date.now(), s:S.session, dev:S.dev?(S.dev.name||S.dev.id):'', kind, chr:chr||'', hex:u8?hex(u8):'', ascii:u8?asc(u8):'', len:u8?u8.length:0, note:extra||''};
  S.logs.push(e); if(S.logs.length>6000) S.logs.splice(0,500);
  Store.add(e);
  if(S.tab==='listen' && typeof renderLiveLog==='function') renderLiveLog();
  Bus.emit('log', e);
  return e;
}

/* ============ capture health: wake lock, background gaps, honest gap logging ============ */
const Cap = { wlOn: LS.get('wlOn', true), wl: ('wakeLock' in navigator)?'off':'unsupported', sentinel:null, hiddenAt:0, beat:Date.now(), startedAt:Date.now(), prev:null };
async function wlAcquire(){
  if(!('wakeLock' in navigator)){ Cap.wl='unsupported'; return false; }
  if(!Cap.wlOn || document.visibilityState!=='visible') return false;
  try{
    Cap.sentinel = await navigator.wakeLock.request('screen'); Cap.wl='on';
    Cap.sentinel.addEventListener('release', ()=>{ Cap.wl='released'; });
    addLog('EVT','',null,'WAKELOCK: screen wake lock acquired'); return true;
  }catch(e){ Cap.wl='error: '+e.name; addLog('EVT','',null,'WAKELOCK: could not acquire ('+e.name+')'); return false; }
}
async function wlSet(on){
  Cap.wlOn = !!on; LS.set('wlOn', Cap.wlOn);
  if(on) await wlAcquire(); else { try{ if(Cap.sentinel) await Cap.sentinel.release(); }catch(e){} Cap.sentinel=null; Cap.wl=('wakeLock' in navigator)?'off':'unsupported'; addLog('EVT','',null,'WAKELOCK: released by user'); }
}
function markEvent(label){
  const n = S.logs.filter(l=>l.s===S.session && l.note.indexOf('MARK:')===0).length + 1;
  const e = addLog('EVT','',null,'MARK: '+label+' #'+n);
  if(navigator.vibrate) try{ navigator.vibrate(60); }catch(x){}
  toast(T('markSaved', label, n, ts(e.t)), 'ok'); Store.flush(); return e;
}
(function init(){
  i18nAdd({markSaved:['סומן: {0} #{1} ב-{2} (לא נשלח כלום לבקר)','Marked: {0} #{1} at {2} (nothing was sent to the controller)']});
  const alive = LS.get('alive', null); Cap.prev = alive;
  // 1. session start, with an honest gap note if the previous run did not end cleanly
  setTimeout(()=>{
    addLog('EVT','',null,'SESSION START: '+navigator.userAgent.slice(0,140));
    if(alive && alive.s!==S.session){ const sec=Math.round((Date.now()-alive.t)/1000);
      addLog('EVT','',null,'GAP: app was closed or reloaded; no capture from '+new Date(alive.t).toISOString()+' for '+sec+'s (previous session '+alive.s+')'); }
    wlAcquire();
  }, 0);
  // 2. heartbeat: detects frozen timers (iOS suspends background pages)
  setInterval(()=>{ const n=Date.now(); if(n-Cap.beat>7000 && document.visibilityState==='visible' && !Cap.hiddenAt)
      addLog('EVT','',null,'GAP: page was frozen for '+Math.round((n-Cap.beat)/1000)+'s (timers stopped); BLE events in this window may be missing');
    Cap.beat=n; LS.set('alive',{t:n,s:S.session}); }, 2000);
  // 3. visibility
  document.addEventListener('visibilitychange', ()=>{
    if(document.visibilityState==='hidden'){ Cap.hiddenAt=Date.now(); addLog('EVT','',null,'GAP-RISK: page went to background; iOS may pause BLE and timers'); Store.flush(); Cap.wl=Cap.wlOn?'off':Cap.wl; }
    else { const d=Cap.hiddenAt?Math.round((Date.now()-Cap.hiddenAt)/1000):0; Cap.hiddenAt=0; Cap.beat=Date.now();
      if(d) addLog('EVT','',null,'GAP: page was in background for '+d+'s; BLE events in this window may be missing'); wlAcquire(); }
  });
  // 4. last-chance write: buffered rows go to localStorage and are recovered on next start
  window.addEventListener('pagehide', ()=>{ if(Store.buf.length) LS.set('pend', Store.buf); });
  // 5. first user gesture: some browsers only grant wake lock after a gesture
  document.addEventListener('pointerdown', function g(){ document.removeEventListener('pointerdown', g); if(Cap.wlOn && Cap.wl!=='on') wlAcquire(); }, {once:true});
  // 6. DB boot: migrate old localStorage log, recover pending rows, load the in-memory tail
  Store.ready.then(async ok=>{
    try{
      if(!ok){ const old=LS.get('logs',[]); if(old.length) S.logs.unshift(...old); return; }
      const old = LS.get('logs', null);
      if(old && old.length){ await Store.importLogs(old.map(x=>Object.assign({},x))); LS.del('logs'); }
      const pend = LS.get('pend', null);
      if(pend && pend.length){ await Store.importLogs(pend); LS.del('pend'); }
      const tail = await Store.query({desc:true, limit:3000});
      const mine = new Set(S.logs.map(_key));
      const older = tail.reverse().filter(x=>!mine.has(_key(x))).map(({id,imp,...r})=>r);
      S.logs.unshift(...older);
      if(typeof render==='function' && ['listen','dash','hist','exp'].includes(S.tab)) render();
    }catch(e){ Store.err='boot: '+e.message; }
  });
  // 7. ask for persistent storage so iOS does not evict the database
  Store.ready.then(()=>{ try{ if(navigator.storage&&navigator.storage.persist) navigator.storage.persist().then(p=>{ Cap.persisted=p; }); }catch(e){} });
  // 8. PWA bits injected from here so index.html stays untouched
  try{
    const add=(tag,attrs)=>{ const el=document.createElement(tag); Object.keys(attrs).forEach(k=>el.setAttribute(k,attrs[k])); document.head.appendChild(el); };
    add('link',{rel:'manifest',href:'manifest.webmanifest'});
    add('link',{rel:'apple-touch-icon',href:'icon-180.png'});
    add('meta',{name:'apple-mobile-web-app-capable',content:'yes'});
    add('meta',{name:'mobile-web-app-capable',content:'yes'});
    add('meta',{name:'apple-mobile-web-app-status-bar-style',content:'black-translucent'});
    if('serviceWorker' in navigator && window.isSecureContext) navigator.serviceWorker.register('sw.js').then(r=>{ Cap.sw='registered'; }).catch(e=>{ Cap.sw='failed: '+e.name; });
    else Cap.sw='not available';
  }catch(e){}
})();
