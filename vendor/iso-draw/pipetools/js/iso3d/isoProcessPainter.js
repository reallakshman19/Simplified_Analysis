import { clearIsoCanvasAction } from './isoCanvasGestureActions.js';
import { getIsoProcessCopy, getIsoProcessDraft, isoProcessDisplay, setIsoProcessDraft } from './isoProcessDraft.js';
import { PRESSURE_AXIAL_BASIS_OPTIONS } from '../../../src/iso3d/isoProcessAndSupportModel.js';

const numericFields=[
  'tOperate','tInstall','internalMPa','externalMPa','allowableMPa','fluidDensityKgM3','insulationMm',
  'insulationDensityKgM3','corrosionMm','millTolerance','qualityFactor','weldStrengthFactor','coefficientY',
];
const esc=value=>String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

export function currentIsoProcessPick(iso) {
  const pick=iso.processPick;
  return pick && iso.editMode && iso.activeDrawer==='process' && pick.target===iso.doc.selectedSegmentId &&
    pick.segments===iso.doc.segments ? pick : null;
}

export function renderIsoProcessPainter(iso,id) {
  const active=Boolean(currentIsoProcessPick(iso)), copy=getIsoProcessCopy(iso,id);
  return `<div class="iso-subtabs iso-process-actions">
    <button type="button" class="iso-mini-btn" data-iso-process-pick aria-pressed="${active}" ${iso.editMode?'':'disabled'}>${active?'Cancel pick':'Pick from selected element'}</button>
    <button type="button" class="iso-mini-btn" data-iso-edit-in-table="process-sheet" ${iso.editMode?'':'disabled'}>Edit in Table</button>
    ${copy && !active ? `<small role="status">Picked from ${esc(copy.sourceId)}. Review and apply.</small>` : ''}
  </div>`;
}

export function bindIsoProcessPainter(sheet,state,rerender) {
  sheet.querySelector('[data-iso-process-pick]')?.addEventListener('click',()=>{
    const iso=state.iso3d, target=iso.doc.selectedSegmentId;
    if (!iso.editMode || !target) return;
    if (currentIsoProcessPick(iso)) {
      state.iso3d={...iso,processPick:null,infoBanner:null};
      rerender();
      return;
    }
    const canvas=sheet.closest('[data-iso3d-workbench]')?.querySelector('#iso3d-canvas-host');
    canvas?._isoCancelPendingTap?.();
    state.iso3d={...clearIsoCanvasAction(iso),activeDrawer:'process',toolMode:'PICK',
      errorBanner:null,infoBanner:`Select a source element for ${target}.`,processPick:{target,segments:iso.doc.segments}};
    rerender();
    canvas?.focus({preventScroll:true});
  });
}

export function pickIsoProcessInputs(state,hit,rerender) {
  const iso=state.iso3d, pick=currentIsoProcessPick(iso);
  if (!pick) return false;
  const source=hit?.seg && iso.doc.segments.find(seg=>seg.id===hit.seg.id && seg.id!==pick.target);
  const fields={};
  const meta=source?.meta ?? {};
  for (const key of numericFields) {
    const value=meta[key];
    if ((typeof value==='number' || typeof value==='string' && value.trim()) && Number.isFinite(Number(value))) fields[key]=Number(value);
  }
  if (PRESSURE_AXIAL_BASIS_OPTIONS.includes(meta.axialBasis)) fields.axialBasis=meta.axialBasis;
  if (typeof meta.source==='string' && meta.source.trim()) fields.source=meta.source;
  if (!Object.keys(fields).length) {
    state.iso3d={...iso,infoBanner:source?`${source.id} has no process inputs. Select another element.`:`Select a different pipe or fitting for ${pick.target}.`};
  } else {
    const values=Object.fromEntries(Object.entries(fields).map(([key,value])=>[key,isoProcessDisplay(key,value,iso.solverConfig ?? {})]));
    const pending={...getIsoProcessDraft(iso,pick.target)};
    for (const key of Object.keys(getIsoProcessCopy(iso,pick.target)?.fields ?? {})) delete pending[key];
    setIsoProcessDraft(state,pick.target,{...pending,...values},{sourceId:source.id,fields});
    state.iso3d={...state.iso3d,processPick:null,infoBanner:`Process inputs picked from ${source.id} for ${pick.target}.`};
  }
  rerender();
  return true;
}
