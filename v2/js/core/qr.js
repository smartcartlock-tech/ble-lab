// QR identification core: parse flexible payloads, registry (QR id -> BLE fingerprint), matching engine.
// Owner: Stream E. Classic script (shared global scope), see docs/ARCHITECTURE.md
// Read-only: nothing here writes to a characteristic. Registry persists under localStorage "blelab.qr.*".
"use strict";
const QR = (function(){
  const norm = s => String(s==null?'':s).toUpperCase().replace(/[^A-Z0-9]/g,'');
  const isHex = s => /^[0-9A-F]+$/.test(s) && s.length%2===0;
  const toBytes = h => { const o=[]; for(let i=0;i<h.length;i+=2) o.push(parseInt(h.substr(i,2),16)); return o; };
  const hexToBytes = h => (h||'').split(/\s+/).filter(Boolean).map(x=>parseInt(x,16));
  const hash36 = s => { let h=5381; for(let i=0;i<s.length;i++) h=((h<<5)+h+s.charCodeAt(i))>>>0; return h.toString(36).toUpperCase(); };
  const ID_KEYS = /^(id|sn|s\/n|serial|serialno|serialnumber|mac|macaddr|macaddress|uid|uuid|dev|device|deviceid|did|code|name|ble|addr|address|imei)$/i;
  const MAC_RE = /(?:[0-9A-Fa-f]{2}[:\-]){5}[0-9A-Fa-f]{2}/;

  // ---- parse: returns {raw, kind, key, primary, cands[], fields{}, macs[]} ----
  function parse(raw){
    const t = String(raw==null?'':raw).trim();
    const out = {raw:t, kind:'plain', key:'', primary:'', cands:[], fields:{}, macs:[]};
    const addCand = (v, label) => { v=String(v==null?'':v).trim(); if(!v||v.length>80) return; const n=norm(v); if(!n) return; if(!out.cands.some(c=>c.norm===n)) out.cands.push({raw:v, norm:n, label:label||''}); };
    if(!t) return out;
    // JSON
    if(/^[\[{]/.test(t)){ try{
      const j=JSON.parse(t); out.kind='json';
      const walk=(o,p)=>{ if(o&&typeof o==='object'){ Object.keys(o).forEach(k=>walk(o[k],p?p+'.'+k:k)); } else { out.fields[p]=String(o); } };
      walk(j,''); Object.keys(out.fields).forEach(k=>{ if(ID_KEYS.test(k.split('.').pop())) addCand(out.fields[k],k); });
    }catch(e){} }
    // URL
    if(out.kind==='plain' && /^[a-z][a-z0-9+.\-]*:\/\/\S+$/i.test(t)){ try{
      const u=new URL(t); out.kind='url'; out.fields.host=u.host;
      const sp=new URLSearchParams(u.search+(u.hash.includes('=')?'&'+u.hash.replace(/^#\/?\??/,''):''));
      sp.forEach((v,k)=>{ out.fields[k]=v; if(ID_KEYS.test(k)) addCand(v,k); });
      const segs=u.pathname.split('/').filter(Boolean); const last=segs[segs.length-1];
      if(last && !/^index\.(html?|php)$/i.test(last)) addCand(decodeURIComponent(last),'path');
      if(!out.cands.length) sp.forEach((v,k)=>addCand(v,k));
    }catch(e){} }
    // key:value pairs
    if(out.kind==='plain'){
      const re=/([A-Za-z_][A-Za-z_\/]{0,14})\s*[:=]\s*([^\s;,&|]+)/g; let m, n=0;
      while((m=re.exec(t))){ if(MAC_RE.test(m[1]+':'+m[2]) && m[1].length===2) continue; out.fields[m[1]]=m[2]; n++; if(ID_KEYS.test(m[1])) addCand(m[2],m[1]); }
      if(n && out.cands.length) out.kind='kv'; else out.fields={};
    }
    // MACs anywhere (and 12 hex whole string)
    const mm=t.match(new RegExp(MAC_RE.source,'g'))||[];
    mm.forEach(x=>{ const n=norm(x); if(!out.macs.includes(n)) out.macs.push(n); });
    if(/^[0-9A-Fa-f]{12}$/.test(t)) out.macs.push(t.toUpperCase());
    if(out.macs.length){ if(out.kind==='plain') out.kind='mac'; out.macs.forEach(x=>addCand(x,'mac')); }
    // plain id
    if(out.kind==='plain'){ if(t.length<=60 && !/\s/.test(t)){ addCand(t,'id'); } else { (t.match(/[A-Za-z0-9\-_]{5,40}/g)||[]).slice(0,5).forEach(x=>addCand(x,'token')); } }
    // primary: mac, else serial-ish label, else first
    const pick = out.cands.find(c=>c.label==='mac') || out.cands.find(c=>/^(sn|s\/n|serial|serialno|serialnumber|id|uid|did|deviceid|device|dev)$/i.test(c.label.split('.').pop())) || out.cands[0];
    if(pick){ out.primary=pick.raw; out.key=pick.norm; }
    else { out.primary=t.slice(0,40); out.key='X'+hash36(t); }
    // cart-number pattern like YSL-4-066 (series-group-number); else trailing digits of a non-MAC id
    let m2=/^([A-Za-z]{2,6})[-_ ]?(\d{1,3})[-_ ](\d{1,6})$/.exec(out.primary);
    if(m2){ out.series=m2[1].toUpperCase(); out.group=m2[2]; out.numStr=m2[3]; out.num=parseInt(m2[3],10); }
    else if(out.kind!=='mac'){ const m3=/(\d{1,6})$/.exec(out.primary); if(m3){ out.numStr=m3[1]; out.num=parseInt(m3[1],10); } }
    out.cands.forEach(c=>{ c.bytes=null; c.rev=null; if(isHex(c.norm) && c.norm.length>=6 && c.norm.length<=16){ c.bytes=toBytes(c.norm); c.rev=c.bytes.slice().reverse(); } });
    return out;
  }
  const describe = p => ({mac:'כתובת MAC',json:'JSON',url:'קישור',kv:'שדות key:value',plain:'מזהה פשוט'}[p.kind]||p.kind);

  // ---- registry ----
  const REG = LS.get('qr.reg', {});
  const save = () => LS.set('qr.reg', REG);
  function upsert(p, src){
    const e = REG[p.key] || (REG[p.key]={key:p.key, created:Date.now(), scans:0, label:'', note:''});
    e.primary=p.primary; e.raw=p.raw; e.kind=p.kind; e.cands=p.cands.map(c=>({raw:c.raw,norm:c.norm,label:c.label}));
    e.macs=p.macs; e.series=p.series; e.group=p.group; e.numStr=p.numStr; e.num=p.num; e.scans=(e.scans||0)+(src==='scan'?1:0); e.last=Date.now();
    save(); return e;
  }
  function parsedOf(e){ return parse(e.raw); }
  function link(key, rec){
    const e=REG[key]; if(!e||!rec) return null;
    e.ble={id:rec.id, name:rec.name||'', mfg:Object.assign({},rec.mfg||{}), sd:Object.assign({},rec.sd||{}), uuids:(rec.uuids||[]).slice(), at:Date.now()};
    try{ if(typeof S!=='undefined' && S.known && S.known[rec.id]){ const k=S.known[rec.id]; k.mine=true; k.label=e.label||e.primary; k.qr=key; } if(typeof persist==='function') persist(); }catch(x){}
    save(); return e;
  }
  function unlink(key){ const e=REG[key]; if(e){ delete e.ble; save(); } }
  function remove(key){ delete REG[key]; save(); }
  const list = () => Object.values(REG).sort((a,b)=>(b.last||0)-(a.last||0));

  // ---- number encodings: how a printed cart number could sit inside an advertisement ----
  function encodings(numStr, num){
    const out=[]; if(numStr==null||isNaN(num)) return out;
    const A=x=>Array.from(String(x),ch=>ch.charCodeAt(0));
    out.push({name:'ASCII '+numStr, bytes:A(numStr), w:90});
    if(String(num)!==numStr) out.push({name:'ASCII '+num, bytes:A(num), w:80});
    let bcd=String(numStr); if(bcd.length%2) bcd='0'+bcd; out.push({name:'BCD '+bcd, bytes:toBytes(bcd), w:70});
    if(num<256) out.push({name:'u8 '+num, bytes:[num], w:45});
    if(num<65536){ out.push({name:'u16 LE '+num, bytes:[num&255,num>>8], w:70}); out.push({name:'u16 BE '+num, bytes:[num>>8,num&255], w:70}); }
    out.push({name:'u32 LE '+num, bytes:[num&255,(num>>8)&255,(num>>16)&255,(num>>>24)&255], w:75});
    out.push({name:'u32 BE '+num, bytes:[(num>>>24)&255,(num>>16)&255,(num>>8)&255,num&255], w:75});
    return out;
  }
  // Learned rules: an (ad group, offset, encoding) where every linked controller's ad holds its own number
  function rules(){
    const linked=list().filter(e=>e.ble && e.num!=null && !isNaN(e.num)); const out=[];
    if(linked.length<2) return out;
    const groups={}; linked.forEach(e=>{ Object.keys(e.ble.mfg||{}).forEach(k=>(groups['mfg '+k]=groups['mfg '+k]||[]).push({e,b:hexToBytes(e.ble.mfg[k])})); Object.keys(e.ble.sd||{}).forEach(k=>(groups['service data '+short(k)]=groups['service data '+short(k)]||[]).push({e,b:hexToBytes(e.ble.sd[k])})); });
    Object.keys(groups).forEach(g=>{ const arr=groups[g]; if(arr.length<2) return;
      const names=encodings(String(arr[0].e.numStr),arr[0].e.num).map(x=>x.name.replace(/\s.*/,'').trim()+(x.name.startsWith('ASCII')?(x.name.includes(String(arr[0].e.numStr))&&String(arr[0].e.num)!==String(arr[0].e.numStr)?' padded':' plain'):x.name.split(' ')[1]||''));
      const kinds=encodings('1',1).length; // placeholder to keep structure simple
      const idx=encodings(String(arr[0].e.numStr),arr[0].e.num).map((x,i)=>i);
      const maxLen=Math.max(...arr.map(x=>x.b.length));
      // test by encoding label (name prefix before the number)
      const labelOf=n=>n.replace(/\s+\d+$/,'').replace(/\s+\d+$/,'');
      const labels=[...new Set(encodings(String(arr[0].e.numStr),arr[0].e.num).map(x=>labelOf(x.name)))];
      labels.forEach(lb=>{ for(let off=0;off<maxLen;off++){
        const ok=arr.every(x=>{ const en=encodings(String(x.e.numStr),x.e.num).find(y=>labelOf(y.name)===lb); return en && findSubAt(x.b,en.bytes,off); });
        if(ok){ const en=encodings(String(arr[0].e.numStr),arr[0].e.num).find(y=>labelOf(y.name)===lb); if(en.bytes.length>=2||arr.length>=4) out.push({group:g, offset:off, enc:lb, len:en.bytes.length, units:arr.length}); } } });
    });
    return out;
  }
  function findSubAt(hay,nd,off){ if(off+nd.length>hay.length) return false; for(let j=0;j<nd.length;j++) if(hay[off+j]!==nd[j]) return false; return true; }
  const labelOf = n => n.replace(/\s+\d+$/,'');

  // ---- matching ----
  function adBytes(rec){
    const arr=[]; Object.keys(rec.mfg||{}).forEach(k=>arr.push({where:'mfg '+k, b:hexToBytes(rec.mfg[k]), co:parseInt(k,16)}));
    Object.keys(rec.sd||{}).forEach(k=>arr.push({where:'service data '+short(k), b:hexToBytes(rec.sd[k])}));
    return arr;
  }
  function findSub(hay, needle){ if(needle.length>hay.length) return -1; outer: for(let i=0;i<=hay.length-needle.length;i++){ for(let j=0;j<needle.length;j++) if(hay[i+j]!==needle[j]) continue outer; return i; } return -1; }
  const ascii = b => b.map(x=>x>=32&&x<127?String.fromCharCode(x):'\u0000').join('');
  // score(parsed, rec, entry?) -> {score, verdict:'strong'|'likely'|'none', reasons[]}
  function score(p, rec, entry){
    const reasons=[]; let sc=0; const add=(n,t)=>{ sc=Math.max(sc,n); reasons.push(t); };
    const ads=adBytes(rec); const nameN=norm(rec.name||'');
    p.cands.forEach(c=>{
      const tail4=c.norm.slice(-4), tail6=c.norm.slice(-6);
      if(nameN.length>=4 && (nameN.includes(c.norm) || nameN.endsWith(tail4) && tail4.length===4)) add(95,'סיומת/מזהה '+c.raw+' מופיעים בשם ההתקן ('+rec.name+')');
      ads.forEach(a=>{
        if(c.bytes){
          const full=[c.bytes,c.rev];
          full.forEach((nd,i)=>{ const at=findSub(a.b,nd); if(at>=0) add(100,'הבתים של '+c.raw+' נמצאים ב-'+a.where+(i?' (סדר הפוך, little-endian)':'')+' בהיסט '+at); });
          if(c.bytes.length>=6){ [c.bytes.slice(-3), c.rev.slice(0,3)].forEach(nd=>{ const at=findSub(a.b,nd); if(at>=0) add(75,'3 הבתים האחרונים של '+c.raw+' נמצאים ב-'+a.where+' בהיסט '+at+' (התאמה חלקית)'); }); }
        }
        if(c.norm.length>=4){ const as=ascii(a.b).toUpperCase().replace(/[^A-Z0-9]/g,''); if(as.includes(c.norm)) add(95,'המזהה '+c.raw+' מופיע כטקסט ב-'+a.where); }
      });
    });
    if(p.num!=null && !isNaN(p.num)){
      const encs=encodings(String(p.numStr),p.num);
      if(nameN.length>=3 && p.numStr.length>=2 && nameN.endsWith(norm(p.numStr))) add(90,'מספר העגלה '+p.numStr+' מופיע בסוף שם ההתקן ('+rec.name+')');
      ads.forEach(a=>encs.forEach(en=>{ const at=findSub(a.b,en.bytes); if(at>=0 && !(en.bytes.length===1 && a.b.length>8 && false)) add(en.w,'מספר העגלה '+p.numStr+' נראה כמו '+en.name+' ב-'+a.where+' בהיסט '+at+(en.w<=45?' (חלש, בית בודד יכול להיות מקרי)':'')); }));
      rules().forEach(r=>{ const a=ads.find(x=>x.where===r.group); if(!a) return; const en=encs.find(y=>labelOf(y.name)===r.enc); if(en && findSubAt(a.b,en.bytes,r.offset)) add(100,'חוק שנלמד מ-'+r.units+' בקרים מקושרים ('+r.group+', היסט '+r.offset+', '+r.enc+') מתאים למספר '+p.numStr); });
    }
    if(entry && entry.ble){
      if(entry.ble.id===rec.id) add(70,'אותו מזהה התקן (id) כמו בקישור שנשמר. ב-iOS המזהה הזה פר דפדפן ופר אתר, ויכול להתאפס');
      const sig = Object.keys(entry.ble.mfg||{}).filter(k=>rec.mfg&&rec.mfg[k]);
      sig.forEach(k=>{ const a=hexToBytes(entry.ble.mfg[k]), b=hexToBytes(rec.mfg[k]); if(a.length&&a.length===b.length){ let d=0; a.forEach((x,i)=>{ if(x!==b[i]) d++; }); if(d===0) add(60,'פרסום היצרן '+k+' זהה לחלוטין לזה שנשמר'); else if(d<=2) add(35,'פרסום היצרן '+k+' שונה ב-'+d+' בתים מהשמור'); } });
      if(entry.ble.name && rec.name===entry.ble.name && entry.ble.name.length>3) add(30,'אותו שם התקן שנשמר');
    }
    return {score:sc, verdict: sc>=90?'strong': sc>=60?'likely':'none', reasons};
  }
  // Fingerprint note: with identical mfg on all units, the only reliable ways are id bytes in the ad, name suffix, or manual confirm + RSSI.
  function avgRssi(rec, n){ const r=(rec.rs||[]).slice(-(n||5)); return r.length? Math.round(r.reduce((a,b)=>a+b,0)/r.length) : (rec.rssi==null?null:rec.rssi); }
  // Which mfg/sd byte positions vary across linked controllers (candidates for a per-unit identifier)
  function diffBytes(){
    const groups={}; list().filter(e=>e.ble).forEach(e=>{ Object.keys(e.ble.mfg||{}).forEach(k=>{ (groups['mfg '+k]=groups['mfg '+k]||[]).push({e, b:hexToBytes(e.ble.mfg[k])}); }); Object.keys(e.ble.sd||{}).forEach(k=>{ (groups['sd '+short(k)]=groups['sd '+short(k)]||[]).push({e, b:hexToBytes(e.ble.sd[k])}); }); });
    const out=[];
    Object.keys(groups).forEach(g=>{ const arr=groups[g]; if(arr.length<2) return; const len=Math.max(...arr.map(x=>x.b.length)); const varying=[];
      for(let i=0;i<len;i++){ const vals=new Set(arr.map(x=>x.b[i]===undefined?'--':x.b[i].toString(16).padStart(2,'0'))); if(vals.size>1) varying.push({pos:i, n:vals.size}); }
      out.push({group:g, units:arr.length, len, varying}); });
    return out;
  }
  // Does anything read from the connected device contain the QR id? (read-only check of S.logs since t0)
  function searchLogs(p, t0){
    const hits=[]; (S.logs||[]).filter(l=>l.t>=t0 && (l.kind==='READ'||l.kind==='RX') && l.hex).forEach(l=>{
      const b=hexToBytes(l.hex); const as=(l.ascii||'').toUpperCase().replace(/[^A-Z0-9]/g,'');
      p.cands.forEach(c=>{ if(c.bytes&&(findSub(b,c.bytes)>=0||findSub(b,c.rev)>=0)) hits.push({chr:l.chr, c:c.raw, how:'bytes'}); else if(c.norm.length>=4&&as.includes(c.norm)) hits.push({chr:l.chr, c:c.raw, how:'text'}); });
    }); return hits;
  }
  function suggestId(){ const used=new Set(Object.keys(REG)); for(let i=1;i<1000;i++){ const id='SCL-'+String(i).padStart(4,'0'); if(!used.has(norm(id))) return id; } return 'SCL-'+Date.now().toString(36).toUpperCase(); }
  const exportData = () => ({qrRegistry:REG, qrSheet:LS.get('qr.sheet',[])});
  return {norm, parse, encodings, rules, describe, REG, save, upsert, parsedOf, link, unlink, remove, list, score, avgRssi, diffBytes, searchLogs, suggestId, exportData, hexToBytes};
})();
