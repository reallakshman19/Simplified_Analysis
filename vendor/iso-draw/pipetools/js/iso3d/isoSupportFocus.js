import { applyIsoCanvasAction } from './isoCanvasGestureActions.js';

export const isoSupportLinkEsc = value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

export function focusIsoSupport(iso,id,role,projection) {
  const node=iso.doc.nodes.find(node=>node.id===id);
  if (!node) return iso;
  const next=applyIsoCanvasAction(iso,{kind:'support',node,role},'inspectSupport');
  const p=projection?.nodeProj?.get(id), view=projection?.view;
  if (!p || !view) return next;
  return {...next,camera:{...iso.camera,
    panX:(iso.camera.panX??0)+view.width/2-p.x,panY:(iso.camera.panY??0)+view.height/2-p.y}};
}

export function renderIsoSupportIssueList(messages,links) {
  return messages.map(message=>`<li>${renderIsoSupportIssue(message,links?.[message])}</li>`).join('');
}

export function renderIsoSupportIssue(message,link) {
  const esc=isoSupportLinkEsc;
  return link?`<a href="#iso3d-canvas-host" data-iso-focus-support="${esc(link.nodeId)}" data-iso-focus-role="${esc(link.role)}">${esc(message)}</a>`:esc(message);
}

export function bindIsoSupportIssueLinks(host,state,rerender) {
  host.querySelectorAll('[data-iso-focus-support]').forEach(link=>link.onclick=event=>{
    event.preventDefault();
    const {isoFocusSupport:id,isoFocusRole:role}=link.dataset;
    const canvas=host.querySelector('#iso3d-canvas-host');
    canvas?._isoCancelPendingTap?.();
    const next=focusIsoSupport(state.iso3d,id,role,canvas?._isoProj);
    if (next===state.iso3d) return;
    state.iso3d=next;
    rerender();
    const panel=host.querySelector('#iso-inspector-panel');
    if (panel) panel.scrollTop=0;
    canvas?.focus({preventScroll:true});
  });
}
