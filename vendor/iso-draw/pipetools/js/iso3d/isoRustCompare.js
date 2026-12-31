/** Existing independent kernel comparison on the SAME reviewed cold compilation and accepted load fractions. */
import { createIso3dEngine } from '../../../src/iso3d/solvers/isoSolverRegistry.js';
const tolerance={displacementMm:1e-6,forceN:1e-3,momentNmm:1,stressMPa:1e-4,relative:1e-6};
const norm=v=>Math.hypot(...v);
const compare=(expected,actual,abs)=>{
 let maximum=0,reference=0,count=0,missing=0;
 for(const [id,ref] of Object.entries(expected)){
   const x=actual[id];if(!Array.isArray(x)||x.length!==ref.length||x.some(v=>!Number.isFinite(v))){missing++;continue;}
   maximum=Math.max(maximum,norm(ref.map((v,i)=>v-x[i])));reference=Math.max(reference,norm(ref));count++;
 }
 return {count,missing,maxAbsolute:count?maximum:null,peakNormalizedPct:reference>0?maximum/reference*100:null,passes:missing===0&&count>0&&maximum<=abs+tolerance.relative*reference};
};
export async function compareIsoRustLegacy(prepared,result,signed){
 try {
  if(prepared.bilinearLaws?.length)return {status:'NOT_EVALUATED',reason:'Existing default kernel has no exact source bilinear law admission; no equivalent initial branch is fabricated.'};
  const fractions=result.caseHistory.filter(h=>h.accepted).map(h=>h.fraction);
  const steps=fractions.map((f,i)=>({id:'COLD-'+(i+1),category:'SUSTAINED',settings:{caseMechanicalFactor:f,caseThermalFactor:0}}));
  const legacy=createIso3dEngine().runSolver('contact-history',{...prepared.common,steps});
  const last=legacy.results?.steps?.at(-1)?.frame?.results;
  if(legacy.status!=='CALCULATED'||!last||last.contact?.converged!==true)return {status:'NOT_EVALUATED',reason:'Existing solver did not accept the same cold history',legacyStatus:legacy.status,warnings:legacy.warnings??[],lastStatus:legacy.results?.steps?.at(-1)?.status};
  const sourceNodes=new Set(prepared.common.geometry.nodes.map(n=>n.id));
  const refNodes=Object.fromEntries(signed.nodeRows.filter(n=>sourceNodes.has(n.id)).map(n=>[n.id,n.displacementMm]));
  const displ=compare(refNodes,Object.fromEntries(Object.entries(last.nodeResults).map(([id,n])=>[id,n.displacement.slice(0,3)])),tolerance.displacementMm);
  const refLoads={};
  for(const r of signed.supportRows.filter(r=>!r.appliedH)){const old=refLoads[r.id]??[0,0,0,0,0,0];refLoads[r.id]=[...r.forceN,...r.momentNmm].map((v,i)=>v+old[i]);}
  const react=Object.fromEntries(Object.entries(last.nodeResults).map(([id,n])=>[id,n.reaction??[]]));
  const force=compare(Object.fromEntries(Object.entries(refLoads).map(([k,v])=>[k,v.slice(0,3)])),Object.fromEntries(Object.entries(react).map(([k,v])=>[k,v.slice(0,3)])),tolerance.forceN);
  const moment=compare(Object.fromEntries(Object.entries(refLoads).map(([k,v])=>[k,v.slice(3)])),Object.fromEntries(Object.entries(react).map(([k,v])=>[k,v.slice(3)])),tolerance.momentNmm);
  const oldStress={};
  for(const [id,e] of Object.entries(last.elementResults??{})){
   const v=e.maxEquivalentStressMPa??e.sampledNominalVMMPa??e.nominalMaxEquivalentStressMPa;
   if(Number.isFinite(v)){const parent=id.replace(/::arc:\d+$/,'');oldStress[parent]=[Math.max(oldStress[parent]?.[0]??0,v)];}
  }
  const expectedContacts=signed.contactRecords??[],actualContacts=new Map((last.contact?.records??[]).map(c=>[c.id,c]));
  const contactRows=expectedContacts.map(c=>({id:c.id,rustMode:c.mode,existingMode:actualContacts.get(c.id)?.mode??null}));
  const contactComparison={count:contactRows.length,missing:contactRows.filter(c=>c.existingMode===null).length,different:contactRows.filter(c=>c.existingMode!==null&&c.rustMode!==c.existingMode).length,rows:contactRows};
  const stress=compare(Object.fromEntries(signed.parentMemberIds.map(id=>[id,[signed.elementStresses[id].stressMPa]])),oldStress,tolerance.stressMPa);
  return {status:'NUMERICAL_COMPARISON',engineeringQualified:false,tolerance,legacyStatus:legacy.status,
    legacyEquilibrium:last.globalEquilibrium??null,massKg:{rust:prepared.massKg,existing:last.totalMassKg??null,absoluteDelta:last.totalMassKg==null?null:Math.abs(prepared.massKg-last.totalMassKg)},contactComparison,displ,force,moment,stress,warning:'Same cold input and accepted Rust fractions. The existing backend may use a different numerical/contact formulation; comparisons are diagnostic only, not equivalence or engineering release. Code stresses remain unassessed.'};
 }catch(e){return {status:'NOT_EVALUATED',reason:e.message};}
}
