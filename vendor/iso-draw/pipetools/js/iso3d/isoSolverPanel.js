import {renderCiiOperatingVector,bindCiiOperatingVector} from './isoCiiOperatingVectorView.js';
import {renderCiiBilinearW,bindCiiBilinearW} from './isoCiiBilinearWReferenceView.js';
import {renderIsoCyclicBilinear,bindIsoCyclicBilinear} from './isoCyclicBilinearView.js';
import {renderCiiWContactPeer,bindCiiWContactPeer} from './isoCiiWContactReferenceView.js';
import {renderCiiWhReference,bindCiiWhReference} from './isoCiiWhReferenceView.js';
import { renderIsoRustPanel,bindIsoRustPanel } from './isoRustPanel.js';
import { rustSelected,rustReady } from './isoRustOptions.js';
import { isoMaterialLoading, isoMaterialSolverConfig } from './isoMaterialLoader.js';
import { serializeIsoCanvasSvg } from './isoSvgDownload.js';
import {buildIsoResultCsv,buildIsoResultJson,caseBasis} from './isoResultReceipt.js';
import { renderIsoSolveInputBasis } from './isoInputBasisView.js';
import { SPATIAL_PATHS } from '../../../src/iso3d/isoContactControls.js';
import { contactFailures } from './isoContactRecovery.js';
import { ISO3D_UI_SOLVER_MODES, isIsoUiSolverMode } from './isoUiModes.js';
import { evaluateIsoReadiness } from '../../../src/iso3d/isoSolverReadiness.js';
import { downloadIsoCaseProject, downloadIsoExchange, hasIsoCaseInputs } from './isoExchangeDownload.js';
import { cancelIsoSolveJob, startIsoSolveJob, invalidateIsoResults } from './isoSolveJob.js';
import {flexAnimId, bindSolverOverlays} from './isoSolverOverlays.js';
import { modalCheckHtml, pressurePillHtml } from './isoPressureCheckView.js';
import { closeIsoDrawer, openIsoDrawer } from './isoPresentation.js';
import { selectIsoCanvasTarget } from './isoCanvasGestureActions.js';
import { bindIsoCaseControls, renderIsoCaseInputViews } from './isoCaseInputViews.js';
import { renderIsoCaseResultTables, renderIsoCaseSelector, renderLegacyIsoResultTables } from './isoCaseResultViews.js';
import { bindIsoSupportIssueLinks, isoSupportLinkEsc as esc, renderIsoSupportIssueList } from './isoSupportFocus.js';
import { renderIsoBulkFixPanel } from './isoBulkFixPanel.js';
import { bindIsoContactSettings, renderIsoContactBasis, renderIsoContactFailure, renderIsoContactSettings } from './isoContactSettingsView.js';
import { renderIsoContactAnalysis, renderIsoOperatingScreen } from './isoSolveAssessmentView.js';
function readinessPill(ok, label, target) {
  return `<button type="button" class="iso-req-pill ${ok ? 'is-ok' : 'is-miss'}" data-iso-fix="${target}">${ok ? '✓' : '!'} ${label}</button>`;
}
export function renderIsoSolverPanelHtml(iso) {
  const ready = evaluateIsoReadiness(iso.doc, iso.solverMode, isoMaterialSolverConfig(iso));
  const ck = ready.checklist;
  const res = iso.job?.result;
  const fresh=iso.job?.status==='DONE';
  const running = iso.job?.status === 'RUNNING';
  const materialLoading=isoMaterialLoading(iso);
  const canSolve = rustSelected(iso) ? rustReady(iso) : !materialLoading && ready.ready && isIsoUiSolverMode(iso.solverMode);
  const blockers = ready.blockers;
  const spatial=iso.solverMode==='spatial-frame-3d',path=iso.solverConfig?.spatialPath??'STATIC';
  const failed=contactFailures(iso.job).length>0;
  return `<div class="iso-solver-panel" data-iso-solver-panel>
    <div class="iso-drawer-head">
      <div><strong>Isolated 3D Solvers</strong> <span class="iso-pill">${esc(ready.resolvedSolverId)}</span></div>
      <button type="button" class="iso-mini-btn" data-iso-close-drawer>✕</button>
    </div>
    ${rustSelected(iso)?'<p>Current drawing / existing solver readiness (separate from the named cold reference).</p>':''}
    <div class="iso-readiness-strip" aria-label="Required solver settings">
      ${readinessPill(ck.geometryOk, 'Route', 'draw')}
      ${readinessPill(ck.specsOk, 'OD & Wall', 'spec')}
      ${readinessPill(ck.supportsOk, `Supports (${iso.doc.nodes.filter((n) => n.restraint && n.restraint !== 'FREE' || n.meta?.contacts?.length || Object.keys(n.meta?.springs ?? {}).length).length})`, 'support')}
      ${readinessPill(ck.thermalOk, 'T Operate', 'process')}
      ${readinessPill(ck.pressureOk, 'Pressure', 'process')}
      ${readinessPill(ck.allowableOk, 'Allowable', 'process')}
    </div>
    ${materialLoading?'<p role="status">Loading material library for this model…</p>':''}
    ${iso.solverModeNotice ? `<p role="status">${esc(iso.solverModeNotice)}</p>` : ''}
    ${iso.livePreview ? `<div role="status">Screening preview · ${esc(iso.livePreview.solverId)}. Run Check for current reported results.</div>` : ''}
    ${ready.warnings?.length ? `<details class="iso-warn-box"><summary>${ready.warnings.length} input notices</summary><ul>${renderIsoSupportIssueList(ready.warnings,ready.supportLinks)}</ul></details>`:''}
    ${blockers.length ? `<details class="iso-warn-box"><summary>${blockers.length} issues block solving</summary><ul>${renderIsoSupportIssueList(blockers,ready.supportLinks)}</ul></details>` : ''}
    ${(blockers.length||iso.job?.status==='ERROR'||iso.job?.raw?.contactFailure||['FAILED','PARTIAL'].includes(iso.job?.raw?.status))?'<button type="button" class="iso-mini-btn" data-engineering-repair>Resolve in Engineering Table</button>':''}
    ${renderIsoBulkFixPanel(iso)}
    ${renderCiiWhReference(iso)}
    ${renderCiiWContactPeer(iso)}
    ${renderCiiBilinearW(iso)}
    ${renderIsoCyclicBilinear(iso)}
    ${renderCiiOperatingVector(iso)}

    ${renderIsoRustPanel(iso)}
    ${!rustSelected(iso)?`<div class="iso-solver-controls" role="group" aria-label="Analysis mode">
      ${['AUTO','spatial-frame-3d'].map(id=>`<button type="button" data-analysis-mode="${id}" aria-pressed="${iso.solverMode===id}" class="${iso.solverMode===id?'iso-apply-btn':'iso-mini-btn'}">${ISO3D_UI_SOLVER_MODES.find(m=>m.id===id).label}</button>`).join('')}
    </div>
    ${spatial?`<label>Spatial load path <select data-spatial-path>${SPATIAL_PATHS.map(([id,label])=>`<option value="${id}" ${path===id?'selected':''}>${label}</option>`).join('')}</select></label>
      <p>${path==='CYCLE'?'Thermal strain factors 0 → 1 → 0 → '+esc(iso.solverConfig?.reverseThermalFactor??-0.1)+' → 1. Mechanical loads held after SUS. Diagnostic only.':path==='REPLAY'?'Same case definitions, support history settings and companion checks as Auto.':'Single frame with the configured loads and any explicit load stages.'}</p>`:
      iso.solverMode==='AUTO'?`<p>${ready.resolvedSolverId==='piping-load-cases'?'Combined check · '+(iso.solverConfig?.contactBasis==='INDEPENDENT'?'independent cases':'sustained to operating'):'Screening only · full frame needs stable supports'}</p>`:''}
    ${ck.contactsCount?`<p>Friction ${iso.solverConfig?.contactFriction===false?'disabled':ready.baseSettings.contacts.filter(c=>c.frictionCoefficient>0).length+' / '+ck.contactsCount+' contacts with μ > 0'}${iso.solverConfig?.contactSustainedFriction===false&&(!spatial||path!=='STATIC')?' · disabled during initial SUS':''}</p>`:''}
    <details ${!spatial&&iso.solverMode!=='AUTO'?'open':''}><summary>All methods and screening</summary>
      <select data-iso-solver-select aria-label="Select 3D Iso Solver">
        ${ISO3D_UI_SOLVER_MODES.map((m) => {
          const tag = ready.modeAvailability?.[m.id]?.tag;
          return `<option value="${m.id}" ${iso.solverMode === m.id ? 'selected' : ''}>${esc(tag ? m.label + ' [' + tag + ']' : m.label)}</option>`;
        }).join('')}
      </select>
    </details>`:''}
    <div class="iso-solver-controls">
      ${running
        ? `<button type="button" class="iso-cancel-btn" data-iso-cancel-solve>Cancel</button>`
        : `<button type="button" class="iso-apply-btn" data-iso-run-solve ${canSolve ? '' : 'disabled'}>${rustSelected(iso)?'Solve reviewed cold reference':'Solve Isolated'}</button>`}
      <button type="button" class="iso-mini-btn ${iso.overlay.heatmap ? 'is-on' : ''}" data-iso-overlay="heatmap">Stress</button>
      <button type="button" class="iso-mini-btn ${iso.overlay.displaced ? 'is-on' : ''}" data-iso-overlay="displaced">Displ</button>
      <button type="button" class="iso-mini-btn ${iso.overlay.reactions ? 'is-on' : ''}" data-iso-overlay="reactions" title="Toggle support load and reaction vectors">Supports</button>
      <button type="button" class="iso-mini-btn" data-iso-cycle-scale title="Cycle deflection scale">${(iso.overlay.dispScaleMode ?? 'auto') === 'auto' ? '×Auto' : `×${iso.overlay.dispScaleMode}`}</button>
    </div>
    ${renderIsoContactSettings(iso)}${renderIsoCaseSelector(iso.job)}${rustSelected(iso)?'':renderIsoCaseInputViews(iso)}
    ${fresh&&iso.job.raw?.contactAnalysis?`<div class="${failed?'iso-warn-box':'iso-solver-controls'}">
      ${failed?'<b>Contact equilibrium incomplete</b>':''}
      ${failed||iso.solverConfig?.contactFriction!==false?`<button type="button" class="iso-mini-btn" data-contact-review>${failed?'Review convergence':'Friction sensitivity'}</button>`:''}</div>`:''}
    ${res ? `<div class="iso-result-summary">
      <div role="status">${fresh ? `Current · ${esc(res.solverId??iso.job.solverId)} · ${esc(iso.job.identity?.inputFingerprint??'')}` : `STALE / ${esc(iso.job.status)} · prior result, not valid for current inputs`}</div>
      <div>${esc([caseBasis(iso.job),renderIsoContactBasis(iso.job)||res.contactBasis,res.governingSegmentId].filter(Boolean).join(' · '))}</div>
      ${renderIsoSolveInputBasis(iso.job)}
      <div class="iso-kpi-row">
        <div><span>Status</span><strong>${fresh ? res.status==='PARTIAL' ? (res.maxRatio>1?'Limit exceeded · partial coverage':'Partial results') : res.status==='SCREENING_ONLY' ? 'Screening only' : esc(res.status) : 'STALE'}</strong></div>
        <div><span>Max Disp</span><strong>${res.maxDispMm != null ? `${res.maxDispMm.toFixed(2)} mm` : '—'}</strong></div>
        <div><span>Max Stress</span><strong>${res.maxStressMPa != null ? `${res.maxStressMPa.toFixed(1)} MPa${res.governingSegmentId ? ` (${esc(res.governingSegmentId)})` : ''}` : '—'}</strong></div>
        <div><span>Ratio</span><strong>${res.maxRatio != null ? res.maxRatio.toFixed(3) : '—'}</strong></div>
      </div>
      ${renderIsoContactAnalysis(iso.job)}
      ${renderIsoOperatingScreen(iso.job)}
      ${(iso.overlay.displaced && Object.keys(res.nodeDisplacements ?? {}).length) ? `<div class="iso-flex-bar">
        <button type="button" class="iso-mini-btn" data-iso-animate-flex>${flexAnimId ? '❚❚ Stop' : '▶ Flex'}</button>
        <input type="range" min="0" max="100" value="${Math.round((iso.overlay.dispPhase ?? 1) * 100)}" data-iso-flex-slider aria-label="Deflection phase percent">
        <span data-iso-flex-pct>${Math.round((iso.overlay.dispPhase ?? 1) * 100)}%</span>
      </div>` : ''}
      ${(res.modalCheck || res.pressureDesign) ? `<div class="iso-combined-pills">
        ${modalCheckHtml(res)}
        ${pressurePillHtml(res.pressureDesign)}
      </div>` : ''}
      ${renderIsoContactFailure(iso.job,fresh)}
      ${res.caseId?renderIsoCaseResultTables(iso,res,fresh):renderLegacyIsoResultTables(iso,res,fresh)}
      ${res.warnings?.length ? `<details class="iso-warns-details"><summary>Solver Notes (${res.warnings.length})</summary>${res.warnings.map((w) => `<p>${esc(w)}</p>`).join('')}</details>` : ''}
    </div>` : ''}

    <div class="iso-sheet-foot">
      <button type="button" class="iso-mini-btn" data-iso-export-svg>Export ISO SVG</button>
      <button type="button" class="iso-mini-btn" data-iso-export-uxml>Export UXML</button>
      ${hasIsoCaseInputs(iso.doc)?'<button type="button" class="iso-mini-btn" data-iso-export-case-project>Export ISO project UXML</button>':''}
      <button type="button" class="iso-mini-btn" data-iso-export-json>Export Model JSON</button>
      <button type="button" class="iso-mini-btn" data-iso-export-results ${res?'':'disabled'}>Results JSON</button>
      <button type="button" class="iso-mini-btn" data-iso-export-csv ${res?'':'disabled'}>Results CSV</button>
    </div>
  </div>`;
}

export function downloadText(filename, content, mime) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 500);
}

export function bindIsoSolverPanel(host, state, rerender, onMutate) {
  bindIsoCaseControls(host,state,onMutate,rerender); bindIsoSupportIssueLinks(host,state,rerender);
  bindIsoContactSettings(host,state,rerender);
  bindCiiWhReference(host,state,rerender,downloadText);
  bindCiiWContactPeer(host,state,rerender,downloadText);
  bindCiiBilinearW(host,state,rerender,downloadText);
  bindIsoCyclicBilinear(host,state,rerender,downloadText);
  bindCiiOperatingVector(host,state,rerender,downloadText);
  bindIsoRustPanel(host,state,rerender,downloadText);
  for(const button of host.querySelectorAll('[data-analysis-mode]'))button.onclick=()=>{
    if(state.iso3d.solverMode===button.dataset.analysisMode)return;
    invalidateIsoResults(state);
    state.iso3d={...state.iso3d,solverMode:button.dataset.analysisMode,solverModeNotice:null};
    rerender();
  };
  host.querySelector('[data-spatial-path]')?.addEventListener('change',e=>{
    invalidateIsoResults(state);
    state.iso3d={...state.iso3d,solverConfig:{...state.iso3d.solverConfig,spatialPath:e.target.value}};
    rerender();
  });
  host.querySelector('[data-iso-solver-select]')?.addEventListener('change', (e) => {
    if (!isIsoUiSolverMode(e.target.value)) return;
    invalidateIsoResults(state);
    state.iso3d = { ...state.iso3d, solverMode: e.target.value, solverModeNotice: null };
    rerender();
  });
  host.querySelector('[data-iso-run-solve]')?.addEventListener('click', () => startIsoSolveJob(state, rerender));
  host.querySelector('[data-iso-cancel-solve]')?.addEventListener('click', () => {
    cancelIsoSolveJob(state);
    rerender();
  });
  bindSolverOverlays(host,state,rerender);
  host.querySelectorAll('[data-iso-fix]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.isoFix;
      const iso = state.iso3d, seg = iso.doc.segments.find(s=>s.id===btn.dataset.isoFixSeg);
      const next = seg ? { ...selectIsoCanvasTarget(iso,{kind:'segment',seg}),procSection:'wall' } : iso;
      state.iso3d = target==='draw' ? closeIsoDrawer(next) : openIsoDrawer(next,target);
      rerender();
    });
  });
  host.querySelector('[data-iso-export-svg]')?.addEventListener('click', () =>
    downloadText('pipetools-3d-iso.svg', serializeIsoCanvasSvg(host.querySelector('#iso3d-svg')), 'image/svg+xml'));
  host.querySelector('[data-iso-export-uxml]')?.addEventListener('click', () => downloadIsoExchange(state,downloadText,rerender));
  host.querySelector('[data-iso-export-case-project]')?.addEventListener('click',()=>downloadIsoCaseProject(state,downloadText));
  host.querySelector('[data-iso-export-results]')?.addEventListener('click',()=>
    downloadText('pipetools-iso-results.json',buildIsoResultJson(state.iso3d.job),'application/json'));
  host.querySelector('[data-iso-export-csv]')?.addEventListener('click',()=>downloadText('pipetools-iso-results.csv',buildIsoResultCsv(state.iso3d.job),'text/csv'));
  host.querySelector('[data-iso-export-json]')?.addEventListener('click', () => {
    downloadText('pipetools-3d-iso.json', JSON.stringify(state.iso3d.doc, null, 2), 'application/json');
  });
}
