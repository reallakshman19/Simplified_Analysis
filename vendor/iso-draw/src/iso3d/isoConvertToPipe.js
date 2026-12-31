import { pushIsoHistory } from './isoRouteModel.js';
import { isoSourceBaseline } from './isoSourceMap.js';
import { projectIsoSourcePipeReplacements } from './isoSourcePipeReplacement.js';
import { clearUnusedElbowPorts, isoPipeReplacementSpan, replaceIsoPieceSection } from './isoStraightPipeReplacement.js';

export function planIsoConvertToPipe(doc, ids) {
  const span=ids.length===1 && isoPipeReplacementSpan(doc,ids[0]);
  if (!span) return {ok:false,error:'Select one rigid or elbow with two distinct endpoints.'};
  const {seg,a,b}=span, source=isoSourceBaseline(doc);
  const sourceBacked=Boolean(seg.meta?.sourceComponentId && source?.segments.some(s=>s.id===seg.id));
  const segments=doc.segments.map(s=>s===seg?replaceIsoPieceSection(s,sourceBacked):s);
  const nodes=seg.type==='ELBOW'?clearUnusedElbowPorts(doc.nodes,segments,new Set([a.id,b.id])):doc.nodes;
  const next={...doc,segments,nodes,selectedSegmentId:seg.id,selectedNodeId:null};
  if (sourceBacked && projectIsoSourcePipeReplacements(source,next).errorId) {
    return {ok:false,error:'The imported fitting has source connections that cannot be transferred to a single straight pipe.'};
  }
  return {ok:true,targets:[seg],doc:{...next,history:pushIsoHistory(doc).history}};
}
