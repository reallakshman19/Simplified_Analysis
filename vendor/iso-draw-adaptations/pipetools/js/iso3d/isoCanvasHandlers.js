/** Canvas ResizeObserver, rAF-coalesced redraw & Edit-Mode-guarded gesture callbacks for 3D Iso Draw. */

import { extricateRouteFromNode } from '../../../src/iso3d/isoRouteModel.js';
import { assertIsoEditMode } from '../../../src/iso3d/isoEditGuard.js';
import { planIsoNodeMove } from '../../../src/iso3d/isoGestureEdits.js';
import { getIsoCanvasViewport, renderIsoCanvasSvg } from './isoCanvasRenderer.js';
import { bindIsoNavigationKeys } from './isoNavigationKeys.js';
import { bindIsoKeyboardShortcuts } from './isoDesktopActions.js';
import { bindIsoBubbleActions } from './isoBubbleActions.js';
import { bindIsoPointerController } from './isoPointerController.js';
import { finalizeRouteWithAutoFittings } from './state.js';
import { beginIsoRouteComponent, cameraForPlacedComponent, dispatchIsoCanvasCommand } from './isoPlacementControls.js';
import { isoBottomTarget } from './isoRangeEditHelper.js';
import { clearIsoCanvasAction, deleteIsoAction, isoCanvasSelection, primaryIsoAction, secondaryIsoAction, selectIsoCanvasTarget } from './isoCanvasGestureActions.js';
import { updateIsoHudDrag } from './isoBottomHud.js';
import { bindIsoKeyboardViewport } from './isoKeyboardViewport.js';
import { bindIsoSplitHud } from './isoSplitHud.js';
import {primeCachedIsoPipeSelection} from './isoCatalogLoader.js';
import {visibleIsoDrawer} from './isoPresentation.js';
import { currentIsoProcessPick, pickIsoProcessInputs } from './isoProcessPainter.js';

export function scheduleIsoCanvasRedraw(canvasHost, getIso) {
  if (!canvasHost || canvasHost.dataset.isoRafQueued === 'true') return;
  const raf = typeof requestAnimationFrame === 'function' ? requestAnimationFrame : (fn) => setTimeout(fn, 16);
  canvasHost.dataset.isoRafQueued = 'true';
  raf(() => {
    canvasHost.dataset.isoRafQueued = 'false';
    const iso = getIso?.();
    if (iso) canvasHost._isoProj = renderIsoCanvasSvg(canvasHost, iso);
  });
}

export function bindIsoCanvasStage(canvasHost, state, onMutate, rerender) {
  const layout=window.matchMedia?.('(min-width: 960px), (min-width: 640px) and (orientation: landscape)');
  layout?.addEventListener('change',rerender);
  canvasHost._isoDisposeBreakpoint=()=>layout?.removeEventListener('change',rerender);
  if (typeof ResizeObserver === 'function' && canvasHost.dataset.roBound !== 'true') {
    canvasHost.dataset.roBound = 'true';
    let lastView = null;
    const observer = new ResizeObserver(() => {
      if (!state.iso3d || !canvasHost.clientWidth || !canvasHost.clientHeight) return;
      const v = getIsoCanvasViewport(canvasHost);
      if (v.width === lastView?.width && v.height === lastView?.height) return;
      if (lastView) canvasHost._isoCancelActivePointer?.();
      if (lastView && state.iso3d.doc.segments.length) {
        const scale = Math.min(v.width,v.height) / Math.min(lastView.width,lastView.height);
        const cam = state.iso3d.camera;
        state.iso3d = { ...state.iso3d, camera:{ ...cam, zoom:Math.max(.01,Math.min(2.5,cam.zoom*scale)),
          panX:(cam.panX ?? 0)*scale, panY:(cam.panY ?? 0)*scale } };
      }
      lastView = v;
      scheduleIsoCanvasRedraw(canvasHost, () => state.iso3d);
    });
    observer.observe(canvasHost);
    canvasHost._isoDisconnectResize = () => observer.disconnect();
  }

  const hud=canvasHost.parentElement.querySelector('[data-iso-bottom-hud]');
  canvasHost._isoDisposeKeyboardViewport = bindIsoKeyboardViewport(canvasHost.closest('[data-iso3d-workbench]'));
  const dispatch = (hit, action) => dispatchIsoCanvasCommand(state,hit,action,getIsoCanvasViewport(canvasHost),rerender);
  canvasHost.addEventListener('keydown',event=>{
    const mark=event.target.closest('[data-node-support]');
    if (!mark || !['Enter',' '].includes(event.key)) return;
    const node=state.iso3d.doc.nodes.find(n=>n.id===mark.dataset.nodeSupport);
    if (!node) return;
    event.preventDefault();
    dispatch({kind:'support',node},'inspectSupport');
    canvasHost.focus({preventScroll:true});
  });
  bindIsoBubbleActions(canvasHost,state,onMutate,rerender,()=>getIsoCanvasViewport(canvasHost));
  bindIsoSplitHud(canvasHost,state,onMutate,rerender,()=>scheduleIsoCanvasRedraw(canvasHost,()=>state.iso3d));
  bindIsoPointerController(canvasHost, () => ({ iso: state.iso3d, proj: canvasHost._isoProj }), {
    isPointPickActive:()=>Boolean(currentIsoProcessPick(state.iso3d)),
    onPointPick:hit=>pickIsoProcessInputs(state,hit,rerender),
    onDragPreview: (preview) => {
      if (preview?.kind === 'move') {
        const result = planIsoNodeMove(state.iso3d.doc,preview.fromNodeId,preview.to);
        preview = { ...preview, result, error:result.error };
      }
      updateIsoHudDrag(hud,state.iso3d,preview);
      const existing=state.iso3d.dragPreview;
      const draft=preview ?? (['move','extend'].includes(existing?.kind) ? null : existing);
      if (draft===existing) return null;
      state.iso3d = { ...state.iso3d, dragPreview:draft };
      scheduleIsoCanvasRedraw(canvasHost, () => state.iso3d);
      return preview;
    },
    onCommitDrag: (preview) => {
      updateIsoHudDrag(hud,state.iso3d,null);
      if (preview.kind === 'move') {
        if (preview.result?.ok) {
          state.iso3d = clearIsoCanvasAction(state.iso3d);
          onMutate(preview.result.doc, `Moved ${preview.fromNodeId} · ${preview.result.movedCount} node(s)`);
        } else {
          state.iso3d = { ...state.iso3d, dragPreview:null, errorBanner:preview.error };
          rerender();
        }
        return;
      }
      const g = assertIsoEditMode(state.iso3d, 'drag-draw pipe');
      if (!g.ok) { state.iso3d = { ...state.iso3d, dragPreview: null, errorBanner: g.error }; return rerender(); }
      const iso = state.iso3d;
      const type = preview.continuous ? 'PIPE' : isoBottomTarget(iso).tool;
      if (beginIsoRouteComponent(state, { nodeId:preview.fromNodeId, axis:preview.axis, length:preview.lengthMm, type }, rerender)) return;
      try {
        const routed = extricateRouteFromNode(iso.doc, { fromNodeId:preview.fromNodeId, axis:preview.axis, lengthMm:preview.lengthMm, type });
        const { doc: next, msg } = finalizeRouteWithAutoFittings({ ...iso,drawType:type },routed,preview.fromNodeId,`Routed ${preview.axis} ${preview.lengthMm} mm ${type}`);
        const camera = cameraForPlacedComponent(iso,next,next.selectedSegmentId ?? routed.selectedSegmentId,canvasHost);
        state.iso3d = { ...iso,camera };
        onMutate(next, msg, { addedComponent:true,keepRouting:true });
      } catch (err) { state.iso3d = { ...state.iso3d, errorBanner: err.message, dragPreview: null }; rerender(); }
    },
    onOrbitCamera: (camPatch) => {
      state.iso3d = { ...state.iso3d, camera: { ...state.iso3d.camera, ...camPatch } };
      scheduleIsoCanvasRedraw(canvasHost, () => state.iso3d);
    },
    onSelect: hit => {
      if (['result','nodeResult'].includes(hit.kind) || !hit.node && !hit.seg) return;
      const current = isoCanvasSelection(state.iso3d);
      if (!state.iso3d.gestureReadout?.mode && hit.seg?.id === current.seg?.id && hit.node?.id === current.node?.id) return;
      const before=state.iso3d;
      state.iso3d=selectIsoCanvasTarget(before,hit);
      if(!before.editMode&&hit.kind==='segment'&&hit.seg?.type==='PIPE'&&
         before.doc.segments.length>=128&&visibleIsoDrawer(state.iso3d)==='spec')primeCachedIsoPipeSelection(state);
      const after=state.iso3d;
      // Synchronous one-shot selection receipt; no asynchronous callback can
      // reuse the projection when another operation has changed the state.
      canvasHost._isoSelectionTransition={before,after,hit};
      try{rerender();}
      finally{canvasHost._isoSelectionTransition=null;}
      canvasHost._isoLastPointerInspect={hit,after};
    },
    onSingle: hit => {
      const action=primaryIsoAction(state.iso3d,hit), last=canvasHost._isoLastPointerInspect;
      canvasHost._isoLastPointerInspect=null;
      // onSelect already applied this identical view-mode inspect. Do not
      // repeat the entire drawer/scene render after the double-tap timer.
      if(action==='inspect'&&!state.iso3d.editMode&&last?.hit===hit&&last.after.doc===state.iso3d.doc&&[...new Set([...Object.keys(last.after),...Object.keys(state.iso3d)])].every(k=>k==='catalog'||Object.is(last.after[k],state.iso3d[k]))&&
        hit.kind==='segment'&&hit.seg?.type==='PIPE'&&!hit.seg.meta?.arc)return;
      dispatch(hit,action);
    },
    onDouble: hit => dispatch(hit,secondaryIsoAction(state.iso3d,hit)),
    onContext: hit => { if (!currentIsoProcessPick(state.iso3d)) dispatch(hit,'context'); },
  });

  canvasHost._isoDisposeNavigationKeys=bindIsoNavigationKeys(canvasHost,state,rerender);
  bindIsoKeyboardShortcuts(canvasHost, () => state.iso3d, onMutate, () => {
    if (currentIsoProcessPick(state.iso3d)) {
      state.iso3d={...state.iso3d,processPick:null,infoBanner:null};
      rerender();
      return;
    }
    const close=hud.querySelector('[data-iso-gesture-close], [data-iso-placement-cancel], [data-iso-hud-close]');
    if (close) { close.click(); return; }
    state.iso3d = { ...clearIsoCanvasAction(state.iso3d), toolMode:'PICK', doc: { ...state.iso3d.doc, selectedSegmentId: null, selectedNodeId: null } };
    rerender();
  }, () => {
    const nextEdit = state.iso3d.editMode !== true;
    state.iso3d = { ...clearIsoCanvasAction(state.iso3d), toolMode:'PICK', editMode: nextEdit, errorBanner:null, infoBanner:null };
    rerender();
  }, () => {
    const next = deleteIsoAction(state.iso3d);
    canvasHost._isoCancelPointer?.();
    state.iso3d = next;
    rerender();
  });
}
