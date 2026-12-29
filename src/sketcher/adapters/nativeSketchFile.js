import {validateSketchCaseProfile} from '../commands/sketchCaseProfile.js';
import {checkProjectFrame,sourceOrientation} from '../../core/geometry/projectFrame.js';
// Validate native graph structure before replacing the editable document.
export function validateNativeSketch(data){
  if(data?.pcfxVersion!==undefined||data?.schemaVersion==='pcfx-roundtrip-adapter-v1')throw Error('PCFX must be opened with Import PCFX so exchange loss is reviewed.');
  if(data?.version!==undefined&&data.version!==1)throw Error("Unsupported native sketch version.");
  if(!data||!data.nodes||typeof data.nodes!=='object'||Array.isArray(data.nodes)||!Array.isArray(data.segments))throw Error('Invalid sketch file — missing nodes or segments.');
  for(const [id,node] of Object.entries(data.nodes)){
    if(!id||id in Object.prototype||!node||!Array.isArray(node.pos)||node.pos.length!==3||!node.pos.every(Number.isFinite))throw Error('Invalid native node coordinates: '+id);
  }
  const ids=new Set();
  for(const segment of data.segments){
    if(!segment||typeof segment.id!=='string'||!segment.id||ids.has(segment.id))throw Error('Missing or duplicate native segment ID: '+segment?.id);
    ids.add(segment.id);
    if(!Object.hasOwn(data.nodes,segment.startNode)||!Object.hasOwn(data.nodes,segment.endNode))throw Error('Missing native segment endpoint: '+segment.id);
  }
  // Missing optional legacy settings retain current application preferences.
  if(data.projectFrame!==undefined)checkProjectFrame(data.projectFrame);
  if(data.sourceLossContract!==undefined&&(!Array.isArray(data.sourceLossContract)||data.sourceLossContract.some(r=>!r||typeof r!=='object'||Array.isArray(r))))throw Error('Invalid native exchange loss contract.');
  const settings={};
  if(Object.hasOwn(data,'sketchCaseProfile'))settings.sketchCaseProfile=validateSketchCaseProfile(data.sketchCaseProfile);
  if(['XY','XZ','YZ'].includes(data.workingPlane))settings.workingPlane=data.workingPlane;
  if(Number.isFinite(data.workingElevation))settings.workingElevation=data.workingElevation;
  if(Number.isFinite(data.designTemperature))settings.designTemperature=data.designTemperature;
  return settings;
}


// The editable document is stored independently of any 3D Calc projection.
export function makeNativeSketch(state, projectFrame){
  const {nodes,segments,workingPlane,workingElevation,designTemperature,sourceModel}=state;
  const {gridSize,snapToGrid,routeBore,historyLimit}=state;
  return {version:1,projectFrame,savedModelRevision:state.modelRevision,workingPlane,workingElevation,
    designTemperature,...(state.sketchCaseProfile?{sketchCaseProfile:state.sketchCaseProfile}:{}),nodes,segments,sourceModel,sourceDiagnostics:state.lastImportDiagnostics??state.diagnostics??[],
    ...(state.lastImportLossContract?.length?{sourceLossContract:state.lastImportLossContract}:{}),
    draftingPreferences:{gridSize,snapToGrid,routeBore,historyLimit}};
}

export function validateArchivedSourceSketch(document){
  if(document?.version!==1||!document.projectFrame)throw Error('Invalid editable source document in this 3D Calc project.');
  validateNativeSketch(document);
  const source=document.sourceModel;
  if(source===null)return document; // source-independent authored archive
  const schema={uxml:'uxml-source/v1',pcf:'pcf-source/v1',staged:'inputxml-managed-stage/v1'};
  if(!source?.format||!Object.hasOwn(schema,source.format)||source.schema!==schema[source.format]||
    !Array.isArray(source.records)||source.records.some(r=>typeof r?.id!=='string'||!r.id||
      !Array.isArray(r.entityIds))||new Set(source.records.map(r=>r.id)).size!==source.records.length||
    (source.format!=='staged'&&(typeof source.rawText!=='string'||!source.rawText.trim()))||
    (source.links!==undefined&&!Array.isArray(source.links))||
    (source.supportMapping&&(!Array.isArray(source.supportMapping.rules)||
      !source.supportMapping.decisions||Array.isArray(source.supportMapping.decisions)||
      typeof source.supportMapping.decisions!=='object')))
    throw Error('Invalid source records or support mapping in this 3D Calc project.');
  if(source.appliedOrientation){
    const applied=source.appliedOrientation;
    const expected=sourceOrientation(applied.sourceUpAxis,applied.projectUpAxis);
    if(JSON.stringify(applied.columns)!==JSON.stringify(expected.columns))
      throw Error('Invalid archived source axis mapping.');
  }
  return document;
}
