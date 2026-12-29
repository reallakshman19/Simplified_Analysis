import {circularSection} from '../props/sectionProps.js';
import {cylinderPressureStress,pressureCombinedStress} from './pressureStress.js';
import {solidForces} from './harmonicSolid.js';
import {localSolid,taperLoad,rigidLoad} from './localSolid.js';
import {assessHotspots} from './rigidHotspots.js';

const finite=Number.isFinite;
const dot=(a,b)=>a.reduce((v,x,i)=>v+x*b[i],0);
const reject=message=>({status:'UNAVAILABLE',warnings:[message]});
const vector=v=>Array.isArray(v)&&v.length===3&&v.every(finite);
const positive=v=>finite(v)&&v>0;

function combine(od,wall,p,load){
 const section=circularSection({od,wall});
 const stress=cylinderPressureStress({odMm:od,wallMm:wall,internalMPa:p.internalMPa,externalMPa:p.externalMPa??0});
 if(!section||!stress||!['CLOSED_END_EXTENSION','MEMBRANE_ONLY','AXIAL_INCLUDED_IN_FRAME','OPEN_END'].includes(p.axialBasis))return null;
 const axialMembraneMPa=['CLOSED_END_EXTENSION','MEMBRANE_ONLY'].includes(p.axialBasis)?stress.closedEndAxialMPa:0;
 return pressureCombinedStress({A:section.area,Z:section.sectionModulus,nominalOD:od},load,{stress,axialMembraneMPa});
}

// Use achieved (load-factored) pressure and signed section forces at the same
// station. The local cylinder calculation does not resolve transition peaks.
export function recoverReducer(member,input={},profile,limit){
 const p=member.pressure,taper=member.recoverySection?.taper;
 if(!p||!taper||!positive(member.lengthMm))return reject('Choose the local cylinder taper pressure model and supply pressure.');
 const {start:a,end:b}=taper;
 const mix=(x,y,t)=>x+(y-x)*t;
 const L=input.coneLengthMm??member.lengthMm;
 if(!positive(L)||L>member.lengthMm+1e-6)return reject('Check the effective cone length in mm.');
 const cosine=L/Math.hypot(L,((a.od-a.effectiveWall)-(b.od-b.effectiveWall))/2);
 let peak=null,membrane=null,count=0;
 for(const load of member.sectionRecovery.sections){
  const t=load.positionMm/member.lengthMm;
  const od=mix(a.od,b.od,t),wall=mix(a.effectiveWall,b.effectiveWall,t);
  const result=combine(od,wall,p,load);
  if(!result)return reject('Invalid reducer section, pressure or axial basis.');
  count++;
  if(!peak||result.governing.vonMisesMPa>peak.result.governing.vonMisesMPa)
   peak={positionMm:load.positionMm,side:load.side,odMm:od,effectiveWallMm:wall,result};
  // Thin concentric cone membrane, NASA 19750002275 §5.2.4.1.1.
  // Require explicit normal wall and axial cone length for this separate check.
  if(input.concentric===true&&positive(input.normalWallMm)&&positive(input.coneLengthMm)
    &&p.axialBasis==='CLOSED_END_EXTENSION'&&!p.externalMPa&&Math.min(a.od,b.od)>20*input.normalWallMm){
   const hoop=p.internalMPa*(od-wall)/(2*input.normalWallMm*cosine);
   if(!membrane||hoop>membrane.hoopMPa)membrane={hoopMPa:hoop,meridionalMPa:hoop/2,
    vonMisesMPa:Math.sqrt(3)*hoop/2,positionMm:load.positionMm};
  }
 }
 if(!peak)return reject('Missing section force samples.');
 const solid=localSolid(profile,member.lengthMm,p,taperLoad(member.sectionRecovery.sections),solidForces(member),limit);
 const cylinderPeak=peak;
 if(solid?.stressMPa>peak.result.governing.vonMisesMPa)
  peak={positionMm:solid.peak.positionMm,result:{basis:solid.basis,governing:{...solid.peak,vonMisesMPa:solid.stressMPa}}};
 return {...(solid?{solid,cylinderPeak}:{}),basis:solid?.stressMPa!=null?'LOCAL_SOLID_AND_CYLINDER_ENVELOPE':'LOCAL_CYLINDER_SAMPLED_VM',status:'PARTIAL',peak,count,membrane,
  warnings: [...(solid?.warnings??[]),solid?.peak?'Concentric profile. Eccentricity and weld stresses remain unassessed.':'Local cylinder screen. Junction, eccentricity and shell bending remain unassessed.',
   ...(input.concentric&&!membrane?['Cone membrane needs thin wall, actual slope length projected on axis, normal thickness and closed internal pressure.']:[])]};
}

// The subtree wrench is already transported to the root. No second lever arm.
// An equivalent hollow section is a connection screen, not a valve-body model.
export function recoverRigid(s,r,settings={},factor=1){
 const m=s.meta??{},spec=m.rigidSection;
 if(!spec||spec.enabled===false||r.kinematicOnly||r.mass?.generatedRigidArm||m.massBasis==='Kinematic offset only')return null;
 const {startPointMm:a,endPointMm:b,forceAtRootN:f,momentAtRootNmm:q}=r;
 if(![a,b,f,q].every(vector))return reject('Missing root wrench or geometry.');
 const axis=b.map((v,i)=>v-a[i]),L=Math.hypot(...axis);
 if(!positive(L))return reject('Invalid rigid member length.');
 const u=axis.map(v=>v/L),N=dot(f,u),T=dot(q,u);
 const moment=Math.hypot(...q.map((v,i)=>v-T*u[i]));
 const transverseN=Math.hypot(...f.map((v,i)=>v-N*u[i]));
 const od=spec.odMm??s.diameter,wall=spec.effectiveWallMm??s.thickness;
 const k=spec.normalFactor??1,kt=spec.torsionFactor??1;
 if(![od,wall,k,kt].every(positive)||k<1||kt<1)return reject('Check section dimensions and factors ≥ 1.');
 const p={...settings.pressure,...m.pressure,...settings.pressureOverrides?.[s.id],...settings.casePressure};
 if(!finite(p.internalMPa)||!finite(p.externalMPa??0)||!finite(factor))return reject('Missing rigid section pressure.');
 const result=combine(od,wall,{...p,internalMPa:p.internalMPa*factor,externalMPa:(p.externalMPa??0)*factor},
  {axialN:N*k,bendingResultantNmm:moment*k,torsionNmm:T*kt});
 if(!result)return reject('Check rigid section, pressure and axial basis.');
 // Neutral-axis VQ/(Ib) for an annulus. Envelope the shear with
 // each pressure/bending fiber rather than assuming coincident peaks.
 const R=od/2,ri=R-wall,I=Math.PI*(R**4-ri**4)/4;
 const transverseShearMPa=transverseN*(R**2+R*ri+ri**2)/(3*I);
 const referenceMPa=Math.max(...result.fibers.map(x=>Math.sqrt(x.vonMisesMPa**2+
  3*transverseShearMPa*(transverseShearMPa+2*Math.abs(x.torsionMPa)))));
 const solid=localSolid(m.localSolid,L,{...p,internalMPa:p.internalMPa*factor,externalMPa:(p.externalMPa??0)*factor},rigidLoad(r,u,k,kt),solidForces(null,r),spec.allowableMPa??m.allowableMPa);
 const stressMPa=Math.max(referenceMPa,solid?.stressMPa??0);
 const allowableMPa=spec.allowableMPa??m.allowableMPa;
 const ratio=positive(allowableMPa)?stressMPa/allowableMPa:null;
 const root={referenceMPa,...(solid?{solid}:{}),basis:stressMPa>referenceMPa?'RIGID_SOLID_ENVELOPE':'RIGID_ROOT_CIRCULAR_SECTION',source:spec.source||'Reference member dimensions',odMm:od,effectiveWallMm:wall,
  axialN:N,torsionNmm:T,bendingNmm:moment,transverseN,transverseShearMPa,stressMPa,allowableMPa,ratio,
  status:ratio>1?'FAILED':'PARTIAL',result,
  warnings:[...(solid?.warnings??[]),'Root shear envelope combines separate maxima. Local body, joint and seal stresses require component data.']};
 if(!Array.isArray(spec.rigidHotspots)||!spec.rigidHotspots.length)return root;
 const hotspots=assessHotspots(spec.rigidHotspots,r,p,factor);
 const peak=hotspots.filter(h=>finite(h.ratio)).sort((a,b)=>b.ratio-a.ratio)[0];
 const bodyComplete=(!solid||solid.withinFivePct)&&spec.coverageVerified===true&&!!String(spec.coverageSource??'').trim()
  &&hotspots.every(h=>finite(h.ratio))&&finite(ratio)&&factor===1;
 const warnings=[...root.warnings,'Supplied hotspot stresses cover only the listed locations and load basis.',
  ...hotspots.filter(h=>h.reason).map(h=>h.reason)];
 return {...root,root,hotspots,bodyComplete,...(peak&&peak.ratio>(root.ratio??-1)?peak:{}),warnings,
  status:peak?.ratio>1||root.ratio>1?'FAILED':bodyComplete?'CALCULATED':'PARTIAL'};
}

export function recoverComponents(out,segments,settings){
 const r=out.results;
 for(const s of segments){
  const e=r.elementResults?.[s.id],rigid=r.rigidResults?.[s.id];
  if(e?.recoverySection?.taper&&e.pressure){
   const recovered=recoverReducer(e,s.meta?.reducerSection,s.meta?.localSolid,s.meta?.allowableMPa);
   e.reducerRecovery=recovered;
   if(recovered.peak)e.pressureCombinedPeak=e.pressureCombinedPeakSample=recovered.peak;
   else out.warnings.push(s.id+': '+recovered.warnings[0]);
  }
  if(rigid&&s.meta?.rigidSection){
   const check=recoverRigid(s,rigid,settings,r.caseMechanicalFactor);
   if(!check)continue;
   rigid.sectionAssessment=check;
   if(check.status==='FAILED'||check.status==='UNAVAILABLE')out.warnings.push(s.id+': '+check.status+' · '+check.warnings[0]);
  }
 }
}
