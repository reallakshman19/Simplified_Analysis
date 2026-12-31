import { compactIsoFitting } from './isoCompactFitting.js';
import { compactIsoSupport, compactSupportKinds } from './isoCompactSupport.js';
import { isIsoBlindFlange } from './isoCatalogContext.js';
import { applyIsoSupportGesturePlan } from './isoGestureSupport.js';
import { beginIsoPlacement, cameraForPlacedComponent, commitIsoPlacement, updateIsoPlacementDraft } from './isoPlacementControls.js';

export function activateCompactIsoHud(control,canvas,state,onMutate,rerender,focus=false) {
  if (!control?.closest('[data-iso-compact-hud]')) return false;
  const iso=state.iso3d, data=control.dataset;
  const fitting=compactIsoFitting(iso), support=compactIsoSupport(iso);
  if (!fitting && !support) return true;
  const restoreFocus=()=>{
    rerender();
    if (focus) {
      const group=canvas.querySelector('[data-iso-compact-hud]');
      const key=Object.keys(data).find(name=>name.startsWith('isoCompact'));
      const attr=key?.replace(/[A-Z]/g,letter=>'-'+letter.toLowerCase());
      const prior=attr && [...(group?.querySelectorAll(`[data-${attr}]`) ?? [])].find(item=>item.dataset[key]===data[key]);
      (prior ?? group?.querySelector('[aria-pressed="true"], button') ?? canvas.querySelector('[data-iso-bubble]'))?.focus({preventScroll:true});
    }
  };
  if ('isoCompactCancel' in data) {
    state.iso3d={...iso,placementDraft:null,gestureDraft:null};
    restoreFocus();
  } else if (fitting) {
    const {draft,types,variants,row}=fitting;
    const type=control.value || data.isoCompactType, rowId=control.value || data.isoCompactRow;
    if ('isoCompactType' in data && types.includes(type)) {
      updateIsoPlacementDraft(state,{compactSubtype:type,row:null},restoreFocus);
    } else if ('isoCompactRow' in data) {
      const selected=variants.find(variant=>variant.id===rowId);
      if (selected) updateIsoPlacementDraft(state,{compactSubtype:fitting.subtype,row:selected},()=>{
        const current=state.iso3d, result=current.placementDraft.result;
        if (result.ok) {
          const camera=cameraForPlacedComponent(current,result.doc,result.componentSegmentId ?? result.fittedSegmentId,canvas);
          if (camera!==current.camera) state.iso3d={...current,camera};
        }
        restoreFocus();
      });
    } else if ('isoCompactDetails' in data) {
      const kind=row && isIsoBlindFlange(row) ? 'node' : draft.kind;
      beginIsoPlacement(state,{...draft,kind,row,compact:false},rerender);
    } else if ('isoCompactApply' in data && row && draft.result?.ok) {
      commitIsoPlacement(canvas,state,onMutate,rerender);
    }
  } else {
    const {draft,existing,plan}=support;
    if ('isoCompactDetails' in data) {
      const kind=existing.kind==='FREE' && draft.choice!=='REST_GUIDE' ? 'addSupport' : 'editSupport';
      state.iso3d={...iso,gestureDraft:{...draft,kind,compact:false,axis:draft.previewAxis ?? draft.axis}};
      rerender();
    } else if ('isoCompactApply' in data && plan && !support.error) {
      const result=applyIsoSupportGesturePlan(iso,plan,plan.rows);
      if (result.ok) onMutate(result.doc,`Applied ${plan.name} at ${support.node.id}`);
      else {
        state.iso3d={...iso,errorBanner:result.error};
        rerender();
      }
    } else if (compactSupportKinds.includes(data.isoCompactSupport) || support.options.some(option=>option.value===data.isoCompactAxis)) {
      const choice=data.isoCompactSupport ?? draft.choice, axis=data.isoCompactAxis ?? draft.axis;
      const next={...iso,gestureDraft:{...draft,choice,axis,previewAxis:null}};
      const updated=compactIsoSupport(next);
      if (updated?.plan && !updated.error) next.gestureDraft.previewAxis=updated.axis;
      state.iso3d=next;
      restoreFocus();
    }
  }
  return true;
}
