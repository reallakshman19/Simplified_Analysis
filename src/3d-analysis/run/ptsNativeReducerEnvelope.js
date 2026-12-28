// Local, sampled concentric-cylinder recovery from the independent native
// frame's achieved section forces. Not a conical shell, junction or code check.
const finite=Number.isFinite;
const requireValid=(ok,msg)=>{if(!ok)throw Error('Reducer envelope: '+msg);};
export function recoverNativeReducerEnvelope(member){
 const p=member?.pressure,L=member?.lengthMm,taper=member?.recoverySection?.taper,sections=member?.sectionRecovery?.sections;
 requireValid(p?.taperBasis==='LOCAL_CYLINDER_TAPER_SCREEN'&&p.axialBasis==='CLOSED_END_EXTENSION'&&[p.internalMPa,p.externalMPa].every(x=>finite(x)&&x>=0)&&finite(L)&&L>0&&taper&&Array.isArray(sections)&&sections.length>=2,'missing achieved pressure, taper or station recovery');
 const a=taper.start,b=taper.end;
 requireValid([a,b].every(s=>finite(s?.od)&&finite(s?.effectiveWall)&&s.effectiveWall>0&&s.od>2*s.effectiveWall),'invalid effective annulus');
 requireValid(sections[0].positionMm===0&&Math.abs(sections.at(-1).positionMm-L)<1e-8,'incomplete station extent');
 let peak=null;
 const stations=sections.map((s,i)=>{
  const {positionMm,side,axialN,bendingResultantNmm,torsionNmm}=s;
  requireValid([positionMm,axialN,bendingResultantNmm,torsionNmm].every(finite)&&positionMm>=0&&positionMm<=L+1e-8&&bendingResultantNmm>=0&&['RIGHT','LEFT','INTERIOR'].includes(side)&&(!i||positionMm>=sections[i-1].positionMm),'invalid ordered signed section force');
  const fraction=positionMm/L,lerp=(x,y)=>x*(1-fraction)+y*fraction;
  const odMm=lerp(a.od,b.od),effectiveWallMm=lerp(a.effectiveWall,b.effectiveWall),R=odMm/2,r=R-effectiveWallMm;
  const area=Math.PI*(R*R-r*r),I=Math.PI/4*(R**4-r**4);
  const A=(p.internalMPa*r*r-p.externalMPa*R*R)/(R*R-r*r),B=(p.internalMPa-p.externalMPa)*r*r*R*R/(R*R-r*r);
  const fibers=[];
  for(const [surface,radius] of [['INNER',r],['OUTER',R]])for(const fiber of [-1,1]){
   const hoopMPa=A+B/radius**2,radialMPa=A-B/radius**2;
   const axialMPa=axialN/area+A+fiber*bendingResultantNmm*radius/I,torsionMPa=torsionNmm*radius/(2*I);
   const vonMisesMPa=Math.sqrt((axialMPa-(hoopMPa+radialMPa)/2)**2+0.75*(hoopMPa-radialMPa)**2+3*torsionMPa**2);
   requireValid([axialMPa,hoopMPa,radialMPa,torsionMPa,vonMisesMPa].every(finite),'nonfinite local fiber');
   fibers.push({surface,fiber,axialMPa,hoopMPa,radialMPa,torsionMPa,vonMisesMPa});
  }
  const governing=fibers.reduce((x,y)=>x.vonMisesMPa>=y.vonMisesMPa?x:y);
  const sample={positionMm,side,odMm,effectiveWallMm,axialN,bendingResultantNmm,torsionNmm,result:{fibers,governing,basis:'CIRCULAR_CYLINDER_PLUS_FRAME_AXIAL_BENDING_TORSION'}};
  if(!peak||governing.vonMisesMPa>peak.result.governing.vonMisesMPa)peak=sample;
  return sample;
 });
 return {basis:'LOCAL_CYLINDER_SAMPLED_VM',status:'PARTIAL',count:stations.length,peak,stations,warnings:['Local cylinder screen. Junction, eccentricity and shell bending remain unassessed.']};
}
