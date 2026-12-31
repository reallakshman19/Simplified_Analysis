/** Mobile-first dedicated 3D Isometric Draw Tool workbench UI (zero solver links). */

import { ensureIsoMaterialCodes } from './isoMaterialLoader.js';
import { bindIsoFormRecovery } from './isoWorkProtection.js';
import { rememberIsoInput, restoreIsoInput } from './isoKeyboardViewport.js';
import {renderIsoGestureSettings,bindIsoGestureSettings} from './isoGestureSettings.js';
import { validateIsoTopology } from '../../../src/iso3d/isoTopology.js';
import { assertIsoEditMode } from '../../../src/iso3d/isoEditGuard.js';
import { bindIsoCanvasStage, scheduleIsoCanvasRedraw } from './isoCanvasHandlers.js';
import { disposeIso3dWorker } from './isoSolveJob.js';
import { renderIsoCanvasSvg, getIsoCanvasViewport } from './isoCanvasRenderer.js';
import { mountAndBindIsoSpecDrawer, renderIsoSpecDrawerHtml } from './isoSpecPickerDrawer.js';
import { bindIsoEditDrawer, renderIsoEditDrawerHtml } from './isoEditDrawer.js';
import { bindIsoSheets, renderProcessSheetHtml, renderSupportSheetHtml } from './isoSheets.js';
import { bindIsoSolverPanel, renderIsoSolverPanelHtml } from './isoSolverPanel.js';
import { bindContactRecovery } from './isoContactRecovery.js';
import { bindIsoReviewPanel, renderIsoReviewPanel } from './isoReviewPanel.js';
import { disposeIsoReviewChecks, refreshIsoReviewChecks } from './isoReviewChecks.js';
import { showIsoReviewLayout } from './isoReviewCanvas.js';
import { disposeIsoPdfExport } from './isoPdfExport.js';
import { bindIsoStageControls, renderIsoCanvasHud } from './renderControls.js';
import { bindDesktopHudBreakpoint, restoreIsoHudDetails, syncIsoHudDetails } from './isoDesktopHud.js';
import { openIsoDrawer, visibleIsoDrawer } from './isoPresentation.js';
import { bindIsoBottomHud, isoBottomHudContext, renderIsoBottomHud, renderIsoHudNotice } from './isoBottomHud.js';
import { selectedIsoSegment } from './isoSelection.js';
import { isoCatalogTarget } from './isoCatalogContext.js';
import { isIsoModelTableOpen, renderIsoModelTable } from './isoModelTable.js';
import { openEngineering } from './isoEngineeringWorkspace.js';
import { bindIsoOverlayReadouts, renderIsoOverlayReadouts } from './isoOverlayReadouts.js';
import { bindIsoInspectorLayout, renderIsoInspectorTabs } from './isoInspectorLayout.js';
import { bindIsoFittingReport } from './isoFittingReportView.js';
import { focusIsoElbowSettings } from './isoContactSettingsView.js';
import { shellSkeletonHtml } from './isoWorkbenchShell.js';
import { bindIsoBulkFixPanel, renderIsoBulkPopup, syncIsoBulkPopup } from './isoBulkFixPanel.js';

export function disposeIso3d(state) {
  const canvas=document.getElementById('iso3d-canvas-host');
  canvas?._isoCancelPointer?.(); canvas?._isoDisconnectResize?.(); canvas?._isoDisposePointer?.(); canvas?._isoDisposeBreakpoint?.();
  canvas?._isoDisposeKeyboardViewport?.(); canvas?._isoDisposeNavigationKeys?.();
  document.querySelector('[data-iso-bulk-popup]')?._isoBulkResize?.abort();
  disposeIso3dWorker(state);
  disposeIsoReviewChecks(state);
  disposeIsoPdfExport(state);
}

import {renderIso3dStrip,commitIsoDoc} from './isoProjectActions.js';
export {renderIso3dStrip};

function drawerHtml(iso) {
  if (iso.activeDrawer === 'spec') return renderIsoSpecDrawerHtml(iso);
  if (iso.activeDrawer === 'edit') return renderIsoEditDrawerHtml(iso);
  if (iso.activeDrawer === 'process') return renderProcessSheetHtml(iso);
  if (iso.activeDrawer === 'support') return renderSupportSheetHtml(iso);
  if (iso.activeDrawer === 'settings') return renderIsoGestureSettings(iso);
  if (iso.activeDrawer === 'solver') return renderIsoSolverPanelHtml(iso);
  if (iso.activeDrawer === 'results') return renderIsoReviewPanel(iso);
  return '';
}

export function renderIso3dMain(state, actions) {
  const host = document.getElementById('module-stage') ?? document.getElementById('table-frame');
  if (!host || !state.iso3d) return;
  ensureIsoMaterialCodes(state,()=>{ if(state.activeModule==='3D Iso Draw')actions.rerender?.(true); });
  syncIsoBulkPopup(state);
  const iso = state.iso3d;
  const rerender = () => { actions.updateIso3dSession?.(); actions.rerender?.(true); };
  refreshIsoReviewChecks(state,rerender);
  const onMutate = (doc, msg, options) => {
    const g = assertIsoEditMode(state.iso3d, 'modify model');
    if (!g.ok) { state.iso3d = { ...state.iso3d, errorBanner: g.error }; return rerender(); }
    commitIsoDoc(state, doc, msg, actions, options);
  };

  if (!host.querySelector('[data-iso3d-workbench]')) {
    host.innerHTML = shellSkeletonHtml();
    const canvas = host.querySelector('#iso3d-canvas-host');
    bindIsoCanvasStage(canvas, state, onMutate, rerender);
    bindIsoFormRecovery(host.querySelector('[data-iso3d-workbench]'),state,actions);
    bindDesktopHudBreakpoint(host, rerender, canvas);

  }

  const focus = rememberIsoInput(host);
  const drawer=visibleIsoDrawer(iso);
  const viewIso={...iso,activeDrawer:drawer};
  const workbench=host.querySelector('[data-iso3d-workbench]');
  workbench.dataset.isoSideHidden=String(iso.sidePanelHidden === true);
  workbench.dataset.isoDrawerOpen=String(Boolean(drawer));
  workbench.dataset.isoReviewOpen=String(drawer==='results');
  const seg = selectedIsoSegment(iso.doc);
  const canvasHost = host.querySelector('#iso3d-canvas-host');
  host.querySelector('[data-iso-view-note]').hidden=iso.editMode===true;
  const hudSlot = host.querySelector('[data-iso-hud-slot]');
  renderIsoCanvasHud(hudSlot,iso,isIsoModelTableOpen(host));
  const readouts = host.querySelector('[data-iso-readouts]');
  readouts.innerHTML = renderIsoOverlayReadouts(iso);
  bindIsoOverlayReadouts(readouts,state,rerender,canvasHost);
  canvasHost._isoProj = renderIsoCanvasSvg(canvasHost, iso);

  const hud=host.querySelector('[data-iso-bottom-hud]'), body=hud.querySelector('[data-iso-hud-body]');
  const context=isoBottomHudContext(iso), markup=renderIsoBottomHud(iso,context);
  // Gesture and placement edits already update the live form in their input handlers.
  const typing = focus?.hudKey===context.key && focus.el.matches('[data-iso-gesture-field], [data-iso-placement-length], [data-iso-custom-field], [data-iso-branch-reach], [data-iso-gap-value], [data-iso-gesture-normal], [data-iso-gesture-spring], [data-iso-gesture-friction], [data-iso-gesture-shoe]');
  hud.dataset.isoHudState=context.mode;
  if (body._isoMarkup!==markup && !typing) {
    restoreIsoHudDetails(host);
    body._isoMarkup=markup;
    const scroll=body.dataset.isoHudKey===context.key ? body.scrollTop : 0;
    body.dataset.isoHudKey=context.key;
    body.innerHTML=markup;
    body.scrollTop=scroll;
    bindIsoBottomHud(host,body,state,onMutate,rerender,()=>scheduleIsoCanvasRedraw(canvasHost,()=>state.iso3d),()=>getIsoCanvasViewport(canvasHost));
  }
  syncIsoHudDetails(host);
  const notice=hud.querySelector('[data-iso-hud-notices]'), noticeMarkup=renderIsoHudNotice(iso);
  if (notice._isoMarkup!==noticeMarkup) { notice._isoMarkup=noticeMarkup; notice.innerHTML=noticeMarkup; }
  // Same verified geometry arrays during a successful selection-only paint
  // cannot change topology. All other render paths refresh the audit.
  const priorTopo=canvasHost._isoTopologyReceipt;
  const topo=canvasHost._isoLastFastSelection&&priorTopo?.nodes===iso.doc.nodes&&priorTopo.segments===iso.doc.segments
    ? priorTopo.topo : validateIsoTopology(iso.doc);
  canvasHost._isoTopologyReceipt={nodes:iso.doc.nodes,segments:iso.doc.segments,topo};
  const panelShown=!iso.sidePanelHidden || workbench.dataset.isoDetails==='true';
  const panelLabel=panelShown?'Hide right panel':'Show right panel';
  host.querySelector('[data-iso-panel-controls]').innerHTML = `<button type="button" class="iso-mini-btn" data-iso-side-toggle aria-label="${panelLabel}" aria-controls="iso-inspector-panel" aria-expanded="${panelShown}" title="${panelLabel}"><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M15 5v14${iso.sidePanelHidden?'M8 9l3 3-3 3':'M11 9l-3 3 3 3'}"/></svg></button>`;
  const tabs = host.querySelector('[data-iso-drawer-tabs]');
  tabs.innerHTML = renderIsoInspectorTabs(drawer, seg?.id, topo.issues.length);
  bindIsoFittingReport(tabs, () => state.iso3d.job, () => {
    if (workbench.dataset.isoDetails === 'true' || !host.querySelector('[data-iso-contact-settings]')) {
      state.iso3d = openIsoDrawer({...state.iso3d, contactSettingsOpen:true}, 'solver');
      rerender();
    }
    focusIsoElbowSettings(host);
  });

  const drawerHost = host.querySelector('[data-iso-drawer-host]');
  const prevDrawerScroll = drawerHost.scrollTop;
  const prevDrawerMarkup = Boolean(drawerHost.firstElementChild);
  const openedMatches = drawerHost.querySelector('[data-iso-catalog-more][open]')?.dataset.isoCatalogMore;
  const openDetails = new Set([...drawerHost.querySelectorAll('details[open]')].map(el=>el.dataset.isoCaseDetail??(el.hasAttribute('data-iso-stress-list')?'legacy-stress':null)));
  // Support disclosures are transient UI choices, not authored restraint data.
  // A catalogue/material async refresh rebuilds this drawer. Retain expansion
  // only for the same selected support node and these two semantic controls.
  const supportOwner=drawerHost.querySelector('[data-iso-support-sheet]')?.dataset.isoSupportSheet;
  const supportPreset=drawerHost.querySelector('[data-iso-support-preset][aria-pressed="true"]')?.dataset.isoSupportPreset;
  const supportControls=['[data-iso-support-preset="REST_GUIDE"]','[data-iso-apply-split]'];
  const supportOpen=supportControls.map(selector=>drawerHost.querySelector(selector)?.closest('details')?.open);
  drawerHost.hidden = !drawer;
  drawerHost.innerHTML = drawerHtml(viewIso);
  if(supportOwner && drawerHost.querySelector('[data-iso-support-sheet]')?.dataset.isoSupportSheet===supportOwner){
    for(const [i,selector] of supportControls.entries()){
      const detail=drawerHost.querySelector(selector)?.closest('details');
      const samePreset=supportPreset===drawerHost.querySelector('[data-iso-support-preset][aria-pressed="true"]')?.dataset.isoSupportPreset;
      if(detail && supportOpen[i]!==undefined && (i!==0||samePreset))detail.open=supportOpen[i];
    }
  }
  const matches = drawerHost.querySelector('[data-iso-catalog-more]');
  if (matches && matches.dataset.isoCatalogMore===openedMatches) matches.open = true;
  for (const detail of drawerHost.querySelectorAll('[data-iso-case-detail],[data-iso-stress-list]')) detail.open=openDetails.has(detail.dataset.isoCaseDetail??'legacy-stress') ||
    Boolean(iso.caseProfileDraft && !prevDrawerMarkup && ['case-inputs','OPE2'].includes(detail.dataset.isoCaseDetail));

  bindIsoStageControls(host, state, rerender, () => actions.updateIso3dSession?.());
  if (drawer === 'spec') mountAndBindIsoSpecDrawer(host, state, () => isoCatalogTarget(state.iso3d), onMutate, rerender);
  if (drawer === 'edit') bindIsoEditDrawer(host, state, onMutate, rerender);
  if (drawer === 'process' || drawer === 'support') bindIsoSheets(drawerHost, state, onMutate, rerender);
  if (drawer === 'settings') bindIsoGestureSettings(host,state,rerender);
  if (drawer === 'solver') bindIsoSolverPanel(host, state, rerender, onMutate);
  const repair=host.querySelector('[data-engineering-repair]');
  if(repair)repair.onclick=()=>openEngineering(state,onMutate,rerender);
  if(drawer==='solver')bindContactRecovery(host,state,rerender,()=>openEngineering(state,onMutate,rerender));
  if (drawer === 'results') {
    bindIsoReviewPanel(drawerHost,state,rerender,canvasHost);
    showIsoReviewLayout(drawerHost,canvasHost._isoProj?.reviewLayout);
  }
  renderIsoBulkPopup(host,state.iso3d);
  bindIsoBulkFixPanel(host,state,rerender,onMutate);
  drawerHost.scrollTop = prevDrawerScroll;
  bindIsoInspectorLayout(workbench,drawer);
  renderIsoModelTable(host,state,onMutate,rerender);
  restoreIsoInput(host, focus);
}
