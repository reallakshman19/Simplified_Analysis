import {curvedCases} from './eb19-curved-project.mjs';
import {d,systems,stages,reference} from './eb20-multicontact-reference.mjs';
export function integratedCases(){
 return systems.flatMap(system=>[.3,0].map(mu=>{
  const b=structuredClone(curvedCases([d.angle]).find(c=>c.mu===mu&&c.profile.basis===system.basis&&c.profile.correction===(system.correction?'YES':'NO')).b);
  b.id='EB20-'+system.id+(mu?'-FRICTION':'-FRICTIONLESS');
  b.geometry.nodes.push({...b.geometry.nodes[1],id:'C',y:d.R+system.L});
  const e=b.geometry.segments[0],m=structuredClone(e.meta);
  for(const key of ['arc','bendRadiusMm','arcMaxAngleDeg','bendFactorMethod','bendPressureCorrection','bendFlexibilityOption','bendFactors','bendRigidCorrection','codeProperties'])delete m[key];
  b.geometry.segments.push({id:'Q',startNodeId:'B',endNodeId:'C',type:'PIPE',diameter:d.D,thickness:d.t,material:e.material,meta:m});
  const settings=(s,i)=>({...s,contacts:['B','C'].map(nodeId=>({...s.contacts[0],id:'REST-'+nodeId,nodeId})),thermalEnabled:!!stages[i].t,pressureMPa:stages[i].P,pressure:{internalMPa:stages[i].P,externalMPa:0,axialBasis:system.basis},nodeOverrides:Object.fromEntries(['B','C'].map((node,j)=>[node,{loads:{x:stages[i].F[3*j],y:stages[i].F[3*j+1],z:0,rx:0,ry:0,rz:stages[i].F[3*j+2]}}]))});
  b.baseSettings=settings(b.baseSettings,0);b.caseDefinitions=b.caseDefinitions.map((c,i)=>({...c,settings:settings(c.settings,i)}));b.steps=b.caseDefinitions.map((c,i)=>({...c,id:'STEP'+(i+1)}));
  return {b,system,mu,expected:reference(system,mu)};
 }));
}
export function integratedComparisons(actual,expected){
 const rows=[],add=(key,w,a,t=1e-7,rel=1e-8)=>rows.push({key,expected:w,actual:a,passed:typeof w==='number'?Number.isFinite(a)&&Math.abs(w-a)<=Math.max(t,Math.abs(w)*rel):w===a});
 expected.forEach((e,i)=>{
  const s=actual?.results?.steps?.[i],r=s?.frame?.results,m=r?.componentMesh?.E,child=r?.elementResults?.[m?.children?.[0]],p=e.step+'/';
  add(p+'identity',e.step,s?.id);add(p+'status','CALCULATED',s?.status);add(p+'mesh','CHORD_MESH',m?.formulation);add(p+'count',e.count,m?.children?.length,0,0);
  add(p+'thermal',e.thermal,child?.thermalStrain,1e-12);add(p+'pressure strain',e.pressure,child?.pressureStrain,1e-12);add(p+'k',e.k,m?.directionalFactors?.flexibilityInPlane,1e-8);
  for(const [j,node] of ['B','C'].entries()){
   const t=s?.transitions?.find(t=>t.id==='REST-'+node&&t.nodeId===node),n=r?.nodeResults?.[node],q=p+node+'/';
   add(q+'mode',e.mode[j],t?.to);add(q+'normal',e.normal[j],t?.normalReactionN,1e-5);add(q+'friction',e.friction[j],t?.frictionGlobalN?.[0],1e-5);
   [e.u[j],e.z[j],0,0,0,e.rotation[j]].forEach((v,k)=>add(q+'motion/'+k,v,n?.displacement?.[k],1e-8));
   add(q+'plastic',e.plastic[j],t?.plasticReferenceMm?.[0],1e-8);add(q+'increment',e.increment[j],t?.incrementalDissipationNmm,1e-7);add(q+'spring',e.energy[j],t?.tangentialSpringEnergyNmm,1e-7);
  }
  add(p+'work',e.work,s?.totalDissipationNmm,1e-7);e.anchor.forEach((v,j)=>add(p+'root/'+j,v,r?.nodeResults?.A?.reaction?.[j],1e-4));
 });return rows;
}
