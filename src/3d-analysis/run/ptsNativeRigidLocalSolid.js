// Same pinned original rotational kernel, on the independent native achieved
// standalone rigid owner. Off-centre COG deliberately uses the source's
// axisymmetric + section envelope; only midpoint COG enables harmonic recovery.
import {PTS_ISO_UPSTREAM} from '../../core/ptsIso3d/ptsIso3dApi.js';
import {validateRigidRootReview,recoverReviewedRigidRoot} from './ptsNativeRigidRootReview.js';
import {localSolidInputHash} from './ptsNativeLocalSolidReview.js';
const finite=Number.isFinite,vec=v=>Array.isArray(v)&&v.length===3&&v.every(finite),need=(q,m)=>{if(!q)throw Error('Reviewed rigid local solid: '+m);};
const dot=(a,b)=>a.reduce((v,x,i)=>v+x*b[i],0),sub=(a,b)=>a.map((x,i)=>x-b[i]);
export function verifyRigidLocalInput(q){
 const {review,witness,sourceSha256,nativeInputSha256}=q??{};
 need(review?.profile&&sourceSha256===review.sourceSha256&&/^[a-f0-9]{64}$/.test(nativeInputSha256),'Exact source, profile and native achieved input hash required');
 validateRigidRootReview(review);recoverReviewedRigidRoot(review,witness);
 const d=sub(witness.endPointMm,witness.startPointMm),L=Math.hypot(...d),u=d.map(x=>x/L),mass=witness.mass;
 need(vec(mass?.centerMm)&&vec(mass?.force)&&finite(mass.totalKg)&&mass.totalKg>=0,'Actual case weight and COG required');
 const offset=sub(mass.centerMm,witness.startPointMm),station=dot(offset,u);
 need(station>=-1e-6&&station<=L+1e-6,'COG outside physical root-to-end stations');
 const centered=Math.hypot(...sub(offset,d.map(x=>x/2)))<=1e-5;
 return {L,u,station,centered};
}
export function validateRigidLocalResult(q,r){
 const {L,centered}=verifyRigidLocalInput(q),s=r?.result;
 const peak=x=>x&&finite(x.stressMPa)&&x.stressMPa>=0&&finite(x.positionMm)&&x.positionMm>=-1e-8&&x.positionMm<=L+1e-8;
 need(s?.status==='PARTIAL'&&s.basis===(centered?'HARMONIC_Q4_AND_SECTION_ENVELOPE':'AXISYMMETRIC_Q4_WITH_SECTION_ENVELOPE')&&[s.peak,s.coarse,s.fine].every(peak)&&finite(s.meshChangePct)&&s.meshChangePct>=0&&s.withinFivePct===(s.meshChangePct<=5)&&s.stressMPa===s.peak.stressMPa&&s.stressMPa===Math.max(s.fine.stressMPa,s.coarse.stressMPa,s.initial?.stressMPa??0)&&s.source===q.review.profile.source&&s.internalMPa===q.witness.pressure.internalMPa&&s.externalMPa===q.witness.pressure.externalMPa&&Array.isArray(s.warnings)&&(!centered?(!s.fine.uniform&&!s.fine.tangential):peak(s.fine.uniform)&&peak(s.fine.tangential)),'Missing or inconsistent achieved local-solid receipt');
 return {centered,station:verifyRigidLocalInput(q).station};
}
export async function runReviewedRigidLocalSolidWorker(q){
 const {L,u,centered}=verifyRigidLocalInput(q),[{localSolid,rigidLoad},{solidForces}]=await Promise.all([import('../../vendors/pts-iso3d/src/iso3d/solvers/engine/frame/localSolid.js'),import('../../vendors/pts-iso3d/src/iso3d/solvers/engine/frame/harmonicSolid.js')]);
 const r=q.witness,s=q.review.section,forces=solidForces(null,r);need(!!forces===centered,'Harmonic load basis does not match actual COG');
 const result=localSolid(q.review.profile,L,r.pressure,rigidLoad(r,u,s.normalFactor,s.torsionFactor),forces,s.allowableMPa);
 const receipt={engine:PTS_ISO_UPSTREAM,inputSha256:await localSolidInputHash(q),engineeringQualified:false,result};validateRigidLocalResult(q,receipt);
 return receipt;
}
