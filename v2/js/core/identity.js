// Identity: fingerprints, multi-device table, RSSI history, advert watch loop, per-controller profile
// Owner: Stream A (new file). Classic script. Load AFTER ble.js and BEFORE js/ui/start.js.
// Read-only: nothing in this file writes to a characteristic.
"use strict";
const MFG_ID = 0x0501, SD_UUID = '0000fcf1-0000-1000-8000-00805f9b34fb';
const Ident = {
  d: LS.get('id', {}).d || {},            // id -> device identity record (persisted under blelab.id)
  cfg: Object.assign({fpLen:6, watch:true, logEvt:true}, LS.get('id', {}).cfg || {}),
  watch: {on:false, last:0, restarts:0, lescan:false},
  _lastEvt: {},
  rec(id, name){
    let r = this.d[id];
    if(!r) r = this.d[id] = {id, name:name||'', first:Date.now(), last:0, n:0, mfg:'', sd:'', mfgAll:{}, uuids:[], rs:[], chg:[], tl:[], stab:[], tx:null, src:''};
    if(name && !r.name) r.name = name;
    return r;
  },
  save(){ clearTimeout(this._sv); this._sv = setTimeout(()=>this.saveNow(), 1500); },
  saveNow(){ const slim = {}; for(const [k,r] of Object.entries(this.d)){ slim[k] = Object.assign({}, r, {rs:r.rs.slice(-150), tl:r.tl.slice(-200), stab:r.stab.slice(-20)}); } LS.set('id', {d:slim, cfg:this.cfg}); },
  // ---- advert intake (from watchAdvertisements or requestLEScan events) ----
  onAdvert(dev, ev, src){
    const id = dev.id, now = Date.now(), r = this.rec(id, dev.name || ev.name);
    r.name = dev.name || ev.name || r.name; r.last = now; r.n++; r.src = src; if(ev.txPower != null) r.tx = ev.txPower;
    if(ev.rssi != null){ r.rs.push([now, ev.rssi]); if(r.rs.length > 400) r.rs.splice(0, 100); }
    (ev.uuids || []).forEach(u => { if(!r.uuids.includes(u)) r.uuids.push(u); });
    let changed = false, mfgHex = r.mfg, sdHex = r.sd;
    if(ev.manufacturerData) ev.manufacturerData.forEach((v, k) => {
      const h = hex(dv2u8(v)); const key = '0x' + k.toString(16).padStart(4, '0');
      if(r.mfgAll[key] !== h){
        if(k === MFG_ID){ this.countChg(r, r.mfg, h); mfgHex = h; changed = true; }
        r.mfgAll[key] = h; changed = true;
      }
      if(k === MFG_ID) r.mfg = h;
    });
    if(ev.serviceData) ev.serviceData.forEach((v, k) => { const h = hex(dv2u8(v)); if(String(k).toLowerCase() === SD_UUID){ if(r.sd !== h) changed = true; r.sd = h; sdHex = h; } else { r.sdOther = r.sdOther || {}; r.sdOther[k] = h; } });
    // keep shell state in sync (ble.js keeps its own S.seen entry only for the chooser-picked device)
    Watch.touch(now);
    // EVT log: first sight, payload change, or at most once per 5 s per device
    if(this.cfg.logEvt){
      const lastT = this._lastEvt[id] || 0;
      if(changed || now - lastT >= 5000){
        this._lastEvt[id] = now;
        const u8 = mfgHex ? parseHex(mfgHex) : null;
        // built here (not addLog) so the entry is labelled with this device, not S.dev
        const e = {t:now, s:S.session, dev:dev.name || id, kind:'EVT', chr:'', hex:mfgHex || '', ascii:u8 ? asc(u8) : '', len:u8 ? u8.length : 0,
          note:'adv ' + src + ' rssi=' + ev.rssi + (sdHex ? ' fcf1=' + sdHex.replace(/ /g, '') : '') + (changed ? ' CHANGED' : '') + ' id=' + id.slice(0, 10)};
        S.logs.push(e); if(S.logs.length > 6000) S.logs.splice(0, 500); Bus.emit('log', e);
        clearTimeout(addLog._p); addLog._p = setTimeout(persist, 1500);
      }
    }
    this.save();
    if(typeof renderScanList === 'function' && S.tab === 'scan') renderScanList();
  },
  countChg(r, oldHex, newHex){
    if(!oldHex) return; const a = oldHex.split(' '), b = newHex.split(' ');
    for(let i = 0; i < Math.max(a.length, b.length); i++){ if(a[i] !== b[i]) r.chg[i] = (r.chg[i] || 0) + 1; }
  },
  // ---- fingerprint ----
  fpOf(r, len){ len = len == null ? this.cfg.fpLen : len; if(!r.mfg) return r.sd ? 'sd:' + r.sd.split(' ').slice(0, len || 99).join(' ') : '(ללא 0x0501)'; const b = r.mfg.split(' '); return (len ? b.slice(0, len) : b).join(' '); },
  isFcs(r){ return !!(r.mfg || r.sd || /^FCS/i.test(r.name || '') || r.uuids.some(u => /fee7|fcf1/i.test(u))); },
  groups(len){
    const g = {};
    Object.values(this.d).forEach(r => { const k = this.fpOf(r, len); (g[k] = g[k] || {key:k, ids:[], withSd:0}).ids.push(r.id); if(r.sd) g[k].withSd++; });
    return Object.values(g).sort((a, b) => b.ids.length - a.ids.length);
  },
  // per byte position over a set of ids: {pos, vals:Set, constant}
  byteTable(ids, field){
    const rows = []; const lists = ids.map(i => (this.d[i] && this.d[i][field] || '').split(' ').filter(Boolean));
    const n = Math.max(0, ...lists.map(l => l.length));
    for(let p = 0; p < n; p++){ const vs = new Set(lists.map(l => l[p]).filter(x => x !== undefined)); rows.push({pos:p, vals:[...vs], constant:vs.size <= 1}); }
    return rows;
  },
  // ---- RSSI ----
  stats(r, windowMs){
    const now = Date.now(); const a = r.rs.filter(x => !windowMs || now - x[0] <= windowMs).map(x => x[1]);
    if(!a.length) return null; const avg = a.reduce((x, y) => x + y, 0) / a.length; const sd = Math.sqrt(a.reduce((x, y) => x + (y - avg) * (y - avg), 0) / a.length);
    return {n:a.length, avg:Math.round(avg), min:Math.min(...a), max:Math.max(...a), sd:+sd.toFixed(1)};
  },
  trend(r){ // 'closer' | 'farther' | 'same' | null, compares mean of last 4 vs the 4 before
    const a = r.rs.map(x => x[1]); if(a.length < 6) return null;
    const m = x => x.reduce((p, q) => p + q, 0) / x.length; const k = Math.min(4, Math.floor(a.length / 2));
    const d = m(a.slice(-k)) - m(a.slice(-2 * k, -k)); return d >= 3 ? 'closer' : d <= -3 ? 'farther' : 'same';
  },
  // ---- connection timeline ----
  tl(id, kind, note){ const r = this.rec(id); r.tl.push({t:Date.now(), kind, note:note || ''}); this.save(); },
  // ---- profile JSON per controller ----
  profile(id){
    const r = this.d[id]; if(!r) return null; const k = S.known[id] || {};
    const live = S.dev && S.dev.id === id && S.services.length;
    return {kind:'smartcartlock-controller-profile', exported:new Date().toISOString(), id, name:r.name, label:k.label || '', mine:!!k.mine, note:k.note || '',
      first_seen:new Date(r.first).toISOString(), last_seen:r.last ? new Date(r.last).toISOString() : null, adv_count:r.n,
      fingerprint:{mfg_0x0501_hex:r.mfg, service_data_fcf1_hex:r.sd, prefix_used:this.fpOf(r), manufacturer_all:r.mfgAll, service_data_other:r.sdOther || {}, advertised_uuids:r.uuids, tx_power:r.tx,
        byte_changes_over_time:r.chg.map((c, i) => ({pos:i, changes:c || 0})).filter(x => x.changes)},
      rssi:{all:this.stats(r), last_60s:this.stats(r, 60000), samples:r.rs.slice(-100)},
      gatt:live ? S.services.map(s => ({uuid:s.uuid, name:nm(s.uuid), chars:s.chars.map(c => ({uuid:c.uuid, name:nm(c.uuid), props:Object.keys(c.props).filter(p => c.props[p])}))})) : (k.services || []),
      stability:r.stab, timeline:r.tl,
      note_ios:'No MAC address on iOS; id is a per-origin random UUID and can change.'};
  },
  allProfiles(){ return {exported:new Date().toISOString(), group_prefix_bytes:this.cfg.fpLen, groups:this.groups().map(g => ({prefix:g.key, count:g.ids.length})), controllers:Object.keys(this.d).map(i => this.profile(i))}; }
};

// ---- continuous advertisement watch loop ----
// watchAdvertisements() is only available after a device was picked. The loop re-arms it on every known
// device whose adverts went quiet, and logs EVT entries so silence is visible in the log.
const Watch = {
  devs: {},            // id -> BluetoothDevice we are watching
  touch(t){ Ident.watch.last = t; },
  attach(dev, src){
    if(!dev || !dev.addEventListener) return;
    this.devs[dev.id] = dev;
    if(!dev._idBound){ dev._idBound = true; dev.addEventListener('advertisementreceived', ev => { Ident.onAdvert(dev, ev, 'watch'); const r = Ident.d[dev.id]; if(r) r.lastWatch = Date.now(); }); }
    this.arm(dev);
  },
  arm(dev){
    if(!dev.watchAdvertisements) return;
    try{
      dev._idAbort && dev._idAbort.abort && dev._idAbort.abort();
      const ac = typeof AbortController !== 'undefined' ? new AbortController() : null; dev._idAbort = ac;
      const p = ac ? dev.watchAdvertisements({signal:ac.signal}) : dev.watchAdvertisements();
      Promise.resolve(p).catch(e => { if(e && e.name !== 'AbortError') addLogFor(dev, 'ERR', 'watchAdvertisements: ' + e.name + ' ' + e.message); });
    }catch(e){ addLogFor(dev, 'ERR', 'watchAdvertisements: ' + e.message); }
  },
  tick(){
    if(!Ident.cfg.watch) return; Ident.watch.on = true; const now = Date.now();
    for(const [id, dev] of Object.entries(this.devs)){
      const r = Ident.rec(id, dev.name); const quiet = now - (r.lastWatch || r.last || 0);
      if(dev.gatt && dev.gatt.connected) continue; // adverts normally stop while connected
      if(quiet > 20000 && now - (dev._idRearm || 0) > 20000){
        dev._idRearm = now; Ident.watch.restarts++; addLogFor(dev, 'EVT', 'watch: no advert for ' + Math.round(quiet / 1000) + 's, re-arming (#' + Ident.watch.restarts + ')'); this.arm(dev);
      }
    }
  },
  start(){ Ident.watch.on = Ident.cfg.watch; if(this._iv) return; this._iv = setInterval(() => this.tick(), 5000); this.lescan(); },
  async lescan(){
    // Experimental: not available on iOS Bluefy as far as we know, used when the browser offers it.
    const b = navigator.bluetooth; if(!b || !b.requestLEScan || Ident.watch.lescan) return;
    try{
      await b.requestLEScan({filters:[{manufacturerData:[{companyIdentifier:MFG_ID}]}], keepRepeatedDevices:true});
      b.addEventListener('advertisementreceived', ev => Ident.onAdvert(ev.device, ev, 'lescan'));
      Ident.watch.lescan = true; addLog('EVT', '', null, 'requestLEScan started');
    }catch(e){ addLog('EVT', '', null, 'requestLEScan unavailable: ' + (e.name || '') + ' ' + e.message); }
  },
  // devices the browser already remembers (getDevices), watched without a chooser
  async restore(){
    const b = navigator.bluetooth; if(!b || !b.getDevices) return 0;
    try{ const ds = await b.getDevices(); const keep = S.dev; ds.forEach(d => { registerDevice(d); }); S.dev = keep; return ds.length; }catch(e){ addLog('ERR', '', null, 'getDevices: ' + e.message); return 0; }
  }
};
function addLogFor(dev, kind, note){ const e = {t:Date.now(), s:S.session, dev:dev.name || dev.id, kind, chr:'', hex:'', ascii:'', len:0, note}; S.logs.push(e); Bus.emit('log', e); clearTimeout(addLog._p); addLog._p = setTimeout(persist, 1500); }

// Wrap registerDevice (ble.js): every device the chooser gives us joins the identity table and the watch loop.
(function(){
  const orig = registerDevice;
  window.registerDevice = function(d){
    orig(d);
    Ident.rec(d.id, d.name); Ident.save();
    Watch.attach(d, 'chooser');
    const prev = d._idConn; if(!prev){ d._idConn = true; d.addEventListener('gattserverdisconnected', () => { Ident.tl(d.id, 'disconnected'); }); }
    Watch.start();
  };
})();
// connection timeline from log events about the current device
Bus.on('log', e => {
  if(!S.dev) return; const id = S.dev.id;
  if(e.kind === 'EVT' && /^connected in/.test(e.note)) Ident.tl(id, 'connected', e.note);
  else if(e.kind === 'ERR' && /^connect:/.test(e.note)) Ident.tl(id, 'connect_error', e.note);
});
window.addEventListener('pagehide', () => Ident.saveNow());
