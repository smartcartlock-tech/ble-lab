// App shell: nav and render loop. Screens come from registerScreen().
// Owner: shell (step 0, frozen). Do not edit; add screens via registerScreen().
"use strict";
function renderNav(){ $('#nav').innerHTML=Screens.map(x=>`<button class="${S.tab===x.key?'on':''}" onclick="go('${x.key}')"><b>${x.icon}</b>${x.label}</button>`).join(''); }
function go(t){ S.tab=t; render(); window.scrollTo(0,0); }
function render(){
  renderNav();
  const conn = S.server&&S.dev&&S.dev.gatt.connected;
  $('#hdot').className='dot'+(conn?' on':''); $('#hsub').textContent = conn? 'מחובר: '+(S.dev.name||S.dev.id.slice(0,8)) : (S.dev?'נבחר: '+(S.dev.name||S.dev.id.slice(0,8)):'לא מחובר');
  $('#hdisc').style.display=conn?'':'none';
  const sc=Screens.find(x=>x.key===S.tab)||Screens[0];
  $('#main').innerHTML=sc.view();
  if(sc.after) sc.after();
}
render();
