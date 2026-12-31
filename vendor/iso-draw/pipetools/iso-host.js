// Compatibility shell for the pinned donor, without loading its unrelated modules.
import {createInitialIso3dState, restoreIso3dSession, serializeIso3dSession} from './js/iso3d/state.js';
import {renderIso3dStrip, renderIso3dMain, disposeIso3d} from './js/iso3d/ui.js';
import {readIsoProject} from './js/iso3d/isoProjectState.js';
import {allowIsoReplacement} from './js/iso3d/isoWorkProtection.js';
import {fitCameraToPoints} from '../src/iso3d/isoCamera.js';
import {getIsoCanvasViewport} from './js/iso3d/isoCanvasRenderer.js';
import {setupIsoMeasure} from './sa-iso-measure.js';

const key = 'simplified-analysis:iso-draw:session:v1';
const status = document.getElementById('iso-host-status');
const notify = message => { status.textContent = message; };
let iso = createInitialIso3dState();
let preserveUnreadableSession = false;
try {
  const saved = localStorage.getItem(key);
  if (saved) {
    const parsed = JSON.parse(saved);
    if (parsed?.schema !== 'pipetools-iso3d-sketch/v1' || !parsed.doc) throw Error('Unsupported saved session schema');
    iso = restoreIso3dSession(parsed, iso);
  }
} catch (error) {
  preserveUnreadableSession = true;
  notify('Saved Iso Draw session could not be restored. Original saved data retained: '+error.message);
}
const state = {activeModule:'3D Iso Draw',iso3d:iso,dbIndex:null,sectionDesigner:null};
let disposed = false;
let measure = null;
const actions = {
  rerender() {
    if (disposed) return;
    renderIso3dStrip(document.getElementById('dashboard-zone'), state, actions);
    renderIso3dMain(state, actions);
    measure?.sync();
  },
  updateIso3dSession() {
    if (preserveUnreadableSession) return;
    try { localStorage.setItem(key, JSON.stringify(serializeIso3dSession(state.iso3d))); }
    catch (error) { notify('Local session not saved; use Save project: '+error.message); }
  },
};
actions.rerender();
measure=setupIsoMeasure({getIso:()=>state.iso3d,button:document.getElementById("iso-measure"),output:document.getElementById("iso-measure-output"),fields:document.getElementById("iso-measure-fields"),idInput:document.getElementById("iso-measure-id"),pickButton:document.getElementById("iso-measure-pick")});
const focusButton=document.getElementById('iso-focus-canvas');
const setCanvasFocus=focus=>{
  document.body.dataset.isoCanvasFocus=String(focus);
  focusButton.setAttribute('aria-pressed',String(focus));
  focusButton.textContent=focus?'Restore tools':'Focus canvas';
  requestAnimationFrame(()=>actions.rerender());
};
focusButton.addEventListener('click',()=>setCanvasFocus(focusButton.getAttribute('aria-pressed')!=='true'));
window.addEventListener('keydown',event=>{
  if(event.key==='Escape'&&focusButton.getAttribute('aria-pressed')==='true')setCanvasFocus(false);
});
fetch('./data/db-index.json').then(response => {
  if (!response.ok) throw new Error('HTTP '+response.status);
  return response.json();
}).then(index => {
  if (disposed) return;
  if (!Array.isArray(index.families)) throw new Error('Malformed catalogue index');
  state.dbIndex = index;
  actions.rerender();
}).catch(error => notify('PipeSpec catalogue unavailable: '+error.message));
window.addEventListener('pagehide', () => {
  actions.updateIso3dSession();
  disposed = true;
  measure?.dispose();
  state.activeModule = null;
  disposeIso3d(state);
}, {once:true});
window.addEventListener('pageshow', event => { if (event.persisted && disposed) location.reload(); });

// Explicit geometry-only transfer from the same-origin parent. Treat source
// information as provenance; do not execute a solver or import prior results.
const rackProtocol='sa-iso-rack-handoff/v1';
window.addEventListener('message', event=>{
  if(disposed || event.origin!==window.location.origin || event.source!==window.parent || window.parent===window ||
    event.data?.protocol!==rackProtocol || event.data?.kind!=='project')return;
  const candidate=event.data.project;
  const sourceRevision=candidate?.doc?.rackHandoff?.sourceRevision;
  const reply=message=>window.parent.postMessage({protocol:rackProtocol,kind:'receipt',sourceRevision,message},window.location.origin);
  try {
    if(candidate?.doc?.rackHandoff?.schema!==rackProtocol||typeof sourceRevision!=='string'||candidate.doc.unit!=='mm'||
      candidate.doc.rackHandoff.qualification!=='NOT_ASSESSED')throw Error('Unsupported rack handoff.');
    const project=readIsoProject(candidate);
    if(!allowIsoReplacement(state.iso3d,'Import current rack centreline'))return reply('Rack handoff cancelled. Existing drawing retained.');
    const initial=createInitialIso3dState();
    const camera=fitCameraToPoints(project.doc.nodes.map(n=>[n.x,n.y,n.z]),initial.camera,getIsoCanvasViewport(document.getElementById('iso3d-canvas-host')));
    const next=restoreIso3dSession({schema:project.doc.schema,doc:project.doc,camera,drawingUpAxis:'Z'},initial);
    disposeIso3d(state);
    // Only dispose the owned host children, not the parent app or other tabs.
    document.getElementById('module-stage').replaceChildren();
    document.getElementById('dashboard-zone').replaceChildren();
    state.iso3d={...next,infoBanner:'Imported rack centreline '+sourceRevision+' · geometry only; no engineering result transferred.'};
    actions.updateIso3dSession();
    actions.rerender();
    reply('Rack '+sourceRevision+' imported · '+project.doc.nodes.length+' nodes / '+project.doc.segments.length+' members · geometry only.');
  }catch(error){reply('Rack handoff rejected: '+error.message);}
});
