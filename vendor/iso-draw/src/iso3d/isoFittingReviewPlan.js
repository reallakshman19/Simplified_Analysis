import { isoCornerRevision } from './isoCornerReview.js';
import { pushIsoHistory } from './isoRouteModel.js';
import { buildIsoAdjacency, missingIsoElbowAngle } from './isoTopology.js';
import { readIsoBranchReviews } from './isoBranchReview.js';

const equal=(a,b)=>a===b || JSON.stringify(a)===JSON.stringify(b);
const review=(node)=>[node.meta?.isoCornerDecision,node.meta?.sourceBranchCatalog];
const withoutReview=node=>{
  const {isoCornerDecision,sourceBranchCatalog,...meta}=node.meta??{};
  return {...node,meta};
};

export function changesOnlyIsoFittingReview(before,after) {
  if (before.nodes.length!==after.nodes.length ||
      (equal(before.branchReviews,after.branchReviews) &&
      !after.nodes.some((node,i)=>!equal(review(node),review(before.nodes[i]))))) return false;
  return before.sourceMap===after.sourceMap && before.sourceTopologyBaseline===after.sourceTopologyBaseline &&
    equal(before.segments,after.segments) && equal(before.caseInputs??null,after.caseInputs??null) &&
    equal(before.importWarnings,after.importWarnings) && equal(before.exchangeRestraintIssues,after.exchangeRestraintIssues) &&
    after.nodes.every((node,i)=>equal(withoutReview(node),withoutReview(before.nodes[i])));
}

export function changeIsoFittingReview(doc,row,skip) {
  if (!row) return {error:'Select a fitting review row.'};
  if (row.branchReview) {
    const {kind,id,revision,skipped}=row.branchReview;
    if (skip===skipped) return {};
    const remaining=readIsoBranchReviews(doc.branchReviews).filter(item=>item.kind!==kind || item.id!==id);
    const branchReviews=skip?[...remaining,{kind,id,revision}]:remaining;
    return {doc:{...pushIsoHistory(doc),branchReviews},message:skip?'Skipped branch fitting review':'Reopened branch fitting review'};
  }
  if (!row.node || (skip?row.action!=='corner' && !row.reviewable:row.action!=='reopen')) return {};
  return {...planIsoCornerDecisions(doc,{nodeIds:[row.node.id],action:skip?'keep':'reopen'}),
    message:skip?'Kept elbow corner as drawn':'Reopened elbow review'};
}

export function planIsoCornerDecisions(doc,{nodeIds=[],action,note=''}={}) {
  const rows=[], skipped=[], updates=new Map();
  note=String(note).trim();
  if (!['keep','reopen'].includes(action) || note.length>240 || /[\u0000-\u001f]/.test(note)) {
    return {rows,skipped,error:'Choose a review action and enter an optional reason of up to 240 characters on one line.'};
  }
  const nodes=new Map(doc.nodes.map(node=>[node.id,node])), incident=buildIsoAdjacency(doc.segments);
  for (const id of new Set(nodeIds)) {
    const node=nodes.get(id), legs=incident.get(id)??[];
    const angle=node && missingIsoElbowAngle(node,legs,nodes);
    const revision=angle && isoCornerRevision(node,legs,nodes);
    if (!node || (action==='keep' && !revision) || (action==='reopen' && !node.meta?.isoCornerDecision)) {
      skipped.push({id,detail:action==='keep'?'No unmodeled pipe corner at this node.':'No saved corner decision at this node.'});
      continue;
    }
    const meta={...node.meta};
    if (action==='keep') meta.isoCornerDecision={kind:'keep',revision,note};
    else delete meta.isoCornerDecision;
    updates.set(id,{...node,meta});
    rows.push({id,detail:action==='keep'?angle+'° · Kept as drawn · Local fitting stress unassessed':'Reopened for fitting review'});
  }
  if (!rows.length) return {rows,skipped,error:'No selected corner decisions can be applied.'};
  return {rows,skipped,doc:{...pushIsoHistory(doc),nodes:doc.nodes.map(node=>updates.get(node.id)??node)}};
}
