import{Ho as e,Wo as t}from"./delt-start-B7I_15FR.js";var n=(e,t)=>Promise.race([new Promise(t=>t(e())),new Promise((e,n)=>{t=setTimeout(n,3e3)})]).finally(()=>clearTimeout(t)),r=`
.e2-print-sheet { display: none; }
@media print {
  @page { margin: 14mm; }
  body > *:not(.e2-print-sheet) { display: none !important; }
  .e2-print-sheet { display: block !important; background: #fff !important; color: #000 !important;
    font: 12pt/1.4 system-ui, -apple-system, 'Segoe UI', sans-serif; }
  .e2-print-sheet h1 { font-size: 18pt; margin: 0 0 2mm; }
  .e2-print-sheet h2 { font-size: 13pt; margin: 6mm 0 2mm; border-bottom: 1px solid #000; break-after: avoid; }
  .e2-print-sheet ul { list-style: none; padding: 0; margin: 0; }
  .e2-print-sheet li { display: flex; gap: 3mm; align-items: baseline; padding: 1.2mm 0; break-inside: avoid; }
  .e2-print-sheet .boks { flex: 0 0 4mm; height: 4mm; border: 1px solid #000; }
}`;function i(n){let r=new Map(e.map(e=>[e,[]]));for(let e of Array.isArray(n)?n:[])typeof e?.text!=`string`||!e.text.trim()||r.get(t(e.name)).push(e.text.trim());return[...r].filter(([,e])=>e.length).map(([e,t])=>({afdeling:e,lines:t}))}function a({title:e=`Indkøbsliste`,subtitle:t=``,items:n=[]}={},a=globalThis.window){let o=a?.document,s=i(n);if(!o?.body||typeof a.print!=`function`||!s.length)return!1;for(let e of[...o.body.querySelectorAll(`.e2-print-sheet`)])e.remove();let c=o.head||o.body;if(![...c.querySelectorAll(`style`)].some(e=>e.getAttribute(`id`)===`e2-print-css`)){let e=o.createElement(`style`);e.setAttribute(`id`,`e2-print-css`),e.textContent=r,c.append(e)}let l=o.createElement(`section`);l.setAttribute(`class`,`e2-print-sheet`),l.setAttribute(`aria-hidden`,`true`);let u=(e,t,n,r)=>{let i=o.createElement(t);return n!==void 0&&(i.textContent=n),r&&i.setAttribute(`class`,r),e.append(i),i};u(l,`h1`,e),t&&u(l,`p`,t);for(let e of s){u(l,`h2`,e.afdeling);let t=u(l,`ul`);for(let n of e.lines){let e=u(t,`li`);u(e,`span`,void 0,`boks`),u(e,`span`,n)}}o.body.append(l);let d=()=>{l.remove(),a.removeEventListener?.(`afterprint`,d)};a.addEventListener?.(`afterprint`,d);try{a.print()}catch{return d(),!1}return!0}export{n,a as t};