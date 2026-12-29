import { isoArcPoint } from './isoArcGeometry.js';
import { sampleHermiteSegmentPoints } from './isoDeflectedShape.js';
import { isoBetweenPoints, isoPointDistance } from './isoEnvelopeDistance.js';
import { isoReviewPoint, isoReviewVector } from './isoReviewNodeLimits.js';
import { buildClearanceBasis } from '../../../vendors/pts-iso3d/src/iso3d/solvers/engine/rack/clearanceBasis.js';

const tubes = new Set(['PIPE','ELBOW','BEND','ARC','REDUCER']);
const positive = x => Number.isFinite(x) && x>0;

function pathRadii(seg,basis) {
  const insulation=Number.isFinite(basis.insulationMm) && basis.insulationMm>=0 ? basis.insulationMm : null;
  if (insulation==null) return null;
  const start=basis.envelopeOdMm ?? (tubes.has(seg.type)?basis.odMm:null);
  const end=seg.type==='REDUCER' && basis.envelopeOdMm==null ? basis.outletOdMm : start;
  return positive(start) && positive(end) ? [start/2+insulation,end/2+insulation] : null;
}

function arcPath(seg,a,result) {
  const arc=seg.meta.arc;
  const radius=isoPointDistance(a,arc.centerMm);
  const stations = result ? result.reviewStations[seg.id] : [{t:0},{t:1}];
  if (!stations || result && (stations.length<3 ||
      stations.some(s=>!isoReviewVector(result.reviewDisplacements[s.id])))) return null;
  const points = [];
  for (let i=1;i<stations.length;i++) {
    const from=stations[i-1],to=stations[i];
    const span=Math.abs(arc.sweepRad)*(to.t-from.t);
    const steps=Math.max(1,Math.ceil(span/(Math.PI/45)));
    const u=result?.reviewDisplacements[from.id]??[0,0,0], v=result?.reviewDisplacements[to.id]??[0,0,0];
    const allowance=radius*(1-Math.cos(span/steps/2));
    for (let j=i===1?0:1;j<=steps;j++) {
      const fraction=j/steps,t=from.t+(to.t-from.t)*fraction;
      const base=isoArcPoint(seg,a,t), drift=isoBetweenPoints(u,v,fraction);
      if (!base) return null;
      points.push({t,point:base.map((x,k)=>x+drift[k]),allowance});
    }
  }
  return points;
}

function straightPath(seg,a,b,result) {
  if (!result) return [{t:0,point:a},{t:1,point:b}];
  const supplied=result.reviewStations[seg.id];
  const stations=supplied ?? [{id:seg.startNodeId,t:0,point:a},{id:seg.endNodeId,t:1,point:b}];
  const u=result.reviewDisplacements, r=result.reviewRotations;
  if (stations.some(s=>!isoReviewVector(u[s.id]) || !isoReviewVector(s.point))) return null;
  const rigid=seg.meta?.rigid || ['FLANGE','VALVE','RIGID','GASKET'].includes(seg.type);
  const points=[];
  for (let i=1;i<stations.length;i++) {
    const from=stations[i-1],to=stations[i];
    const canCurve=!rigid && isoReviewVector(r[from.id]) && isoReviewVector(r[to.id]);
    if (!rigid && !canCurve) return null;
    const steps=canCurve?16:1;
    const span=sampleHermiteSegmentPoints(from.point,to.point,u[from.id],u[to.id],
      canCurve?r[from.id]:[0,0,0],canCurve?r[to.id]:[0,0,0],1,steps);
    if (span.length!==steps+1) return null;
    for (let j=i===1?0:1;j<=steps;j++) points.push({
      t:from.t+(to.t-from.t)*j/steps,point:span[j],
    });
  }
  return points;
}

function makeIntervals(seg,path,radii) {
  const intervals=[];
  const len = path.slice(1).reduce((sum,p,i)=>sum+isoPointDistance(path[i].point,p.point),0);
  let distance=0;
  for (let i=1;i<path.length;i++) {
    const from=path[i-1],to=path[i],a=from.point,b=to.point,span=isoPointDistance(a,b);
    if (!(span>1e-8)) continue;
    const bodyRadius=Math.max(...[from.t,to.t].map(t=>radii[0]+t*(radii[1]-radii[0])));
    const arcPadding=Math.max(from.allowance??0,to.allowance??0);
    const radius=bodyRadius+arcPadding, tangent=b.map((x,j)=>(x-a[j])/span);
    const low=a.map((x,j)=>Math.min(x,b[j])-radius),high=a.map((x,j)=>Math.max(x,b[j])+radius);
    intervals.push({id:seg.id,startId:seg.startNodeId,endId:seg.endNodeId,
      a,b,low,high,radius,bodyRadius,arcPadding,tangent,len,stationA:distance,stationB:distance+span});
    distance+=span;
  }
  return intervals;
}

export function buildIsoReviewEnvelopes(doc,result,componentRows) {
  const nodes = new Map(doc.nodes.map(n=>[n.id,n]));
  const fallback=buildClearanceBasis(doc.segments,{componentRows});
  const intervals=[], uncovered=[], insulationAssumed=[];
  const pieces = new Map();
  for (const seg of doc.segments) {
    if(result&&seg.meta?.deformedReviewHold){uncovered.push({id:seg.id,reason:seg.meta.deformedReviewHold});continue;}
    const basis = result?.clearanceBasis?.[seg.id] ?? fallback[seg.id];
    const radii = pathRadii(seg,basis), a=isoReviewPoint(nodes.get(seg.startNodeId)),b=isoReviewPoint(nodes.get(seg.endNodeId));
    if (!radii || !isoReviewVector(a) || !isoReviewVector(b)) {
      uncovered.push({ id:seg.id,reason:'Outside envelope or endpoints unavailable' });continue;
    }
    if (seg.type==='ELBOW' && !seg.meta?.arc || seg.meta?.arc && !isoReviewVector(seg.meta.arc.centerMm)) {
      uncovered.push({id:seg.id,reason:'Bend centerline unavailable'});continue;
    }
    const path=seg.meta?.arc ? arcPath(seg,a,result) : straightPath(seg,a,b,result);
    const spans=path?.every(p=>isoReviewVector(p.point)) ? makeIntervals(seg,path,radii) : [];
    if (!spans.length) { uncovered.push({id:seg.id,reason:'Centerline or solved motion unavailable'});continue; }
    if (basis.source?.insulationBasis==='UNSPECIFIED_ZERO_SCREEN') insulationAssumed.push(seg.id);
    pieces.set(seg.id,spans);
    intervals.push(...spans);
  }
  return { intervals,pieces,uncovered,insulationAssumed };
}
