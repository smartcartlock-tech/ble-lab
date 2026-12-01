// Continuous advertisement logger: auto-save to IndexedDB, marks, gaps, device groups, before/after diff
// Owner: Stream D (v2). Classic script (shared global scope). Loaded after export.js.
"use strict";
const AD = { db:null, q:[], saved:0, on:LS.get('adon',true), throttle:LS.get('adthr',1000), last:{}, G:{}, marks:[], recent:[], gaps:0, err:'', devs:{}, wake:null, hiddenAt:0, persisted:null, lescan:false, startedAt:Date.now() };
function adOpen(){
  return new Promise(res=>{
    try{
      const r=indexedDB.open('blelab2',1);
      r.onupgradeneeded=()=>{ const st=r.result.createObjectStore('ads',{keyPath:'id',autoIncrement:true}); st.createIndex('t','t'); };
      r.onsuccess=()=>{ AD.db=r.result; res(true); };
      r.onerror=()=>{ AD.err='IndexedDB: '+(r.error&&r.error.message); res(false); };
    }catch(e){ AD.err='IndexedDB: '+e.message; res(false); }
  });
}
function adPut(row){
  row.s=S.session; AD.q.push(row); AD.recent.push(row); if(AD.recent.length>300) AD.recent.shift();
  if(row.kind==='MARK') AD.marks.push(row);
  clearTimeout(adPut._p); adPut._p=setTimeout(adFlush,1500);
}
function adFlush(){
  if(!AD.db||!AD.q.length) return;
  const batch=AD.q.splice(0);
  try{
    const tx=AD.db.transaction('ads','readwrite'), st=tx.objectStore('ads');
    batch.forEach(r=>st.add(Object.assign({},r)));
    tx.oncomplete=()=>{ AD.saved+=batch.length; };
    tx.onerror=()=>{ AD.err='save failed: '+(tx.error&&tx.error.message); AD.q=batch.concat(AD.q); };
  }catch(e){ AD.err='save failed: '+e.message; AD.q=batch.concat(AD.q); }
}
function adRange(t0,t1,kinds){
  adFlush();
  return new Promise(res=>{
    if(!AD.db) return res(AD.recent.filter(r=>r.t>=t0&&r.t<=t1));
    const out=[]; const rq=AD.db.transaction('ads').objectStore('ads').index('t').openCursor(IDBKeyRange.bound(t0,t1));
    rq.onsuccess=()=>{ const c=rq.result; if(c){ if(!kinds||kinds.includes(c.value.kind)) out.push(c.value); c.continue(); } else res(out); };
    rq.onerror=()=>res(out);
  });
}
function adCount(){ return new Promise(res=>{ if(!AD.db) return res(0); const r=AD.db.transaction('ads').objectStore('ads').count(); r.onsuccess=()=>res(r.result); r.onerror=()=>res(0); }); }
function adClear(){ return new Promise(res=>{ if(!AD.db) return res(); const r=AD.db.transaction('ads','readwrite').objectStore('ads').clear(); r.onsuccess=()=>{ AD.G={}; AD.marks=[]; AD.recent=[]; AD.saved=0; AD.last={}; res(); }; r.onerror=()=>res(); }); }
/* ----- aggregates (device groups) ----- */
function adStyle(row){
  const comp=(row.mfgS||'').split(';').filter(Boolean).map(x=>x.split(':')[0]).sort().join(',');
  return (row.name||'(ללא שם)')+' | mfg '+(comp||'-')+' | '+((row.uuids||'')||'-');
}
function adTouch(row, live){
  const g = AD.G[row.dev] || (AD.G[row.dev]={id:row.dev,name:'',fp:'',style:'',first:row.t,last:row.t,recv:0,rows:0,rs:0,rn:0,rssi:null,vars:{},mfg:''});
  g.name=row.name||g.name; g.fp=row.fp||g.fp; g.style=adStyle(row); g.last=Math.max(g.last,row.t); g.first=Math.min(g.first,row.t);
  if(row.rssi!=null){ g.rssi=row.rssi; g.rs+=row.rssi; g.rn++; }
  g.mfg=row.mfgS||g.mfg; g.vars[row.hash]=(g.vars[row.hash]||0)+1;
  if(live) g.recv++; else g.rows++;
  return g;
}
async function adRebuild(){
  if(!AD.db) return;
  await new Promise(res=>{
    const rows=[]; const rq=AD.db.transaction('ads').objectStore('ads').index('t').openCursor(null,'prev');
    rq.onsuccess=()=>{ const c=rq.result; if(c&&rows.length<40000){ rows.push(c.value); c.continue(); } else { rows.reverse().forEach(r=>{ if(r.kind==='AD') adTouch(r,false); else if(r.kind==='MARK') AD.marks.push(r); }); res(); } };
    rq.onerror=()=>res();
  });
}
/* ----- advertisement handler ----- */
function adOnAdv(d, ev){
  const mfg=[]; if(ev.manufacturerData) ev.manufacturerData.forEach((v,k)=>mfg.push([k,hex(dv2u8(v))]));
  mfg.sort((a,b)=>a[0]-b[0]);
  const sd=[]; if(ev.serviceData) ev.serviceData.forEach((v,k)=>sd.push([String(k),hex(dv2u8(v))])); sd.sort();
  const uu=(ev.uuids||[]).map(u=>short(String(u))).sort().join(',');
  const pref=mfg.find(m=>m[0]===0x0501)||mfg[0];
  const row={t:Date.now(),kind:'AD',dev:d.id,name:d.name||'',rssi:ev.rssi==null?null:ev.rssi,tx:ev.txPower==null?null:ev.txPower,
    fp:pref?pref[1].split(' ').slice(0,6).join(' '):'', mfgS:mfg.map(m=>'0x'+m[0].toString(16).padStart(4,'0')+':'+m[1]).join(';'),
    sdS:sd.map(x=>x[0]+':'+x[1]).join(';'), uuids:uu};
  row.hash=row.mfgS+'|'+row.sdS+'|'+row.uuids;
  AD.devs[d.id]=d;
  const g=adTouch(row,true);
  if(!AD.on) return;
  const l=AD.last[d.id];
  if(!l||l.hash!==row.hash||row.t-l.t>=AD.throttle){ AD.last[d.id]={hash:row.hash,t:row.t}; adPut(row); }
}
function adAttach(d, watch){
  if(!d._adlog){ d._adlog=1; d.addEventListener('advertisementreceived', ev=>adOnAdv(d,ev)); }
  if(watch&&d.watchAdvertisements) d.watchAdvertisements().catch(e=>{ AD.err='watchAdvertisements: '+e.message; });
  AD.devs[d.id]=d;
}
// every device picked on the old scan screen also feeds the logger (listener only; registerDevice already watches)
const _registerDevice0 = registerDevice;
registerDevice = function(d){ _registerDevice0(d); adAttach(d,false); };
async function adPick(mode){
  if(!navigator.bluetooth){ toast('צריך Bluefy / Chrome עם Web Bluetooth','bad'); return; }
  try{
    const opt={optionalServices:allServiceUuids()};
    if(mode==='all') opt.acceptAllDevices=true; else opt.filters=[{namePrefix:'FCS'},{services:[0xfee7]},{manufacturerData:[{companyIdentifier:0x0501}]}];
    const d=await navigator.bluetooth.requestDevice(opt);
    adAttach(d,true); toast('נוסף ללוגר: '+(d.name||d.id.slice(0,8)),'ok');
  }catch(e){ if(e.name!=='NotFoundError') toast('נכשל: '+e.message,'bad'); }
}
async function adResumeKnown(){
  try{ if(navigator.bluetooth&&navigator.bluetooth.getDevices){ const ds=await navigator.bluetooth.getDevices(); ds.forEach(d=>adAttach(d,true)); return ds.length; } }catch(e){}
  return 0;
}
async function adLEScan(){
  try{
    if(!navigator.bluetooth.requestLEScan) return toast('requestLEScan לא נתמך כאן','bad');
    await navigator.bluetooth.requestLEScan({acceptAllAdvertisements:true});
    if(!AD.lescan){ AD.lescan=true; navigator.bluetooth.addEventListener('advertisementreceived', ev=>adOnAdv(ev.device,ev)); }
    toast('סריקה רציפה פעילה','ok');
  }catch(e){ toast('סריקה נכשלה: '+e.message,'bad'); }
}
/* ----- marks, toggle, gaps ----- */
function adMark(label){
  const row={t:Date.now(),kind:'MARK',dev:'',name:'',note:label||'RELEASE'}; adPut(row); if(typeof markEvent==='function') markEvent(row.note); else addLog('EVT','',null,'MARK: '+row.note);
  try{ navigator.vibrate&&navigator.vibrate(60); }catch(e){}
  toast('סומן: '+row.note+' · '+ts(row.t),'ok');
}
function adToggle(){ AD.on=!AD.on; LS.set('adon',AD.on); adPut({t:Date.now(),kind:'EVT',dev:'',name:'',note:AD.on?'logger ON':'logger OFF'}); if(S.tab==='ads') render(); }
async function adWake(){ try{ if(navigator.wakeLock&&document.visibilityState==='visible'){ AD.wake=await navigator.wakeLock.request('screen'); AD.wake.addEventListener('release',()=>{AD.wake=null;}); } }catch(e){ AD.wake=null; } }
document.addEventListener('visibilitychange',()=>{
  if(document.visibilityState==='hidden'){ AD.hiddenAt=Date.now(); adPut({t:AD.hiddenAt,kind:'GAP',dev:'',name:'',note:'page hidden, capture paused'}); adFlush(); }
  else { const n=Date.now(); AD.gaps++; adPut({t:n,kind:'GAP',dev:'',name:'',note:'page visible again after '+Math.round((n-(AD.hiddenAt||n))/1000)+'s'}); adWake(); }
});
window.addEventListener('pagehide',adFlush);
/* ----- before/after diff around a mark ----- */
function adByteDiff(a,b){
  const A=(a||'').split(' '),B=(b||'').split(' '),n=Math.max(A.length,B.length),ch=[];
  for(let i=0;i<n;i++) if((A[i]||'--')!==(B[i]||'--')) ch.push('['+i+'] '+(A[i]||'--')+'→'+(B[i]||'--'));
  return ch.join(', ');
}
function adPayloadOf(r){ return (r.mfgS||'')+(r.sdS?' | sd '+r.sdS:''); }
async function adDiff(mark, winMs){
  const rows=await adRange(mark.t-winMs, mark.t+winMs, ['AD']);
  const by={}; rows.forEach(r=>{ (by[r.dev]=by[r.dev]||{before:[],after:[]})[r.t<mark.t?'before':'after'].push(r); });
  const out=[];
  Object.keys(by).forEach(id=>{
    const b=by[id].before, a=by[id].after, g=AD.G[id]||{};
    const set=x=>{ const m={}; x.forEach(r=>{ const p=adPayloadOf(r); m[p]=(m[p]||0)+1; }); return m; };
    const sb=set(b), sa=set(a); const kb=Object.keys(sb), ka=Object.keys(sa);
    const avg=x=>{ const v=x.filter(r=>r.rssi!=null).map(r=>r.rssi); return v.length?Math.round(v.reduce((p,c)=>p+c,0)/v.length):null; };
    let status='unchanged', detail='';
    if(!b.length) status='only after'; else if(!a.length) status='only before';
    else { const newP=ka.filter(p=>!(p in sb)); if(newP.length){ status='CHANGED'; detail=adByteDiff(b[b.length-1].mfgS, a.find(r=>newP.includes(adPayloadOf(r))).mfgS); } }
    out.push({id,name:g.name||'',fp:g.fp||(b[0]||a[0]||{}).fp||'',status,detail,nb:b.length,na:a.length,rb:avg(b),ra:avg(a),pb:kb.length,pa:ka.length,lastBefore:b.length?adPayloadOf(b[b.length-1]):'',firstAfter:a.length?adPayloadOf(a[0]):''});
  });
  const order={CHANGED:0,'only after':1,'only before':2,unchanged:3};
  return out.sort((x,y)=>order[x.status]-order[y.status]);
}
function adDiffText(mark,win,d){
  const L=['MARK "'+mark.note+'" at '+new Date(mark.t).toISOString()+' window ±'+Math.round(win/1000)+'s'];
  d.forEach(x=>L.push([x.status.toUpperCase(),(x.name||'?'),'fp '+(x.fp||'-'),'ads '+x.nb+'/'+x.na,'rssi '+(x.rb==null?'-':x.rb)+'/'+(x.ra==null?'-':x.ra),x.detail?('bytes '+x.detail):'', x.status==='CHANGED'?('before: '+x.lastBefore+' | after: '+x.firstAfter):''].filter(Boolean).join(' · ')));
  return L.join('\n');
}
/* ----- export ----- */
function adCsv(rows){
  const q=v=>'"'+String(v==null?'':v).replace(/"/g,'""')+'"';
  const h=['time_iso','t_ms','session','kind','device_id','name','rssi','tx','fp','mfg','service_data','uuids','note'];
  return [h.join(',')].concat(rows.map(r=>[new Date(r.t).toISOString(),r.t,r.s,r.kind,r.dev,r.name,r.rssi,r.tx,r.fp,r.mfgS,r.sdS,r.uuids,r.note].map(q).join(','))).join('\n');
}
function adGroups(){
  const gs={}; Object.values(AD.G).forEach(g=>{ (gs[g.style]=gs[g.style]||[]).push(g); });
  return gs;
}
function adSummary(){
  const devs=Object.values(AD.G), fps=new Set(devs.map(g=>g.fp).filter(Boolean));
  const adRecv=devs.reduce((a,g)=>a+(g.recv||0),0);
  const rxN=(typeof S!=='undefined')?S.logs.filter(l=>l.kind==='RX').length:0;
  return {RESULT: adRecv===0 ? 'NO ADVERTS RECEIVED: Bluefy delivered no advertisement events, so all zeros below are NOT a measurement. Use connect + notify capture (RX rows in the log): rx_notify_rows='+rxN : 'adverts received: '+adRecv, adverts_received:adRecv, rx_notify_rows:rxN, browser_ids:devs.length, distinct_fp:fps.size, styles:Object.keys(adGroups()).length,
    groups:Object.entries(adGroups()).map(([style,list])=>({style,devices:list.length,distinct_fp:new Set(list.map(g=>g.fp).filter(Boolean)).size,
      list:list.map(g=>({id:g.id.slice(0,10),name:g.name,fp:g.fp,first:g.first,last:g.last,recv:g.recv,rows:g.rows,payload_variants:Object.keys(g.vars).length,rssi_avg:g.rn?Math.round(g.rs/g.rn):null}))}))};
}
async function adExport(fmt, t0, t1){
  const rows=await adRange(t0==null?0:t0, t1==null?Date.now()+1:t1);
  const stamp=new Date().toISOString().replace(/[:.]/g,'-').slice(0,19);
  if(fmt==='csv') return deliver('ble-ads-'+stamp+'.csv', adCsv(rows), 'text/csv');
  return deliver('ble-ads-'+stamp+'.json', JSON.stringify({exported:new Date().toISOString(),count:rows.length,summary:adSummary(),rows},null,1), 'application/json');
}
/* ----- init ----- */
(async function adInit(){
  await adOpen(); await adRebuild();
  try{ if(navigator.storage&&navigator.storage.persist) AD.persisted=await navigator.storage.persist(); }catch(e){}
  await adResumeKnown(); adWake();
  adPut({t:Date.now(),kind:'EVT',dev:'',name:'',note:'session start, ua '+navigator.userAgent.slice(0,80)});
  setInterval(adFlush,3000);
})();
