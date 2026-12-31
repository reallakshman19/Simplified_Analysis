import {shoeProposals,planShoes} from '../../../src/iso3d/isoShoeReview.js';
import {engineeringIssues} from '../../../src/iso3d/isoEngineeringIssues.js';

const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const numeric=(label,key,value)=>`<label>${label}<input type="number" step="any" min="0" required data-${key} value="${esc(value)}"></label>`;
// Only use an existing project convention if the matching boundaries agree.
function suggestion(doc,kind){
 const faces=doc.nodes.filter(n=>n.meta?.isoSupport?.preset===kind).flatMap(n=>n.meta?.contacts??[]);
 const values=(key,fallback)=>{
  const all=new Set(faces.map(f=>f[key]));
  const v=faces.length&&all.size===1?faces[0][key]:null;
  return Number.isFinite(v)&&v>=0?{v,from:'model'}:{v:fallback,from:'suggested'};
 };
 return {gap:values('gapMm',kind==='GUIDE'?3:0),mu:values('frictionCoefficient',0)};
}
function renderRow(row,i){
 const {host:h,sourceLine,kind,tag,point:p}=row;
 const conflict=h&&(!sourceLine||sourceLine!==h.line);
 const offset=h?.action==='Offset';
 const adjustable=h&&h.action!=='Reuse'&&kind!=='ANCHOR';
  const {gap,mu}=row.defaults;
 return `<tr data-row="${i}">
  <td><label><input aria-label="Include ${esc(tag)}" type="checkbox" data-include ${h?'checked':'disabled'}> ${esc(tag)}</label>
  <small>${esc(kind)}</small></td>
  <td>${p?esc([p.x,p.y,p.z].join(', ')):'—'}<small class="${conflict?'caution':''}">${esc(sourceLine||'?')} → ${esc(h?.line||'?')}${conflict?' · verify line':''}</small></td>
  <td>${h?esc(h.action+' '+h.id):esc(row.error)}
  ${offset?'<small>90° elbow · R '+esc(h.radius)+' mm · massless rigid arm</small>':''}
  ${h?.action==='Reuse'?'<small>Retain the existing boundary</small>':''}</td>
  <td>${offset?`<label>Attachment<select data-attachment><option value="midpoint">Elbow midpoint</option>
  <option value="inlet">Inlet tangent</option><option value="outlet">Outlet tangent</option></select></label>`:
  adjustable?`<details><summary>${kind==='GUIDE'?'±':'Z '}${gap.v} mm · μ ${mu.v} · Edit</summary>
  ${numeric(kind==='GUIDE'?'± gap mm · '+(h.axis==='Y'?'X':'Y'):'Rest gap mm · Z','gap',gap.v)}
  ${numeric('Friction μ','friction',mu.v)}<small>Gap from ${gap.from} values · friction from ${mu.from} values</small></details>`:'—'}</td>
 </tr>`;
}
export function openShoePopup(doc,apply,label='Apply mappings'){
 const rows=shoeProposals(doc);
 if(!rows.length)return;
 for(const row of rows)row.defaults=suggestion(doc,row.kind);
 const needsReview=r=>!r.host||!r.sourceLine||r.sourceLine!==r.host.line||r.host.action==='Offset';
 rows.sort((a,b)=>Number(needsReview(b))-Number(needsReview(a)));
 const dlg=document.createElement('dialog');
 dlg.className='iso-shoe-review';dlg.setAttribute('aria-label','Review SHOE restraints');
 dlg.innerHTML=`<style>
 .iso-shoe-review{width:min(1160px,95vw);height:90dvh;max-width:none;max-height:none;box-sizing:border-box;
 background:#102033;color:#eff7ff;border:1px solid #567493;border-radius:14px;padding:20px;font:14px/1.45 system-ui}
 .iso-shoe-review[open]{display:flex;flex-direction:column;gap:12px}
 .iso-shoe-review::backdrop{background:#020912d9}
 .iso-shoe-review h2,.iso-shoe-review p{margin:0}
 .iso-shoe-review small{display:block;color:#b9cbde}
 .iso-shoe-review .caution,.iso-shoe-review output{color:#ffcf89}
 .iso-shoe-review table{width:100%;text-align:left;border-collapse:collapse}
 .iso-shoe-review th{position:sticky;top:0;background:#213a55}
 .iso-shoe-review td,.iso-shoe-review th{padding:10px;border-bottom:1px solid #354960}
 .iso-shoe-review :is(input,select,button){color:inherit;background:#142e48;font:inherit;border:1px solid #6081a3;border-radius:6px;padding:6px}
 .iso-shoe-review input[type=number]{width:68px;margin:0 8px}
 .iso-shoe-review summary{cursor:pointer;color:#82deff}
 .iso-shoe-review button{cursor:pointer;padding:9px 14px}
 .iso-shoe-review button:last-child{background:#64cefc;color:#081829}
 .iso-shoe-review button:disabled{opacity:.45;cursor:default}
 .iso-shoe-review label{display:inline-flex;align-items:center;gap:6px}
 .iso-shoe-review .buttons{display:flex;gap:10px;flex-wrap:wrap;justify-content:end}
 </style>
 <h2>Review SHOE restraints</h2>
 <p>${rows.filter(r=>r.host).length} of ${rows.length} matched · ${rows.filter(needsReview).length} need attention first. Check line differences and attachments, then preview.</p>
 <small>Midpoint creates two arcs with a rigid offset. Verify bend factors. Open Edit to change a suggested gap or friction value.</small>
 <div style="overflow:auto;flex:1"><table><thead><tr><th>Source</th><th>XYZ mm · source → host</th>
 <th>Proposed change</th><th>Boundary inputs</th></tr></thead><tbody>${rows.map(renderRow).join('')}</tbody></table></div>
 <small>Unchecked records stay unresolved. Existing supports keep their values. Proposed gaps and friction are editable assumptions.</small>
 <output aria-live="polite"></output>
 <div class="buttons"><button data-cancel>Cancel</button><button data-preview>Preview mappings</button>
 <button data-apply disabled>${esc(label)}</button></div>`;
 const output=dlg.querySelector('output'),accept=dlg.querySelector('[data-apply]');
 let plan;
 function reset(){plan=null;accept.disabled=true;output.textContent='';}
 dlg.oninput=e=>{
  reset();
  const tr=e.target.closest('tr');
  const summary=tr?.querySelector('summary');
  if(summary)summary.textContent=(rows[tr.dataset.row].kind==='GUIDE'?'±':'Z ')+
   (tr.querySelector('[data-gap]').value||'?')+' mm · μ '+(tr.querySelector('[data-friction]').value||'?')+' · Edit';
 };
 dlg.onchange=reset;dlg.onkeydown=e=>e.stopPropagation();
 dlg.querySelector('[data-cancel]').onclick=()=>dlg.close();
 dlg.querySelector('[data-preview]').onclick=()=>{
  reset();
  try{
   const choices=Array.from(dlg.querySelectorAll('tr[data-row]')).filter(tr=>tr.querySelector('[data-include]').checked)
    .map(tr=>({issue:rows[tr.dataset.row].issue,attachment:tr.querySelector('select')?.value,
     gap:tr.querySelector('[data-gap]')?.valueAsNumber,friction:tr.querySelector('[data-friction]')?.valueAsNumber}));
   choices.sort((a,b)=>doc.exchangeRestraintIssues.indexOf(a.issue)-doc.exchangeRestraintIssues.indexOf(b.issue));
   plan=planShoes(doc,choices);
   output.textContent=plan.applied.length+' mapped · '+engineeringIssues(plan.doc).pending.length+' unresolved · '+
    plan.applied.map(a=>a.reason.split(' ')[0]+' → '+a.id).join(' · ');
   accept.disabled=false;
  }catch(e){output.textContent=e.message;}
 };
 accept.onclick=()=>{
  if(!plan)return;
  try{apply(plan.doc,plan.applied);dlg.close();}catch(e){output.textContent=e.message;}
 };
 dlg.onclose=()=>dlg.remove();document.body.append(dlg);dlg.showModal();
}
