import {signedPressureCases} from './eb13-signed-pressure.mjs';
import {input as d,profiles,reference} from './eb19-curved-reference.mjs';
export function curvedCases(angles=[4,2,1]){
 return angles.flatMap(angle=>profiles.flatMap(profile=>[.3,0].map(mu=>{
  const b=structuredClone(signedPressureCases[0]),s=b.geometry.segments[0];b.id='EB19-'+profile.id+(mu?'-FRICTION':'-FRICTIONLESS')+'-M'+angle;
  b.geometry.nodes[1]={...b.geometry.nodes[1],x:d.R,y:d.R};Object.assign(s,{diameter:d.D,thickness:d.t});delete s.meta.bendFactors;delete s.meta.codeProperties;
  Object.assign(s.meta,{arc:{centerMm:[0,d.R,0],normal:[0,0,1],sweepRad:Math.PI/2},bendRadiusMm:d.R,arcMaxAngleDeg:angle,bendFactorMethod:'B31J2017_WELDING_90',bendPressureCorrection:profile.correction,bendFlexibilityOption:'STANDARD_165',modulusMPa:d.E,shearModulusMPa:d.E/(2*(1+d.nu)),poisson:d.nu,thermalStrain:.0006,explicitStrainOverride:true});
  const settings=i=>({...b.baseSettings,arcFormulation:'chord',thermalEnabled:!!d.thermal[i],pressureMPa:d.pressure[i],pressure:{internalMPa:d.pressure[i],externalMPa:0,axialBasis:profile.basis},contacts:[{id:'REST-B',nodeId:'B',axis:'y',sign:1,gapMm:0,settlementMm:0,frictionCoefficient:mu,tangentialStiffnessNPerMm:d.kt}],nodeOverrides:{B:{loads:{x:d.loads[i][0],y:d.loads[i][1],z:0,rx:0,ry:0,rz:d.loads[i][2]}}}});
  const cases=d.loads.map((_,i)=>({id:'LOAD'+(i+1),category:'OPERATING',settingsBasis:'RESOLVED',settings:settings(i)}));b.baseSettings=settings(0);b.caseDefinitions=cases;b.steps=cases.map((c,i)=>({...c,id:'STEP'+(i+1)}));return {b,mu,angle,profile,expected:reference(profile,mu,angle),continuum:reference(profile,mu)};
 })));
}
export function curvedComparisons(actual,expected){
 const rows=[],add=(key,w,a,t=1e-7,rel=1e-8)=>rows.push({key,expected:w,actual:a,passed:typeof w==='number'?Number.isFinite(a)&&Math.abs(w-a)<=Math.max(t,Math.abs(w)*rel):w===a});
 for(let i=0;i<expected.length;i++){
  const e=expected[i],s=actual?.results?.steps?.[i],r=s?.frame?.results,t=s?.transitions?.find(x=>x.id==='REST-B'),m=r?.componentMesh?.E,child=r?.elementResults?.[m?.children?.[0]],p=e.step+'/';
  add(p+'identity',e.step,s?.id);add(p+'status','CALCULATED',s?.status);add(p+'mesh','CHORD_MESH',m?.formulation);add(p+'count',e.count,m?.children?.length,0,0);
  add(p+'mode',e.mode,t?.to);add(p+'normal',e.N,t?.normalReactionN,1e-5);add(p+'friction',e.friction,t?.frictionGlobalN?.[0],1e-5);
  e.motion.forEach((v,j)=>add(p+'motion/'+j,v,r?.nodeResults?.B?.displacement?.[j],1e-8));
  e.root.forEach((v,j)=>add(p+'root/'+j,v,r?.nodeResults?.A?.reaction?.[j],1e-4));
  add(p+'plastic',e.plastic,t?.plasticReferenceMm?.[0],1e-8);add(p+'increment',e.increment,t?.incrementalDissipationNmm,1e-7);add(p+'work',e.work,s?.totalDissipationNmm,1e-7);add(p+'spring',e.energy,t?.tangentialSpringEnergyNmm,1e-7);
  add(p+'thermal',e.thermal,child?.thermalStrain,1e-12);add(p+'pressure strain',e.pressure,child?.pressureStrain,1e-12);add(p+'k',e.k,m?.directionalFactors?.flexibilityInPlane,1e-8);
 }return rows;
}
