import { applyNodeSupport, resolveNodeDominantAxis, SUPPORT_PRESET_TYPES } from '../../../src/iso3d/isoSupportModel.js';
import { isoSavedAttr } from './isoSavedFields.js';
import { defaultSupportClearances } from '../../../src/iso3d/isoSupportClearances.js';
import { isoSupportPresentation } from '../../../src/iso3d/isoSupportPresentation.js';
import { isoVerticalSupport } from '../../../src/iso3d/isoVerticalSupport.js';
import { bindIsoGapControls, readIsoGapRows, renderIsoGapControls } from './isoGapControls.js';
import { hasDesktopHud } from './isoDesktopHud.js';
import { drawingAxis } from '../../../src/iso3d/isoDrawingAxes.js';

const names = { ANCHOR:'Anchor', FREE:'No support', REST:'Rest', VERTICAL:'Hold down', GUIDE:'Guide', STOP:'Line stop', PIN:'Pin', SPRING:'Spring', FRICTION_SHOE:'Friction shoe' };
const baseTypes = Object.keys(names).filter(kind => kind !== 'FREE');
const name = kind => names[kind] ?? (kind==='GUIDE_STOP'?'Guide + Line stop':isoVerticalSupport(kind)?.label ?? kind);

function parts(kind) {
  const vert = isoVerticalSupport(kind);
  if (vert) return [vert.liftOff ? 'REST' : 'VERTICAL', ...(vert.guide ? ['GUIDE'] : []), ...(vert.stop ? ['STOP'] : [])];
  if (kind === 'GUIDE_STOP') return ['GUIDE','STOP'];
  return kind === 'FREE' ? [] : [kind];
}


function presetFor(list) {
  if (list.length < 2) return list[0] ?? 'FREE';
  if (list.some(kind => !['REST','VERTICAL','GUIDE','STOP'].includes(kind))) return null;
  const vertical = list.includes('REST') ? 'REST' : list.includes('VERTICAL') ? 'HOLD_DOWN' : '';
  return [vertical, list.includes('GUIDE') && 'GUIDE', list.includes('STOP') && 'STOP'].filter(Boolean).join('_');
}

export function isoSupportGesturePlan(iso, draft) {
  const node = iso.doc.nodes.find(n => n.id === draft.id);
  if (!node) return null;
  const tangent = resolveNodeDominantAxis(iso.doc,node.id);
  const existing = isoSupportPresentation(node,iso.drawingUpAxis,tangent);
  const list = parts(existing.kind);
  const role = { REST:'rest', VERTICAL:'rest', GUIDE:'guide', STOP:'stop' };
  const remove = draft.kind === 'removeSupport';
  const add = draft.kind === 'addSupport';
  const choices = remove ? list : add ? baseTypes : [...new Set([existing.kind,...SUPPORT_PRESET_TYPES])].filter(k => k !== 'FREE');
  const choice = draft.choice ?? (remove ? list.find(k => role[k] === draft.role) ?? list[0] : add ? list.length ? (list.includes('GUIDE') ? 'STOP' : 'GUIDE') : 'REST' : existing.kind);
  const combination = remove ? list.filter(k => k !== choice) : [...list,choice];
  const duplicate = add && (list.includes(choice) || list.some(k => role[choice] && role[k] === role[choice]));
  const kind = add || remove ? presetFor(combination) : choice;
  const axis = draft.axis ?? (existing.kind === 'FREE' ? tangent : existing.axis);
  const preserve = row => (!add || row.role !== role[choice]) && (!remove || row.role !== role[choice]);
  const rows = defaultSupportClearances(kind,axis,kind === existing.kind && existing.rows.some(r=>r.role==='guide'&&r.axis==='Z')).map(row => {
    const old = existing.rows.find(r => r.role === row.role && r.axis === row.axis);
    return old && preserve(row) ? old : row;
  });
  const unconfirmedGaps = existing.unconfirmedGaps.filter(g => rows.some(row => row.role === g.role && preserve(row)));
  const overlap = add && kind && role[choice] && !rows.some(r=>r.role === role[choice]);
  const error = duplicate ? `${name(choice)} already exists on ${node.id}. Open Edit restraint to change it.`
    : !kind || overlap ? `These restraints cannot share ${node.id} with the selected axes.` : null;
  return { node, existing, choices, choice, kind, axis, rows, unconfirmedGaps, error, name:name(choice), remove };
}

export function isoSupportDraftPresentation(iso, nodeId) {
  const draft = iso.gestureDraft;
  if (draft?.id!==nodeId || draft.nodes!==iso.doc.nodes || draft.segments!==iso.doc.segments
      || !['editSupport','addSupport','removeSupport'].includes(draft.kind)) return null;
  if (draft.compact && !draft.previewAxis) return null;
  const plan = isoSupportGesturePlan(iso,draft.compact ? {...draft,axis:draft.previewAxis} : draft);
  if (!plan || plan.error) return null;
  const gapDraft=iso.supportGapDraft;
  const rows=gapDraft?.key===`${nodeId}:${plan.kind}` ? gapDraft.rows : plan.rows;
  if (rows.some(row=>[row.neg,row.pos].some(value=>Number.isNaN(value) || value<0))) return null;
  return { kind:plan.kind, label:plan.name, color:'#38bdf8', rows, unconfirmedGaps: gapDraft ? [] : plan.unconfirmedGaps };
}

export function renderIsoSupportGesture(iso, draft, escape) {
  const plan = isoSupportGesturePlan(iso, draft);
  if (!plan?.choices.length) return '<p>No restraint at this node.</p>';
  const { node, existing, choices, choice, axis, rows, unconfirmedGaps, kind, error, remove } = plan;
  const normal = node.meta?.contacts?.find(c => c.normalStiffnessNPerMm)?.normalStiffnessNPerMm ?? '';
  const k = node.meta?.springs?.z ?? '';
  const gaps = !remove && !error ? renderIsoGapControls(iso,node,{ kind,rows,unconfirmedGaps },false,{commitButton:false}) : '';
  const expandedGaps = hasDesktopHud() && rows.length > 1;
  const inputs = draft.supportInputs ?? {};
  const action = remove ? 'Remove restraint' : draft.kind === 'addSupport' ? 'Add restraint' : 'Apply restraint';
  const quick=draft.bubble && !remove ? '<div class="iso-support-quick" aria-label="Restraint shortcuts">'+
    ['REST','GUIDE','STOP','ANCHOR'].filter(key=>choices.includes(key)).map(key=>'<button type="button" class="iso-mini-btn" data-iso-support-quick="'+key+'" aria-pressed="'+(choice===key)+'">'+escape(name(key))+'</button>').join('')+
    (draft.kind==='editSupport'?'<button type="button" class="iso-mini-btn" data-iso-support-add-another>Add restraint</button>':'')+'</div>' : '';
  return `${quick}<small class="iso-support-existing">Existing on ${escape(node.id)} · ${escape(existing.label)}${expandedGaps ? ' · Edit gap sides in Details' : ''}</small>
    <div class="iso-form-grid"><label>${remove ? 'Restraint to remove' : 'Restraint type'}<select data-iso-gesture-support-choice>${choices.map(key=>`<option value="${key}" ${choice===key?'selected':''}>${escape(name(key))}</option>`).join('')}</select></label>
    ${remove || !rows.some(row=>row.role!=='rest') ? '' : `<label>Pipe axis<select data-iso-gesture-support-axis ${draft.kind==='addSupport' && existing.kind!=='FREE' && existing.rows.some(r=>r.role!=='rest') ? 'disabled' : ''}>${['X','Y','Z'].map(a=>`<option value="${a}" ${axis===a?'selected':''}>${drawingAxis(a,iso.drawingUpAxis)}</option>`).join('')}</select></label>`}</div>
    ${error ? `<p role="alert">${escape(error)}</p>` : ''}
    ${expandedGaps ? '' : gaps}
    ${!remove && !error && (rows.length || kind==='SPRING' || kind==='FRICTION_SHOE') ? `<div class="iso-form-grid">
      ${kind==='SPRING'?`<label>Spring rate (N/mm)<input type="number" inputmode="decimal" data-iso-gesture-spring value="${escape(inputs.spring ?? k)}"${isoSavedAttr(k)}></label>`:''}
      ${kind==='FRICTION_SHOE'?`<label>Friction μ<input type="number" inputmode="decimal" data-iso-gesture-friction value="${escape(inputs.friction ?? node.meta?.contacts?.[0]?.frictionCoefficient ?? .3)}"${isoSavedAttr(existing.kind===kind?node.meta?.contacts?.[0]?.frictionCoefficient:null)}></label><label>Gap (mm)<input type="number" inputmode="decimal" data-iso-gesture-shoe value="${escape(inputs.shoe ?? node.meta?.contacts?.[0]?.gapMm ?? 0)}"${isoSavedAttr(existing.kind===kind?node.meta?.contacts?.[0]?.gapMm:null)}></label>`:''}
      </div>`:''}
    <div data-iso-hud-extra>
      ${expandedGaps ? gaps : ''}
      ${!remove && !error && (rows.length || kind==='FRICTION_SHOE') ? `<div class="iso-form-grid"><label>Normal stiffness (N/mm)<input type="number" inputmode="decimal" data-iso-gesture-normal value="${escape(inputs.normal ?? normal)}"${isoSavedAttr(existing.kind===kind?normal:null)}></label></div>` : ''}
    </div>
    <button class="iso-apply-btn iso-support-submit" type="submit" ${!remove && rows.length ? 'data-iso-apply-gaps' : ''} ${error?'disabled':''}>${action}</button>`;
}

export function applyIsoSupportGesturePlan(iso,plan,rows,inputs={},confirmGaps=false) {
  const original = plan.node.meta?.isoSupport;
  const contact = plan.node.meta?.contacts?.find(c=>c.normalStiffnessNPerMm);
  const unconfirmedGaps = confirmGaps ? plan.unconfirmedGaps.filter(g=>!rows.some(r=>r.role===g.role&&r.neg!==null&&r.pos!==null)) : plan.unconfirmedGaps;
  return applyNodeSupport(iso.doc, plan.node.id, { preset:plan.kind,tangentAxis:plan.axis,
    clearances:rows.length ? rows : undefined,unconfirmedGaps,
    stiffnessNPerMm:inputs.spring,gapMm:inputs.shoe,frictionCoefficient:inputs.friction,
    normalStiffnessNPerMm:inputs.normal ?? contact?.normalStiffnessNPerMm,
    supportCatalogId:original?.supportCatalogId,supportLabel:original?.supportLabel });
}

export function bindIsoSupportGesture(form, state, commit, rerender, redraw) {
  const gaps = form.querySelector('[data-iso-gap-controls]');
  const submit = form.querySelector('button[type="submit"]');
  const input = key => form.querySelector(`[data-iso-gesture-${key}]`);
  const read = key => input(key)?.value;
  form.querySelectorAll('[data-iso-support-quick]').forEach(button=>button.onclick=()=>{
    const select=input('support-choice');
    select.value=button.dataset.isoSupportQuick;
    select.dispatchEvent(new Event('change'));
  });
  form.querySelector('[data-iso-support-add-another]')?.addEventListener('click',()=>{
    const iso=state.iso3d, draft=iso.gestureDraft;
    if (!iso.editMode || draft?.kind!=='editSupport' || draft.nodes!==iso.doc.nodes || draft.segments!==iso.doc.segments) return;
    state.iso3d={ ...iso,supportGapDraft:null,gestureDraft:{...draft,kind:'addSupport',choice:undefined,supportInputs:undefined} };
    rerender();
  });
  for (const key of ['spring','friction','shoe','normal']) input(key)?.addEventListener('input',event=>{
    const iso=state.iso3d, draft=iso.gestureDraft;
    state.iso3d = { ...iso, gestureDraft:{ ...draft, recover:true, supportInputs:{ ...draft.supportInputs, [key]:event.target.value } } };
  });
  form.querySelectorAll('[data-iso-gesture-support-choice],[data-iso-gesture-support-axis]').forEach(select=>select.addEventListener('change',()=>{
    const axis = read('support-axis') || state.iso3d.gestureDraft.axis;
    state.iso3d = { ...state.iso3d, supportGapDraft:null, gestureDraft:{ ...state.iso3d.gestureDraft, recover:true, choice:read('support-choice'), axis, supportInputs:undefined } };
    rerender();
  }));
  const apply = () => {
    const iso = state.iso3d, draft = iso.gestureDraft;
    if (!draft || !iso.editMode || draft.nodes !== iso.doc.nodes || draft.segments !== iso.doc.segments) return;
    const plan = isoSupportGesturePlan(iso,draft);
    if (!plan || plan.error) return;
    const rows = plan.remove ? plan.rows : gaps ? readIsoGapRows(gaps) : [];
    const inputs = Object.fromEntries(['spring','shoe','friction','normal'].map(key=>[key,draft.supportInputs?.[key] ?? read(key)]));
    const result = applyIsoSupportGesturePlan(iso,plan,rows,inputs,true);
    if (!result.ok) { form.querySelector('[data-iso-gesture-error]').textContent = result.error; return; }
    commit(result.doc, `${plan.remove ? 'Removed' : 'Applied'} ${plan.name} at ${plan.node.id}`);
  };
  bindIsoGapControls(form,state,apply,rows=>{
    const invalid = rows.some(row=>[row.neg,row.pos].some(value=>Number.isNaN(value) || value<0));
    if (submit) submit.disabled = invalid;
    redraw?.();
    form.querySelector('[data-iso-gesture-error]').textContent = invalid ? 'Enter a nonnegative gap, Free, or Unset.' : '';
  });
  form.addEventListener('submit',event=>{ event.preventDefault(); apply(); });
}
