import { isoSupportPresentation } from './isoSupportPresentation.js';
import { isoReviewPoint, isoReviewVector } from './isoReviewNodeLimits.js';

function bearing(record) {
  if (record.bilateral) return false;
  if (record.axis != null) return record.axis.toLowerCase()==='z' && record.sign===1;
  const n = record.normal;
  return isoReviewVector(n) && n[2]>0 && Math.hypot(n[0],n[1]) <= 1e-7*Math.abs(n[2]);
}
const open = (record,tol) => record.mode==='OPEN' && !record.active && record.clearanceMm>tol;
const engaged = record => record.active===true || ['STICK','SLIP','NORMAL'].includes(record.mode);
const contactKey = record => record.id+'\0'+record.nodeId;

export function isoReviewLiftOff(doc, result, reference, up = 'Z') {
  const nodes = new Map(doc.nodes.map(node=>[node.id,node]));
  const contact = result?.reviewContact, prior = reference?.reviewContact;
  if (!contact?.converged) return { available:false,rows:[],missing:0 };
  const compared = new Map((prior?.converged ? prior.records : []).map(row=>[contactKey(row),row]));
  const rows = [];
  let missing = 0;
  const represented = new Set();
  for (const record of contact.records) {
    const node = nodes.get(record.nodeId);
    if (!node || !bearing(record)) continue;
    const support=isoSupportPresentation(node,up);
    const face=support.rows.find(row=>row.role==='rest' && row.pos==='free');
    if (!face) continue;
    represented.add(node.id);
    if (!Number.isFinite(record.clearanceMm) || !Number.isFinite(record.normalReactionN)) { missing++; continue; }
    const was=compared.get(contactKey(record));
    const state = open(record,contact.gapToleranceMm)
      ? was && engaged(was) ? 'Lifted from '+reference.caseId
        : was && open(was,prior.gapToleranceMm) ? 'Already open' : 'Open'
      : engaged(record) ? 'Seated' : 'At contact tolerance';
    rows.push({ id:contactKey(record).replace('\0',' · '),name:node.id,nodeId:node.id,point:isoReviewPoint(node),
      support:support.name,state, clearanceMm:record.clearanceMm, reactionN:record.normalReactionN,
      open:open(record,contact.gapToleranceMm) });
  }
  missing += doc.nodes.filter(node=>!represented.has(node.id) &&
    isoSupportPresentation(node,up).rows.some(r=>r.role==='rest' && r.pos==='free')).length;
  return { available:true,rows,missing };
}
