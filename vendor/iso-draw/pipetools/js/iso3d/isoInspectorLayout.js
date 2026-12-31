import { isoSupportLinkEsc as esc } from './isoSupportFocus.js';

const clamp = (value,min,max) => Math.min(Math.max(min,max),Math.max(min,value));
export const fitIsoInspectorPopup = (rect,bounds) => {
  const width=clamp(rect.width,Math.min(260,bounds.width-16),bounds.width-16);
  const height=clamp(rect.height,Math.min(180,bounds.height-16),bounds.height-16);
  return {width,height,x:clamp(rect.x,8,bounds.width-width-8),y:clamp(rect.y,8,bounds.height-height-8)};
};

const popIcon = '<path d="M12 4h8v8m0-8-9 9M8 5H5a1 1 0 0 0-1 1v13a1 1 0 0 0 1 1h13a1 1 0 0 0 1-1v-3"/>';
const dockIcon = '<path d="M20 5v14m-4-7H4m7-4 5 4-5 4M4 7V5h12M4 17v2h12"/>';
const svg = path=>`<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7">${path}</svg>`;

export function isoInspectorShellHtml() {
  return `<aside class="iso-side-col" aria-label="Drawing inspector">
    <div class="iso-panel-controls">
      <button type="button" class="iso-mini-btn iso-inspector-move" data-iso-inspector-move aria-label="Move floating inspector" title="Drag or use arrow keys to move" hidden>Drawing inspector</button>
      <button type="button" class="iso-mini-btn" data-iso-inspector-pop aria-controls="iso-inspector-panel"></button>
      <span data-iso-panel-controls></span>
    </div>
    <div class="iso-drawer-tabs" role="group" aria-label="Drawing inspector views" data-iso-drawer-tabs></div>
    <div class="iso-drawer-host" id="iso-inspector-panel" data-iso-drawer-host hidden></div>
    <section class="iso-drawer-host iso-desktop-details" data-iso-detail-panel aria-label="Tool details" hidden></section>
    <span class="iso-inspector-dock-grip" data-iso-inspector-dock-size role="separator" aria-orientation="vertical" aria-label="Resize inspector width" aria-valuemin="230" tabindex="0"></span>
    <button type="button" class="iso-inspector-pop-grip" data-iso-inspector-pop-size aria-label="Resize floating inspector" title="Drag or use arrow keys to resize" hidden></button>
  </aside>`;
}

export function renderIsoInspectorTabs(drawer, pieceId, issueCount) {
  const properties = `Properties${pieceId ? ` (${esc(pieceId)})` : ''}`;
  return `<button type="button" class="iso-dtab ${drawer === 'spec' ? 'active' : ''}" data-iso-open="spec" aria-label="${properties}"><span class="iso-dtab-wide">${properties}</span><span class="iso-dtab-short">Spec</span></button>
    <button type="button" class="iso-dtab ${drawer === 'edit' ? 'active' : ''} ${issueCount ? 'is-warn' : ''}" data-iso-open="edit">Edit${issueCount ? ` (${issueCount}!)` : ''}</button>
    <button type="button" class="iso-dtab ${drawer === 'process' ? 'active' : ''}" data-iso-open="process">Process</button>
    <button type="button" class="iso-dtab ${drawer === 'support' ? 'active' : ''}" data-iso-open="support" aria-label="Supports"><span class="iso-dtab-wide">Supports</span><span class="iso-dtab-short">Support</span></button>
    <button type="button" class="iso-dtab ${drawer === 'solver' ? 'active' : ''}" data-iso-open="solver">Check</button>
    <button type="button" class="iso-dtab" data-iso-fitting-report aria-haspopup="dialog" title="SIF and flexibility factors">Report</button>
    <button type="button" class="iso-dtab ${drawer === 'results' ? 'active' : ''}" data-iso-open="results">Results</button>
    <button type="button" class="iso-dtab ${drawer === 'settings' ? 'active' : ''}" data-iso-open="settings">Settings</button>`;
}

export function bindPointerDrag(control,begin,update,captureTarget=control) {
  control.onpointerdown = event => {
    if (event.button!==0) return;
    const start = begin();
    const {pointerId,clientX,clientY} = event;
    captureTarget.setPointerCapture(pointerId);
    captureTarget.onpointermove = move => {
      if (move.pointerId===pointerId) update(start,move.clientX-clientX,move.clientY-clientY);
    };
    captureTarget.onlostpointercapture = () => { captureTarget.onpointermove=null; };
    event.preventDefault();
  };
}

export function bindIsoInspectorLayout(workbench,drawer) {
  const panel=workbench.querySelector('.iso-side-col');
  const toggle=panel.querySelector('[data-iso-inspector-pop]');
  const dockGrip=panel.querySelector('[data-iso-inspector-dock-size]');
  const popGrip=panel.querySelector('[data-iso-inspector-pop-size]');
  const dragHandle=panel.querySelector('[data-iso-inspector-move]');
  const layout=panel._isoInspectorLayout ??= { floating:false, rect:null, dockWidth:null };
  if (!drawer) layout.floating=false;
  const bounds=()=>workbench.getBoundingClientRect();
  const sizeDock = (width) => {
    layout.dockWidth=clamp(Math.round(width),230,Math.floor(bounds().width*.57));
    workbench.style.setProperty('--iso-inspector-width',layout.dockWidth+'px');
    dockGrip.setAttribute('aria-valuenow',layout.dockWidth);
  };
  const sizePopup = (requested) => {
    const rect=fitIsoInspectorPopup(requested,bounds());
    layout.rect=rect;
    for (const [key,value] of Object.entries(rect)) panel.style.setProperty('--iso-popup-'+key,value+'px');
  };
  const readPopup = () => {
    const actual=panel.getBoundingClientRect(), parent=bounds();
    return {x:actual.left-parent.left,y:actual.top-parent.top,width:actual.width,height:actual.height};
  };
  const show = () => {
    workbench.dataset.isoInspectorFloating=String(layout.floating);
    toggle.setAttribute('aria-pressed',String(layout.floating));
    const label=layout.floating?'Dock inspector':'Pop out inspector';
    toggle.setAttribute('aria-label',label);
    toggle.title=label;
    toggle.innerHTML=svg(layout.floating?dockIcon:popIcon);
    toggle.hidden=!drawer;
    dragHandle.hidden=popGrip.hidden=!layout.floating;
    if (layout.floating) sizePopup(layout.rect);
  };
  toggle.onclick = () => {
    if (!layout.floating && !layout.rect) {
      const rect=readPopup();
      layout.rect={...rect,width:Math.max(330,rect.width),height:Math.max(310,rect.height)};
    }
    layout.floating=!layout.floating;
    show();
  };
  const dockWidth=()=>panel.getBoundingClientRect().width;
  bindPointerDrag(dockGrip,dockWidth,(start,dx)=>sizeDock(start-dx));
  bindPointerDrag(popGrip,readPopup,(start,dx,dy)=>sizePopup({...start,width:start.width+dx,height:start.height+dy}));
  bindPointerDrag(dragHandle,readPopup,(start,dx,dy)=>sizePopup({...start,x:start.x+dx,y:start.y+dy}));
  const arrows = callback => event => {
    const delta={ArrowLeft:[-24,0],ArrowRight:[24,0],ArrowUp:[0,-24],ArrowDown:[0,24]}[event.key];
    if (!delta) return;
    event.preventDefault();
    callback(...delta);
  };
  dockGrip.onkeydown=arrows(dx=>{ if (dx) sizeDock(dockWidth()-dx); });
  popGrip.onkeydown=arrows((dx,dy)=>{
    const rect=readPopup();
    sizePopup({...rect,width:rect.width+dx,height:rect.height+dy});
  });
  dragHandle.onkeydown=arrows((dx,dy)=>{
    const rect=readPopup();
    sizePopup({...rect,x:rect.x+dx,y:rect.y+dy});
  });
  if (layout.dockWidth!==null) sizeDock(layout.dockWidth);
  else dockGrip.setAttribute('aria-valuenow',Math.round(dockWidth()));
  show();
}
