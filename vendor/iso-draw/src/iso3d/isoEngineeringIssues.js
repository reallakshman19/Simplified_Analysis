import {modelRestraint} from './solvers/engine/frame/supportPresets.js';
// Dispositions affect analysis only. Keep the source and exchange interlocks intact.
function physical(node) {
  const m=node.meta??{};
  return Boolean(Object.values(modelRestraint(node)).some(v=>v===true) || Object.values(m.springs??{}).some(k=>k>0)
    || [...(m.contacts??[]),m.contact].some(c=>c && c.enabled!==false));
}
function evidence(doc,issue,nodeId) {
  const source=doc.sourceMap?.graph?.supports?.find(s=>issue.startsWith(s.id+': '));
  const node=doc.nodes.find(n=>n.id===nodeId);
  if (!source || !doc.exchangeRestraintIssues?.includes(issue)) throw Error('Unrecognized source restraint. Review the original import.');
  if (nodeId && (!node || !physical(node) || !doc.segments.some(s=>[s.startNodeId,s.endNodeId].includes(nodeId))))
    throw Error('Choose a connected node with a physical restraint. Add it on Supports first.');
  const basis=[source,doc.sourceMap.graph.anchors?.find(a=>a.id===source.supportAnchorId),node];
  if(source.supportKind==='SHOE'&&node){
    const c=doc.sourceMap.graph.components?.find(r=>r.id===source.componentId);
    const raw=c?.rawAttributes??{};
    basis.push([c?.pipelineRef,raw.TYPE,raw.KIND,raw.supportType]);
    const links=doc.segments.filter(s=>[s.startNodeId,s.endNodeId].includes(nodeId));
    basis.push(links.map(s=>{
      const other=doc.nodes.find(n=>n.id===(s.startNodeId===nodeId?s.endNodeId:s.startNodeId));
      return [s.id,s.type,s.meta?.sourceLineRef,s.startNodeId,s.endNodeId,other?.x,other?.y,other?.z];
    }));
  }
  return JSON.stringify(basis);
}
export function resolveEngineeringIssue(doc,issue,nodeId,reason) {
  const decisions={...doc.restraintDecisions};
  if (reason===null) delete decisions[issue];
  else {
    if (!reason?.trim()) throw Error('Record an engineering reason for this mapping or exclusion.');
    if (nodeId && Object.entries(decisions).some(([id,d])=>id!==issue && d.nodeId===nodeId))
      throw Error('Another source already uses this support. Reopen that decision first.');
    decisions[issue]={nodeId:nodeId||null,reason:reason.trim(),basis:evidence(doc,issue,nodeId||null)};
  }
  return {...doc,restraintDecisions:decisions};
}

export function engineeringIssues(doc) {
  const pending=[],notes=[];
  for (const issue of doc.exchangeRestraintIssues??[]) {
    const decision=doc.restraintDecisions?.[issue];
    try {
      if (decision?.reason?.trim() && Object.hasOwn(decision,'nodeId') &&
          decision.basis===evidence(doc,issue,decision.nodeId) &&
          (!decision.nodeId || Object.values(doc.restraintDecisions).filter(d=>d.nodeId===decision.nodeId).length===1)) {
        notes.push(issue.split(': ')[0]+' → '+(decision.nodeId??'Excluded from analysis')+' · '+decision.reason);
        continue;
      }
    } catch { /* Changed source or boundary. Require review again. */ }
    pending.push(issue);
  }
  return {pending,notes};
}

// Validate against the live source before it is stripped from the worker copy.
// The exchange document retains every issue, including approved exclusions.
export function workerIssueInputs(doc){
  if(!doc.exchangeRestraintIssues?.length)return {};
  const {pending,notes}=engineeringIssues(doc);
  const source=new Set(doc.exchangeRestraintIssues);
  return {exchangeRestraintIssues:pending,restraintDecisions:undefined,
    importWarnings:[...(doc.importWarnings??[]).filter(w=>!source.has(w)||pending.includes(w)),...notes]};
}
