import {segmentsAt} from '../advanced/modelIndex.js';
import {odMm} from './vectorMath.js';
export function supportArrows({loads,caseId,nodes,segments,verticalAxis,scale=1}){
 if(!loads||loads.pending||loads.failed)return [];
 const cases=loads.loadCases?.cases??[],c=cases.find(c=>c.id===caseId);if(cases.length&&!c)return [];
 const rows=c?.rows??loads.supportReactions??[];
 const arrows=rows.flatMap(r=>{if(!nodes[r.nodeId]||r.released)return [];let f;
  if(c)f=['X','Y','Z'].map(a=>r.F_N?.[a]);
  else if(r.reactionComponents)f=['x','y','z'].map(a=>r.reactionComponents[`f${a}_N`]);
  else if(loads.verticalAxis===verticalAxis&&Number.isFinite(r.reaction_N))f=['X','Y','Z'].map(a=>a===verticalAxis?r.reaction_N:0);
  if(!f?.every(Number.isFinite))return [];const mag=Math.hypot(...f);if(!(mag>0))return [];
  const ods=segmentsAt(segments,r.nodeId).map(odMm).filter(x=>Number.isFinite(x)&&x>0);if(!ods.length)return [];
  return [{nodeId:r.nodeId,force:f,magnitude:mag,od:Math.max(...ods),direction:f.map(x=>x/mag)}];});
 const max=Math.max(0,...arrows.map(a=>a.magnitude));return arrows.map(a=>({...a,length:3*a.od*scale*a.magnitude/max}));
}
