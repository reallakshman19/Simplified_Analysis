import { describeSourceRestMapping,planSourceRestMapping } from '../../../src/iso3d/isoSourceRestMapping.js';
import { supportSideLabel } from '../../../src/iso3d/isoSupportClearances.js';
import { openIsoDrawer } from './isoPresentation.js';
import { tableText as esc } from './isoModelTableRows.js';
import { computeNtsNodePositions } from '../../../src/iso3d/isoNtsLayout.js';

const field = (name,label,value) => `<label>${esc(label)} <input name="${name}" type="number" min="0" step="any" inputmode="decimal" value="${esc(value)}"></label>`;
const label = { rest:'Rest',guide:'Guide',stop:'Line stop' };
export function restoreSourceRestForm(ui,iso) {
  const draft=iso.sourceRestDraft;
  if (!draft || ui.sourceRest || draft.nodes!==iso.doc.nodes || draft.segments!==iso.doc.segments || !iso.editMode) return;
  const basis=describeSourceRestMapping(iso.doc,draft.id);
  if (basis.ok) Object.assign(ui,{view:'restraints',open:true,sourceRest:{...draft,basis,excluded:[]}});
}

export function renderSourceRestForm(ui,iso) {
  const draft = ui.sourceRest;
  if (ui.view!=='restraints' || !iso.editMode || !draft || draft.nodes!==iso.doc.nodes || draft.segments!==iso.doc.segments) return '';
  const { basis,ids,excluded,values={} } = draft;
  const mode=values.mode ?? (basis.stiffness>0?'elastic':basis.node.meta?.isoSupport?.sourceSupportId?'ideal':'');
  return `<form class="iso-table-edit" data-iso-source-rest-form>
    <strong>Map restraint · ${esc(basis.record.id)}</strong>
    <small>Applies to ${esc([basis.record.id,...ids].join(', '))}${excluded.length ? ' · Excluded '+esc(excluded.join(', ')) : ''}</small>
    <div class="iso-form-grid">${field('friction','Friction μ',values.friction ?? basis.friction)}
      <label>Normal bearing<select name="mode"><option value="">Confirm bearing</option>
        <option value="ideal" ${mode==='ideal'?'selected':''}>Ideal bearing</option>
        <option value="elastic" ${mode==='elastic'?'selected':''}>Elastic bearing</option>
      </select></label>${field('stiffness','Normal stiffness (N/mm)',values.stiffness ?? basis.stiffness)}
    </div>
    ${basis.clearances.map(row=>`<fieldset><legend>${label[row.role]} · ${row.role==='rest'?'Global · One-way':'Pipe-relative · Two-way'}${basis.sourceGaps[row.role]>0 ? ' · Source gap '+esc(basis.sourceGaps[row.role])+' mm' : ''}</legend>
      <div class="iso-form-grid">${field(row.role+'Neg',supportSideLabel(row.axis,-1,iso.drawingUpAxis)+' clearance (mm)',values[row.role+'Neg'] ?? row.neg)}
      ${row.pos==='free'?'<small>'+supportSideLabel(row.axis,1,iso.drawingUpAxis)+' free to lift off</small>':field(row.role+'Pos',supportSideLabel(row.axis,1,iso.drawingUpAxis)+' clearance (mm)',values[row.role+'Pos'] ?? row.pos)}</div></fieldset>`).join('')}
    <output data-iso-source-rest-error role="alert"></output>
    <div class="iso-table-form-actions"><button class="iso-mini-btn" type="button" data-iso-cancel-source-rest>Cancel</button>
    <button class="iso-apply-btn" type="submit">Apply mapping</button></div>
  </form>`;
}

export function sourceRestAction(state,ui,button,row,rerender) {
  const data=button?.dataset;
  if (!data) return false;
  if (Object.hasOwn(data,'isoCancelSourceRest')) {
    ui.sourceRest=null;
    state.iso3d.sourceRestDraft=null;
  } else if (data.isoSourceRestFocus) {
    const iso=state.iso3d, xyz=row?.mapping?.xyz;
    if (!xyz) return true;
    const node=row.node;
    ui.open=false;
    ui.sourceRest=null;
    const ntsNode=node && iso.overlay.nts && computeNtsNodePositions(iso.doc).find(item=>item.id===node.id);
    const target=ntsNode?[ntsNode.x,ntsNode.y,ntsNode.z]:xyz;
    const doc=node ? {...iso.doc,selectedNodeId:node.id,selectedSegmentId:null} : iso.doc;
    state.iso3d=openIsoDrawer({...iso,sourceRestDraft:null,gestureDraft:null,doc,
      overlay:{...iso.overlay,nts:iso.overlay.nts && Boolean(ntsNode)},camera:{...iso.camera,target,panX:0,panY:0}},'support');
  } else if (data.isoSourceRestMap) {
    const iso=state.iso3d;
    if (!iso.editMode) return true;
    const basis=describeSourceRestMapping(iso.doc,data.isoSourceRestMap);
    if (!basis.ok) return true;
    const ids=[], excluded=[];
    const seen = new Set([basis.node.id]);
    for (const id of ui.marked) {
      if (id===basis.record.id) continue;
      const target=describeSourceRestMapping(iso.doc,id);
      if (!target.ok || target.shape!==basis.shape || seen.has(target.node.id)) excluded.push(id);
      else { ids.push(id); seen.add(target.node.id); }
    }
    ui.draft=null;
    state.iso3d.sourceRestDraft=null;
    ui.sourceRest={basis,ids,excluded,nodes:iso.doc.nodes,segments:iso.doc.segments};
  } else return false;
  rerender();
  return true;
}

export function bindSourceRestForm(panel,state,ui,commit) {
  const form = panel.querySelector('[data-iso-source-rest-form]');
  if (!form) return;
  form.oninput=()=>{
    const draft=ui.sourceRest;
    draft.values=Object.fromEntries(new FormData(form));
    state.iso3d.sourceRestDraft={id:draft.basis.record.id,ids:draft.ids,nodes:draft.nodes,segments:draft.segments,values:draft.values};
  };
  form.onsubmit=event=>{
    event.preventDefault();
    const { iso3d:iso } = state, draft=ui.sourceRest;
    if (!iso.editMode || !draft || draft.nodes!==iso.doc.nodes || draft.segments!==iso.doc.segments) return;
    const result=planSourceRestMapping(iso.doc,draft.basis.record.id,draft.ids,Object.fromEntries(new FormData(form)));
    if (!result.ok) { form.querySelector('output').textContent=result.error; return; }
    ui.sourceRest=null;
    state.iso3d=openIsoDrawer({...iso,sourceRestDraft:null},'support');
    commit(result.doc,'Mapped '+result.ids.join(', '));
  };
}
