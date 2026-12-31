import { renderIsoComponentIdentity } from './isoBottomActions.js';
import { drawingDirection } from '../../../src/iso3d/isoDrawingAxes.js';
import { hasDesktopHud } from './isoDesktopHud.js';
import { isoStraightSpan } from '../../../src/iso3d/isoRouteEdits.js';
import { isoValveFace } from '../../../src/iso3d/isoValveFlangePlacement.js';
import { clearIsoCanvasAction, gestureDraftIsCurrent, isoCanvasSelection, isoGestureCommands, primaryIsoAction } from './isoCanvasGestureActions.js';
import { currentIsoPlacement } from './isoCatalogContext.js';
import { bindIsoUndo } from './isoCommandBar.js';
import { renderIsoPdfNotice } from './isoPdfExport.js';
import { bindIsoGestureEditor, renderIsoGestureEditor } from './isoGestureEditor.js';
import { bindIsoPlacement, dispatchIsoCanvasCommand, renderIsoPlacement } from './isoPlacementControls.js';
import { isoBottomTarget } from './isoRangeEditHelper.js';
import { bindIsoStepperBar, renderIsoStepperBarHtml } from './isoStepperBar.js';
import { bindIsoThumbRange, renderIsoRangeBarHtml, renderIsoRouteDirection, renderIsoRouteSettings } from './isoThumbControls.js';

const esc = value => String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const command = (action,label,primary=false) => `<button type="button" class="${primary?'iso-apply-btn':'iso-mini-btn'}" data-iso-canvas-command="${action}">${label}</button>`;

export function isoBottomHudContext(iso) {
  const hit = iso.gestureContext ?? isoCanvasSelection(iso);
  const id = hit.node?.id ?? hit.seg?.id;
  const placement = currentIsoPlacement(iso);
  if (placement?.compact || gestureDraftIsCurrent(iso) && (iso.gestureDraft.compact || iso.gestureDraft.kind==='split')) {
    return { mode:'canvas-picker',hit,key:`canvas-picker:${id}` };
  }
  if (placement) return { mode:'placement',hit,key:`placement:${placement.segmentId ?? placement.nodeId}:${placement.type}` };
  if (gestureDraftIsCurrent(iso)) return { mode:'editor',hit,key:`editor:${iso.gestureDraft.kind}:${iso.gestureDraft.id}` };
  if (hit.choices) return { mode:'targets',hit,key:'targets' };
  if (iso.gestureContext) return { mode:'actions',hit,key:`actions:${id ?? 'canvas'}` };
  if (iso.gestureReadout) return { mode:'readout',hit,key:`readout:${iso.gestureReadout.id}` };
  if (!iso.editMode) return { mode:'view',hit,key:`view:${id ?? 'canvas'}` };
  if (iso.drawToolArmed) {
    const { node,segment,tool } = isoBottomTarget(iso);
    return { mode:tool==='PIPE'?'route':'tool',hit,key:`${tool}:${segment?.id ?? node?.id}` };
  }
  const emptyOrigin=hit.kind==='node' && iso.doc.nodes.length===1 && !iso.doc.segments.length;
  return { mode:id && !emptyOrigin?'selection':'idle',hit,key:`selection:${id ?? 'canvas'}` };
}

function titleFor({node,seg,kind,role}) {
  if (seg) return `${seg.id} · ${seg.type}`;
  if (kind==='support') return `${node.id} · ${ {rest:'Rest',guide:'Guide',stop:'Line stop'}[role] ?? 'Restraint' }`;
  if (kind==='junction') return `${node.id} · ${node.meta?.fittingKind==='OLET'?'Olet':'Tee'}`;
  return node ? `Node ${node.id}` : 'Route';
}

function primaryCommands(iso, hit) {
  if (!iso.editMode) return hit.node ? [['inspectSupport','Supports']] : hit.seg ? [['spec','Properties']] : [['fit','Fit route']];
  if (hit.kind==='support') return [['editSupport','Edit restraint']];
  if (iso.toolMode==='SUPPORT' && hit.node) return [['addSupport','Add support']];
  if (hit.kind==='junction') return [['junctionSpec','Fitting properties'],['addSupport','Add support']];
  if (hit.node) return [...(hasDesktopHud() ? [['node','Coordinates']] : []),['extend','Extend route'],['addSupport','Add support']];
  if (hit.seg) {
    const commands = isoGestureCommands(iso,hit);
    return hasDesktopHud() ? commands.slice(0,4) : [commands[0]];
  }
  return [['extend',iso.doc.segments.length?'Continue route':'Start route']];
}

function renderMore(iso,{mode,hit},primary) {
  const selection = ['selection','editor','view','actions'].includes(mode);
  const commands = selection ? isoGestureCommands(iso,hit).filter(([key])=>!primary.some(([shown])=>key===shown) && key!==iso.gestureDraft?.kind) : [];
  const extra = iso.editMode && selection && hit.seg ? `<button type="button" class="iso-mini-btn" data-iso-bottom-continue="${esc(hit.seg.endNodeId)}">Continue from ${esc(hit.seg.endNodeId)}</button>` : '';
  const route = mode==='route' ? renderIsoRouteSettings(iso) : '';
  const target = isoBottomTarget(iso);
  const direction = mode==='tool' && !target.segment && !(target.tool==='FLANGE' && isoValveFace(iso.doc,target.node?.id))
    ? `<div class="iso-range-inputs">${renderIsoRouteDirection(iso)}</div>` : '';
  const stepper = renderIsoStepperBarHtml(iso);
  return `<div class="iso-hud-more-panel" data-iso-detail-kind="${mode}" id="iso-hud-more-panel" aria-label="${mode==='actions'?'Context actions':'Tool details'}">
    ${commands.length || extra ? `<div class="iso-hud-actions">${commands.map(([action,label])=>command(action,label)).join('')}${extra}</div>`:''}
    ${route}${direction}${stepper}</div>`;
}

export function renderIsoBottomHud(iso, context=isoBottomHudContext(iso)) {
  const {mode,hit,key}=context;
  if (mode==='canvas-picker') return '';
  const close = `<button type="button" class="iso-mini-btn" data-iso-hud-close>${mode==='route'?'Done':mode==='tool'?'Cancel tool':'Close'}</button>`;
  const undo = mode==='route' && iso.doc.history?.past?.length ? '<button type="button" class="iso-mini-btn" data-iso-hud-undo aria-label="Undo last edit" title="Undo last edit">↶</button>' : '';
  const moreOpen = mode==='actions' || iso.hudMoreKey===key;
  const more = `<button type="button" class="iso-mini-btn iso-hud-more-toggle" data-iso-hud-more aria-expanded="${moreOpen}" ${moreOpen?'aria-controls="iso-hud-more-panel"':''}><span class="iso-mobile-more">More</span><span class="iso-desktop-more">${mode==='route'?'Route settings':'Details'}</span></button>`;
  const primary = mode==='idle' ? [['extend',iso.doc.segments.length?'Continue route':'Start route']] :
    ['selection','view'].includes(mode) ? primaryCommands(iso,hit) : [];
  const row = (content,controls=more)=>`<div class="iso-hud-row">${content}<div class="iso-hud-actions iso-hud-row-end">${controls}</div></div>`;
  let main;
  if (mode==='placement') return renderIsoPlacement(iso);
  if (mode==='editor') main=renderIsoGestureEditor(iso,more);
  else if (mode==='targets') return row(`<div class="iso-hud-actions" aria-label="Overlapping targets"><strong>Choose a target</strong>${hit.choices.map((choice,index)=>
    `<button type="button" class="iso-mini-btn" data-iso-choose-target="${index}">${esc(titleFor(choice))}</button>`).join('')}</div>`,close);
  else if (mode==='readout') {
    const {id,readout,action,loadCase,label}=iso.gestureReadout;
    main=row(`<div class="iso-hud-identity"><strong>${esc(id)}</strong><small>${esc(readout)}${loadCase?` · ${esc(loadCase)}`:''}</small></div>`,`${command(action,label??'Details',true)}${more}`);
  } else if (mode==='route' || mode==='tool') main=row(`<div class="iso-range-bar" data-iso-range-bar>${renderIsoRangeBarHtml(iso)}</div>`,`${undo}${close}${more}`);
  else if (!hasDesktopHud() && mode==='selection' && hit.seg && primary[0]?.[0]!=='length') main=row(renderIsoRangeBarHtml(iso));
  else {
    const span = hit.seg && isoStraightSpan(iso.doc,hit.seg.id);
    const origin = mode==='idle' ? isoBottomTarget(iso).node?.id : null;
    const info = span ? `${Math.round(span.lengthMm*1000)/1000} mm` : origin;
    const heading = mode==='idle' ? 'Route' : mode==='view' && !hit.seg && !hit.node ? 'View mode' : titleFor(hit);
    main=row(hit.seg && hasDesktopHud() && hit.seg.type!=='PIPE' ? renderIsoComponentIdentity(iso,hit.seg)
      : `<div class="iso-hud-identity"><strong>${esc(heading)}</strong>${info?`<small>${esc(info)}</small>`:''}</div>`,
      `${primary.map(([action,label],i)=>command(action,label,i===0)).join('')}${mode==='actions'?close:more}`);
  }
  return `${main}${moreOpen ? renderMore(iso,context,primary) : ''}`;
}

export function renderIsoHudNotice(iso) {
  const message = iso.errorBanner ?? (iso.pdfExport ? null : iso.infoBanner);
  return `${renderIsoPdfNotice(iso.pdfExport)}${message ? `<div class="iso-banner ${iso.errorBanner?'is-err':'is-info'}" role="${iso.errorBanner?'alert':'status'}"><span>${esc(message)}</span>${iso.errorBanner && !iso.editMode && /View Mode/i.test(message)?' <button type="button" class="iso-mini-btn" data-iso-toggle-edit-mode>Enable Edit Mode</button>':''}</div>`:''}
    ${iso.doc.importWarnings?.length ? `<button type="button" class="iso-mini-btn iso-desktop-warning" data-iso-open="edit">${iso.doc.importWarnings.length} sketch warnings</button><details class="iso-hud-warnings"><summary>${iso.doc.importWarnings.length} source/engineering warnings</summary><ul>${iso.doc.importWarnings.map(w=>`<li>${esc(w)}</li>`).join('')}</ul></details>`:''}`;
}

export function updateIsoHudDrag(hud, iso, preview) {
  const readout=hud?.querySelector('[data-iso-hud-drag]');
  if (!readout) return;
  readout.hidden=!preview;
  if (!preview) return;
  readout.dataset.blocked=String(Boolean(preview.error));
  readout.textContent=`${preview.kind==='move'?'Move':'Route from'} ${preview.fromNodeId} · ${drawingDirection(preview.axis,iso.drawingUpAxis)} · ${preview.lengthMm} mm${preview.error?` · ${preview.error}`:''}`;
}

export function bindIsoBottomHud(host, body, state, onMutate, rerender, redraw, view) {
  const send=(hit,action)=>dispatchIsoCanvasCommand(state,hit,action,view(),rerender);
  const listen = (selector,handler) => body.querySelectorAll(selector).forEach(button=>button.addEventListener('click',()=>handler(button,state.iso3d)));
  listen('[data-iso-canvas-command]',(button,iso)=>{
    const hit = iso.gestureContext ?? isoCanvasSelection(iso);
    const start = button.dataset.isoCanvasCommand==='extend' && hit.kind==='canvas' && isoBottomTarget(iso).node;
    send(start ? {kind:'node',node:start} : hit,button.dataset.isoCanvasCommand);
  });
  listen('[data-iso-choose-target]',(button,iso)=>{
    const hit=iso.gestureContext?.choices?.[Number(button.dataset.isoChooseTarget)];
    if (hit) send(hit,primaryIsoAction(iso,hit));
  });
  listen('[data-iso-hud-more]',(button,iso)=>{
    state.iso3d={ ...iso,hudMoreKey:button.getAttribute('aria-expanded')==='true'?null:isoBottomHudContext(iso).key };
    rerender();
    body.querySelector('[data-iso-hud-more]')?.focus({preventScroll:true});
  });
  listen('[data-iso-bottom-continue]',(button,iso)=>{
    const node=iso.doc.nodes.find(n=>n.id===button.dataset.isoBottomContinue);
    if (node) send({kind:'node',node},'extend');
  });
  listen('[data-iso-bottom-place]',(button,iso)=>{
    const {node,segment:seg}=isoBottomTarget(iso);
    send(seg?{kind:'segment',seg}:{kind:'node',node},'place');
  });
  listen('[data-iso-hud-close]',(button,iso)=>{
    state.iso3d={ ...clearIsoCanvasAction(iso),toolMode:'PICK',errorBanner:null };
    rerender();
  });
  listen('[data-iso-gesture-close]',(button,iso)=>{
    state.iso3d={ ...iso,gestureDraft:null,supportGapDraft:null,hudMoreKey:null };
    rerender();
  });
  bindIsoGestureEditor(body,state,onMutate,rerender,redraw);
  bindIsoStepperBar(body,state,onMutate,rerender);
  bindIsoThumbRange(host,state,onMutate,rerender);
  bindIsoPlacement(host,state,onMutate,rerender);
  bindIsoUndo(body.querySelector('[data-iso-hud-undo]'),state,onMutate);
}
