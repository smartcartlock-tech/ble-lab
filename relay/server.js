"use strict";
// BLE gateway relay, phase 1 (read-only). One phone session paired to one operator by sid + code.
const http=require('http'), fs=require('fs'), path=require('path'), crypto=require('crypto');
const {WebSocketServer}=require('ws');
const PORT=process.env.PORT||8080;
const ALLOW_WRITE=process.env.ALLOW_WRITE==='1'; // phase 1: off
const ARM_TTL=10*60e3, MAXW=20, MAXHEX=20;
const TTL=2*3600e3, MAXS=5, MAXF=20000, MAXB=64*1024;
const sessions=new Map();
const fails=new Map();
const rnd=n=>crypto.randomBytes(n).toString('hex');
const eq=(a,b)=>{a=Buffer.from(String(a));b=Buffer.from(String(b));return a.length===b.length&&crypto.timingSafeEqual(a,b)};
function ip(req){return (req.headers['x-forwarded-for']||req.socket.remoteAddress||'').split(',')[0].trim()}
function locked(i){const f=fails.get(i);return f&&f.n>=8&&Date.now()-f.t<5*60e3}
function fail(i){const f=fails.get(i)||{n:0,t:0};if(Date.now()-f.t>5*60e3)f.n=0;f.n++;f.t=Date.now();fails.set(i,f)}
function gc(){const now=Date.now();for(const [k,s] of sessions)if(s.exp<now){try{s.phone&&s.phone.close()}catch(e){}sessions.delete(k)}}
setInterval(gc,60e3).unref();
function opAuth(req,url){
  const i=ip(req); if(locked(i)) return null;
  const sid=url.searchParams.get('sid')||'', code=req.headers['x-code']||url.searchParams.get('code')||'';
  const s=sessions.get(sid);
  if(!s||s.exp<Date.now()||!eq(code,s.code)){fail(i);return null}
  return s;
}
function push(s,f){f.n=++s.n;f.at=Date.now();s.frames.push(f);if(s.frames.length>MAXF)s.frames.splice(0,s.frames.length-MAXF)}
function body(req){return new Promise((res,rej)=>{let b='';req.on('data',d=>{b+=d;if(b.length>MAXB){rej(new Error('big'));req.destroy()}});req.on('end',()=>res(b))})}
function json(res,c,o){res.writeHead(c,{'content-type':'application/json','cache-control':'no-store'});res.end(JSON.stringify(o))}
const OPS=new Set(['list','read','readall','listen','unlisten','listenall','disconnect','mark','ping','scan','advwatch','connect']);
const WOPS=new Set(['write']);
function runOp(s,m,via){
  if(!m||typeof m!=='object'||typeof m.type!=='string') return [400,{error:'type'}];
  if(WOPS.has(m.type)){
    if(!ALLOW_WRITE) return [403,{error:'writes disabled on this relay (ALLOW_WRITE off)'}];
    const tgt=(typeof m.node==='string'&&m.node)?m.node:'phone';
    if(!s.arm||!s.arm[tgt]||s.arm[tgt]<Date.now()) return [403,{error:'not armed: the device owner must arm writes on the device ('+tgt+')'}];
    if((s.writes||0)>=MAXW) return [403,{error:'write limit reached for this session'}];
    if(via==='agent'&&Date.now()-(s.lastAgentWrite||0)<10e3) return [429,{error:'agent write requests are limited to one per 10 s'}];
    const hx=String(m.hex||'').trim().toLowerCase();
    if(!/^([0-9a-f]{2})( [0-9a-f]{2})*$/.test(hx)||hx.split(' ').length>MAXHEX) return [400,{error:'hex must be 1-'+MAXHEX+' bytes like "aa 01"'}];
    if(typeof m.reason!=='string'||m.reason.trim().length<3) return [400,{error:'reason required (shown to the device owner)'}];
    m.hex=hx; m.reason=m.reason.slice(0,200); m.chr=String(m.chr||'').toLowerCase(); m.mode=m.mode==='wnr'?'wnr':'resp';
    s.writes=(s.writes||0)+1; if(via==='agent') s.lastAgentWrite=Date.now();
  }
  if(!OPS.has(m.type)&&!WOPS.has(m.type)) return [400,{error:'unknown op'}];
  const target=(typeof m.node==='string'&&m.node)?(s.nodes&&s.nodes[m.node]):s.phone;
  if(!target) return [409,{error:(m.node?'node '+m.node:'phone')+' not connected'}];
  m.id=(typeof m.id==='string'&&/^[a-z0-9]{1,16}$/.test(m.id))?m.id:rnd(4); m.via=via; target.send(JSON.stringify(m)); push(s,{k:'op',op:m,via});
  return [200,{ok:true,id:m.id,note:m.type==='write'?'request sent to the device; it executes only after the owner confirms there. Poll /agent/v1/ops/'+m.id:undefined}];
}
function agentAuth(req){
  const i=ip(req); if(locked(i)) return null;
  const h=String(req.headers.authorization||''); const t=h.startsWith('Bearer ')?h.slice(7).trim():'';
  const [sid,tok]=t.split('.'); const s=sessions.get(sid||'');
  if(!s||s.exp<Date.now()||!tok||!eq(tok,s.atok)){fail(i);return null}
  return s;
}
function devices(s){const d={};for(const f of s.frames){if(f.k==='adv'&&f.mac){d[f.src+'|'+f.mac]={node:f.src,mac:f.mac,name:f.name,rssi:f.rssi,target:!!f.target,mfg:f.mfg,svc:f.svc,last_seen:f.at}}}return Object.values(d)}
async function agentApi(req,res,url){
  const s=agentAuth(req); if(!s) return json(res,401,{error:'invalid or missing bearer token'});
  if(!s.agent) return json(res,403,{error:'agent access is off: the device owner must enable it on the phone page (/g)'});
  const p=url.pathname.slice('/agent/v1'.length), post=req.method==='POST';
  const act=m=>{const r=runOp(s,m,'agent');return json(res,r[0],r[1])};
  const rd=async()=>{try{return JSON.parse(await body(req)||'{}')}catch(e){return null}};
  if(p==='/status'&&!post) return json(res,200,{phone_connected:!!s.phone,nodes:Object.keys(s.nodes||{}),armed:Object.fromEntries(Object.entries(s.arm||{}).map(([k,v])=>[k,v>Date.now()])),writes_used:s.writes||0,writes_max:MAXW,allow_write:ALLOW_WRITE,expires:s.exp,last_frame:s.n});
  if(p==='/devices'&&!post) return json(res,200,{devices:devices(s)});
  if(p==='/gatt'&&!post){const g=[...s.frames].reverse().find(f=>f.k==='gatt');return json(res,200,{gatt:g||null})}
  if(p==='/frames'&&!post){const since=+url.searchParams.get('since')||0;return json(res,200,{frames:s.frames.filter(f=>f.n>since).slice(0,500),last:s.n})}
  if(p.startsWith('/ops/')&&!post){const id=p.slice(5);return json(res,200,{id,frames:s.frames.filter(f=>f.id===id||(f.op&&f.op.id===id))})}
  const map={'/scan':'scan','/advwatch':'advwatch','/connect':'connect','/disconnect':'disconnect','/read':'read','/readall':'readall','/listen':'listen','/unlisten':'unlisten','/listenall':'listenall','/ping':'ping','/mark':'mark','/write-request':'write'};
  if(post&&map[p]){const m=await rd();if(!m||typeof m!=='object')return json(res,400,{error:'json'});m.type=map[p];return act(m)}
  if(p==='/openapi.json'||p==='/openapi'){res.writeHead(200,{'content-type':'application/json'});return res.end(fs.readFileSync(path.join(__dirname,'public','openapi.json')))}
  json(res,404,{error:'not found'});
}
const srv=http.createServer(async(req,res)=>{
  try{
    const url=new URL(req.url,'http://x');
    res.setHeader('x-content-type-options','nosniff');res.setHeader('referrer-policy','no-referrer');
    if(url.pathname==='/health'){return json(res,200,{ok:true,sessions:sessions.size})}
    if(url.pathname.startsWith('/agent/v1/')){return await agentApi(req,res,url)}
    if(url.pathname==='/openapi.json'){res.writeHead(200,{'content-type':'application/json'});return res.end(fs.readFileSync(path.join(__dirname,'public','openapi.json')))}
    if(url.pathname==='/api/session'&&req.method==='POST'){
      gc(); if(sessions.size>=MAXS) return json(res,429,{error:'too many sessions'});
      const i=ip(req); const sid=rnd(4), code=String(crypto.randomInt(0,1e6)).padStart(6,'0'), key=rnd(24);
      const s={sid,code,key,atok:rnd(24),agent:false,lastAgentWrite:0,exp:Date.now()+TTL,n:0,frames:[],phone:null,created:Date.now()};
      sessions.set(sid,s); return json(res,200,{sid,code,key,atok:s.atok,expires:s.exp,allow_write:ALLOW_WRITE});
    }
    if(url.pathname==='/api/frames'){
      const s=opAuth(req,url); if(!s) return json(res,403,{error:'auth'});
      const since=+url.searchParams.get('since')||0;
      return json(res,200,{frames:s.frames.filter(f=>f.n>since).slice(0,2000),last:s.n,phone:!!s.phone,nodes:Object.keys(s.nodes||{}),expires:s.exp,armed:!!(s.arm&&s.arm.phone>Date.now()),arm:s.arm||{},writes:s.writes||0,allow_write:ALLOW_WRITE});
    }
    if(url.pathname==='/api/op'&&req.method==='POST'){
      const s=opAuth(req,url); if(!s) return json(res,403,{error:'auth'});
      let m; try{m=JSON.parse(await body(req))}catch(e){return json(res,400,{error:'json'})}
      const r=runOp(s,m,'operator'); return json(res,r[0],r[1]);
    }
    if(url.pathname==='/api/export'){
      const s=opAuth(req,url); if(!s) return json(res,403,{error:'auth'});
      res.writeHead(200,{'content-type':'application/x-ndjson','content-disposition':'attachment; filename="ble-session-'+s.sid+'.jsonl"','cache-control':'no-store'});
      return res.end(s.frames.map(f=>JSON.stringify(f)).join('\n')+'\n');
    }
    if(url.pathname==='/api/end'&&req.method==='POST'){
      const s=opAuth(req,url); if(!s) return json(res,403,{error:'auth'});
      try{s.phone&&s.phone.close()}catch(e){} sessions.delete(s.sid); return json(res,200,{ok:true});
    }
    const files={'/':'index.html','/index.html':'index.html','/g':'g.html','/g.html':'g.html','/analysis.js':'analysis.js'};
    const f=files[url.pathname];
    if(f&&req.method==='GET'){
      const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8'};
      res.writeHead(200,{'content-type':types[path.extname(f)],'cache-control':'no-store'});
      return res.end(fs.readFileSync(path.join(__dirname,'public',f)));
    }
    json(res,404,{error:'not found'});
  }catch(e){try{json(res,500,{error:'server'})}catch(_){}}
});
const wss=new WebSocketServer({noServer:true,maxPayload:MAXB});
srv.on('upgrade',(req,sock,head)=>{
  const url=new URL(req.url,'http://x'); const i=ip(req);
  if(url.pathname!=='/ws'||locked(i)){sock.destroy();return}
  const s=sessions.get(url.searchParams.get('sid')||'');
  if(!s||s.exp<Date.now()||!eq(url.searchParams.get('key')||'',s.key)){fail(i);sock.destroy();return}
  const role=url.searchParams.get('role')==='node'?'node':'phone';
  const nid=(url.searchParams.get('node')||'node').replace(/[^a-zA-Z0-9_-]/g,'').slice(0,16)||'node';
  wss.handleUpgrade(req,sock,head,ws=>{
    s.nodes=s.nodes||{};s.arm=s.arm||{};
    const src=role==='node'?nid:'phone';
    if(role==='node'){ if(s.nodes[nid]){try{s.nodes[nid].close()}catch(e){}} s.nodes[nid]=ws; }
    else { if(s.phone){try{s.phone.close()}catch(e){}} s.phone=ws; }
    push(s,{k:'gw',ev:src+' connected',src});
    ws.on('message',d=>{let m;try{m=JSON.parse(d.toString())}catch(e){return}
      if(!m||typeof m.k!=='string')return;
      if(m.k==='agent'&&role==='phone'){s.agent=!!m.on;push(s,{k:'agent',on:s.agent,src});return}
      if(m.k==='arm'){s.arm[src]=m.on?Date.now()+ARM_TTL:0;push(s,{k:'arm',on:!!m.on,until:s.arm[src],src,dev:String(m.dev||'').slice(0,24),t:Date.now()});return}
      delete m.n; delete m.at; m.src=src; push(s,m)});
    ws.on('close',()=>{ if(role==='node'){ if(s.nodes[nid]===ws){delete s.nodes[nid];s.arm[src]=0;push(s,{k:'gw',ev:src+' disconnected',src})} } else if(s.phone===ws){s.phone=null;s.arm.phone=0;s.agent=false;push(s,{k:'gw',ev:'phone disconnected',src})} });
    ws.on('error',()=>{});
  });
});
srv.listen(PORT,()=>console.log('relay on',PORT,'allow_write',ALLOW_WRITE));
