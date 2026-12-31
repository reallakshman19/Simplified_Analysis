import { isoLineNo, isoPieceRating } from './isoDesignations.js';

const extension='pipeToolsBranchReviews';
export const ISO_BRANCH_REVIEW_LOSS='PIPETOOLS_BRANCH_REVIEW_NOT_EXPORTED';
export const readIsoBranchReviews = value => Array.isArray(value)?value.filter(item=>item &&
  ['source','node','piece'].includes(item.kind) && typeof item.id==='string' && item.id.length<=512 &&
  typeof item.revision==='string' && item.revision.length<=16384):[];

export function describeIsoBranchReview(row,pieces,nodes,source,decisions) {
  if (!['BRANCH','TEE','OLET'].includes(row.type) ||
      !['Needs review','Ambiguous ports','Branch location'].includes(row.status)) return row;
  const kind=source?'source':row.node?'node':'piece', id=source?.id??row.node?.id??row.seg?.id;
  if (!id) return row;
  const point=id=>{
    const n=nodes.get(id);
    return n?[n.x,n.y,n.z]:null;
  };
  const legs=pieces.map(s=>JSON.stringify([s.meta?.sourceComponentId??s.id,s.meta?.sourceSegmentId??null,
    point(s.startNodeId),point(s.endNodeId),s.type,s.diameter??null,s.thickness??null,s.material??null,
    s.meta?.schedule??null,isoLineNo(s),isoPieceRating(s)])).sort();
  const revision=JSON.stringify([row.type,row.subtype,source?.anchorIds??null,point(row.node?.id),legs,
    row.node?.meta?.branchFitting??null]);
  const saved=decisions.find(item=>item.kind===kind && item.id===id);
  const skipped=saved?.revision===revision;
  return {...row,branchReview:{kind,id,revision,skipped},...(skipped?
    {status:'Skipped',action:null,detail:'Branch fitting review skipped · Local fitting stress unassessed'}:
    saved?{status:'Changed since review'}:{})};
}

export function writeIsoBranchReviews(doc,graph) {
  const reviews=readIsoBranchReviews(doc.branchReviews);
  if (!reviews.length && !Object.hasOwn(graph.adapter??{},extension)) return graph;
  const sourcePreserved=doc.sourceMap && !graph.lossContract?.some(r=>r.code==='SOURCE_RECONSTRUCTION_LIMITED');
  const ids=new Set(sourcePreserved?graph.components.map(c=>c.id):[]);
  const items=reviews.filter(item=>item.kind==='source' && ids.has(item.id));
  const adapter={...graph.adapter};
  delete adapter[extension];
  if (items.length) adapter[extension]={version:1,items};
  const omitted=reviews.filter(item=>!items.includes(item));
  const lossContract=(graph.lossContract??[]).filter(item=>item.code!==ISO_BRANCH_REVIEW_LOSS);
  if (omitted.length) lossContract.push({code:ISO_BRANCH_REVIEW_LOSS,severity:'WARNING',
    affectedIds:omitted.map(item=>item.id),message:'Use ISO project UXML to retain these skipped branch reviews.'});
  return {...graph,adapter,lossContract};
}

export function restoreIsoBranchReviews(doc,graph) {
  const data=graph.adapter?.[extension];
  if (data?.version!==1) return doc;
  const ids=new Set(graph.components.map(c=>c.id));
  const reviews=readIsoBranchReviews(data.items).filter(item=>item.kind==='source' && ids.has(item.id));
  return reviews.length?{...doc,branchReviews:reviews}:doc;
}
