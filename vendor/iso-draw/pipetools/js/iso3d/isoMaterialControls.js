import { ISO_MATERIAL_CODES, isoMaterialCode, isoMaterialEdit } from '../../../src/iso3d/isoMaterialLibrary.js';
import { planIsoTableEdit } from '../../../src/iso3d/isoModelTableEdit.js';
import { assertIsoEditMode } from '../../../src/iso3d/isoEditGuard.js';
import { isoSupportLinkEsc as esc } from './isoSupportFocus.js';
import { defaultIsoMaterialCode, isoMaterialChoices, isoMaterialPackStatus, matchLoadedIsoMaterial,
  retryIsoMaterialCodes, selectedIsoMaterialChoice } from './isoMaterialLoader.js';
import { invalidateIsoResults } from './isoSolveJob.js';

const option=(value,label,selected)=>`<option value="${esc(value)}"${value===selected?' selected':''}>${esc(label)}</option>`;

export function renderIsoMaterialControls(iso,seg) {
  const code=defaultIsoMaterialCode(iso), assigned=isoMaterialCode(seg,code);
  const status=isoMaterialPackStatus(code);
  const choices=isoMaterialChoices(iso,seg,code);
  const selected=selectedIsoMaterialChoice(iso,seg);
  const prompt=status==='LOADING'?'Loading grades…':status==='FAILED'?'Grades unavailable':'Choose a grade';
  const disabled=!iso.editMode||!choices.length;
  return `<fieldset class="iso-catalog-filters iso-material-controls"><legend>Analysis material · C2MAT</legend>
    <label>Default material data code<select data-iso-material-code>
      ${ISO_MATERIAL_CODES.map(key=>option(key,'Code '+key+(key==='3'?' · B31.3':''),code)).join('')}
    </select></label>
    <label>Grade<select data-iso-material-grade ${disabled?'disabled':''}>
      ${option('',prompt,selected)}${choices.map(value=>option(value,value,selected)).join('')}
    </select></label>
    <small data-iso-material-assigned>${esc(seg.id)} · ${seg.material?esc(selected||seg.material):'Material unassigned'}
      ${seg.meta?.materialCode!=null&&assigned!==code?` · Assigned code ${esc(assigned)}`:''}</small>
    ${status==='FAILED'?'<button type="button" class="iso-mini-btn" data-iso-material-retry>Retry material data</button>':''}
    <button type="button" class="iso-mini-btn" data-iso-apply-material ${disabled||!choices.includes(selected)?'disabled':''}>Apply material</button>
    <output data-iso-material-feedback role="alert"></output>
  </fieldset>`;
}

export function bindIsoMaterialControls(host,state,seg,onMutate,rerender) {
  const control=host.querySelector('[data-iso-material-code]');
  if (!control) return;
  const grade=host.querySelector('[data-iso-material-grade]');
  const apply=host.querySelector('[data-iso-apply-material]');
  const feedback=host.querySelector('[data-iso-material-feedback]');
  control.onchange=()=>{
    const value=control.value;
    if (!ISO_MATERIAL_CODES.includes(value)||value===defaultIsoMaterialCode(state.iso3d)) return;
    invalidateIsoResults(state);
    state.iso3d={...state.iso3d,solverConfig:{...state.iso3d.solverConfig,materialDataCode:value}};
    rerender();
    host.querySelector('[data-iso-material-code]')?.focus({preventScroll:true});
  };
  host.querySelector('[data-iso-material-retry]')?.addEventListener('click',()=>{
    invalidateIsoResults(state);
    retryIsoMaterialCodes(state,rerender);
  });
  grade.onchange=()=>{
    feedback.textContent='';
    apply.disabled=!grade.value||grade.disabled;
  };
  apply.onclick=()=>{
    const iso=state.iso3d, guard=assertIsoEditMode(iso,'assign material');
    if (!guard.ok) { feedback.textContent=guard.error; return; }
    const current=iso.doc.segments.find(piece=>piece.id===seg.id);
    if (!current||!grade.value) return;
    const code=defaultIsoMaterialCode(iso);
    const next=isoMaterialEdit(current,grade.value);
    if (next.meta.materialCode!==code||matchLoadedIsoMaterial(code,next).status!=='MAPPED') {
      feedback.textContent='This grade does not identify a unique record in the selected code.';
      return;
    }
    const result=planIsoTableEdit(iso.doc,{ids:[seg.id],kind:'material',values:{material:grade.value}});
    if (!result.ok) { feedback.textContent=result.error; return; }
    if (result.doc) onMutate(result.doc,`Assigned ${next.material} to ${seg.id}`);
  };
}
