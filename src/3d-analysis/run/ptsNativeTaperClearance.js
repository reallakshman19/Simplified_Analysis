// Bounded true 1× straight concentric taper/pipe clearance screen, supplied
// only by an achieved independently checked native source case. Geometry is
// immutable; endpoint Hermite sampling is not shell deformation or a
// continuous clearance certificate. Curved/hardware/steel envelopes excluded.
import {isoReviewPhysicalClashes} from '../../sketcher/review/source/isoReviewClashes.js';
const vec=(v,n)=>Array.isArray(v)&&v.length===n&&v.every(Number.isFinite),finite=Number.isFinite,positive=v=>finite(v)&&v>0,near=(a,b)=>finite(a)&&finite(b)&&Math.abs(a-b)<=1e-6;
const sub=(a,b)=>a.map((x,i)=>x-b[i]),norm=v=>Math.hypot(...v),point=n=>[n.x,n.y,n.z],samePoint=(a,b)=>vec(a,3)&&vec(b,3)&&norm(sub(a,b))<=1e-6;
const need=(ok,msg)=>{if(!ok)throw Error('Native taper clearance: '+msg);};
const RMAX=.05;
export function reviewedNativeTaperClearance(geometry,frame,c,required){
 need(finite(required)&&required>=0,'explicit nonnegative screening clearance required.');
 const f=frame?.results;need(f&&['CALCULATED','PARTIAL'].includes(frame.status)&&f.contactConverged!==false,'current achieved native frame required.');
 const nodes=new Map(geometry.nodes.map(n=>[n.id,n])),ids=new Set(geometry.segments.map(s=>s.id));
 need(nodes.size===geometry.nodes.length&&ids.size===geometry.segments.length,'duplicate source identity.');
 const segments=[],excluded=[],reviewDisplacements={},reviewRotations={},clearanceBasis={},witnesses=[];
 for(const s of geometry.segments){
  const m=s.meta??{},taper=s.type==='REDUCER';
  if(!['PIPE','REDUCER'].includes(s.type)||m.arc||m.rigid){excluded.push({id:s.id,reason:'Curved or rigid member outside straight pipe/taper envelope scope.'});continue;}
  const a=nodes.get(s.startNodeId),b=nodes.get(s.endNodeId),P=a&&point(a),Q=b&&point(b),L=P&&Q?norm(sub(Q,P)):NaN,e=f.elementResults?.[s.id],D=m.pipe?.od_mm??s.diameter,t=m.pipe?.wall_mm??s.thickness,endD=taper?m.outletOdMm:D,endT=taper?m.outletWallMm:t,ins=m.insulationMm,caseIns=c.settings?.memberCaseOverrides?.[s.id]?.insulationMm??ins,rec=e?.recoverySection,u=f.nodeResults?.[s.startNodeId],v=f.nodeResults?.[s.endNodeId];
  need(vec(P,3)&&vec(Q,3)&&positive(L)&&e?.sourceMemberId===s.id&&e.startNodeId===s.startNodeId&&e.endNodeId===s.endNodeId&&near(e.lengthMm,L)&&near(e.physicalLengthMm,L)&&samePoint(u?.pointMm,P)&&samePoint(v?.pointMm,Q)&&vec(u?.displacement,6)&&vec(v?.displacement,6),'exact original unsplit endpoints/recovered motion unavailable '+s.id);
  need(norm(u.displacement.slice(3))<=RMAX&&norm(v.displacement.slice(3))<=RMAX&&norm(sub(v.displacement.slice(0,3),u.displacement.slice(0,3)))<=.1*L,'small-motion sampled envelope scope exceeded '+s.id);
  need(positive(D)&&positive(t)&&D>2*t&&positive(endD)&&positive(endT)&&endD>2*endT&&near(rec?.odMm,D)&&near(rec?.nominalWallMm,t)&&finite(ins)&&ins>=0&&finite(caseIns)&&caseIns>=0,'exact live annulus or insulation unavailable '+s.id);
  if(taper)need(m.subtype==='CONCENTRIC'&&D>endD&&m.taperPressureModel==='LOCAL_CYLINDER_SCREEN'&&e.pressure?.taperBasis==='LOCAL_CYLINDER_TAPER_SCREEN'&&near(rec.taper?.start?.od,D)&&near(rec.taper?.start?.nominalWall,t)&&near(rec.taper?.end?.od,endD)&&near(rec.taper?.end?.nominalWall,endT),'actual native taper section and original concentric outlet differ '+s.id);
  else need(!rec.taper,'uniform pipe unexpectedly tapered '+s.id);
  segments.push({id:s.id,type:s.type,startNodeId:s.startNodeId,endNodeId:s.endNodeId,diameter:D,meta:{od_mm:D,insulationMm:ins,...(taper?{outletOdMm:endD}:{})}});
  for(const [id,n] of [[s.startNodeId,u],[s.endNodeId,v]]){reviewDisplacements[id]=n.displacement.slice(0,3);reviewRotations[id]=n.displacement.slice(3);}
  clearanceBasis[s.id]={odMm:D,outletOdMm:taper?endD:null,insulationMm:caseIns,envelopeOdMm:null,source:{insulationBasis:'EXACT_REVIEWED_CASE_INPUT'}};
  witnesses.push({id:s.id,startNodeId:s.startNodeId,endNodeId:s.endNodeId,inletOdMm:D,outletOdMm:endD,drawnInsulationMm:ins,caseInsulationMm:caseIns,...(taper?{taperBasis:e.pressure.taperBasis}:{})});
 }
 need(segments.some(s=>s.type==='REDUCER')&&segments.length>1,'no qualified concentric taper and separate straight envelope.');
 const doc={nodes:geometry.nodes,segments},result={caseId:c.id,reviewStations:{},reviewDisplacements,reviewRotations,clearanceBasis};
 const report=isoReviewPhysicalClashes(doc,result,required,[],1000000);
 need(report.drawn.checked===segments.length&&report.deformed.checked===segments.length&&!report.drawn.uncovered.length&&!report.deformed.uncovered.length&&!report.drawn.insulationAssumed.length&&!report.deformed.insulationAssumed.length,'complete bounded straight-envelope evidence required.');
 return {status:'PARTIAL_STRAIGHT_TAPER_CLEARANCE_SCREEN',caseId:c.id,requiredMm:required,scope:'EXACT_NATIVE_STRAIGHT_TAPER_PIPE_HERMITE_1X',engineeringQualified:false,total:geometry.segments.length,excluded,witnesses,rows:report.rows,drawn:report.drawn,deformed:report.deformed,examinedPairs:report.examinedPairs};
}
