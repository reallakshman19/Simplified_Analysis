import { planIsoSplit } from '../../../src/iso3d/isoGestureEdits.js';
import { projectPointOntoSegment2d } from '../../../src/iso3d/isoCamera.js';
import { clientToViewCoords } from './isoCanvasHit.js';
import { planIsoCompactHudPosition } from './isoCompactCanvasHud.js';
import { isoSplitPreview, readIsoSplitDistance, splitMm, splitStationAtPoint } from './isoSplitPreview.js';

const markup=`<form class="iso-compact-hud iso-split-hud" data-iso-gesture-editor="split" aria-label="Split pipe" novalidate>
  <div class="iso-compact-row"><strong data-iso-split-title></strong>
    <button type="button" class="iso-mini-btn" data-iso-gesture-close aria-label="Cancel split">✕</button></div>
  <div class="iso-split-fields">
    <label><span data-iso-split-from></span><input type="text" inputmode="decimal" enterkeyhint="done" autocomplete="off" data-iso-gesture-field="station"></label>
    <button type="button" class="iso-mini-btn" data-iso-split-midpoint>Midpoint</button>
    <button type="button" class="iso-mini-btn" data-iso-split-flip>Flip end</button>
  </div>
  <div class="iso-compact-row"><output data-iso-gesture-summary aria-live="polite"></output>
    <button type="submit" class="iso-apply-btn" data-iso-gesture-apply>Split</button></div>
</form><button type="button" class="iso-split-handle" data-iso-split-handle aria-label="Split point" title="Drag the split point"></button>`;
const interpolate=(a,b,t)=>({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t});
const endpoints=(model,nodes)=>[nodes.get(model.span?.a.id),nodes.get(model.span?.b.id)];

function syncSplitForm(form,model) {
  const {draft,input,from,error,station,length}=model;
  const field=form.querySelector('input');
  if (field.value!==input) field.value=input;
  form.querySelector('[data-iso-split-title]').textContent=`Split pipe · ${draft.id}`;
  form.querySelector('[data-iso-split-from]').textContent=`From ${from ?? 'pipe start'} (mm)`;
  const output=form.querySelector('output'), summary=error ?? `${splitMm(station)} mm + ${splitMm(length-station)} mm · one new node`;
  if (output.textContent!==summary) output.textContent=summary;
  form.querySelector('[data-iso-gesture-apply]').disabled=Boolean(error);
  form.querySelector('[data-iso-split-flip]').disabled=Boolean(error);
  field.setAttribute('aria-invalid',String(Boolean(error)));
}

export function renderIsoSplitHud(layer,model,nodeProj,view) {
  layer.hidden=false;
  if (layer._isoBubbleKey!=='split pipe') {
    layer.innerHTML=markup;
    layer._isoBubbleKey='split pipe';
  }
  const form=layer.firstElementChild, handle=form.nextElementSibling;
  syncSplitForm(form,model);
  const [a,b]=endpoints(model,nodeProj);
  const anchor=a && b ? interpolate(a,b,.5) : null;
  const station=a && b && !model.error ? interpolate(a,b,model.station/model.length) : null;
  const inView=station && station.x>=0 && station.y>=0 && station.x<=view.width && station.y<=view.height;
  const draggable=inView && Math.hypot(b.x-a.x,b.y-a.y)>=8;
  handle.hidden=!draggable;
  if (draggable) Object.assign(handle.style,{left:`${station.x}px`,top:`${station.y}px`});
  const sideWidth=view.height<230 && view.width>=460 ? Math.min(265,Math.floor((view.width-60)/2)) : 316;
  const width=Math.min(sideWidth,view.width-12);
  form.style.width=`${width}px`;
  form.style.maxHeight=`${view.height-12}px`;
  const reserved=station ? [interpolate(a,station,.75),station,interpolate(station,b,.25)] : [];
  const [x,y]=planIsoCompactHudPosition(view,station ?? anchor,width,form.offsetHeight,reserved);
  Object.assign(form.style,{left:`${x}px`,top:`${y}px`});
  if (!inView) return '';
  const {x:sx,y:sy}=station;
  return `<g data-iso-gesture-split-mark pointer-events="none">
    <path d="M${a.x} ${a.y}L${sx} ${sy}" stroke="#facc15" stroke-width="3" fill="none"/>
    <path d="M${sx} ${sy}L${b.x} ${b.y}" stroke="#57caff" stroke-width="3" fill="none"/>
    <circle cx="${sx}" cy="${sy}" r="9" fill="#0f172a" stroke="#facc15" stroke-width="2.5"/>
    <path d="M${sx-4} ${sy}h8m-4-4v8" stroke="#facc15" stroke-width="1.6"/>
  </g>`;
}

export function bindIsoSplitHud(canvas,state,commit,rerender,redraw) {
  let drag=null;
  const model=()=>isoSplitPreview(state.iso3d);
  const update=draft=>{
    state.iso3d={...state.iso3d,gestureDraft:{...draft,recover:true}};
    const form=canvas.querySelector('.iso-split-hud');
    if (form) syncSplitForm(form,model());
    redraw();
  };
  const close=()=>{
    drag=null;
    state.iso3d={...state.iso3d,gestureDraft:null};
    canvas.focus({preventScroll:true});
    rerender();
  };
  canvas.addEventListener('input',event=>{
    if (!event.target.matches('.iso-split-hud input')) return;
    const split=model();
    if (split) update(readIsoSplitDistance(split.draft,split.length,event.target.value));
  });
  canvas.addEventListener('submit',event=>{
    if (!event.target.matches('.iso-split-hud')) return;
    event.preventDefault();
    const split=model();
    if (!split || split.error) return;
    const result=planIsoSplit(state.iso3d.doc,split.draft.id,split.station);
    if (result.ok) {
      drag=null;
      canvas.focus({preventScroll:true});
      commit(result.doc,`Split ${split.draft.id} · created ${result.splitNodeId}`);
    }
  });
  canvas.addEventListener('click',event=>{
    const button=event.target.closest('.iso-split-hud button, [data-iso-split-handle]');
    const split=button && model();
    if (!split) return;
    const data=button.dataset;
    if ('isoGestureClose' in data) close();
    if ('isoSplitMidpoint' in data) update({...split.draft,station:String(split.length/2),splitText:undefined});
    if ('isoSplitFlip' in data && !split.error) update({...split.draft,splitFromEnd:!split.draft.splitFromEnd,splitText:undefined});
    if ('isoSplitHandle' in data && event.detail===0) canvas.querySelector('.iso-split-hud input')?.focus();
  });
  canvas.addEventListener('keydown',event=>{
    if (event.key!=='Escape' || !model()) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    close();
  },true);
  const projection=event=>{
    const split=model(), proj=canvas._isoProj, svg=canvas.querySelector('#iso3d-svg');
    if (!split || !proj || !svg) return null;
    const [a,b]=endpoints(split,proj.nodeProj);
    if (!a || !b) return null;
    return {split,a,b,point:clientToViewCoords(svg,proj,event.clientX,event.clientY)};
  };
  canvas.addEventListener('pointerdown',event=>{
    const handle=event.target.closest('[data-iso-split-handle]');
    if (!handle || event.button!==0 || drag) return;
    const scene=projection(event);
    if (!scene || scene.split.error) return;
    const {split,a,b,point}=scene;
    canvas._isoCancelPendingTap?.();
    event.preventDefault();
    handle.setPointerCapture(event.pointerId);
    drag={ pointer:event.pointerId,draft:split.draft,offset:split.station-projectPointOntoSegment2d(point.x,point.y,a,b).t*split.length };
  });
  canvas.addEventListener('pointermove',event=>{
    if (drag?.pointer!==event.pointerId) return;
    const scene=projection(event);
    if (!scene || scene.split.draft.id!==drag.draft.id || scene.split.draft.segments!==drag.draft.segments) return;
    const {split,a,b,point}=scene;
    const station=splitStationAtPoint(a,b,point,split.length,drag.offset);
    if (station!==null && station!==split.station) update({...split.draft,station:String(station),splitText:undefined});
  });
  canvas.addEventListener('pointerup',event=>{ if (drag?.pointer===event.pointerId) drag=null; });
  const cancelDrag=event=>{
    if (drag?.pointer!==event.pointerId) return;
    const {draft}=drag, current=model()?.draft;
    drag=null;
    if (current?.id===draft.id && current.segments===draft.segments && current.nodes===draft.nodes) update(draft);
  };
  canvas.addEventListener('pointercancel',cancelDrag);
  canvas.addEventListener('lostpointercapture',cancelDrag);
}
