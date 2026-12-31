import { readIsoCornerDecision } from './isoCornerReview.js';

const extension='pipeToolsCornerReviews';
export const ISO_CORNER_REVIEW_LOSS='PIPETOOLS_CORNER_REVIEW_NOT_EXPORTED';

export function writeIsoCornerReviews(doc,graph) {
  const decisions=doc.nodes.flatMap(node=>{
    const decision=readIsoCornerDecision(node.meta?.isoCornerDecision);
    return decision?[{node,decision}]:[];
  });
  if (!decisions.length && !Object.hasOwn(graph.adapter??{},extension)) return graph;
  const adapter={...graph.adapter};
  delete adapter[extension];
  const source=doc.sourceTopologyBaseline??doc.sourceMap;
  const anchors=new Set(graph.anchors.map(a=>a.id));
  const matches=new Map();
  if (source && !graph.lossContract?.some(entry=>entry.code==='SOURCE_RECONSTRUCTION_LIMITED')) {
    for (const [anchor,node] of Object.entries(source.anchors)) {
      if (!anchors.has(anchor)) continue;
      if (!matches.has(node)) matches.set(node,[]);
      matches.get(node).push(anchor);
    }
  }
  const items=[], affectedIds=[];
  for (const {node,decision} of decisions) {
    const anchorIds=matches.get(node.id);
    if (anchorIds?.length) items.push({anchorIds:anchorIds.sort(),decision});
    else affectedIds.push(node.id);
  }
  if (items.length) adapter[extension]={version:1,items};
  const lossContract=(graph.lossContract??[]).filter(entry=>entry.code!==ISO_CORNER_REVIEW_LOSS);
  if (affectedIds.length) lossContract.push({code:ISO_CORNER_REVIEW_LOSS,severity:'WARNING',affectedIds,
    message:'The piping exchange cannot identify these review junctions. Use ISO project UXML to preserve the saved corner decisions.'});
  return {...graph,adapter,lossContract};
}

export function restoreIsoCornerReviews(doc,graph) {
  const payload=graph.adapter?.[extension];
  if (payload?.version!==1 || !Array.isArray(payload.items)) return doc;
  const matches=new Map(), ambiguous=new Set();
  let missed=0;
  for (const {anchorIds,decision:raw} of payload.items.filter(item=>item && typeof item==='object')) {
    const decision=readIsoCornerDecision(raw);
    const ids=new Set(Array.isArray(anchorIds)?anchorIds.map(id=>doc.sourceMap?.anchors[id]??null):[]);
    const nodeId=ids.size===1?[...ids][0]:null;
    if (!nodeId || !decision) { missed++; continue; }
    if (matches.has(nodeId)) ambiguous.add(nodeId);
    matches.set(nodeId,decision);
  }
  const warning='Some saved corner decisions could not be matched to a unique source junction.';
  return {...doc,nodes:doc.nodes.map(node=>matches.has(node.id) && !ambiguous.has(node.id)
    ? {...node,meta:{...node.meta,isoCornerDecision:matches.get(node.id)}} : node),
  ...(missed || ambiguous.size?{importWarnings:[...(doc.importWarnings??[]),warning]}:{})};
}
