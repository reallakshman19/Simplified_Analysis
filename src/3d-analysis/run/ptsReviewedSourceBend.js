// Source-specific reviewed bend comparison; not an ordinary PCD solver
// selection. Independent formula closure of actual applied child factors.
import {PTS_ISO_UPSTREAM} from '../../core/ptsIso3d/ptsIso3dApi.js';
import {localSolidInputHash as digest} from './ptsNativeLocalSolidReview.js';
const finite=Number.isFinite,need=(ok,m)=>{if(!ok)throw Error(m);},near=(a,b)=>finite(a)&&finite(b)&&Math.abs(a-b)<=1e-7*Math.max(1,Math.abs(b));
export async function runReviewedSourceBendCases(request){
 const {createIso3dEngine}=await import('../../vendors/pts-iso3d/src/iso3d/solvers/isoSolverRegistry.js');
 return {engine:PTS_ISO_UPSTREAM,inputSha256:await digest(request),run:createIso3dEngine().runSolver('piping-load-cases',request,{assets:{componentRows:[]}})};
}
export function verifySourceBendFactorTrace(geometry,c,frame){
 const elements=frame.results.elementResults,rows={};
 for(const s of geometry.segments.filter(s=>s.type==='ELBOW')){
  const m=s.meta,casePatch=c.settings?.memberCaseOverrides?.[s.id]??{},p=casePatch.pressure?.internalMPa??m.pressure.internalMPa,children=Object.entries(elements).filter(([id,e])=>e.sourceMemberId===s.id);
  need(children.length>0&&finite(p)&&p>=0,'Missing original bend children/pressure '+s.id);
  const r=(s.diameter-s.thickness)/2,h=s.thickness*m.bendRadiusMm/r**2;
  const trace=children.map(([id,e])=>{
   const f=e.bendFactors,E=e.E_MPa,yes=m.bendPressureCorrection==='YES',dK=yes?1+6*(p/E)*(r/s.thickness)**(7/3)*(m.bendRadiusMm/r)**(1/3):1,dI=yes?1+3.25*(p/E)*(r/s.thickness)**(5/2)*(m.bendRadiusMm/r)**(2/3):1,k=Math.max(1,1.65/h/dK),ii=Math.max(1,.9/h**(2/3)/dI),io=Math.max(1,.75/h**(2/3)/dI);
   need(f?.method===m.bendFactorMethod&&f.rigidEnds===0&&f.flexibilityOption==='STANDARD_165'&&f.pressureCorrection===m.bendPressureCorrection&&near(f.h,h)&&(yes?near(f.pressureMPa,p)&&near(f.modulusMPa,E):f.pressureMPa===null&&f.modulusMPa===null)&&near(f.flexibilityInPlane,k)&&near(f.flexibilityOutOfPlane,k)&&near(f.sifInPlane,ii)&&near(f.sifOutOfPlane,io)&&near(e.appliedFlexibility?.inPlane,k)&&near(e.appliedFlexibility?.outOfPlane,k)&&near(e.sectionRecovery?.bendingFactors?.z,ii)&&near(e.sectionRecovery?.bendingFactors?.y,io),'Unverified applied source bend factor '+s.id+' '+id+' '+c.id);
   return {id,method:f.method,source:f.source,rigidEnds:f.rigidEnds,h:f.h,pressureCorrection:f.pressureCorrection,pressureMPa:f.pressureMPa,modulusMPa:f.modulusMPa,kIn:k,kOut:k,sifIn:ii,sifOut:io};
  });
  rows[s.id]={...trace[0],children:trace.map(x=>x.id),childFactors:trace,angleDeg:m.arc.sweepRad*180/Math.PI,radiusMm:m.bendRadiusMm,engineeringQualified:false};
 }
 return rows;
}
