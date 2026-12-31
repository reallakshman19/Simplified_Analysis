import { hasIsoModelChanges, isoProjectSnapshot, isoStagedInputs, readIsoProject, saveIsoProjectBaseline } from './isoProjectState.js';

export const hasUnsavedIsoWork = iso => hasIsoModelChanges(iso) || Boolean(isoStagedInputs(iso));

export function allowIsoReplacement(iso, action) {
  return !hasUnsavedIsoWork(iso) || window.confirm(
    `${action} will replace your 3D Iso Draw sketch. Unsaved changes will be discarded. Select Cancel to keep editing or save the project first.`
  );
}

export function allowIsoExitEdit(iso) {
  return !iso.editMode || !isoStagedInputs(iso) || window.confirm(
    'Exit Edit with pending field changes? Select Cancel to apply the fields first.'
  );
}

export function bindIsoFormRecovery(host,state,actions) {
  let lastDraft='null';
  const sync=()=>{
    const draft=JSON.stringify(isoStagedInputs(state.iso3d));
    if (draft!==lastDraft) {
      lastDraft=draft;
      actions.updateIso3dSession?.();
      const save=document.querySelector('[data-iso-action="save-project"]');
      if (save) save.textContent=hasUnsavedIsoWork(state.iso3d)?'Save project •':'Save project';
    }
  };
  for (const event of ['input','change','pointerup','keyup']) {
    host.addEventListener(event,()=>queueMicrotask(sync));
  }
}

export function bindIsoUnloadWarning(state) {
  // Install beforeunload only while dirty so clean sessions can use the browser page cache.
  const warn = event => {
    event.preventDefault();
    event.returnValue='';
  };
  const sync = () => {
    if (hasUnsavedIsoWork(state.iso3d)) window.addEventListener('beforeunload',warn);
    else window.removeEventListener('beforeunload',warn);
  };
  sync();
  return sync;
}

export function downloadIsoProject(state,downloadText,rerender) {
  const iso=state.iso3d;
  try {
    downloadText('pipetools-iso-project.json',JSON.stringify(isoProjectSnapshot(iso),null,2),'application/json');
    state.iso3d={...saveIsoProjectBaseline(iso),errorBanner:null,infoBanner:isoStagedInputs(iso)
      ? 'Project downloaded. Apply pending form edits and save again to include them.'
      : 'Project downloaded'};
  } catch (error) {
    state.iso3d={...iso,errorBanner:error.message,infoBanner:null};
  }
  rerender();
}

export async function resolveIsoRecovery(saved) {
  if (!saved?.recovery) return saved;
  let baseline;
  try {
    baseline=readIsoProject(saved.recovery.baseline);
    readIsoProject({...baseline,doc:saved.doc});
  } catch {
    return {...saved,recovery:null};
  }
  const dialog=document.createElement('dialog');
  dialog.className='iso-recovery-dialog';
  dialog.setAttribute('aria-labelledby','iso-recovery-heading');
  dialog.innerHTML=`<form method="dialog">
    <h2 id="iso-recovery-heading">Restore unsaved 3D Iso Draw work?</h2>
    <p>A local backup is available. Discarding returns to the last saved or opened sketch.</p>
    <div class="iso-head-actions">
      <button class="iso-mini-btn" value="discard">Discard backup</button>
      <button class="iso-apply-btn" value="restore" autofocus>Restore work</button>
    </div>
  </form>`;
  document.body.append(dialog);
  await new Promise(resolve=>{
    dialog.addEventListener('close',resolve,{once:true});
    dialog.showModal();
  });
  dialog.remove();
  if (dialog.returnValue==='discard') return {...saved,...baseline,recovery:null,schema:saved.schema};
  return saved;
}
