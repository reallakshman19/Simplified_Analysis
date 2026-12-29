import { buildIsoReviewEnvelopes } from './isoReviewEnvelopes.js';
import { isoBetweenPoints, isoIntervalsDistance } from './isoEnvelopeDistance.js';

const sharedEnds = (a,b) => [a.startId,a.endId].filter(id=>id===b.startId || id===b.endId);
const pairId = (a,b) => JSON.stringify([a,b].sort());

function outsideJoint(span,ids,distance) {
  if (!ids.length) return [span.a,span.b];
  const from=Math.max(span.stationA,ids.includes(span.startId)?distance:0);
  const to=Math.min(span.stationB,ids.includes(span.endId)?span.len-distance:span.len);
  const length=span.stationB-span.stationA;
  return from<to ? [isoBetweenPoints(span.a,span.b,(from-span.stationA)/length),
    isoBetweenPoints(span.a,span.b,(to-span.stationA)/length)] : null;
}

function intervalClearance(a,b,required) {
  const ends=sharedEnds(a,b), radius=a.radius+b.radius;
  // Join neighborhoods belong to the physical interface, including elbow tangency.
  // Both spans are still tested wherever they extend beyond that interface.
  const x=outsideJoint(a,ends,radius+required+1e-6), y=outsideJoint(b,ends,radius+required+1e-6);
  if (!x || !y) return null;
  const witness=isoIntervalsDistance(...x,...y), {distance}=witness;
  let projectedRadius=radius;
  if (distance>1e-10) {
    const normal=witness.left.map((v,i)=>(witness.right[i]-v)/distance);
    // A valid separating-axis lower bound for flat-ended circular envelopes.
    // Unlike rounded capsule ends, an axial separation does not consume the pipe OD.
    projectedRadius=[a,b].reduce((sum,span)=>{
      const dot=normal.reduce((d,v,i)=>d+v*span.tangent[i],0);
      return sum+span.bodyRadius*Math.sqrt(Math.max(0,1-dot*dot))+span.arcPadding;
    },0);
  }
  const ids=[a.id,b.id].sort(), points=a.id===ids[0]?[witness.left,witness.right]:[witness.right,witness.left];
  return {ids,points,clearanceMm:distance-projectedRadius};
}

function nearPairs(model,required,budget) {
  const sorted=[...model.intervals].sort((a,b)=>a.low[0]-b.low[0]), found=new Map();
  for (const [i,a] of sorted.entries()) {
    for (let j=i+1;j<sorted.length && sorted[j].low[0]<=a.high[0]+required;j++) {
      if (++budget.examined>budget.limit) throw Error('Clearance pair budget exceeded; isolate a representative scope. No complete result.');
      const b=sorted[j];
      if (a.id===b.id || [1,2].some(k=>b.low[k]>a.high[k]+required||a.low[k]>b.high[k]+required)) continue;
      const witness=intervalClearance(a,b,required);
      if (!witness || witness.clearanceMm>required) continue;
      const key=pairId(a.id,b.id), previous=found.get(key);
      if (!previous || witness.clearanceMm<previous.clearanceMm) found.set(key,witness);
    }
  }
  return found;
}

function counterpart(model,ids,required,budget) {
  const [a,b]=ids.map(id=>model.pieces.get(id));
  if (!a || !b) return null;
  let closest = null;
  for (const left of a) for (const right of b) {
    if (++budget.examined>budget.limit) throw Error('Clearance pair budget exceeded; isolate a representative scope. No complete result.');
    const witness=intervalClearance(left,right,required);
    if (witness && (!closest || witness.clearanceMm<closest.clearanceMm)) closest=witness;
  }
  return closest;
}

export function isoReviewPhysicalClashes(doc,result,required=0,componentRows=[],maxPairChecks=1000000) {
  if (!Number.isFinite(required) || required<0) throw Error('Required clearance must be finite and nonnegative.');
  const drawn=buildIsoReviewEnvelopes(doc,null,componentRows);
  const moved=result && !result.from ? buildIsoReviewEnvelopes(doc,result,componentRows) : null;
  const budget={examined:0,limit:maxPairChecks};
  const before=nearPairs(drawn,required,budget), after=moved ? nearPairs(moved,required,budget) : new Map();
  const rows=[];
  for (const key of new Set([...before.keys(),...after.keys()])) {
    const a=before.get(key),b=after.get(key), ids=(a??b).ids;
    const checkedBefore=a??counterpart(drawn,ids,required,budget);
    const checkedAfter=b??(moved?counterpart(moved,ids,required,budget):null);
    const witness=b??a, clearanceMm=witness.clearanceMm;
    const change=!moved?'As drawn':!checkedBefore||!checkedAfter?'Comparison unavailable'
      : a && b?'Existing':b?'New':'Cleared';
    rows.push({ id:key,name:ids.join(' ↔ '),ids,points:(checkedAfter??witness).points,
      point:isoBetweenPoints(...(checkedAfter??witness).points,.5),change, requiredMm:required,
      drawnMm:checkedBefore?.clearanceMm??null,caseMm:checkedAfter?.clearanceMm??null,
      severity:change==='Cleared'?'Clear':clearanceMm< -1e-7?'Envelope overlap':clearanceMm<=1e-7?'At contact tolerance':'Below clearance' });
  }
  const summarize = model => ({
    checked:model.pieces.size,total:doc.segments.length,uncovered:model.uncovered,
    insulationAssumed:model.insulationAssumed,
  });
  return { rows:rows.sort((a,b)=>(a.caseMm??a.drawnMm)-(b.caseMm??b.drawnMm)||a.id.localeCompare(b.id)),
    caseId:moved?result.caseId:null,scale:1,examinedPairs:budget.examined,drawn:summarize(drawn),deformed:moved?summarize(moved):null };
}
