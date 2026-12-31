import { clearIsoCanvasAction, deleteIsoAction, isoCanvasSelection, selectIsoCanvasTarget } from './isoCanvasGestureActions.js';
import { closeIsoDrawer, hasIsoDesktopPanel } from './isoPresentation.js';
import { cancelIsoSolveJob } from './isoSolveJob.js';

const NODE_KEYS = new Set(['Home','End','PageUp','PageDown']);
export function nextIsoKeyboardNode(doc,key) {
  const nodes=doc.nodes??[];
  if (!nodes.length || !NODE_KEYS.has(key)) return null;
  if (key==='Home') return nodes[0];
  if (key==='End') return nodes.at(-1);
  const current=doc.selectedNodeId ?? doc.activeNodeId;
  const i=nodes.findIndex(node=>node.id===current);
  return nodes[Math.max(0,Math.min(nodes.length-1,i<0?0:i+(key==='PageUp'?-1:1)))];
}
const drafts=['processDraft','designationDraft','supportInputDraft','supportGapDraft','sectionDraft','gestureDraft',
  'placementDraft','tableEditDraft','caseProfileDraft','sourceRestDraft','bulkFixDraft'];
export function cancelIsoKeyboardAction(iso) {
  const hasOperation=drafts.some(key=>iso[key]) || iso.editMode && (iso.toolMode!=='PICK' ||
    iso.drawToolArmed || iso.dragPreview || iso.gestureContext || iso.endpointPicker) ||
    iso.processPick || iso.job?.status==='RUNNING';
  let next={...clearIsoCanvasAction(iso),toolMode:'PICK',infoBanner:null,errorBanner:null};
  for (const key of drafts) next[key]=null;
  if (!hasOperation) {
    const selected=iso.doc.selectedNodeId || iso.doc.selectedSegmentId;
    next={...next,doc:{...next.doc,selectedNodeId:null,selectedSegmentId:null}};
    if (!selected && !hasIsoDesktopPanel()) next=closeIsoDrawer(next);
  }
  return next;
}
const textEditing=target=>Boolean(target?.closest?.('input,textarea,select,[contenteditable]:not([contenteditable="false"])'));
export function bindIsoNavigationKeys(canvas,state,rerender) {
  const lifecycle=new AbortController();
  const workbench=canvas.closest('[data-iso3d-workbench]')??canvas;
  workbench.addEventListener('keydown',event=>{
    if (state.activeModule!=='3D Iso Draw' || !canvas.isConnected || event.defaultPrevented || event.isComposing ||
        event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    if (document.querySelector('dialog[open]')) return; // Native modal Escape owns its own cancellation.
    const iso=state.iso3d;
    if (!iso) return;
    const key=event.key;
    if (key==='Escape') {
      event.preventDefault(); event.stopImmediatePropagation();
      const visible=el=>el && !el.hidden && el.getClientRects().length>0;
      const tableCancel=[...workbench.querySelectorAll('[data-iso-table-cancel], [data-iso-cancel-source-rest]')].find(visible);
      const labelMenu=workbench?.querySelector('[data-iso-label-menu][open]');
      if (visible(tableCancel)) { tableCancel.click(); return; }
      if (labelMenu) { labelMenu.open=false; labelMenu.querySelector('summary')?.focus(); return; }
      canvas._isoCancelPointer?.(); canvas._isoBubbleMenu=null;
      const cancelFlex=workbench.querySelector('[data-iso-animate-flex]');
      if (cancelFlex?.textContent.includes('Stop')) cancelFlex.click();
      canvas.focus({preventScroll:true});
      const next=cancelIsoKeyboardAction(state.iso3d);
      cancelIsoSolveJob(state);
      state.iso3d={...next,job:state.iso3d.job};
      rerender();
      return;
    }
    if (textEditing(event.target)) return;
    if (NODE_KEYS.has(key)) {
      event.preventDefault();event.stopImmediatePropagation();
      const node=nextIsoKeyboardNode(iso.doc,key);
      if (!node) return;
      canvas._isoCancelPointer?.();canvas._isoBubbleMenu=null;
      state.iso3d={...selectIsoCanvasTarget({...iso,toolMode:'PICK',drawToolArmed:false},{kind:'node',node}),stepperMode:'node'};
      canvas.focus({preventScroll:true});rerender();
    } else if (key==='Delete' && isoCanvasSelection(iso).kind!=='canvas') {
      event.preventDefault();event.stopImmediatePropagation();
      if (event.repeat) return;
      // View is read-only. Require an explicit switch to Edit before opening the existing guarded delete action.
      if (!iso.editMode && !window.confirm('Switch to Edit mode to delete the selected item?')) return;
      canvas._isoCancelPointer?.();canvas._isoBubbleMenu=null;
      state.iso3d=deleteIsoAction({...iso,editMode:true,gestureReadout:null});
      canvas.focus({preventScroll:true});rerender();
    }
  },{capture:true,signal:lifecycle.signal});
  return ()=>lifecycle.abort();
}
