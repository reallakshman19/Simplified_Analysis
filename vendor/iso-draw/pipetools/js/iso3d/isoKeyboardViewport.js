import { paintIsoSavedField, refreshIsoSavedFields } from './isoSavedFields.js';

export function bindIsoKeyboardViewport(workbench) {
  const viewport = window.visualViewport;
  const shell = workbench?.closest('.app-shell');
  if (!viewport || !shell) return () => {};
  const lifecycle = new AbortController();
  let fullHeight = viewport.height, lastWidth = viewport.width, frame = 0;
  const clear = () => {
    delete shell.dataset.isoKeyboard;
    shell.style.removeProperty('--iso-visible-height');
    shell.style.removeProperty('--iso-viewport-top');
  };
  const update = () => {
    frame = 0;
    const field = document.activeElement;
    const typing = workbench.contains(field) && field.matches('textarea,input[type="text"],input[type="number"],input:not([type])');
    if (!typing || Math.abs(viewport.width-lastWidth)>40) fullHeight = viewport.height;
    else fullHeight = Math.max(fullHeight,viewport.height);
    lastWidth = viewport.width;
    const phone = window.innerWidth<640 || window.matchMedia('(pointer: coarse)').matches;
    if (!typing || !phone || fullHeight-viewport.height<80) return clear();
    shell.style.setProperty('--iso-visible-height',`${Math.floor(viewport.height)}px`);
    shell.style.setProperty('--iso-viewport-top',`${Math.round(viewport.offsetTop)}px`);
    shell.dataset.isoKeyboard = field.closest('[data-iso-model-table]') ? 'table' : field.closest('[data-iso-drawer-host]') ? 'inspector' : 'hud';
  };
  const schedule = () => { if (!frame) frame=requestAnimationFrame(update); };
  for (const event of ['resize','scroll']) viewport.addEventListener(event,schedule,{signal:lifecycle.signal});
  for (const event of ['focusin','focusout']) workbench.addEventListener(event,schedule,{signal:lifecycle.signal});
  return () => { lifecycle.abort(); cancelAnimationFrame(frame); clear(); };
}

// Keep active draft and keyboard position through worker/catalogue re-renders.
export function rememberIsoInput(host) {
  const el=document.activeElement;
  if (!el || !host.contains(el) || !['INPUT','TEXTAREA'].includes(el.tagName)) return null;
  const attr=Array.from(el.attributes).find(a=>a.name.startsWith('data-iso-')&&!a.name.startsWith('data-iso-saved-')||a.name==='data-proc'||a.name==='data-sup');
  if (!attr || el.type==='file'||el.type==='checkbox'||el.type==='radio') return null;
  return {el,attr:attr.name,attrValue:attr.value,value:el.value,start:el.selectionStart,end:el.selectionEnd,
    hudKey:el.closest('[data-iso-hud-body], [data-iso-detail-panel]')?.dataset.isoHudKey};
}
export function restoreIsoInput(host, focus) {
  refreshIsoSavedFields(host);
  if (!focus || focus.el.isConnected) return;
  const body = host.querySelector('[data-iso-hud-body]');
  if (focus.hudKey && body.dataset.isoHudKey!==focus.hudKey) return;
  const scope = focus.hudKey ? host.querySelector('[data-iso3d-workbench]') : host;
  const el=[...scope.querySelectorAll('['+focus.attr+']')].find(x=>x.getAttribute(focus.attr)===focus.attrValue);
  if (!el||el.disabled) return;
  if (!['data-iso-range-len','data-iso-len-slider'].includes(focus.attr)) el.value=focus.value;
  paintIsoSavedField(el);
  el.focus({preventScroll:true});
  if (focus.start!==null) try { el.setSelectionRange(focus.start,focus.end); } catch {}
}
