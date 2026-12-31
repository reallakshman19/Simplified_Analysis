/** Contextual PipeSpec filters, results and downstream propagation. */

import { buildPrimaryReadout } from '../mobileDialModel.js';
import { isoSavedAttr } from './isoSavedFields.js';
import { renderIsoCatalogFilters, bindIsoCatalogFilters } from './isoCatalogFilters.js';
import { filterPipeSpecRows, filterValue, getRowSubtype } from '../pipespecFilters.js';
import { assignCatalogRowToSegment, applyManualSectionToSegment } from '../../../src/iso3d/isoCatalogBinding.js';
import { resolveSegmentOverlayInfo } from '../../../src/iso3d/isoOverlayModes.js';
import { renderIsoMemberInputBasis } from './isoInputBasisView.js';
import { pushIsoHistory } from '../../../src/iso3d/isoRouteModel.js';
import { assertIsoEditMode } from '../../../src/iso3d/isoEditGuard.js';
import { dbFamilyForIsoType, ensureIsoCatalogForSegment } from './isoCatalogLoader.js';
import { mountQuickOdSchDials, renderQuickOdSchDialsHtml } from './isoInputDials.js';
import { currentIsoPlacement, isoCatalogContext, isoDownstreamCatalogTargets, isoCatalogTarget, isoFlangeCatalogFacts, rememberIsoCatalogChoice } from './isoCatalogContext.js';
import { beginIsoComponentTool, beginIsoPlacement, pickIsoPlacementRow } from './isoPlacementControls.js';
import { openIsoCatalogGesture } from './isoGestureEditor.js';
import { formatIsoFittingGeometry } from './isoCanvasGestureActions.js';
import { ISO_INLINE_COMPONENTS } from '../../../src/iso3d/isoRouteEdits.js';
import { bindIsoDesignationControls, renderIsoLineProperties, renderIsoNodeProperties } from './isoDesignationControls.js';
import { bindIsoMaterialControls, renderIsoMaterialControls } from './isoMaterialControls.js';

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const visibleRowsCache=new WeakMap();
function cachedViewRows(rows,filters,editOn){
  // Editing or non-literal filter input follows the unmodified evaluation.
  if(editOn||!Array.isArray(rows)||!rows.length||!filters||
    Object.getPrototypeOf(filters)!==Object.prototype||
    Object.values(filters).some(x=>x!==null&&x!==undefined&&(!['string','number','boolean'].includes(typeof x)||typeof x==='number'&&!Number.isFinite(x))))
    return filterPipeSpecRows(rows,filters);
  const key=JSON.stringify(Object.entries(filters).sort(([a],[b])=>a.localeCompare(b)));
  let cache=visibleRowsCache.get(rows);if(!cache){cache=new Map();visibleRowsCache.set(rows,cache);}
  if(cache.has(key))return cache.get(key);
  const filtered=filterPipeSpecRows(rows,filters);
  if(cache.size>=12)cache.delete(cache.keys().next().value);
  cache.set(key,filtered);return filtered;
}
export function renderIsoSpecDrawerHtml(iso) {
  if (currentIsoPlacement(iso)?.compact) return '<div class="iso-drawer-empty">Choose a fitting on the canvas.</div>';
  const seg = isoCatalogTarget(iso);
  if (!seg) {
    const drawing = iso.doc.segments.length
      ? 'Select a pipe or fitting to see its properties.'
      : iso.editMode ? 'Use Extend route to draw the first leg.' : 'Start drawing to add the first leg.';
    return renderIsoNodeProperties(iso) || `<div class="iso-drawer-empty">${drawing}</div>`;
  }
  const draft = currentIsoPlacement(iso), context = isoCatalogContext(iso, seg), basis = context.valveFace?.valve ?? seg;
  if (context.type==='RIGID' && !draft) return `<div class="iso-spec-drawer">
    <div class="iso-drawer-head"><strong>${esc(seg.id)} · ${esc(seg.meta?.customRigidName || 'Rigid')}</strong><button type="button" class="iso-mini-btn" data-iso-close-drawer aria-label="Close properties">✕</button></div>
    ${renderIsoMemberInputBasis(seg)}${renderIsoLineProperties(iso,seg)}${renderIsoMaterialControls(iso,seg)}
    <button type="button" class="iso-mini-btn" data-iso-edit-in-table="section" ${iso.editMode?'':'disabled'}>Edit rigid in table</button>
  </div>`;
  const m = basis.meta ?? {};
  const attachment = iso.doc.nodes.find(node => node.meta?.branchFitting?.branchSegmentId === seg.id && node.meta.branchFitting.catalogRowId);
  const od = m.pipe?.od_mm ?? basis.diameter ?? '';
  const wt = m.pipe?.wall_mm ?? basis.thickness ?? '';
  const sch = m.schedule ?? '';
  const section=iso.sectionDraft?.id===seg.id && iso.sectionDraft.segments===iso.doc.segments ? iso.sectionDraft.values : {};
  const downIds = isoDownstreamCatalogTargets(iso.doc, seg.id);
  const expectedFamily = dbFamilyForIsoType(context.type);
  const familyMismatch = iso.catalog.family !== expectedFamily || iso.catalog.contextKey !== context.key;
  const rows = familyMismatch ? [] : (iso.catalog.rows ?? []);
  const filtered = cachedViewRows(rows, iso.catalog.filters ?? {}, iso.editMode);
  const previewRows = filtered.slice(0, 20);
  const showConvertBar = !draft && seg.type === 'PIPE' && iso.drawToolArmed && iso.drawType !== 'PIPE';
  const inline = ISO_INLINE_COMPONENTS.includes(iso.drawType);
  const editOn = iso.editMode === true;
  const dis = editOn ? '' : 'disabled';
  const wallCheck = resolveSegmentOverlayInfo(basis,iso.doc,null,'wall');

  const loading = iso.catalog.loading || familyMismatch;
  const renderRow = r => {
    const facts = context.type==='FLANGE' ? isoFlangeCatalogFacts(r) : buildPrimaryReadout(r).slice(0, 2).map((p) => `${p.label}:${p.value}`).join(' · ');
    const active = (draft?.row?.id ?? m.catalogRowId) === r.id;
    const schedule = filterValue(r,'schedule'), rating = filterValue(r,'pressureRating');
    const spec = [schedule && `Sch ${schedule}`, r.classRating && `CL ${r.classRating}`, rating && `Rating ${rating}`, context.type==='PIPE' && r.material].filter(Boolean).join(' · ');
    return `<div class="iso-catalog-row-wrap"><button type="button" class="iso-catalog-chip ${active ? 'is-active' : ''}" data-iso-pick-row="${esc(r.id)}" ${dis}>
      <span>${esc(r.subtype || r.componentType)} · ${esc(r.nps || (r.largeNps ? `${r.largeNps}×${r.smallNps}` : ''))}" ${esc(spec)}</span>
      <small>${esc(facts)}</small>
    </button>${/ELBOW|TEE|CAP|BLIND/.test(String(r.subtype || r.componentType).toUpperCase()) && iso.doc.selectedNodeId ? `<button type="button" class="iso-mini-btn iso-carve-chip" data-iso-fit-node-row="${esc(r.id)}" ${dis}>Fit @ ${esc(iso.doc.selectedNodeId)}</button>` : ''}</div>`;
  };

  return `<div class="iso-spec-drawer" data-iso-spec-drawer>
    <div class="iso-drawer-head">
      <div><strong>${draft ? `${esc(draft.type)} for ${esc(draft.segmentId ?? draft.nodeId)}` : `${esc(seg.id)} · ${esc(seg.type)}`}</strong>
        ${attachment && !draft ? `<span class="iso-pill">${esc(attachment.meta.branchFitting.subtype ?? 'Olet')} at ${esc(attachment.id)}</span>` : ''}
        <span class="iso-pill">${od && wt ? `${od} × ${wt} mm${sch ? ` (Sch ${sch})` : ''}` : 'Unassigned OD/Wall'}</span>
        ${wallCheck ? `<span class="iso-pill" title="${esc(wallCheck.readout)}">Code wall · ${esc(wallCheck.readout.includes('Set ') ? 'Inputs needed' : wallCheck.readout)}</span>` : ''}
      </div>
      <div class="iso-head-actions">
        <button type="button" class="iso-mini-btn ${iso.cascadeDownstream ? 'is-on' : ''}" data-iso-toggle-cascade aria-pressed="${iso.cascadeDownstream}">${iso.cascadeDownstream ? `Cascade +${downIds.length}*` : 'Selected Only'}</button>
        <button type="button" class="iso-mini-btn ${m.manualLock ? 'is-warn' : ''}" data-iso-toggle-lock ${dis}>${m.manualLock ? 'Locked' : 'Unlock'}</button>
        <button type="button" class="iso-mini-btn" data-iso-close-drawer>✕</button>
      </div>
    </div>

    ${iso.gestureDimensions === seg.id ? `<div class="iso-edit-sec" data-iso-fitting-geometry><strong>Fitting geometry</strong>${formatIsoFittingGeometry(seg).map(([label,value])=>`<div>${esc(label)} · ${esc(value)}</div>`).join('')}<small>Choose a compatible fitting below. Branch and bend direction follow the connected pipe geometry.</small></div>` : ''}
    ${draft ? `<p class="iso-muted">${context.valveFace ? `Match ${esc(context.valveFace.valve.id)}${context.valveFace.rating ? ` · Class ${esc(context.valveFace.rating)}` : ''}${context.valveFace.facing ? ` · ${esc(context.valveFace.facing)}` : ''}. ` : context.sizeSource ? `Size from ${esc(context.sizeSource.id)}. ` : ''}Choose a row to preview placement.</p>` : `${renderIsoMemberInputBasis(seg)}
    <div class="iso-manual-row">
      <label title="Mouse-wheel scrolls standard NPS OD">OD (mm) ⇅<input type="number" step="0.1" min="1" data-iso-spec-od value="${esc(section.od ?? od)}" placeholder="219.08"${isoSavedAttr(od)}></label>
      <label title="Mouse-wheel steps Wall">Wall (mm)<input type="number" step="0.01" min="0.5" data-iso-spec-wt value="${esc(section.wt ?? wt)}" placeholder="8.18"${isoSavedAttr(wt)}></label>
      <label title="Mouse-wheel scrolls ASME Schedule">Sch ⇅<input type="text" data-iso-spec-sch value="${esc(section.sch ?? sch)}" placeholder="40"${isoSavedAttr(sch)}></label>
      <button type="button" class="iso-apply-btn" data-iso-apply-manual-spec ${dis}>Set section</button>
    </div>
    ${renderIsoLineProperties(iso,seg)}
    <button type="button" class="iso-mini-btn" data-iso-edit-in-table="section" ${dis}>Edit in Table</button>
    ${renderQuickOdSchDialsHtml()}`}
    ${showConvertBar ? `<div class="iso-convert-bar"><button type="button" class="iso-mini-btn" data-iso-convert-seg="inline" ${dis}>${inline ? 'Place' : 'Fit at node'} ${esc(iso.drawType)}</button>${inline ? ` <button type="button" class="iso-mini-btn" data-iso-convert-seg="replace" ${dis}>Resize &amp; replace ${esc(seg.id)}</button>` : ''}</div>` : ''}

    <div class="iso-catalog-picker" aria-label="PipeSpec catalogue">
      ${renderIsoCatalogFilters(rows,iso.catalog.filters,!iso.editMode)}
      ${draft?'':renderIsoMaterialControls(iso,seg)}
      <div class="iso-match-count">${loading ? `Loading ${esc(expectedFamily)}…` : `${filtered.length} matches`}</div>
      <div class="iso-spec-rows">
        ${previewRows.slice(0,4).map(renderRow).join('')}
        ${previewRows.length>4 ? `<details data-iso-catalog-more="${esc(context.key)}"><summary>More matches</summary>${previewRows.slice(4).map(renderRow).join('')}
          ${filtered.length>previewRows.length?'<small>Choose a size or specification to narrow the results.</small>':''}</details>` : ''}
        ${!loading && !previewRows.length ? `<span class="iso-muted">No matching catalogue rows${iso.catalog.filters.classRating ? ` for Class ${esc(iso.catalog.filters.classRating)}` : ''}.</span>` : ''}
      </div>
    </div>
  </div>`;
}

export function mountAndBindIsoSpecDrawer(host, state, getSeg, onMutateDoc, rerender) {
  const iso = state.iso3d;
  if (currentIsoPlacement(iso)?.compact) return;
  const seg = getSeg();
  if (!host) return;
  bindIsoDesignationControls(host,state,seg,onMutateDoc,rerender);
  if (!seg) return;
  bindIsoMaterialControls(host,state,seg,onMutateDoc,rerender);
  const sectionInputs=['od','wt','sch'];
  for (const key of sectionInputs) host.querySelector(`[data-iso-spec-${key}]`)?.addEventListener('input',()=>{
    const current=state.iso3d;
    if (!current.editMode) return;
    const values=Object.fromEntries(sectionInputs.map(field=>[field,host.querySelector(`[data-iso-spec-${field}]`).value]));
    state.iso3d={...current,sectionDraft:{id:seg.id,segments:current.doc.segments,values}};
  });

  host.querySelectorAll('[data-iso-convert-seg]').forEach((b) => b.addEventListener('click', () => {
    beginIsoComponentTool(state, seg, rerender, b.dataset.isoConvertSeg === 'replace' ? 'replace' : 'centre');
  }));

  host.querySelector('[data-iso-toggle-cascade]')?.addEventListener('click', () => {
    state.iso3d = { ...state.iso3d, cascadeDownstream: !state.iso3d.cascadeDownstream };
    rerender();
  });

  host.querySelector('[data-iso-toggle-lock]')?.addEventListener('click', () => {
    const base = pushIsoHistory(state.iso3d.doc);
    const segments = base.segments.map((s) => (s.id === seg.id ? { ...s, meta: { ...s.meta, manualLock: !s.meta?.manualLock } } : s));
    onMutateDoc({ ...base, segments }, null);
  });

  host.querySelector('[data-iso-apply-manual-spec]')?.addEventListener('click', () => {
    const odMm = host.querySelector('[data-iso-spec-od]')?.value;
    const wallMm = host.querySelector('[data-iso-spec-wt]')?.value;
    const schedule = host.querySelector('[data-iso-spec-sch]')?.value;
    const res = applyManualSectionToSegment(state.iso3d.doc, seg.id, { odMm, wallMm, schedule }, { cascade: state.iso3d.cascadeDownstream });
    if (!res.ok) { state.iso3d = { ...state.iso3d, errorBanner: res.error }; rerender(); return; }
    state.iso3d={...state.iso3d,sectionDraft:null};
    onMutateDoc(res.doc, `Set OD ${odMm} × ${wallMm} mm on ${res.updatedSegmentIds.join(', ')}`);
  });

  const context = isoCatalogContext(iso, seg);
  if (context.type==='RIGID' && !currentIsoPlacement(iso)) return;
  if (iso.catalog.family !== dbFamilyForIsoType(context.type) || iso.catalog.contextKey !== context.key) {
    if (!iso.catalog.loading) void ensureIsoCatalogForSegment(state, context.type, rerender);
    return;
  }

  const rows = iso.catalog.rows ?? [];
  bindIsoCatalogFilters(host,state,rows,context.type,rerender);
  mountQuickOdSchDials(host, { seg, iso, pipeRows: state.iso3d.catalog.pipeRows });

  host.querySelectorAll('[data-iso-fit-node-row]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const row = rows.find((r) => r.id === btn.dataset.isoFitNodeRow);
      const nid = state.iso3d.doc.selectedNodeId ?? state.iso3d.doc.activeNodeId;
      if (!row || !nid) return;
      const st = String(getRowSubtype(row)).toUpperCase();
      const type = st.includes('ELBOW') ? 'ELBOW' : st.includes('TEE') ? 'TEE' : st.includes('BLIND') ? 'FLANGE' : 'CAP';
      const draft=currentIsoPlacement(state.iso3d);
      if (draft?.kind==='node' && draft.nodeId===nid && draft.type===type) return pickIsoPlacementRow(state,seg,row,rerender);
      beginIsoPlacement(state, { kind:'node', type, nodeId:nid, row }, rerender);
    });
  });

  host.querySelectorAll('[data-iso-pick-row]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const row = rows.find((r) => r.id === btn.dataset.isoPickRow);
      if (!row) return;
      if (!assertIsoEditMode(state.iso3d, 'choose component').ok) return;
      if (!currentIsoPlacement(state.iso3d) && openIsoCatalogGesture(state,seg,row,rerender) || pickIsoPlacementRow(state, seg, row, rerender)) return;
      const res = assignCatalogRowToSegment(state.iso3d.doc, seg.id, row, {
        cascade: state.iso3d.cascadeDownstream,
        pipeRows: state.iso3d.catalog.pipeRows,
      });
      if (!res.ok) { state.iso3d = { ...state.iso3d, errorBanner: res.error }; rerender(); return; }
      state.iso3d = rememberIsoCatalogChoice(state.iso3d, seg.type, { subtype:getRowSubtype(row), placedSubtype:getRowSubtype(row), classRating:row.classRating, pressureRating:row.pressureRating });
      const msg = `Applied ${row.nps ?? ''} ${row.schedule ? `Sch ${row.schedule}` : ''} -> updated ${res.updatedSegmentIds.join(', ')}${res.warnings?.length ? ` (${res.warnings[0]})` : ''}`;
      onMutateDoc(res.doc, msg);
    });
  });
}
