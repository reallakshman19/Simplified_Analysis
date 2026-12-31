/** Project the factors retained by an accepted solve. No fitting rules run here. */
import { needsIsoElbowPressureChoice } from './isoFrameSettings.js';

const fittingTypes=new Set(['ELBOW','BEND','ARC','TEE','OLET','REDUCER','FLANGE','VALVE','CAP','GASKET']);
const finite=value=>Number.isFinite(value)?value:null;
const hasFactorOverride=values=>values.some(value=>Number.isFinite(value) && value!==1);

function factorBasis(resolution,usesOverride) {
  const factors=resolution?.factors;
  if (factors) {
    if (resolution.automaticUnavailable) return 'Supplied fallback';
    if (resolution.directionalSource==='B31J_ELBOW') return 'Calculated B31J-2017 elbow';
    if (resolution.directionalSource==='CLASSICAL') return 'Classical bend screen';
    if (resolution.directionalSource==='BEND_SCREEN') return 'Circular bend screen';
    return 'Supplied directional factors';
  }
  if (resolution?.stressFactors || usesOverride) return 'Supplied factor or stiffness';
  return 'Nominal mechanics';
}

function mechanicalFactors(member,physical) {
  if (!physical) {
    const recovery=member.sectionRecovery?.bendingFactors;
    const k=member.appliedFlexibility??{};
    return {sifIn:finite(recovery?.z),sifOut:finite(recovery?.y),kIn:finite(k.inPlane),kOut:finite(k.outOfPlane),
      eiIn:finite(k.inPlaneEI),eiOut:finite(k.outOfPlaneEI)};
  }
  const {stressFactors,bodyStiffness,directionalBending,bendFlexibility=1}=physical;
  return {sifIn:finite(stressFactors?.inPlane),sifOut:finite(stressFactors?.outOfPlane),
    kIn:bodyStiffness?.EIz_Nmm2==null?finite(directionalBending?.inPlane??bendFlexibility):null,
    kOut:bodyStiffness?.EIy_Nmm2==null?finite(directionalBending?.outOfPlane??bendFlexibility):null,
    eiIn:finite(bodyStiffness?.EIz_Nmm2),eiOut:finite(bodyStiffness?.EIy_Nmm2)};
}

function memberFactorRow(seg,member,component,physical) {
  const resolution=member.fittingResolution??member.input?.fitting??component?.fittingResolution;
  const values=mechanicalFactors(member,physical);
  const override=hasFactorOverride([values.sifIn,values.sifOut,values.kIn,values.kOut]) || values.eiIn!==null || values.eiOut!==null;
  if (!seg.meta?.arc && !fittingTypes.has(seg.type) && !resolution?.factors && !resolution?.stressFactors && !override) return null;
  const factors=resolution?.factors;
  const warnings=resolution?.warnings??[];
  const elbow=Boolean(seg.meta?.arc) || ['ELBOW','BEND','ARC'].includes(seg.type);
  const nominalElbowFlexibility=elbow && !factors && values.kIn===1 && values.kOut===1 && values.eiIn===null && values.eiOut===null;
  return {...values,pieceId:seg.id,type:seg.type,sourceId:seg.meta?.sourceComponentId??null,
    basis:factorBasis(resolution,override),source:factors?.source??null,warnings,
    nominalElbowFlexibility,needsPressureChoice:needsIsoElbowPressureChoice(warnings),
    pressureCorrection:factors?.pressureCorrection??null,pressureMPa:finite(factors?.pressureMPa)};
}

function memberRows(frame,segments) {
  const physical=new Map((frame.physicalProject?.members??[]).map(member=>[member.id,member]));
  return segments.flatMap(seg=>{
    const component=frame.componentResults?.[seg.id];
    const grouped=new Map();
    for(const id of component?.children??[seg.id]) {
      const member=frame.elementResults?.[id]??frame.memberResults?.[id];
      if(!member || physical.get(id)?.rigid) continue;
      const row=memberFactorRow(seg,member,component,physical.get(id));
      if(!row) continue;
      const key=JSON.stringify(row), entry=grouped.get(key)??{...row,memberIds:[]};
      entry.memberIds.push(id);
      grouped.set(key,entry);
    }
    if(grouped.size) return [...grouped.values()];
    if(fittingTypes.has(seg.type) && (component?.kind==='EXACT_RIGID_LINK' || physical.get(seg.id)?.rigid)) {
      return [{pieceId:seg.id,type:seg.type,basis:'Rigid body',memberIds:[],warnings:['Forces transmitted through a rigid link.']}];
    }
    return [];
  });
}

function localIndexRows(frame) {
  return Object.values(frame.localComponentEnds??{}).map(row=>({
    pieceId:row.memberId,nodeId:row.nodeId,location:[row.nodeId,row.end?.toLowerCase()].filter(Boolean).join(' · '),
    type:row.family??'Port',basis:row.indices?'Local port stress screen':'Local indices unavailable',
    source:[row.edition,row.source].filter(Boolean).join(' · '),...row.indices,
  }));
}

function assessmentIndexRows(frame,members) {
  const rows=new Map();
  for(const [id,member] of Object.entries(members??{})){
    const code=member.codeStress, factors=code?.factors;
    if(!factors) continue;
    const element=frame?.elementResults?.[id];
    const row={pieceId:element?.sourceMemberId??id,type:code.assessmentSource?.componentType??'Member',
      location:code.loadCategory,basis:'Stress assessment indices',source:[code.edition,factors.source].filter(Boolean).join(' · '),
      inPlane:factors.inPlane,outOfPlane:factors.outOfPlane,axial:factors.axial,torsion:factors.torsion};
    rows.set(JSON.stringify(row),row);
  }
  return [...rows.values()];
}

function branchNotes(frame,indexRows) {
  const records=[...Object.values(frame.componentResults??{}),...Object.values(frame.memberResults??{})];
  const nodes=new Map();
  for(const record of records) for(const port of (record.fittingResolution??record.input?.fitting)?.branchPorts??[]) nodes.set(port.nodeId,port.status);
  const covered=new Map();
  for(const row of indexRows) if(row.basis==='Local port stress screen') covered.set(row.nodeId,(covered.get(row.nodeId)??0)+1);
  return [...nodes].flatMap(([node,status])=>{
    const count=covered.get(node)??0;
    if(status!=='THREE_PORT') return [`${node} · Branch ports unresolved`];
    return count<3?[`${node} · ${count}/3 local branch port indices in this solve`]:[];
  });
}

function frameSection(id,frame,segments,members) {
  if(!frame) return {id,rows:[],indices:[],notes:['No solved frame for this state.']};
  const local=localIndexRows(frame);
  return {id,rows:memberRows(frame,segments),indices:[...local,...assessmentIndexRows(frame,members)],notes:branchNotes(frame,local)};
}

function screeningSection(raw,segments) {
  if(raw.frame?.results) return frameSection(null,raw.frame.results,segments);
  const rows=(raw.legResults??[]).filter(leg=>leg.sif).map(leg=>({pieceId:leg.segmentId,type:'Screening leg',basis:'Legacy guided-cantilever screen',
    sifIn:leg.sif.i_i??1,kIn:leg.sif.k??1,sifOut:null,kOut:null,memberIds:[leg.segmentId]}));
  return {id:null,rows,indices:[],notes:[]};
}

export function projectIsoFittingFactorReport(job,requestedCaseId=job?.result?.caseId) {
  const raw=job?.raw?.raw?.results;
  const selected=job?.cases?.[requestedCaseId]??job?.result;
  const solverId=job?.raw?.solverId??job?.solverId;
  const report={solverId,inputFingerprint:job?.identity?.inputFingerprint,caseId:selected?.caseId,sections:[]};
  if(job?.status==='STALE') return {...report,message:'The model or solve inputs changed. Run Check to refresh the report.'};
  if(job?.status!=='DONE' || !raw) return {...report,message:'Run Check to produce a fitting-factor report.'};
  if(!selected?.ok) return {...report,message:selected?.reason??'No solved results for this case.'};
  const segments=job.raw.readiness?.geometry?.segments??[];
  const frameFor=id=>raw.cases?.[id]?.frame?.results??raw.steps?.find(step=>step.id===id)?.frame?.results;
  const range=raw.ranges?.[selected.caseId];
  const sections=selected.from ? [
    frameSection(selected.from,frameFor(selected.from),segments),
    frameSection(selected.to,frameFor(selected.to),segments),
  ] : selected.caseId ? [frameSection(selected.caseId,frameFor(selected.caseId),segments,raw.cases?.[selected.caseId]?.members)] :
    ['gc3d-cantilever','branch-screening'].includes(solverId)?[screeningSection(raw,segments)]:[frameSection(null,raw,segments)];
  if(range){
    const indices=assessmentIndexRows(frameFor(selected.to),range.members);
    if(indices.length) sections.push({id:selected.caseId,rows:[],indices,notes:[]});
  }
  const note=selected.from?'Flexibility and bending recovery are shown for each solved endpoint state.':
    selected.category==='OPERATING' && solverId==='piping-load-cases'?'Operating stress is reported on a nominal basis. The table shows the stored bending recovery factors.':null;
  return {...report,sections,note};
}
