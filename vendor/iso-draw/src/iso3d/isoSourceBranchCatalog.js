const key='PIPETOOLS-VERIFIED-BRANCH-CATALOGUE';

export function readIsoSourceBranchCatalog(component) {
  const row=component.rawAttributes?.[key];
  return typeof row==='string' && row.length>0 && row.length<=240
    ? {sourceBranchCatalog:{sourceId:component.id,rowId:row}} : {};
}

export function writeIsoSourceBranchCatalog(doc,graph) {
  const requested=doc.nodes.map(n=>n.meta?.sourceBranchCatalog).filter(Boolean);
  if (!requested.length) return graph;
  if (!doc.sourceMap || graph.lossContract?.some(r=>r.code==='SOURCE_RECONSTRUCTION_LIMITED')) {
    throw Error('Verified branch catalogue links require the original source fitting identities. Use ISO project UXML to keep this edit.');
  }
  const ids=new Set(requested.map(r=>r.sourceId));
  const byId=new Map(requested.map(r=>[r.sourceId,r.rowId]));
  const components=graph.components.map(component=>{
    if (!byId.has(component.id)) return component;
    ids.delete(component.id);
    return {...component,rawAttributes:{...component.rawAttributes,[key]:byId.get(component.id)}};
  });
  if (ids.size) throw Error('A verified branch catalogue link no longer has an original source fitting.');
  return {...graph,components};
}
