import { canEditIsoTableSection, isoTableEditTargets, isoTableFillDraft, planIsoTableEdit } from '../../../src/iso3d/isoModelTableEdit.js';

export const currentSelection = iso => iso.doc.selectedNodeId ?? iso.doc.selectedSegmentId ?? null;

export function draftIsCurrent(iso,draft) {
  return iso.editMode && draft && draft.selection===currentSelection(iso) &&
    draft.nodes===iso.doc.nodes && draft.segments===iso.doc.segments;
}

export function syncEditor(panel,iso,ui) {
  const form = panel.querySelector('[data-iso-table-form]');
  if (!form || !ui.draft) return;
  const result=planIsoTableEdit(iso.doc,ui.draft);
  const apply=form.querySelector('[data-iso-table-apply]');
  form.querySelector('[data-iso-table-feedback]').textContent=result.ok
    ? ui.draft.kind==='convertToPipe' ? '' : ui.draft.fill ? result.unchanged ? 'All matching rows already have this value.' : ''
      : result.unchanged ? '' : Object.keys(ui.draft.values).length+' field(s) · '+result.targets.length+(ui.draft.kind==='nodeName'?' node':' piece(s)')
    : result.error;
  apply.disabled=!result.ok || result.unchanged===true;
}

export function beginDraft(iso,ui,ids,kind,field) {
  if (!iso.editMode || !ids.length) return;
  const {doc}=iso;
  const targets=kind==='nodeName'?doc.nodes.filter(node=>ids.includes(node.id)):isoTableEditTargets(doc,ids);
  ui.draft={ kind,ids,field,values:{},targets,nodes:doc.nodes,segments:doc.segments,
    selection:currentSelection(iso) };
  ui.focus=kind==='convertToPipe'?'[data-iso-table-cancel]':'[data-iso-table-input]';
}

export function beginTablePropertyEdit(iso,ui,request) {
  const seg=iso.doc.segments.find(piece=>piece.id===iso.doc.selectedSegmentId);
  if (!iso.editMode || !seg) return false;
  const fromSheet=request==='process-sheet';
  const group=fromSheet ? (iso.procSection==='wall'?'wall':'process') : ['process','wall'].includes(request) ? request : 'section';
  let kind='process', field='tOperate';
  if (group==='wall') field='corrosionMm';
  if (fromSheet && iso.procSection==='fluid') field='fluidDensityKgM3';
  if (group==='section') {
    kind=seg.type==='RIGID'?'rigid':canEditIsoTableSection(seg) && seg.diameter>0 && seg.thickness>0 ? 'section' : 'designation';
    field=kind==='rigid'?'customRigidName':kind==='section'?'odMm':'lineNo';
  }
  Object.assign(ui,{open:true,view:'pieces',group,query:'',line:'',type:'',reveal:true});
  ui.marked.clear();
  beginDraft(iso,ui,[seg.id],kind,field);
  return true;
}

export function beginFillDown(iso,ui,rows,id,kind,field) {
  if (!iso.editMode) return;
  const { doc }=iso;
  const draft=isoTableFillDraft(doc,rows,id,kind,field);
  if (!draft) return;
  ui.draft={ ...draft,nodes:doc.nodes,segments:doc.segments,selection:currentSelection(iso) };
  ui.focus='[data-iso-table-cancel]';
}

export function bindTableSubmit(panel,state,ui,commit,rerender) {
  panel.onsubmit=event=>{
    if (!event.target.matches('[data-iso-table-form]')) return;
    event.preventDefault();
    const iso=state.iso3d, d=ui.draft;
    if (!draftIsCurrent(iso,d)) {
      ui.draft=null;
      return rerender();
    }
    const result=planIsoTableEdit(iso.doc,d);
    if (!result.ok || result.unchanged) return syncEditor(panel,iso,ui);
    ui.draft=null;
    ui.marked.clear();
    ui.focus='[data-iso-table-row].is-selected [data-iso-table-select]';
    if (d.kind==='convertToPipe') {
      ui.type='';
      ui.query='';
      ui.reveal=true;
      return commit(result.doc,'Converted '+result.targets[0].id+' to pipe');
    }
    const message=d.fill ? 'Filled down from '+d.fill.sourceId+' · '+d.targets.length+' piece(s)'
      : 'Updated '+result.targets.map(seg=>seg.id).join(', ');
    commit(result.doc,message);
  };
  panel.onkeydown=event=>{
    if (event.key==='Escape' && ui.draft) {
      event.preventDefault();
      ui.draft=null;
      ui.focus='[data-iso-table-row].is-selected [data-iso-table-select]';
      rerender();
    }
  };
}
