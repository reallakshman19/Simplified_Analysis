import { isRigidIsoSegment } from './isoGeometryActions.js';
import { fitIsoTeeAtNode, isIsoNodeUnrestrained } from './isoFittingFitters.js';
import { insertInlineComponent, isoComponentSection } from './isoRouteEdits.js';
import { axisVector, extricateRouteFromNode, pushIsoHistory } from './isoRouteModel.js';
import { isoTeeSizeRow } from './isoTeeAssembly.js';

const blocked=error=>({ok:false,error});
const xyz=node=>[node.x,node.y,node.z];
const dot=(a,b)=>a.reduce((total,value,i)=>total+value*b[i],0);
const other=(seg,id)=>seg.startNodeId===id?seg.endNodeId:seg.startNodeId;
const axes=['+X','-X','+Y','-Y','+Z','-Z'];

export const isIsoSelectionPipe=seg=>Boolean(seg && !isRigidIsoSegment(seg) &&
  !seg.meta?.rigid && !seg.meta?.arc && !seg.meta?.terminalKind);

export function isoNodeFittingContext(doc,node) {
  const incident=doc.segments.filter(seg=>seg.startNodeId===node.id || seg.endNodeId===node.id);
  const pipes=incident.filter(isIsoSelectionPipe);
  if (incident.length!==2 || incident.some(seg=>seg.meta?.arc)) {
    return {incident,pipes,straight:false,elbow:false,branchAxes:[]};
  }
  const rays=incident.map(seg=>{
    const port=doc.nodes.find(n=>n.id===other(seg,node.id));
    if (!port) return null;
    const origin=xyz(node), delta=xyz(port).map((v,i)=>v-origin[i]), length=Math.hypot(...delta);
    return length>1e-3?delta.map(v=>v/length):null;
  });
  const angle=rays.every(Boolean)?dot(...rays):null;
  const straight=angle!==null && angle<-.9998;
  const elbow=pipes.length===2 && angle!==null && Math.abs(angle)<=.15 && !node.meta?.fittingKind;
  const branchAxes=straight && pipes.length===2 && !node.meta?.fittingKind
    ? axes.filter(axis=>rays.every(ray=>Math.abs(dot(ray,axisVector(axis)))<=.15)) : [];
  return {incident,pipes,straight,elbow,branchAxes};
}

export function planIsoNodeTrim(doc,nodeId,segmentId,type,lengthMm) {
  const node=doc.nodes.find(n=>n.id===nodeId);
  if (!node) return blocked('Select an existing joint.');
  if (!Number.isFinite(lengthMm) || lengthMm<=1e-3) return blocked('Enter a positive installed length.');
  const context=isoNodeFittingContext(doc,node);
  const pipe=context.pipes.find(seg=>seg.id===segmentId);
  if (!context.straight || !pipe) return blocked('Select a straight pipe at this joint.');
  try {
    const result=insertInlineComponent(doc,segmentId,{type,lengthMm,snap:pipe.startNodeId===nodeId?'start':'end'});
    return {ok:true,...result,trimmedPipeId:segmentId,trimNodeId:nodeId};
  } catch (error) {
    return blocked(error.message);
  }
}

export function planIsoTeeBranch(doc,{nodeId,branchAxis,branchLength,row},{pipeRows}={}) {
  const node=doc.nodes.find(n=>n.id===nodeId);
  if (!isIsoNodeUnrestrained(node)) return blocked('Choose a straight header joint without an attached restraint.');
  const context=isoNodeFittingContext(doc,node);
  if (!context.branchAxes.includes(branchAxis)) return blocked('Choose a branch direction perpendicular to the header.');
  const length=Number(branchLength);
  if (!Number.isFinite(length) || length<=1) return blocked('Enter a positive branch reach in mm.');
  if (!row) return blocked('Choose a tee from PipeSpec to preview the three cut-back lengths.');
  const routed=extricateRouteFromNode(doc,{fromNodeId:nodeId,axis:branchAxis,lengthMm:length,type:'PIPE'});
  const pipeId=routed.selectedSegmentId;
  const sizeRow=isoTeeSizeRow(row);
  const result=fitIsoTeeAtNode(routed,nodeId,sizeRow,{pipeRows,newBranchId:pipeId});
  if (!result.ok) return result;
  const {segments}=result.doc, branchTee=segments.find(seg=>result.fittedSegmentIds.includes(seg.id) && seg.meta?.teeRole==='branch');
  const runTee=segments.find(seg=>result.fittedSegmentIds.includes(seg.id) && seg.meta?.teeRole==='run');
  const knownRuns=context.pipes.filter(seg=>seg.diameter>0);
  if (knownRuns.some(seg=>Math.abs(seg.diameter-runTee.diameter)>Math.max(1,seg.diameter*.01))) {
    return blocked('The tee run size must match both connected header pipes.');
  }
  const reducing=String(row.subtype ?? '').toUpperCase().includes('REDUC');
  if (reducing && (branchTee.diameter===runTee.diameter || !branchTee.thickness)) {
    return blocked('Choose a reducing tee with verified branch OD and wall thickness.');
  }
  const pipe=segments.find(seg=>seg.id===pipeId);
  const different=pipe.diameter!==branchTee.diameter || pipe.thickness!==branchTee.thickness;
  const branchPipe=different ? isoComponentSection(pipe,'PIPE') : pipe;
  const od=branchTee.diameter, wall=branchTee.thickness;
  const updated={...branchPipe,diameter:od,thickness:wall,meta:{...branchPipe.meta,od_mm:od,wall_mm:wall,pipe:{od_mm:od,wall_mm:wall},
    schedule:branchTee.meta.schedule??branchPipe.meta?.schedule}};
  return {...result,branchPipeId:pipeId,runCutMm:runTee.meta.c2eMm,branchCutMm:branchTee.meta.c2eMm,
    branchRemainderMm:length-branchTee.meta.c2eMm,doc:{...result.doc,history:pushIsoHistory(doc).history,
      activeNodeId:routed.activeNodeId,segments:segments.map(seg=>seg.id===pipeId?updated:seg)}};
}
