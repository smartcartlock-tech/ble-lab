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
const srv=http.createServer(async(req,res)=>{
  try{
    const url=new URL(req.url,'http://x');
    res.setHeader('x-content-type-options','nosniff');res.setHeader('referrer-policy','no-referrer');
    if(url.pathname==='/health'){return json(res,200,{ok:true,sessions:sessions.size})}
    if(url.pathname==='/api/session'&&req.method==='POST'){
      gc(); if(sessions.size>=MAXS) return json(res,429,{error:'too many sessions'});
      const i=ip(req); const sid=rnd(4), code=String(crypto.randomInt(0,1e6)).padStart(6,'0'), key=rnd(24);
      const s={sid,code,key,exp:Date.now()+TTL,n:0,frames:[],phone:null,created:Date.now()};
      sessions.set(sid,s); return json(res,200,{sid,code,key,expires:s.exp,allow_write:ALLOW_WRITE});
    }
    if(url.pathname==='/api/frames'){
      const s=opAuth(req,url); if(!s) return json(res,403,{error:'auth'});
      const since=+url.searchParams.get('since')||0;
      return json(res,200,{frames:s.frames.filter(f=>f.n>since).slice(0,2000),last:s.n,phone:!!s.phone,nodes:Object.keys(s.nodes||{}),expires:s.exp,armed:!!(s.arm&&s.arm.phone>Date.now()),arm:s.arm||{},writes:s.writes||0,allow_write:ALLOW_WRITE});
    }
    if(url.pathname==='/api/op'&&req.method==='POST'){
      const s=opAuth(req,url); if(!s) return json(res,403,{error:'auth'});
      let m; try{m=JSON.parse(await body(req))}catch(e){return json(res,400,{error:'json'})}
      if(!m||typeof m.type!=='string') return json(res,400,{error:'type'});
      if(WOPS.has(m.type)){
        if(!ALLOW_WRITE) return json(res,403,{error:'writes disabled on this relay (ALLOW_WRITE off)'});
        const tgt=(typeof m.node==='string'&&m.node)?m.node:'phone';
        if(!s.arm||!s.arm[tgt]||s.arm[tgt]<Date.now()) return json(res,403,{error:'not armed: the device owner must arm writes on the device ('+tgt+')'});
        if((s.writes||0)>=MAXW) return json(res,403,{error:'write limit reached for this session'});
        const hx=String(m.hex||'').trim().toLowerCase();
        if(!/^([0-9a-f]{2})( [0-9a-f]{2})*$/.test(hx)||hx.split(' ').length>MAXHEX) return json(res,400,{error:'hex must be 1-'+MAXHEX+' bytes like "aa 01"'});
        if(typeof m.reason!=='string'||m.reason.trim().length<3) return json(res,400,{error:'reason required (shown to the phone owner)'});
        m.hex=hx; m.reason=m.reason.slice(0,200); m.chr=String(m.chr||'').toLowerCase(); m.mode=m.mode==='wnr'?'wnr':'resp';
        s.writes=(s.writes||0)+1;
      }
      if(!OPS.has(m.type)&&!WOPS.has(m.type)) return json(res,400,{error:'unknown op'});
      const target=(typeof m.node==='string'&&m.node)?(s.nodes&&s.nodes[m.node]):s.phone;
      if(!target) return json(res,409,{error:(m.node?'node '+m.node:'phone')+' not connected'});
      m.id=m.id||rnd(4); target.send(JSON.stringify(m)); push(s,{k:'op',op:m});
      return json(res,200,{ok:true,id:m.id});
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
      if(m.k==='arm'){s.arm[src]=m.on?Date.now()+ARM_TTL:0;push(s,{k:'arm',on:!!m.on,until:s.arm[src],src,dev:String(m.dev||'').slice(0,24),t:Date.now()});return}
      delete m.n; delete m.at; m.src=src; push(s,m)});
    ws.on('close',()=>{ if(role==='node'){ if(s.nodes[nid]===ws){delete s.nodes[nid];s.arm[src]=0;push(s,{k:'gw',ev:src+' disconnected',src})} } else if(s.phone===ws){s.phone=null;s.arm.phone=0;push(s,{k:'gw',ev:'phone disconnected',src})} });
    ws.on('error',()=>{});
  });
});
srv.listen(PORT,()=>console.log('relay on',PORT,'allow_write',ALLOW_WRITE));
