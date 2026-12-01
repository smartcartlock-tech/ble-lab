// Web Bluetooth layer
// Owner: Stream A (scan, connect), Stream C (write). Classic script (shared global scope), see docs/ARCHITECTURE.md
"use strict";
/* ============ capability check ============ */
function caps(){
  const b = navigator.bluetooth;
  return {
    webbt: !!b,
    secure: window.isSecureContext,
    adv: !!(window.BluetoothDevice && 'watchAdvertisements' in BluetoothDevice.prototype),
    lescan: !!(b && b.requestLEScan),
    getDevices: !!(b && b.getDevices),
    ua: navigator.userAgent
  };
}

/* ============ UUID list for optionalServices ============ */
function canon(u){ u=String(u).trim().toLowerCase(); if(/^0x[0-9a-f]{4}$/.test(u)) return BluetoothUUID.canonicalUUID(parseInt(u,16)); if(/^[0-9a-f]{4}$/.test(u)) return BluetoothUUID.canonicalUUID(parseInt(u,16)); if(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(u)) return u; return null; }
function allServiceUuids(){
  const set = new Set();
  for(let i=0x1800;i<=0x185f;i++) set.add(BluetoothUUID.canonicalUUID(i));
  [0xfee7,0xfcf1,0xfec7,0xfec8,0xfec9,0xfe59,0xfff0,0xfff1,0xffe0,0xffe5,0xfee0,0xfee7,0xfd00,0xfa00,0xff00,0xfe00,0xabf0,0xae00,0xae30,0xa000,0xa002,0xfb00,0xfc00,0xffd0,0xff10,0xff20].forEach(n=>set.add(BluetoothUUID.canonicalUUID(n)));
  ['6e400001-b5a3-f393-e0a9-e50e24dcca9e','00001523-1212-efde-1523-785feabcd123','8ec90001-f315-4f60-9fb8-838830daea50','00010203-0405-0607-0809-0a0b0c0d1912','0000fee0-0000-3c00-8000-00805f9b34fb','f000ffc0-0451-4000-b000-000000000000','49535343-fe7d-4ae5-8fa9-9fafd205e455','0000ffe0-0000-1000-8000-00805f9b34fb'].forEach(u=>set.add(u));
  S.customUuids.forEach(u=>{ const c=canon(u); if(c) set.add(c); });
  return Array.from(set);
}

/* ============ scan / connect ============ */
async function pickDevice(){
  if(!navigator.bluetooth){ toast('הדפדפן הזה לא תומך ב-Web Bluetooth. פתח את הדף ב-Bluefy.','bad'); return; }
  try{
    const prefix = ($('#prefix')||{}).value||'';
    const preset = ($('#preset')||{}).value||'fcs';
    const opt = { optionalServices: allServiceUuids() };
    if(prefix.trim()) opt.filters=[{namePrefix:prefix.trim()}];
    else if(preset==='fcs') opt.filters=[{namePrefix:'FCS'},{services:[0xfee7]}];
    else if(preset==='fee7') opt.filters=[{services:[0xfee7]}];
    else if(preset==='fcf1') opt.filters=[{services:[0xfcf1]}];
    else if(preset==='mfg') opt.filters=[{manufacturerData:[{companyIdentifier:0x0501}]}];
    else opt.acceptAllDevices=true;
    const d = await navigator.bluetooth.requestDevice(opt);
    registerDevice(d);
    toast('נבחר: '+(d.name||d.id),'ok');
    render();
  }catch(e){ if(e&&e.name!=='NotFoundError') toast('סריקה נכשלה: '+errText(e),'bad'); addLog('ERR','',null,'scan: '+errText(e)); }
}
function registerDevice(d){
  const rec = S.seen[d.id] || (S.seen[d.id]={id:d.id,name:d.name||'',rssi:null,uuids:[],mfg:{},sd:{},first:Date.now(),n:0,dev:d});
  rec.dev=d; rec.name=d.name||rec.name;
  const k = S.known[d.id] || (S.known[d.id]={id:d.id,name:d.name||'',first:Date.now(),count:0,uuids:[],note:''});
  k.name=d.name||k.name; k.last=Date.now(); k.count++; persist();
  S.dev = d;
  if(!d._bound){
    d._bound=true;
    d.addEventListener('gattserverdisconnected', ()=>{ addLog('EVT','',null,'disconnected'); S.server=null; S.notifying={}; toast('התנתק','bad'); render(); });
    if(d.watchAdvertisements){
      d.addEventListener('advertisementreceived', ev=>{
        const r=S.seen[d.id]; if(!r) return; r.rssi=ev.rssi; r.tx=ev.txPower; r.n++; r.last=Date.now();
        (ev.uuids||[]).forEach(u=>{ if(!r.uuids.includes(u)) r.uuids.push(u); if(!S.customUuids.includes(u)){ S.customUuids.push(u); } const kk=S.known[d.id]; if(kk&&!kk.uuids.includes(u)) kk.uuids.push(u); });
        if(ev.manufacturerData) ev.manufacturerData.forEach((v,k)=>{ const h=hex(dv2u8(v)); r.mfg['0x'+k.toString(16).padStart(4,'0')]=h; if(k===0x0501){ r.fp=h.split(' ').slice(0,6).join(' '); const kk=S.known[d.id]; if(kk&&!kk.fp) { kk.fp=r.fp; } } });
        if(r.rssi!=null){ r.rs=r.rs||[]; r.rs.push(ev.rssi); if(r.rs.length>200) r.rs.shift(); }
        if(ev.serviceData) ev.serviceData.forEach((v,k)=>{ r.sd[k]=hex(dv2u8(v)); });
        if(S.tab==='scan') renderScanList();
      });
      d.watchAdvertisements().catch(e=>addLog('ERR','',null,'watchAdvertisements: '+e.message));
    }
  }
}
function errText(e){
  if(e==null) return 'unknown error (null)';
  if(typeof e==='string') return e;
  const n=e.name||e.constructor&&e.constructor.name||'', m=e.message||e.reason||'';
  let x=((n&&n!=='Object'?n:'')+' '+m).trim();
  if(!x){ try{ x='raw: '+JSON.stringify(e,Object.getOwnPropertyNames(e)); }catch(_){ x='raw: '+String(e); } }
  if(e.code!=null) x+=' (code '+e.code+')';
  return x;
}
async function connect(retry){
  const d=S.dev; if(!d){ toast('בחר התקן קודם'); return; }
  try{
    toast('מתחבר…');
    const t0=performance.now();
    S.server = await d.gatt.connect();
    const dt = Math.round(performance.now()-t0);
    addLog('EVT','',null,'connected in '+dt+'ms');
    await discover();
    toast('מחובר, '+dt+'ms','ok');
  }catch(e){
    const tx=errText(e);
    addLog('ERR','',null,'connect: '+tx);
    if(!retry){ addLog('EVT','',null,'retrying connect once'); await new Promise(r=>setTimeout(r,400)); return connect(true); }
    toast('חיבור נכשל: '+tx,'bad');
  }
  render();
}
/* one tap: choose (FCS filter), connect, discover, auto-subscribe to all notify characteristics (36F6 first) */
async function connectAndListen(){
  if(!S.dev || !(S.dev.gatt&&S.dev.gatt.connected)){
    if(!S.dev || !(S.dev.gatt&&S.dev.gatt.connected)) await pickDevice();
    if(!S.dev) return;
    await connect();
  }
  if(!connected()) return;
  S.chars.sort((a,b)=>(b.uuid.indexOf('36f6')>=0)-(a.uuid.indexOf('36f6')>=0));
  await listenAll();
  const n=Object.keys(S.notifying).length;
  addLog('EVT','',null,'auto-listen: '+n+' notify characteristic(s) on. Waiting for data (do a release on the tablet now)');
  toast(n?('מאזין ל-'+n+' מאפיינים'):'אין מאפיין notify','ok');
  render();
}
function disconnect(){ if(S.dev&&S.dev.gatt&&S.dev.gatt.connected) S.dev.gatt.disconnect(); }
async function discover(){
  S.services=[]; S.chars=[];
  let svcs=[];
  try{ svcs = await S.server.getPrimaryServices(); }catch(e){ addLog('ERR','',null,'getPrimaryServices: '+errText(e)); }
  for(const s of svcs){
    const rec={uuid:s.uuid,svc:s,chars:[]};
    try{
      const cs = await s.getCharacteristics();
      for(const c of cs){
        const p=c.properties; const ch={uuid:c.uuid,svc:s.uuid,ch:c,props:{read:p.read,write:p.write,wnr:p.writeWithoutResponse,notify:p.notify,indicate:p.indicate,auth:p.authenticatedSignedWrites,bcast:p.broadcast,ext:p.reliableWrite},descs:[]};
        try{ const ds=await c.getDescriptors(); for(const d of ds){ ch.descs.push({uuid:d.uuid,d}); } }catch(e){}
        rec.chars.push(ch); S.chars.push(ch);
        c.addEventListener('characteristicvaluechanged', ev=>{ const u8=dv2u8(ev.target.value); addLog('RX',c.uuid,new Uint8Array(u8)); });
      }
    }catch(e){ rec.err=e.name+': '+e.message; addLog('ERR',s.uuid,null,'chars: '+rec.err); }
    S.services.push(rec);
  }
  const k=S.known[S.dev.id]; if(k){ k.services=S.services.map(s=>s.uuid); persist(); }
  addLog('EVT','',null,'discovered '+S.services.length+' services, '+S.chars.length+' characteristics');
}
const findChar = u => S.chars.find(c=>c.uuid===u);
async function readChar(u){
  const c=findChar(u); if(!c) return;
  try{ const v=await c.ch.readValue(); const u8=new Uint8Array(dv2u8(v)); addLog('READ',u,u8); return u8; }
  catch(e){ addLog('ERR',u,null,'read: '+e.name+' '+e.message); toast('קריאה נכשלה: '+e.message,'bad'); }
}
async function toggleNotify(u){
  const c=findChar(u); if(!c) return;
  try{
    if(S.notifying[u]){ await c.ch.stopNotifications(); delete S.notifying[u]; addLog('EVT',u,null,'notify off'); }
    else { await c.ch.startNotifications(); S.notifying[u]=1; addLog('EVT',u,null,'notify on'); }
  }catch(e){ addLog('ERR',u,null,'notify: '+errText(e)); toast('האזנה נכשלה: '+errText(e),'bad'); }
  render();
}
async function listenAll(){ for(const c of S.chars){ if((c.props.notify||c.props.indicate)&&!S.notifying[c.uuid]){ try{ await c.ch.startNotifications(); S.notifying[c.uuid]=1; addLog('EVT',c.uuid,null,'notify on'); }catch(e){ addLog('ERR',c.uuid,null,'notify: '+e.message); } } } render(); }
async function readAll(){ for(const c of S.chars) if(c.props.read) await readChar(c.uuid); render(); }
async function writeChar(u, u8, mode){
  const c=findChar(u); if(!c) throw new Error('מאפיין לא נמצא');
  if(mode==='wnr'&&c.ch.writeValueWithoutResponse) await c.ch.writeValueWithoutResponse(u8);
  else if(c.ch.writeValueWithResponse) await c.ch.writeValueWithResponse(u8);
  else await c.ch.writeValue(u8);
  addLog('TX',u,u8,mode);
}
const connected = () => S.server&&S.dev&&S.dev.gatt.connected;
