import { restoreIso3dSession } from './state.js';
import { saveIsoProjectBaseline,copyProjectExtensions } from './isoProjectState.js';
import { allowIsoReplacement } from './isoWorkProtection.js';
import { previewRangeInput } from './isoRangeEditHelper.js';
import { assertIsoEditMode } from '../../../src/iso3d/isoEditGuard.js';
import { scheduleIsoLivePreview, invalidateIsoResults } from './isoSolveJob.js';
import { invalidateIsoPdfExport } from './isoPdfExport.js';
import { bindIso3dStrip, renderIso3dStripHtml } from './renderControls.js';
import { clearIsoCanvasAction } from './isoCanvasGestureActions.js';
import { normalizeIsoSelection } from './isoSelection.js';
import { openEngineering } from './isoEngineeringWorkspace.js';
import { openShoePopup } from './isoShoePopup.js';
import { toggleIsoEditing } from './isoCommandBar.js';
import { changesOnlyIsoFittingReview } from '../../../src/iso3d/isoFittingReviewPlan.js';

export function renderIso3dStrip(host, state, actions) {
  const iso = state.iso3d;
  if (!iso || !host) return;
  const markup=renderIso3dStripHtml(iso,state.sectionDesigner);
  const strip=host.querySelector('[data-iso-strip]');
  if (strip && host._isoStripMarkup===markup) return;
  const onLoadDoc = (doc, msg, action, patch = {}) => {
    if (!allowIsoReplacement(state.iso3d,action)) return false;
    const iso=state.iso3d;
    const base=patch.schema && patch.doc
      ? restoreIso3dSession({...patch,projectExtensions:copyProjectExtensions(patch.isoProjectExtensions),schema:doc.schema,editMode:iso.editMode},iso)
      : {...iso,...patch,doc,projectExtensions:{}};
    state.iso3d=saveIsoProjectBaseline({...base,processDraft:null,tableEditDraft:null,caseProfileDraft:null,sourceRestDraft:null,bulkFixDraft:null,
      rustReview:null,rustFiles:null,rustFileNames:null,rustError:null,rustReviewRunning:false,rustReviewToken:null,
      rustOriginalBytes:patch.rustOriginalBytes??null,rustOriginalName:patch.rustOriginalName??null,
      job:{status:'IDLE',requestId:0,solverId:null,result:null,error:null}});
    commitIsoDoc(state,doc,msg,actions);
      if(action==='Open UXML file'&&doc.exchangeRestraintIssues?.length){
        const imported=state.iso3d.doc;
        openShoePopup(imported,(next,rows)=>{
          if(state.iso3d.doc!==imported||state.iso3d.job?.status==='RUNNING')throw Error('Model changed. Reopen restraint review.');
          if(!state.iso3d.editMode)state.iso3d=toggleIsoEditing(state.iso3d);
          onEditDoc(next,'Mapped '+rows.length+' source restraints. Run Check.');
        });
      }
    return true;
  };
  const onEditDoc = (doc, msg) => {
    const g = assertIsoEditMode(state.iso3d, 'modify model');
    if (!g.ok) { state.iso3d = { ...state.iso3d, errorBanner: g.error }; return actions.rerender?.(true); }
    commitIsoDoc(state, doc, msg, actions);
  };
  host.innerHTML = markup;
  host._isoStripMarkup=markup;
  const engineering=host.querySelector('[data-engineering-table]');
  if(engineering)engineering.onclick=()=>openEngineering(state,onEditDoc,()=>actions.rerender?.(true));
  bindIso3dStrip(host, state, onEditDoc, () => { actions.updateIso3dSession?.(); actions.rerender?.(true); }, onLoadDoc);
}

export function commitIsoDoc(state, doc, infoBanner, actions, { addedComponent = false, keepRouting = false } = {}) {
  if(doc.engineeringOptions && doc.history && !state.iso3d.doc.engineeringOptions){
    const {solverMode,solverConfig}=doc.engineeringOptions;
    const undo=doc.history.past.length<state.iso3d.doc.history.past.length;
    const inverse=undo?doc.history.future[0]:doc.history.past.at(-1);
    if(inverse && ['AUTO','ISO_CASES','gc3d-cantilever','spatial-frame-3d'].includes(solverMode)){
      inverse.engineeringOptions={solverMode:state.iso3d.solverMode,solverConfig:state.iso3d.solverConfig};
      state.iso3d={...state.iso3d,solverMode,solverConfig};
    }
    doc={...doc};delete doc.engineeringOptions;
  }
  const nextDoc = normalizeIsoSelection(doc);
  invalidateIsoPdfExport(state,nextDoc);
  const reviewOnly=state.iso3d.job?.status!=='RUNNING' && changesOnlyIsoFittingReview(state.iso3d.doc,nextDoc);
  if (!reviewOnly) invalidateIsoResults(state);
  const iso = state.iso3d;
  state.iso3d = {
    ...clearIsoCanvasAction(iso),
    doc: nextDoc,
    errorBanner: null,
    infoBanner: infoBanner ?? iso.infoBanner,
    gestureSupport:iso.gestureSupport?.id === nextDoc.selectedNodeId ? iso.gestureSupport : null,
    bubbleHandleHidden:iso.activeDrawer==='support' && Boolean(nextDoc.selectedNodeId),
    reroutePreview: null,
    caseProfileDraft:null,
    rustReview:null,rustError:null,rustReviewRunning:false,rustReviewToken:null,
    ...(addedComponent && !iso.activeDrawer && !iso.sidePanelHidden ? { lastDrawerTab:'spec' } : {}),
    ...(keepRouting ? { toolMode:'DRAW',drawToolArmed:true,drawType:'PIPE',extendNodeId:nextDoc.activeNodeId } : {}),
  };
  if (keepRouting) state.iso3d.dragPreview = previewRangeInput(state.iso3d);
  actions.updateIso3dSession?.();
  actions.rerender?.(true);
  if (!reviewOnly) scheduleIsoLivePreview(state, nextDoc, () => actions.rerender?.(true));
}
