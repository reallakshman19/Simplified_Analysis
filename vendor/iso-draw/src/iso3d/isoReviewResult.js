/** Strict result inputs for review, without the canvas's missing-value fallbacks. */
import { isoArcPoint } from './isoArcGeometry.js';
import { isoReviewPoint, isoReviewVector } from './isoReviewNodeLimits.js';

export function isoReviewCases(job) {
  return job?.result?.referenceOnly ? {} : job?.cases ?? (job?.result ? { [job.result.caseId??'STATIC']:job.result } : {});
}

export function defaultIsoReviewCase(job) {
  const cases = isoReviewCases(job);
  return (job?.result?.referenceOnly ? null : job?.result?.caseId) ?? Object.keys(cases).find(id=>cases[id].ok) ?? Object.keys(cases)[0] ?? 'DRAWN';
}

const caseFrame = (raw,id) => raw.cases?.[id]?.frame?.results ??
  raw.steps?.find(step=>step.id===id)?.frame?.results;
const triplet = (row,key,start) => {
  const value = row?.[key]?.slice(start,start+3);
  return isoReviewVector(value) ? value : null;
};
const difference = (a,b) => a && b ? a.map((v,i)=>v-b[i]) : null;

function projectStations(doc, frame) {
  const nodes = new Map(doc.nodes.map(n=>[n.id,n]));
  const mapped = {};
  for (const seg of doc.segments) {
    const entry = frame.componentMesh?.[seg.id];
    const parts=entry?.stations, start=nodes.get(seg.startNodeId), end=nodes.get(seg.endNodeId);
    if (!parts?.length || !(entry.lengthMm>0) || !start || !end) continue;
    const a=isoReviewPoint(start), b=isoReviewPoint(end);
    const station = (id,mm) => {
      const t = mm/entry.lengthMm;
      const point = seg.meta?.arc ? isoArcPoint(seg,a,t) : a.map((x,i)=>x+t*(b[i]-x));
      return {id,mm,t,point};
    };
    const stations=[];
    for (const part of parts) {
      const el=frame.elementResults?.[part.childId];
      if (!el?.startNodeId || !el.endNodeId) break;
      const [left,right] = part.reversed ? [el.endNodeId,el.startNodeId] : [el.startNodeId,el.endNodeId];
      if (stations.length && stations.at(-1).id!==left) break;
      if (!stations.length) stations.push(station(left,part.startMm));
      stations.push(station(right,part.endMm));
    }
    if (stations.length===parts.length+1) mapped[seg.id]=stations;
  }
  return mapped;
}

export function isoReviewResult(job,doc,id) {
  const projection=isoReviewCases(job)[id];
  if (job?.status!=='DONE' || !projection?.ok) return null;
  if(job.raw?.rustReference?.route==='LIVE_REVIEW'){
    const reviewStations={},nodes=new Map(doc.nodes.map(n=>[n.id,n]));
    for(const seg of doc.segments){
      const stations=projection.arcStations?.[seg.id],start=nodes.get(seg.startNodeId),arc=seg.meta?.arc;
      if(!stations?.length||!start||!arc)continue;
      const length=Math.hypot(...isoReviewPoint(start).map((x,i)=>x-arc.centerMm[i]))*Math.abs(arc.sweepRad);
      if(!Number.isFinite(length)||length<=0)continue;
      reviewStations[seg.id]=stations.map(({nodeId,t})=>({id:nodeId,t,mm:length*t,point:isoArcPoint(seg,start,t)}));
    }
    return {caseId:id,reviewDisplacements:projection.nodeDisplacements,reviewRotations:projection.nodeRotations,
      reviewContact:projection.reviewContact??null,reviewStations,clearanceBasis:'REVIEWED_COLD_REFERENCE'};
  }
  const raw=job.raw?.raw?.results ?? {};
  const cold=projection.from ? caseFrame(raw,projection.from) : null;
  const hot=caseFrame(raw,projection.to??id) ?? (id==='STATIC' ? raw.frame?.results ?? raw : null);
  if (!hot?.nodeResults || projection.from&&!cold?.nodeResults) return null;
  const reviewDisplacements={}, reviewRotations={};
  for (const [nid,row] of Object.entries(hot.nodeResults)) {
    let u=triplet(row,'displacement',0), r=triplet(row,'displacement',3);
    if (cold) {
      u=difference(u,triplet(cold.nodeResults[nid],'displacement',0));
      r=difference(r,triplet(cold.nodeResults[nid],'displacement',3));
    }
    if (u) reviewDisplacements[nid]=u;
    if (r) reviewRotations[nid]=r;
  }
  const gapToleranceMm = job.raw?.contactAnalysis?.cases?.[id]?.tolerances?.gapMm
    ?? job.solverConfig?.contactToleranceMm ?? 1e-7;
  const records=hot.contact?.records;
  const reviewContact=!cold && Array.isArray(records)
    ? { records,converged:(hot.contactConverged ?? hot.contact.converged)===true,gapToleranceMm } : null;
  return { caseId:id,from:projection.from,to:projection.to,reviewDisplacements,reviewRotations,reviewContact,
    reviewStations:projectStations(doc,hot),clearanceBasis:hot.clearanceBasis??null };
}
