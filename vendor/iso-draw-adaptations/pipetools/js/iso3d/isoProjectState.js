import { evaluateIsoPlacement } from './isoPlacementPlan.js';
import { ISO3D_SKETCH_SCHEMA } from '../../../src/iso3d/isoRouteModel.js';
import { restoreIsoSolverMode } from './isoUiModes.js';

const PROJECT_SCHEMA = 'pipetools-iso3d-project/v1';
const projectFields = ['drawingUpAxis','defaultPipeClass','solverMode','solverConfig'];
const draftFields = ['processDraft','designationDraft','supportInputDraft','supportGapDraft','sectionDraft','gestureDraft','placementDraft','tableEditDraft','caseProfileDraft','sourceRestDraft'];
const bulkDraftFields = ['tab','forms','processValues','groupKey','caseId','dirty'];
const emptyHistory = () => ({past:[],future:[]});
const entries = (value,keys) => Object.fromEntries(keys.filter(key=>value[key]!=null).map(key=>[key,value[key]]));
const record = value => value && typeof value==='object' && !Array.isArray(value);

// Preserve the project envelope as inert JSON, never merge unknown keys
// into runtime solver/UI state. Known fields retain donor semantics.
const projectKeys=new Set(['schema','doc',...projectFields]);
function safeExtensionValue(value) {
  if(value===null||typeof value==='string'||typeof value==='boolean'||Number.isFinite(value))return value;
  if(Array.isArray(value))return value.map(safeExtensionValue);
  if(value&&Object.getPrototypeOf(value)===Object.prototype){
    const rows=Object.entries(value).map(([key,child])=>{
      if(['__proto__','constructor','prototype'].includes(key))throw Error('Unsafe project extension key.');
      return [key,safeExtensionValue(child)];
    });
    return Object.fromEntries(rows);
  }
  throw Error('Project extension is not portable JSON.');
}
export function readProjectExtensions(raw) {
  if(!record(raw))return {};
  return safeExtensionValue(Object.fromEntries(Object.entries(raw).filter(([key])=>!projectKeys.has(key))));
}
export function copyProjectExtensions(raw) {
  if(!record(raw))return {};
  if(Object.keys(raw).some(key=>projectKeys.has(key)))throw Error('Project extension cannot override reserved project fields.');
  return safeExtensionValue(raw);
}

export function isoProjectSnapshot(iso) {
  return {...copyProjectExtensions(iso.projectExtensions),schema:PROJECT_SCHEMA,doc:{...iso.doc,history:emptyHistory()},...entries(iso,projectFields)};
}

function modelContents(doc) {
  const { history, selectedNodeId, selectedSegmentId, activeNodeId, nextNodeSeq, nextSegSeq, caseInputs, ...model }=doc;
  return {...model,caseInputs:caseInputs??null};
}

const same = (a,b) => a===b || JSON.stringify(a)===JSON.stringify(b);

export function hasIsoModelChanges(iso) {
  const saved=iso.savedProject, live=iso.doc;
  if (!saved || !live) return false;
  const a=modelContents(live), b=modelContents(saved.doc);
  return [...new Set([...Object.keys(a),...Object.keys(b)])].some(key=>!same(a[key],b[key])) ||
    !same(copyProjectExtensions(iso.projectExtensions),readProjectExtensions(saved)) ||
    projectFields.some(key=>key==='solverMode'
      ? restoreIsoSolverMode(iso[key])!==restoreIsoSolverMode(saved[key]) : !same(iso[key],saved[key]));
}

export function readIsoProject(raw) {
  if (!record(raw) || raw.schema!==PROJECT_SCHEMA || raw.doc?.schema!==ISO3D_SKETCH_SCHEMA) {
    throw Error('Choose a 3D Iso Draw project JSON file.');
  }
  const { nodes,segments }=raw.doc, nodeIds=new Set(), segmentIds=new Set();
  if (!Array.isArray(nodes) || !nodes.length || !Array.isArray(segments)) throw Error('The project has invalid nodes or pieces.');
  for (const node of nodes) {
    if (!node?.id || typeof node.id!=='string' || nodeIds.has(node.id) || ![node.x,node.y,node.z].every(Number.isFinite)) {
      throw Error('The project has an invalid node or a duplicate node ID.');
    }
    nodeIds.add(node.id);
  }
  for (const seg of segments) {
    if (!seg?.id || typeof seg.id!=='string' || segmentIds.has(seg.id) || !nodeIds.has(seg.startNodeId) || !nodeIds.has(seg.endNodeId)) {
      throw Error('The project has an invalid piece or a missing connection.');
    }
    segmentIds.add(seg.id);
  }
  return isoProjectSnapshot({...raw,projectExtensions:readProjectExtensions(raw),solverConfig:record(raw.solverConfig)?raw.solverConfig:undefined});
}

export function saveIsoProjectBaseline(iso) {
  return {...iso,savedProject:isoProjectSnapshot(iso)};
}

export function isoStagedInputs(iso) {
  const output={};
  for (const key of draftFields) {
    const draft=iso[key];
    if (!draft || ['gestureDraft','placementDraft'].includes(key) && !draft.recover ||
        key==='tableEditDraft' && !Object.keys(draft.values??{}).length) continue;
    const { nodes,segments,targets,result,...values }=draft;
    if (nodes && nodes!==iso.doc.nodes || segments && segments!==iso.doc.segments) continue;
    output[key]=values;
  }
  const bulk=iso.bulkFixDraft;
  if (bulk && bulk.nodes===iso.doc.nodes && bulk.segments===iso.doc.segments && Object.keys(bulk.dirty??{}).length) {
    output.bulkFixDraft=entries(bulk,bulkDraftFields);
  }
  return Object.keys(output).length?output:null;
}

export function isoRecoveryRecord(iso) {
  const drafts=isoStagedInputs(iso);
  if (!drafts && !hasIsoModelChanges(iso)) return null;
  return {baseline:iso.savedProject,drafts,updatedAt:Date.now(),
    ...(drafts?{activeDrawer:iso.activeDrawer,procSection:iso.procSection,gestureSupport:iso.gestureSupport}:{}),
  };
}

export function restoreIsoStagedInputs(iso,recovery) {
  const drafts=entries(recovery?.drafts??{},draftFields);
  if (record(recovery?.drafts?.bulkFixDraft)) {
    drafts.bulkFixDraft={...entries(recovery.drafts.bulkFixDraft,bulkDraftFields),source:iso.doc.sourceMap};
  }
  if (!Object.keys(drafts).length) return iso;
  for (const key of Object.keys(drafts)) {
    const refs={nodes:iso.doc.nodes,segments:iso.doc.segments};
    drafts[key]={...drafts[key],...refs};
  }
  if (drafts.placementDraft) drafts.placementDraft.result=evaluateIsoPlacement(iso,drafts.placementDraft);
  return {...iso,...drafts,editMode:true,drawType:drafts.placementDraft?.type??iso.drawType,activeDrawer:recovery.activeDrawer??iso.activeDrawer,
    procSection:recovery.procSection??iso.procSection,gestureSupport:recovery.gestureSupport??null};
}
