// Helpers: hex/ascii, parsing, toast
// Owner: shell. Classic script (shared global scope), see docs/ARCHITECTURE.md
"use strict";
/* ============ helpers ============ */
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const hex = u8 => Array.from(u8, b => b.toString(16).padStart(2,'0')).join(' ');
const asc = u8 => Array.from(u8, b => b>=32&&b<127 ? String.fromCharCode(b) : '·').join('');
const dv2u8 = dv => new Uint8Array(dv.buffer, dv.byteOffset, dv.byteLength);
function parseHex(s){ const c = s.replace(/0x/gi,'').replace(/[^0-9a-fA-F]/g,''); if(!c.length||c.length%2) throw new Error('Hex חייב להיות מספר זוגי של ספרות'); const o=new Uint8Array(c.length/2); for(let i=0;i<o.length;i++) o[i]=parseInt(c.substr(i*2,2),16); return o; }
function parseData(s, fmt){ return fmt==='hex' ? parseHex(s) : new TextEncoder().encode(s.replace(/\\r/g,'\r').replace(/\\n/g,'\n').replace(/\\0/g,'\0')); }
function ints(u8){ const dv=new DataView(u8.buffer,u8.byteOffset,u8.byteLength); const o=[]; if(u8.length>=1){o.push('u8='+dv.getUint8(0)); } if(u8.length>=2){o.push('u16le='+dv.getUint16(0,true)); o.push('u16be='+dv.getUint16(0,false));} if(u8.length>=4){o.push('u32le='+dv.getUint32(0,true)); o.push('f32le='+dv.getFloat32(0,true).toPrecision(5));} return o.join('  '); }
const ts = t => new Date(t).toLocaleTimeString('he-IL',{hour12:false})+'.'+String(t%1000).padStart(3,'0');
const short = u => { const m = /^0000([0-9a-f]{4})-0000-1000-8000-00805f9b34fb$/.exec(u); return m ? '0x'+m[1].toUpperCase() : u; };
const NAMES = {'fee7':'FEE7 (שירות שנצפה בבקרים)','fcf1':'FCF1 (service data שנצפה)','fec7':'FEC7 (בדרך כלל write, לא מאומת)','fec8':'FEC8 (בדרך כלל indicate, לא מאומת)','fec9':'FEC9 (בדרך כלל read, לא מאומת)','1800':'Generic Access','1801':'Generic Attribute','180a':'Device Information','180f':'Battery','1802':'Immediate Alert','1803':'Link Loss','1804':'Tx Power','181c':'User Data','181a':'Environmental','fe59:':'', 'fe59':'Nordic Secure DFU','ffe0':'HM-10 style UART','fff0':'Vendor FFF0','6e400001-b5a3-f393-e0a9-e50e24dcca9e':'Nordic UART (NUS)','00001523-1212-efde-1523-785feabcd123':'Nordic LED Button','8ec90001-f315-4f60-9fb8-838830daea50':'Nordic Buttonless DFU','2a00':'Device Name','2a01':'Appearance','2a04':'Conn Params','2a19':'Battery Level','2a24':'Model No.','2a25':'Serial No.','2a26':'Firmware Rev','2a27':'Hardware Rev','2a28':'Software Rev','2a29':'Manufacturer','6e400002-b5a3-f393-e0a9-e50e24dcca9e':'NUS RX (write)','6e400003-b5a3-f393-e0a9-e50e24dcca9e':'NUS TX (notify)'};
function nm(u){ const m=/^0000([0-9a-f]{4})-0000-1000-8000-00805f9b34fb$/.exec(u); const k=m?m[1]:u; return NAMES[k]||''; }
function toast(msg, cls){ const d=document.createElement('div'); d.textContent=msg; d.style.cssText='position:fixed;top:70px;left:12px;right:12px;z-index:20;background:#102038;border:1px solid var(--line);color:'+(cls==='bad'?'#f87171':cls==='ok'?'#34d399':'#d8e4f5')+';padding:10px;border-radius:10px;text-align:center'; document.body.appendChild(d); setTimeout(()=>d.remove(),3200); }
