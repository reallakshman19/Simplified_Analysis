import { bindPointerDrag, fitIsoInspectorPopup } from './isoInspectorLayout.js';

const icons={
  pop:'M12 4h8v8m0-8-9 9M8 5H5a1 1 0 0 0-1 1v13a1 1 0 0 0 1 1h13a1 1 0 0 0 1-1v-3',
  dock:'M20 5v14m-4-7H4m7-4 5 4-5 4M4 7V5h12M4 17v2h12',
};
export function isoBulkPopupToggle(floating) {
  const label=floating?'Dock bulk editor':'Pop out bulk editor';
  return `<button type="button" class="iso-mini-btn" data-iso-bulk-pin title="${label}" aria-label="${label}" aria-pressed="${floating}">
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7">
      <path d="${floating?icons.dock:icons.pop}"/></svg></button>`;
}

const delta = key => ({ArrowLeft:[-24,0],ArrowRight:[24,0],ArrowUp:[0,-24],ArrowDown:[0,24]})[key];
const viewport = () => ({
  width:window.visualViewport?.width??window.innerWidth,height:window.visualViewport?.height??window.innerHeight,
  left:window.visualViewport?.offsetLeft??0,top:window.visualViewport?.offsetTop??0,
});

export function updateIsoBulkPopup(slot,markup) {
  if (!markup) {
    slot._isoBulkResize?.abort();
    slot._isoBulkResize=null;
    if (typeof slot.hidePopover==='function' && slot.matches(':popover-open')) slot.hidePopover();
    slot.hidden=true;
    slot.replaceChildren();
    return;
  }
  const prior=slot.querySelector('.iso-bulk-popup-body');
  const scroll=prior?.querySelector('.iso-bulk-fields')?.scrollTop??0;
  const shown=new Map(Array.from(prior?.querySelectorAll('[data-iso-bulk-detail]')??[],detail=>[detail.dataset.isoBulkDetail,detail.open]));
  // Keep the shell and resize grip mounted while catalogue/inspector updates
  // repaint the form. A pointer or keyboard interaction must not lose its
  // live resize target during an asynchronous render.
  if (!prior) slot.innerHTML=`<div class="iso-bulk-popup-body"></div>
    <button type="button" class="iso-inspector-pop-grip iso-bulk-resize" data-iso-bulk-resize aria-label="Resize bulk editor"
      title="Drag or use arrow keys to resize"></button>`;
  const body=prior??slot.querySelector('.iso-bulk-popup-body');
  body.innerHTML=markup;
  slot.hidden=false;
  if (typeof slot.showPopover==='function' && !slot.matches(':popover-open')) slot.showPopover();
  const layout=slot._isoBulkLayout??={request:null};
  const paint=()=>{
    const bounds=viewport();
    const initialWidth=Math.min(540,Math.max(260,Math.floor(bounds.width*.48)));
    layout.request??={width:initialWidth,height:Math.min(610,Math.floor(bounds.height*.76)),
      x:bounds.width-initialWidth-14,y:Math.min(118,Math.floor(bounds.height*.18))};
    const height=Math.max(Math.min(280,bounds.height-16),layout.request.height);
    const rect=fitIsoInspectorPopup({...layout.request,height},bounds);
    Object.assign(slot.style,{left:rect.x+bounds.left+'px',top:rect.y+bounds.top+'px',
      width:rect.width+'px',height:rect.height+'px'});
    return rect;
  };
  const modify=(start,dx,dy,move)=>{
    layout.request=move?{...start,x:start.x+dx,y:start.y+dy}:{...start,width:start.width+dx,height:start.height+dy};
    layout.request=paint();
  };
  for (const [attribute,move] of [['move',true],['resize',false]]) {
    const control=slot.querySelector('[data-iso-bulk-'+attribute+']');
    bindPointerDrag(control,paint,(start,dx,dy)=>modify(start,dx,dy,move),slot);
    control.onkeydown=event=>{
      const offsets=delta(event.key);
      if (!offsets) return;
      event.preventDefault();
      modify(paint(),...offsets,move);
    };
  }
  if (!slot._isoBulkResize) {
    slot._isoBulkResize=new AbortController();
    const options={signal:slot._isoBulkResize.signal};
    window.addEventListener('resize',paint,options);
    window.visualViewport?.addEventListener('resize',paint,options);
    window.visualViewport?.addEventListener('scroll',paint,options);
  }
  paint();
  for (const detail of slot.querySelectorAll('[data-iso-bulk-detail]')) {
    if (shown.has(detail.dataset.isoBulkDetail)) detail.open=shown.get(detail.dataset.isoBulkDetail);
  }
  slot.querySelector('.iso-bulk-fields').scrollTop=scroll;
}
