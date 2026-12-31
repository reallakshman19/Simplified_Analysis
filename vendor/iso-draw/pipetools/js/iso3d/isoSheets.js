/** Long-press Process Properties sheet & Support Assignment sheet for 3D Iso Draw. */
import { PRESSURE_AXIAL_BASIS_OPTIONS, applySegmentProcessProperties, resolveNodeDominantAxis } from '../../../src/iso3d/isoProcessAndSupportModel.js';
import {isoProcessDisplay,convertIsoProcessDraft,getIsoProcessDraft,setIsoProcessDraft,getIsoProcessCopy,editIsoProcessDraft,processDraftForApply} from './isoProcessDraft.js';
import { bindIsoProcessPainter, renderIsoProcessPainter } from './isoProcessPainter.js';
import { isoMaterialChoices, selectedIsoMaterialChoice } from './isoMaterialLoader.js';
import { isoUsesCaseInputs, renderIsoMemberAllowables } from './isoCaseInputViews.js';
import { assertIsoEditMode } from '../../../src/iso3d/isoEditGuard.js';
import { isoSupportPresentation } from '../../../src/iso3d/isoSupportPresentation.js';
import { renderIsoSupportPresets } from './isoSupportIcons.js';
import { renderIsoProcessMaps, bindIsoProcessMaps } from './isoPresentation.js';
import { drawingAxis } from '../../../src/iso3d/isoDrawingAxes.js';
import { renderIsoGapControls } from './isoGapControls.js';
import { bindIsoSupportActions } from './isoSupportActions.js';
import { renderIsoSupportPropertyFields } from './isoSupportPropertyFields.js';
import { markIsoField } from './isoSavedFields.js';
import { selectedIsoSegment, isoSupportNode } from './isoSelection.js';
import { ISO_PROCESS_DEFAULTS } from '../../../src/iso3d/isoProcessDefaults.js';
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const valOf = (v) => v == null ? '' : String(v);
export function renderProcessSheetHtml(iso) {
  const seg = selectedIsoSegment(iso.doc);
  if (!seg) return `<div class="iso-drawer-empty">Select a pipe or fitting to review its process inputs.</div>`;
  const m = seg.meta ?? {};
  const tUnit = iso.solverConfig?.tempUnit ?? 'F';
  const pUnit = iso.solverConfig?.pressureUnit ?? 'MPa';
  const draft=getIsoProcessDraft(iso,seg.id), display=key=>Object.hasOwn(draft,key)?draft[key]:isoProcessDisplay(key,m[key],{tempUnit:tUnit,pressureUnit:pUnit});
  const sec = iso.procSection ?? 'pt';
  const currentMaterial=draft.material??selectedIsoMaterialChoice(iso,seg);
  const materials=[...new Set(['','Carbon Steel','Austenitic Stainless Steel 18 Cr 8 Ni',...isoMaterialChoices(iso,seg),currentMaterial])];
  const installDefault = isoProcessDisplay('tInstall',iso.solverConfig?.tInstall ?? ISO_PROCESS_DEFAULTS.tInstall,{tempUnit:tUnit});
  const dis = iso.editMode === true ? '' : 'disabled';
  return `<div class="iso-sheet" data-iso-process-sheet="${esc(seg.id)}">
    <div class="iso-drawer-head">
      <div><strong>Process · ${esc(seg.id)}</strong> <span class="iso-pill">${iso.cascadeDownstream ? 'Cascade ON' : 'Single'}</span></div>
      <div class="iso-head-actions">
        <button type="button" class="iso-mini-btn ${iso.cascadeDownstream ? 'is-on' : ''}" data-iso-toggle-cascade>${iso.cascadeDownstream ? 'Cascade*' : 'Single'}</button>
        <button type="button" class="iso-mini-btn" data-iso-close-drawer>✕</button>
      </div>
    </div>
    <div class="iso-subtabs">
      <button type="button" class="iso-ax-btn ${sec === 'pt' ? 'active' : ''}" data-iso-proc-sec="pt">P &amp; T</button>
      <button type="button" class="iso-ax-btn ${sec === 'fluid' ? 'active' : ''}" data-iso-proc-sec="fluid">Fluid &amp; Insul</button>
      <button type="button" class="iso-ax-btn ${sec === 'wall' ? 'active' : ''}" data-iso-proc-sec="wall">Pressure design</button>
      <button type="button" class="iso-mini-btn" data-iso-unit="temp">°${esc(tUnit)}</button>
      <button type="button" class="iso-mini-btn" data-iso-unit="pressure">${esc(pUnit)}</button>
    </div>
    ${renderIsoProcessMaps(iso.overlay?.colorMode)}
    ${renderIsoProcessPainter(iso,seg.id)}
    <div class="iso-form-grid">
      <label data-sec="pt" ${sec !== 'pt' ? 'hidden' : ''}>T Operate (°${esc(tUnit)})<input type="number" step="any" data-proc="tOperate" value="${esc(valOf(display('tOperate')))}" placeholder="350"></label>
      <label data-sec="pt" ${sec !== 'pt' ? 'hidden' : ''}>T Install (°${esc(tUnit)})<input type="number" step="any" data-proc="tInstall" value="${esc(valOf(display('tInstall')))}" placeholder="${esc(installDefault)}">${m.tInstall==null?'<small>Default '+esc(installDefault)+' °'+esc(tUnit)+'</small>':''}</label>
      <label data-sec="pt" ${sec !== 'pt' ? 'hidden' : ''}>P Internal (${esc(pUnit)})<input type="number" step="any" min="0" data-proc="internalMPa" value="${esc(valOf(display('internalMPa')))}" placeholder="1.5"></label>
      ${renderIsoMemberAllowables(iso,seg,sec,display)}
      <label data-sec="${isoUsesCaseInputs(iso.solverMode,iso.solverConfig)?'wall':'pt'}" ${sec !== (isoUsesCaseInputs(iso.solverMode,iso.solverConfig)?'wall':'pt') ? 'hidden' : ''}>${isoUsesCaseInputs(iso.solverMode,iso.solverConfig)?'Pressure design allowable':'Allowable'} (MPa)<input type="number" step="any" min="0.1" data-proc="allowableMPa" value="${esc(valOf(display('allowableMPa')))}" placeholder="137.9"></label>
      <label data-sec="fluid" ${sec !== 'fluid' ? 'hidden' : ''}>Fluid kg/m³<input type="number" step="any" min="0" data-proc="fluidDensityKgM3" value="${esc(valOf(display('fluidDensityKgM3')))}" placeholder="1000"></label>
      <label data-sec="fluid" ${sec !== 'fluid' ? 'hidden' : ''}>Insul (mm)<input type="number" step="any" min="0" data-proc="insulationMm" value="${esc(valOf(display('insulationMm')))}" placeholder="50"></label>
      <label data-sec="fluid" ${sec !== 'fluid' ? 'hidden' : ''}>Insul kg/m³<input type="number" step="any" min="0" data-proc="insulationDensityKgM3" value="${esc(valOf(display('insulationDensityKgM3')))}" placeholder="120"></label>
      <label data-sec="fluid" ${sec !== 'fluid' ? 'hidden' : ''}>P Ext (${esc(pUnit)})<input type="number" step="any" min="0" data-proc="externalMPa" value="${esc(valOf(display('externalMPa')))}" placeholder="0"></label>
      <label data-sec="wall" ${sec !== 'wall' ? 'hidden' : ''}>Axial Basis<select data-proc="axialBasis">${PRESSURE_AXIAL_BASIS_OPTIONS.map((k) => `<option value="${k}" ${(display('axialBasis') || 'UNSPECIFIED') === k ? 'selected' : ''}>${k}</option>`).join('')}</select></label>
      <label data-sec="wall" ${sec !== 'wall' ? 'hidden' : ''}>Corrosion allowance (mm)<input type="number" step="any" min="0" data-proc="corrosionMm" value="${esc(valOf(display('corrosionMm')))}" placeholder="1.5"></label>
      <label data-sec="wall" ${sec !== 'wall' ? 'hidden' : ''}>Mill tolerance (%)<input type="number" step="any" min="0" max="99" data-proc="millTolerance" value="${esc(valOf(display('millTolerance')))}" placeholder="12.5"></label>
      <label data-sec="wall" ${sec !== 'wall' ? 'hidden' : ''}>Quality factor (E)<input type="number" step="0.01" min="0.01" max="1" data-proc="qualityFactor" value="${esc(valOf(display('qualityFactor')))}" placeholder="1.0"></label>
      <label data-sec="wall" ${sec !== 'wall' ? 'hidden' : ''}>Weld strength reduction factor (W)<input type="number" step="0.01" min="0.01" max="1" data-proc="weldStrengthFactor" value="${esc(valOf(display('weldStrengthFactor')))}" placeholder="1.0"></label>
      <label data-sec="wall" ${sec !== 'wall' ? 'hidden' : ''}>Pressure coefficient (Y)<input type="number" step="0.05" min="0.01" max="1" data-proc="coefficientY" value="${esc(valOf(display('coefficientY')))}" placeholder="0.4"></label>
      <label data-sec="wall" ${sec !== 'wall' ? 'hidden' : ''}>Pressure basis / code edition<input type="text" data-proc="source" value="${esc(valOf(display('source')))}" placeholder="Allowable and factors reference"></label>
      <label data-sec="wall" ${sec !== 'wall' ? 'hidden' : ''}>Material<select data-proc="material" ${dis}>
        ${materials.map(value=>`<option value="${esc(value)}" ${value===currentMaterial?'selected':''}>${esc(value||'Unassigned')}</option>`).join('')}
      </select></label>
    </div>
    <div class="iso-sheet-foot">
      <button type="button" class="iso-apply-btn" data-iso-apply-process ${dis}>Apply Process${iso.cascadeDownstream ? ' &amp; Cascade Downstream' : ''}</button>
    </div>
  </div>`;
}
export function renderSupportSheetHtml(iso) {
  const node = isoSupportNode(iso.doc);
  if (!node) return `<div class="iso-drawer-empty">No node selected for support assignment.</div>`;
  const proposal=iso.supportProposal?.segments===iso.doc.segments?iso.supportProposal:null;
  const propSeg=proposal&&iso.doc.segments.find(s=>s.id===proposal.segmentId),a=propSeg&&iso.doc.nodes.find(n=>n.id===propSeg.startNodeId),b=propSeg&&iso.doc.nodes.find(n=>n.id===propSeg.endNodeId);
  const deltas=a&&b?[Math.abs(a.x-b.x),Math.abs(a.y-b.y),Math.abs(a.z-b.z)]:null;
  const tangentAxis=deltas?['X','Y','Z'][deltas.indexOf(Math.max(...deltas))]:resolveNodeDominantAxis(iso.doc,node.id);
  const up = iso.drawingUpAxis ?? 'Z';
  const currentSupport = isoSupportPresentation(node, up, tangentAxis);
  const source=iso.doc.sourceMap?.graph;
  const stations=new Map(source?.anchors?.filter(a=>a.meta?.ciiStationId).map(a=>[a.id,String(a.meta.ciiStationId)]));
  const original=new Map();
  for(const support of source?.supports??[]){
    const station=stations.get(support.supportAnchorId);
    if(!station||!support.restraint?.ciiRestraintCode)continue;
    const rows=[support.restraint,...(support.restraint.additionalRestraints??[])];
    const description=rows.map(r=>[r.kind,r.direction,'#'+r.ciiRestraintCode].filter(Boolean).join(' ')).join(' + ');
    original.set(station,[original.get(station),support.componentId+' · '+description].filter(Boolean).join(' / '));
  }
  const sourceOnly=n=>isoSupportPresentation(n,up).kind==='FREE'&&original.get(String(n.meta?.ciiStationId));
  const native=sourceOnly(node);
  const springK = proposal?'':node.meta?.springs?.z ?? '';
  const unresolvedSpring = !proposal && node.meta?.unresolvedSourceSpring;
  const pipeSegs = iso.doc.segments.filter((s) => s.type !== 'VALVE' && s.type !== 'FLANGE');
  const splitTargetId = iso.doc.selectedSegmentId && pipeSegs.some((s) => s.id === iso.doc.selectedSegmentId) ? iso.doc.selectedSegmentId : pipeSegs.at(-1)?.id;
  const fracPct = Math.round((iso.splitFraction ?? 0.5) * 100);
  const dis = iso.editMode === true ? '' : 'disabled';
  return `<div class="iso-sheet" data-iso-support-sheet="${esc(node.id)}" data-tangent-axis="${tangentAxis}">
    <div class="iso-drawer-head">
      <div><strong>Support · ${esc(node.id)}</strong> <span class="iso-pill">Pipe ${drawingAxis(tangentAxis, up)}</span> <span class="iso-pill">${esc(currentSupport.label)}</span></div>
      <button type="button" class="iso-mini-btn" data-iso-close-drawer>✕</button>
    </div>
    ${native?`<div role="status" data-iso-native-restraint>CII ${esc(node.meta.ciiStationId)} · ${esc(native)} · Source only. No active sketch restraint.</div>`:''}
    ${proposal?`<div role="status">Proposed support at ${esc(proposal.segmentId)} · ${Math.round(proposal.fraction*100)}%. Select a preset to apply; <button type="button" class="iso-mini-btn" data-iso-cancel-support-proposal>Cancel</button></div>`:''}
    ${unresolvedSpring?`<div role="status">${esc(unresolvedSpring.id)} · UXML spring · ${esc(unresolvedSpring.direction)} direction · ${springK === '' ? 'Stiffness missing' : 'Stiffness entered for this sketch'}</div>`:''}
    <div class="iso-support-pick"><label>Node<select data-iso-sup-node>
      ${iso.doc.nodes.map(n => `<option value="${esc(n.id)}" ${n.id===node.id?'selected':''}>${esc(n.id)} · ${esc(sourceOnly(n)?'CII '+n.meta.ciiStationId+' · source only':isoSupportPresentation(n,up).name)}</option>`).join('')}
    </select></label></div>
    ${proposal ? '' : renderIsoGapControls(iso, node, currentSupport, dis)}
    ${renderIsoSupportPropertyFields(iso,node,currentSupport,proposal,dis)}
    ${renderIsoSupportPresets(tangentAxis, proposal ? null : currentSupport.kind, Boolean(dis), up)}
    ${pipeSegs.length ? `<details><summary>Split pipe to add a support</summary><div class="iso-slider-row">
      <select data-iso-split-seg aria-label="Segment to split">${pipeSegs.map((s) => `<option value="${esc(s.id)}" ${s.id === splitTargetId ? 'selected' : ''}>Split ${esc(s.id)}</option>`).join('')}</select>
      <input type="range" min="20" max="80" step="10" value="${fracPct}" data-iso-split-frac aria-label="Split fraction percent">
      <button type="button" class="iso-mini-btn" data-iso-apply-split ${dis}>+ @ ${fracPct}%</button>
    </div></details>` : ''}
  </div>`;
}
export function bindIsoSheets(host, state, onMutateDoc, rerender) {
  const procEl = host.querySelector('[data-iso-process-sheet]');
  if (procEl) {
    const segId = procEl.dataset.isoProcessSheet;
    const seg = state.iso3d.doc.segments.find(item=>item.id===segId);
    for (const field of procEl.querySelectorAll('[data-proc]')) {
      const key=field.dataset.proc, value=key==='material' && seg?selectedIsoMaterialChoice(state.iso3d,seg):seg?.meta?.[key];
      markIsoField(field,isoProcessDisplay(key,value,state.iso3d.solverConfig??{}));
    }
    bindIsoProcessMaps(procEl, state, rerender);
    bindIsoProcessPainter(procEl,state,rerender);
    procEl.querySelectorAll('[data-iso-proc-sec]').forEach((b) => b.addEventListener('click', () => {
      const nextSec = b.dataset.isoProcSec;
      state.iso3d = { ...state.iso3d, procSection: nextSec };
      procEl.querySelectorAll('[data-iso-proc-sec]').forEach((t) => t.classList.toggle('active', t.dataset.isoProcSec === nextSec));
      procEl.querySelectorAll('.iso-form-grid label[data-sec]').forEach((lbl) => { lbl.hidden = lbl.dataset.sec !== nextSec; });
    }));
    procEl.querySelectorAll('[data-proc]').forEach(el=>el.addEventListener('input',()=>editIsoProcessDraft(state,segId,el.dataset.proc,el.value)));
    procEl.querySelectorAll('[data-iso-unit]').forEach((b) => b.addEventListener('click', () => {
      const k = b.dataset.isoUnit, sc = state.iso3d.solverConfig ?? {};
      const next = k === 'temp' ? { tempUnit: sc.tempUnit === 'C' ? 'F' : 'C' }
        : { pressureUnit: sc.pressureUnit === 'MPa' ? 'bar' : sc.pressureUnit === 'bar' ? 'psi' : 'MPa' };
      const newUnits={...sc,...next};
      const copy=getIsoProcessCopy(state.iso3d,segId);
      const values=convertIsoProcessDraft(getIsoProcessDraft(state.iso3d,segId),sc,newUnits);
      for (const [key,value] of Object.entries(copy?.fields ?? {})) values[key]=isoProcessDisplay(key,value,newUnits);
      setIsoProcessDraft(state,segId,values,copy);
      state.iso3d = { ...state.iso3d, solverConfig:newUnits };
      rerender();
    }));
    procEl.querySelector('[data-iso-toggle-cascade]')?.addEventListener('click', () => { state.iso3d = { ...state.iso3d, cascadeDownstream: !state.iso3d.cascadeDownstream }; rerender(); });
    procEl.querySelector('[data-iso-apply-process]')?.addEventListener('click', () => {
      const g = assertIsoEditMode(state.iso3d, 'update process properties');
      if (!g.ok) { state.iso3d = { ...state.iso3d, errorBanner: g.error }; return rerender(); }
      const {values:payload,units}=processDraftForApply(state.iso3d,segId);
      if(!Object.keys(payload).length)return;
      const res = applySegmentProcessProperties(state.iso3d.doc, segId, payload, {
        cascade: state.iso3d.cascadeDownstream,
        units,
      });
      if (!res.ok) { state.iso3d = { ...state.iso3d, errorBanner: res.error }; rerender(); return; }
      state.iso3d={...state.iso3d,processDraft:null};
      onMutateDoc(res.doc, `Updated process on ${res.processUpdatedIds.join(', ')}`);
    });
  }
  if (host.querySelector('[data-iso-support-sheet]')) bindIsoProcessMaps(host,state,rerender);
  bindIsoSupportActions(host, state, onMutateDoc, rerender);
}
