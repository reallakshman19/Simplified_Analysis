import { isoValveFace } from '../../../src/iso3d/isoValveFlangePlacement.js';
import { applyIsoCanvasAction, selectIsoCanvasTarget } from './isoCanvasGestureActions.js';
import { isoBubbleSelection } from './isoBubbleSelection.js';
import { beginIsoPlacement, beginIsoRouteComponent } from './isoPlacementControls.js';
import { resolveIsoRouteAxis } from './isoRangeEditHelper.js';
import { activateCompactIsoHud } from './isoCompactHudActions.js';

export function bindIsoBubbleActions(canvas,state,onMutate,rerender,view) {
  const layer=canvas.querySelector('[data-iso-node-bubbles]');
  const close=()=>{canvas._isoBubbleMenu=null;};
  const show=(menu,focus)=>{
    canvas._isoBubbleMenu=menu;
    rerender();
    if (focus) layer.querySelector('#iso-rigid-choices button')?.focus({preventScroll:true});
  };
  function activate(button,keyboard) {
    const data=button?.dataset;
    if (!data || layer.hidden) return;
    if (activateCompactIsoHud(button,canvas,state,onMutate,rerender,keyboard)) return;
    const iso=state.iso3d, {doc}=iso, selected=isoBubbleSelection(iso);
    if (!selected) return;
    canvas._isoCancelPendingTap?.();
    const {node,seg,station,fit,id}=selected, menu=canvas._isoBubbleMenu;
    const nodeHit=node && {kind:'node',node};
    const segHit=piece=>({kind:'segment',seg:piece,t:station});
    const menuBase={targetId:id,nodes:doc.nodes,segments:doc.segments};
    const showPicker=()=>{
      rerender();
      if (keyboard) (layer.querySelector('[data-iso-compact-hud] [aria-pressed="true"], [data-iso-compact-support]') ??
        layer.querySelector('[data-iso-compact-cancel]'))?.focus({preventScroll:true});
    };
    const send=(action,hit=seg?segHit(seg):nodeHit,patch)=>{
      close();
      const next=applyIsoCanvasAction(iso,hit,action,view());
      if (patch && next.gestureDraft) next.gestureDraft={...next.gestureDraft,...patch};
      state.iso3d=next;
      if (patch?.compact) showPicker(); else rerender();
    };
    const place=(type,target)=>{
      close();
      state.iso3d=selectIsoCanvasTarget(iso,nodeHit ?? segHit(seg));
      beginIsoPlacement(state,{type,bubble:true,...target},target.compact?showPicker:rerender);
    };
    const toggle=(trigger,extra={})=>{
      if (menu?.trigger!==trigger) return show({...menuBase,trigger,...extra},keyboard);
      show(null,false);
      layer.querySelector('[data-iso-bubble="'+trigger+'"]')?.focus({preventScroll:true});
    };
    const action=data.isoBubble;
    if (action && !selected.actions.includes(action)) return;
    if (action==='pipe') { if (keyboard) send('extend'); return; }
    if (action==='support') return send('editSupport',nodeHit,{compact:true});
    if (action==='rigids') return toggle(action);
    if (action==='ELBOW') return place(action,{kind:'node',nodeId:id});
    if (action==='TEE') return place(action,{kind:'node',nodeId:id});
    if (action==='branch') return send(action,{kind:'junction',node});
    if (action) return send(action);

    if (!menu || menu.targetId!==id || menu.nodes!==doc.nodes || menu.segments!==doc.segments) return;
    const span=menu.spans?.find(piece=>piece.id===data.isoBubbleSpan);
    const type=data.isoBubbleType ?? menu.type;
    const compact=type==='FLANGE' || type==='VALVE';
    const trim=piece=>place(type,{kind:'inline',segmentId:piece.id,
      ...(fit.straight?{trimNodeId:id,...(compact?{compact,nodeId:id}:{})}:{cornerNodeId:id})});
    if (span) return trim(span);
    if (!data.isoBubbleType) return;
    if (fit.incident.length>1 && !(type==='FLANGE' && isoValveFace(doc,id))) {
      if (fit.pipes.length===1) return trim(fit.pipes[0]);
      return show({...menuBase,trigger:'rigids',type,spans:fit.pipes},keyboard);
    }
    close();
    state.iso3d=selectIsoCanvasTarget(iso,nodeHit);
    const leg=fit.incident.length===1 && fit.incident[0];
    const other=leg && doc.nodes.find(n=>n.id===(leg.startNodeId===id ? leg.endNodeId : leg.startNodeId));
    const ray=compact && other ? [node.x-other.x,node.y-other.y,node.z-other.z] : [];
    const length=Math.hypot(...ray);
    return beginIsoRouteComponent(state,{nodeId:id,type,bubble:true,compact,axis:resolveIsoRouteAxis(iso,id),
      ...(length>1e-3?{direction:ray.map(value=>value/length)}:{})},compact?showPicker:rerender);
  }
  layer.addEventListener('click',event=>activate(event.target.closest('button'),event.detail===0));
  layer.addEventListener('change',event=>activateCompactIsoHud(event.target,canvas,state,onMutate,rerender,true));
  // Touch activation stays reliable immediately after a captured canvas drag.
  let touchStart;
  layer.addEventListener('touchstart',event=>{
    const button=event.target.closest('button:not([data-iso-bubble="pipe"], [data-iso-split-handle])');
    if (event.touches.length!==1 || !button) { touchStart=null; return; }
    const {identifier,clientX,clientY}=event.changedTouches[0];
    touchStart={button,identifier,clientX,clientY};
  },{passive:true});
  layer.addEventListener('touchcancel',()=>{touchStart=null;});
  layer.addEventListener('touchend',event=>{
    const start=touchStart;
    touchStart=null;
    const touch=event.changedTouches[0];
    if (!start || !touch || touch.identifier!==start.identifier ||
        Math.hypot(touch.clientX-start.clientX,touch.clientY-start.clientY)>8 ||
        !start.button.contains(layer.ownerDocument.elementFromPoint(touch.clientX,touch.clientY))) return;
    event.preventDefault();
    if (start.button.closest('.iso-split-hud')) start.button.click();
    else activate(start.button,false);
  },{passive:false});
  canvas.addEventListener('pointerdown',event=>{
    if (canvas._isoBubbleMenu && !event.target.closest('[data-iso-node-bubbles]')) {
      close();
      const choices=layer.querySelector('#iso-rigid-choices');
      if (choices) choices.hidden=true;
      layer.querySelector('[aria-expanded="true"]')?.setAttribute('aria-expanded','false');
      layer._isoBubbleKey=null;
    }
  },true);
  canvas.addEventListener('keydown',event=>{
    if (event.key!=='Escape') return;
    const cancel=layer.querySelector('[data-iso-compact-cancel]');
    if (cancel && !layer.hidden) {
      event.preventDefault(); event.stopImmediatePropagation();
      activate(cancel,true);
      return;
    }
    if (!canvas._isoBubbleMenu) return;
    event.preventDefault(); event.stopImmediatePropagation();
    const {trigger}=canvas._isoBubbleMenu;
    show(null,false);
    layer.querySelector('[data-iso-bubble="'+trigger+'"]')?.focus({preventScroll:true});
  });
}
