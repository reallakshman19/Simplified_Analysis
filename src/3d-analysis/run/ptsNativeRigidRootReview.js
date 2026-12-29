import {validateProfile} from './ptsNativeLocalSolidReview.js';
// Independent annular connection screen; no body or piping-code qualification.
const finite=Number.isFinite,positive=x=>finite(x)&&x>0,record=x=>x&&typeof x==='object'&&!Array.isArray(x),only=(x,k)=>record(x)&&Object.keys(x).every(y=>k.includes(y)),exact=(x,k)=>only(x,k)&&Object.keys(x).length===k.length,txt=x=>typeof x==='string'&&x.trim().length>0&&x.length<=1000,vec=x=>Array.isArray(x)&&x.length===3&&x.every(finite),need=(q,m)=>{if(!q)throw Error(m);};
export const tensorKeys=['xx','yy','zz','xy','yz','zx'],loadKeys=['Fx','Fy','Fz','Mx','My','Mz','internalMPa','externalMPa'];
export function validateRigidRootReview(r){
 need(only(r,['sourceSha256','caseId','memberId','section','hotspots','profile'])&&/^[a-f0-9]{64}$/.test(r.sourceSha256)&&['SUS','OPE1','OPE2','SUS2','HYD'].includes(r.caseId)&&txt(r.memberId),'Exact source digest, physical case and standalone body required');
 const s=r.section;need(only(s,['odMm','effectiveWallMm','normalFactor','torsionFactor','source','allowableMPa'])&&positive(s.odMm)&&positive(s.effectiveWallMm)&&s.odMm>2*s.effectiveWallMm&&finite(s.normalFactor)&&s.normalFactor>=1&&finite(s.torsionFactor)&&s.torsionFactor>=1&&txt(s.source)&&(s.allowableMPa===undefined||positive(s.allowableMPa)),'Explicit reviewed annulus, factors >= 1 and provenance required');
 const hs=r.hotspots??[];need(Array.isArray(hs)&&hs.length<=32&&new Set(hs.map(h=>h?.name)).size===hs.length&&hs.every(h=>exact(h,['name','source','allowableMPa','coefficients'])&&txt(h.name)&&txt(h.source)&&positive(h.allowableMPa)&&exact(h.coefficients,tensorKeys)&&tensorKeys.every(t=>exact(h.coefficients[t],loadKeys)&&loadKeys.every(k=>finite(h.coefficients[t][k])))),'Each named hotspot requires provenance, positive reference limit and every signed global coefficient including zero');
 if(r.profile!==undefined){validateProfile(r.profile);const a=r.profile.solidStations[0];need(Math.abs(a.odMm-s.odMm)<=1e-6&&Math.abs(a.effectiveWallMm-s.effectiveWallMm)<=1e-6,'Rigid rotational profile root must match reviewed annulus');}
 return r;
}
const dot=(a,b)=>a.reduce((v,x,i)=>v+x*b[i],0),vm=(x,y,z,a,b=0,c=0)=>Math.sqrt(((x-y)**2+(y-z)**2+(z-x)**2)/2+3*(a*a+b*b+c*c));
export function recoverReviewedRigidRoot(review,witness){
 validateRigidRootReview(review);
 const {section:s}=review,{startPointMm:a,endPointMm:b,forceAtRootN:f,momentAtRootNmm:m,pressure:p}=witness;
 need(witness.basis==='RIGID_SUBTREE_RESULTANT_AT_START'&&[a,b,f,m].every(vec)&&p?.axialBasis==='CLOSED_END_EXTENSION'&&[p.internalMPa,p.externalMPa].every(x=>finite(x)&&x>=0),'Achieved signed root wrench and closed-end case pressure required');
 const d=b.map((x,i)=>x-a[i]),L=Math.hypot(...d);need(positive(L),'Zero-length rigid root');const u=d.map(x=>x/L),N=dot(f,u),T=dot(m,u),M=Math.hypot(...m.map((x,i)=>x-T*u[i])),V=Math.hypot(...f.map((x,i)=>x-N*u[i]));
 const R=s.odMm/2,ri=R-s.effectiveWallMm,I=Math.PI*(R**4-ri**4)/4,A=Math.PI*(R*R-ri*ri),Z=I/R;
 const lam=(p.internalMPa*ri*ri-p.externalMPa*R*R)/(R*R-ri*ri),B=(p.internalMPa-p.externalMPa)*ri*ri*R*R/(R*R-ri*ri),shear=V*(R*R+R*ri+ri*ri)/(3*I);
 const fibers=[];for(const [surface,r] of [['INNER',ri],['OUTER',R]])for(const fiber of [-1,1]){
  const axialMPa=N*s.normalFactor/A+lam+fiber*M*s.normalFactor/Z*r/R,hoopMPa=lam+B/r**2,radialMPa=lam-B/r**2,torsionMPa=T*s.torsionFactor/(2*Z)*r/R,vonMisesMPa=vm(axialMPa,hoopMPa,radialMPa,torsionMPa);
  fibers.push({surface,fiber,axialMPa,hoopMPa,radialMPa,torsionMPa,vonMisesMPa,envelopeMPa:Math.sqrt(vonMisesMPa**2+3*shear*(shear+2*Math.abs(torsionMPa)))});
 }
 const stressMPa=Math.max(...fibers.map(x=>x.envelopeMPa)),ratio=s.allowableMPa===undefined?null:stressMPa/s.allowableMPa,loads=[...f,...m,p.internalMPa,p.externalMPa];
 const hotspots=(review.hotspots??[]).map(h=>{const tensor=Object.fromEntries(tensorKeys.map(t=>[t,loadKeys.reduce((sum,k,i)=>sum+loads[i]*h.coefficients[t][k],0)])),stressMPa=vm(...tensorKeys.map(t=>tensor[t])),ratio=stressMPa/h.allowableMPa;return {name:h.name,source:h.source,tensor,stressMPa,allowableMPa:h.allowableMPa,ratio,status:ratio>1?'EXCEEDS_REFERENCE':'WITHIN_REFERENCE_ONLY'};});
 need([N,T,M,V,shear,stressMPa,...fibers.flatMap(x=>Object.values(x).filter(v=>typeof v==='number')),...hotspots.flatMap(h=>[...Object.values(h.tensor),h.stressMPa,h.ratio]),...(ratio===null?[]:[ratio])].every(finite),'Nonfinite reference stress');
 return {status:'PARTIAL_REFERENCE_SCREEN',engineeringQualified:false,caseId:review.caseId,memberId:review.memberId,section:s,axialN:N,torsionNmm:T,bendingNmm:M,transverseN:V,transverseShearMPa:shear,stressMPa,ratio,referenceStatus:ratio===null?'NO_REFERENCE_LIMIT':ratio>1?'EXCEEDS_REFERENCE':'WITHIN_REFERENCE_ONLY',fibers,hotspots,warnings:['Root shear envelopes separate maxima. No body, seal, weld, collapse, fatigue or code qualification.','Coefficient tensors are supplied signed global influences at listed locations only.']};
}
