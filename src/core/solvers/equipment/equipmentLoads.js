// Canonical wrench: force N, moment N-mm, point mm, global Cartesian axes.
export const N_PER_LBF=4.4482216152605;
export const NMM_PER_INLBF=N_PER_LBF*25.4;
export const PSI_TO_MPA=.006894757293168;
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const vector=(v,n)=>Array.isArray(v)&&v.length===n&&v.every(finite);
const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const unit=v=>{if(!vector(v,3)||Math.hypot(...v)<1e-12)throw Error('Invalid nozzle direction');return v.map(x=>x/Math.hypot(...v));};
export function nozzleAxes(radial,longitudinal){
 const r=unit(radial),v=unit(longitudinal),projection=dot(r,v);
 const l=unit(v.map((x,i)=>x-projection*r[i]));
 return [r,l,cross(r,l)];
}
export function translateWrench(w,point){
 if(!vector(w?.forceN,3)||!vector(w?.momentNmm,3)||!vector(w?.pointMm,3)||!vector(point,3))throw Error('Complete wrench and origin required');
 const offset=w.pointMm.map((v,i)=>v-point[i]),m=cross(offset,w.forceN);
 return {...w,pointMm:[...point],forceN:[...w.forceN],momentNmm:w.momentNmm.map((v,i)=>v+m[i])};
}
export function fromFrameReaction(frame,geometry,nodeId){
 const n=geometry.nodes?.find(n=>n.id===nodeId),r=frame?.nodeResults?.[nodeId];
 if(frame?.status!=='CALCULATED'||!n||!vector(r?.reaction,6))throw Error('Spatial reaction unavailable at '+nodeId);
 if(!r.fixed?.length&&!r.springs?.some(x=>x>0))throw Error('Node '+nodeId+' is not a restrained equipment connection');
 return {forceN:r.reaction.slice(0,3).map(v=>-v),momentNmm:r.reaction.slice(3).map(v=>-v),pointMm:[n.x,n.y,n.z],source:'PIPE_ON_EQUIPMENT',nodeId};
}
export function combineWrenches(terms,point){
 if(!Array.isArray(terms)||!terms.length)throw Error('Load combination is empty');
 const forceN=[0,0,0],momentNmm=[0,0,0];
 for(const {wrench,factor} of terms){if(!finite(factor))throw Error('Invalid load factor');const w=translateWrench(wrench,point);for(let i=0;i<3;i++){forceN[i]+=factor*w.forceN[i];momentNmm[i]+=factor*w.momentNmm[i];}}
 return {forceN,momentNmm,pointMm:[...point],source:'SIGNED_LINEAR_COMBINATION'};
}
export function toNozzleLoads(w,point,orientation){
 const axes=nozzleAxes(orientation.radial,orientation.longitudinal),shift=translateWrench(w,point);
 const f=axes.map(a=>dot(a,shift.forceN)),m=axes.map(a=>dot(a,shift.momentNmm));
 return {axes,forceN:f,momentNmm:m,F_r:f[0],F_l:f[1],F_c:f[2],M_r:m[0],M_l:m[1],M_c:m[2],pointMm:shift.pointMm};
}
export function vendorInteraction(values,allowables,method='max'){
 const ratios={},missing=[];
 for(const key of ['F_r','F_l','F_c','M_r','M_l','M_c']){
  const a=allowables?.[key],v=values[key],limit=typeof a==='number'?a:v<0?a?.negative:a?.positive;
  if(!finite(v)||!finite(limit)||limit<=0){missing.push(key);continue;}
  ratios[key]=Math.abs(v)/limit;
 }
 const used=Object.values(ratios);
 const methods={max:()=>Math.max(...used),linear:()=>used.reduce((s,v)=>s+v,0),srss:()=>Math.hypot(...used)};
 if(!methods[method])throw Error('Unknown allowable interaction method');
 const ratio=used.length?methods[method]():null;
 return {method,ratios,missing,ratio,status:ratio===null?'UNDEFINED':ratio>1?'EXCEEDS':missing.length?'PARTIAL':'WITHIN',note:'Only explicitly supplied limits are compared; no vendor acceptance is implied.'};
}
export function radialMomentInteraction({radial,moment,radialAllowable,momentAllowable}){
 if(![radial,moment,radialAllowable,momentAllowable].every(finite)||radialAllowable<=0||momentAllowable<=0)return null;
 return Math.abs(radial)/radialAllowable+Math.abs(moment)/momentAllowable;
}
// Existing repository shell-shakedown screening equation; imperial inputs.
export function mistShell({R,T,r,f,F_r,M_l,M_c,coefficients={}}){
 const K=[R,T,r,f].every(v=>finite(v)&&v>0)?(r*T)**2*f/Math.sqrt(R*T):null;
 const {radial=3,longitudinal=1.5,circumferential=1.15,referenceRadiusIn=10}=coefficients;
 const ok=K!==null&&K>0&&[F_r,M_l,M_c].every(finite)&&[radial,longitudinal,circumferential].every(v=>finite(v)&&v>=0)&&finite(referenceRadiusIn)&&referenceRadiusIn>0;
 const stress_radial=ok?radial*r*Math.abs(F_r):null,stress_long=ok?longitudinal*Math.abs(M_l):null,stress_circ=ok?circumferential*Math.sqrt(r/referenceRadiusIn)*Math.abs(M_c):null;
 const interactionRatio=ok?(stress_radial+stress_long+stress_circ)/(Math.PI*K):null;
 return {K,stress_radial,stress_long,stress_circ,interactionRatio,coefficients:{radial,longitudinal,circumferential,referenceRadiusIn},status:interactionRatio===null?'UNDEFINED':interactionRatio>1?'EXCEEDS':'WITHIN'};
}
// Preserve the legacy Koves-style capacity equation without claiming code applicability.
export function flangeScreen({F_r,M_l,M_c,G,P_D,P_R,F_M=1,axialCoefficient=4,momentCoefficient=16}){
 const loads=[F_r,M_l,M_c].every(finite),M_E=loads?Math.hypot(M_l,M_c):null,F_E=loads?Math.abs(F_r):null;
 const dimension=finite(G)&&G>0,pressure=finite(P_D)&&P_D>=0&&finite(P_R)&&P_R>0,validFactors=finite(F_M)&&F_M>=0&&[axialCoefficient,momentCoefficient].every(v=>finite(v)&&v>=0);
 const equivalentLoad=loads&&dimension&&validFactors?momentCoefficient*M_E+axialCoefficient*F_E*G:null;
 const allowableCapacity=dimension&&pressure&&validFactors?Math.PI*G**3*(P_R-P_D+F_M*P_R):null;
 const externalEquivalentPsi=equivalentLoad===null?null:equivalentLoad/(Math.PI*G**3);
 const totalEquivalentPsi=externalEquivalentPsi!==null&&finite(P_D)&&P_D>=0?P_D+externalEquivalentPsi:null;
 const ratio=equivalentLoad!==null&&allowableCapacity>0?equivalentLoad/allowableCapacity:null;
 return {M_E,F_E,equivalentLoad,allowableCapacity,externalEquivalentPsi,totalEquivalentPsi,ratio,
 legacyStatus:pressure&&P_D>P_R?'EXCEEDS':ratio===null?'UNDEFINED':ratio>1?'EXCEEDS':'WITHIN',
 equivalentPressureStatus:totalEquivalentPsi===null||!pressure?'UNDEFINED':totalEquivalentPsi>P_R?'EXCEEDS':'WITHIN',F_M,axialCoefficient,momentCoefficient};
}
