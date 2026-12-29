import {unrotate} from './adapter.js';
const vec=(v)=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite);
const transform=(v,axis,scale=1)=>unrotate(v,axis).map(x=>x*scale);
const require=(ok,msg)=>{if(!ok)throw Error('Signed circular-pipe reference HOLD: '+msg);};
export function projectColdResult(prepared,result){
  const {spec,mapping}=prepared,c=result.caseResults?.[0];
  require(c&&c.nodeDofs.length===spec.nodesM.length&&mapping.nodeIds.length===spec.nodesM.length,'node cardinality mismatch');
  const rows=mapping.nodeIds.map((id,i)=>{
    const d=c.nodeDofs[i];require(Array.isArray(d)&&d.length===6&&d.every(Number.isFinite),'missing signed DOFs '+id);
    return {id,position_mm:transform(spec.nodesM[i],mapping.axis,1000),displacement_mm:transform(d.slice(0,3),mapping.axis,1000),rotation_rad:transform(d.slice(3),mapping.axis),reaction_N:[0,0,0],moment_Nm:[0,0,0],appliedH_N:[0,0,0],appliedH_moment_Nm:[0,0,0],archivedId:mapping.origin==='ARCHIVED_PRIOR_REFERENCE'};
  });
  const supportRows=[],seen=new Set();
  for(const r of c.supportReactions){
    require(Number.isInteger(r.supportIndex)&&spec.supports[r.supportIndex]?.nodeIndex===r.nodeIndex&&vec(r.forceN)&&vec(r.momentNm)&&!seen.has(r.supportIndex),'support index/wrench mismatch');
    seen.add(r.supportIndex);
    const law=spec.supports[r.supportIndex],force=transform(r.forceN,mapping.axis),moment=transform(r.momentNm,mapping.axis);
    // A zero-rate hanger prescribes a load; it does not restrain motion. This applies
    // to both live and archived W/W+H inputs, independently of the solver's support-row label.
    // Keep the actual signed native wrench in the support audit; do not count H as a reaction.
    const appliedH=law.kind==='spring_hanger'&&law.springRateNm===0;
    const row=rows[r.nodeIndex],forceField=appliedH?'appliedH_N':'reaction_N',momentField=appliedH?'appliedH_moment_Nm':'moment_Nm';
    row[forceField]=row[forceField].map((x,i)=>x+force[i]);
    row[momentField]=row[momentField].map((x,i)=>x+moment[i]);
    supportRows.push({id:mapping.supportIds[r.supportIndex],nodeId:mapping.nodeIds[r.nodeIndex],status:r.status,force_N:force,moment_Nm:moment,appliedH,classification:appliedH?'APPLIED_H_LOAD':'REACTION_ON_PIPE'});
  }
  require(seen.size===spec.supports.length,'missing support rows');
  const byParent=new Map(),stressIds=new Set();
  for(const e of result.elementStresses){
    const id=e.elementId,parent=mapping.parentByElement[id];
    require(parent&&!stressIds.has(id)&&Number.isFinite(e.susStressMpa),'missing signed nominal stress '+id);stressIds.add(id);
    const p=byParent.get(parent);
    if(!p||p.nominalStress_MPa<e.susStressMpa)byParent.set(parent,{id:parent,nominalStress_MPa:e.susStressMpa,controllingChild:id,basis:e.stressRecoveryBasis??'NOMINAL_MECHANICAL_ONLY'});
  }
  require(stressIds.size===spec.elements.length,'incomplete flexible-member stress recovery');
  const memberRows=[...byParent.values()],eq=c.equilibrium;
  return {nodeRows:rows,supportRows,memberRows,caseId:c.caseId,caseFormula:spec.referenceCase.formula,massKg:prepared.massKg,equilibrium:{force_N:transform(eq.forceN,mapping.axis),moment_Nm:transform(eq.momentNm,mapping.axis),forceRelative:eq.forceRelative,momentRelative:eq.momentRelative},accepted:result.caseHistory.filter(x=>x.accepted).length,rejected:result.caseHistory.filter(x=>!x.accepted).length,contactHistory:result.caseHistory,nominalOnly:true,codeAssessmentStatus:'NOT_EVALUATED_REFERENCE_CASE',engineeringQualified:false};
}

function peakNormalized(a,b){
 const maxError=Math.max(0,...a.map((v,i)=>Math.hypot(...v.map((x,j)=>x-b[i][j])))),peak=Math.max(0,...b.map(v=>Math.hypot(...v)));
 return {peakNormalizedPercent:peak>0?100*maxError/peak:null,maxAbsolute:maxError,referencePeak:peak,unit:undefined};
}
/** An engineering comparison, not a pass/fail between distinct formulations. */
export function compareSignedRows(projected,legacyRows,legacyStress){
 const relevant=projected.nodeRows.filter(r=>legacyRows[r.id]);
 if(!relevant.length)return {status:'NOT_EVALUATED',message:'No exact node-ID correspondence.'};
 const base=relevant.map(r=>legacyRows[r.id]);
 const stress=projected.memberRows.filter(r=>Number.isFinite(legacyStress[r.id]));
 return {status:'DIAGNOSTIC_ONLY',matchedNodes:relevant.length,expectedNodes:projected.nodeRows.length,matchedMembers:stress.length,expectedMembers:projected.memberRows.length,
  displacement:peakNormalized(relevant.map(r=>r.displacement_mm),base.map(r=>r.displacement_mm)),
  force:peakNormalized(relevant.map(r=>r.reaction_N),base.map(r=>r.reaction_N)),
  moment:peakNormalized(relevant.map(r=>r.moment_Nm),base.map(r=>r.moment_Nm)),
  nominalStress:stress.length?peakNormalized(stress.map(r=>[r.nominalStress_MPa]),stress.map(r=>[legacyStress[r.id]])):null};
}
