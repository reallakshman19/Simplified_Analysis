// Compatibility shell for the pinned donor, without loading its unrelated modules.
import {createInitialIso3dState, restoreIso3dSession, serializeIso3dSession} from './js/iso3d/state.js';
import {renderIso3dStrip, renderIso3dMain, disposeIso3d} from './js/iso3d/ui.js';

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
const actions = {
  rerender() {
    if (disposed) return;
    renderIso3dStrip(document.getElementById('dashboard-zone'), state, actions);
    renderIso3dMain(state, actions);
  },
  updateIso3dSession() {
    if (preserveUnreadableSession) return;
    try { localStorage.setItem(key, JSON.stringify(serializeIso3dSession(state.iso3d))); }
    catch (error) { notify('Local session not saved; use Save project: '+error.message); }
  },
};
actions.rerender();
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
  state.activeModule = null;
  disposeIso3d(state);
}, {once:true});
window.addEventListener('pageshow', event => { if (event.persisted && disposed) location.reload(); });
