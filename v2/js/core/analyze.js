// Protocol analysis (read-only over S.logs)
// Owner: Stream B. Classic script (shared global scope), see docs/ARCHITECTURE.md
"use strict";
/* ============ analysis ============ */
function analyze(){
  const by={};
  S.logs.filter(l=>(l.kind==='RX'||l.kind==='READ')&&l.hex).forEach(l=>{ (by[l.chr]=by[l.chr]||[]).push(l); });
  return Object.entries(by).map(([chr,arr])=>{
    const uniq={}; arr.forEach(l=>uniq[l.hex]=(uniq[l.hex]||0)+1);
    const lens={}; arr.forEach(l=>lens[l.len]=(lens[l.len]||0)+1);
    const topLen=+Object.entries(lens).sort((a,b)=>b[1]-a[1])[0][0];
    const same=arr.filter(l=>l.len===topLen).map(l=>l.hex.split(' '));
    let mask='';
    if(same.length>1) mask=same[0].map((_,i)=>same.every(r=>r[i]===same[0][i])?same[0][i]:'??').join(' ');
    // intervals
    const iv=[]; for(let i=1;i<arr.length;i++) iv.push(arr[i].t-arr[i-1].t);
    const avg=iv.length?Math.round(iv.reduce((a,b)=>a+b,0)/iv.length):null;
    const rep=Object.entries(uniq).filter(([,n])=>n>1).sort((a,b)=>b[1]-a[1]).slice(0,5);
    return {chr,total:arr.length,uniq:Object.keys(uniq).length,lens,mask,avg,rep,counter:detectCounter(same)};
  });
}
function detectCounter(rows){ if(rows.length<3) return ''; const out=[]; const n=rows[0].length; for(let i=0;i<n;i++){ const vals=rows.map(r=>parseInt(r[i],16)); let inc=0; for(let j=1;j<vals.length;j++) if(((vals[j]-vals[j-1])&255)===1) inc++; if(inc>=vals.length-1-Math.floor(vals.length/5)&&inc>1) out.push(i); } return out.length?'ייתכן מונה/רצף בבייט '+out.join(','):''; }
function diffHex(a,b){ const A=(a||'').split(' '),B=(b||'').split(' '); const n=Math.max(A.length,B.length); let o=''; for(let i=0;i<n;i++){ const x=A[i]||'--',y=B[i]||'--'; o+= x===y? x+' ' : '<span class="chg">'+y+'</span> '; } return o; }
