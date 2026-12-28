// Source-pinned PTS rotational local solid kernel on independently achieved
// native PCD frame loads. No solver default, source mutation or code authority.
import {PTS_ISO_UPSTREAM} from '../../core/ptsIso3d/ptsIso3dApi.js';
const record=x=>x&&typeof x==='object'&&!Array.isArray(x),finite=Number.isFinite,vec=(v,n)=>Array.isArray(v)&&v.length===n&&v.every(finite),near=(a,b)=>finite(a)&&finite(b)&&Math.abs(a-b)<=1e-6;
const need=(ok,msg)=>{if(!ok)throw Error('Reviewed local solid: '+msg);};
const sorted=x=>Array.isArray(x)?x.map(sorted):record(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,sorted(x[k])])):x;
export const localSolidInputHash=async v=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(sorted(v))))),x=>x.toString(16).padStart(2,'0')).join('');
const fields=['enabled','poisson','layers','divisions','source','solidStations'];
export function validateProfile(spec){
 need(record(spec)&&Object.keys(spec).length===fields.length&&fields.every(k=>Object.hasOwn(spec,k))&&spec.enabled===true&&typeof spec.source==='string'&&spec.source.trim()&&spec.source.length<=500&&spec.solidStations?.every(s=>record(s)&&Object.keys(s).length===3&&['fraction','odMm','effectiveWallMm'].every(k=>Object.hasOwn(s,k))),'explicit reviewed profile and dimension reference required.');
 const rows=spec.solidStations;need(Array.isArray(rows)&&rows.length>=2&&rows.length<=21&&rows[0].fraction===0&&rows.at(-1).fraction===1&&rows.every((s,i)=>[s.fraction,s.odMm,s.effectiveWallMm].every(finite)&&s.effectiveWallMm>0&&s.odMm>2*s.effectiveWallMm&&(!i||s.fraction>rows[i-1].fraction)),'ordered valid rotational profile and radial annulus required.');
 need(finite(spec.poisson)&&spec.poisson>=0&&spec.poisson<=.48&&Number.isInteger(spec.layers)&&spec.layers>=4&&Number.isInteger(spec.divisions)&&spec.divisions>=4&&spec.divisions<=80,'explicit Poisson and mesh settings required.');
 // Additional screen cap to avoid overly expensive unreviewed meshes. The
 // original source routine can internally refine once; this is not a full model mesh.
 need(spec.divisions*(spec.solidStations.length-1)<=160&&spec.layers<=12,'bounded reviewed profile mesh required (≤160 initial axial divisions, ≤12 radial layers).');
}
export function validateNativeLocalSolidReview(geometry,cases,review){
 need(record(review)&&Object.keys(review).every(k=>['memberId','caseId','profile'].includes(k))&&typeof review.memberId==='string'&&typeof review.caseId==='string','select exact reducer and achieved case.');
 const hit=geometry.segments.filter(s=>s.id===review.memberId),s=hit[0],m=s?.meta;
 need(hit.length===1&&s.type==='REDUCER'&&m?.subtype==='CONCENTRIC'&&m.taperPressureModel==='LOCAL_CYLINDER_SCREEN'&&cases.some(c=>c.id===review.caseId),'only reviewed original concentric reducer and actual named physical case.');
 validateProfile(review.profile);const a=review.profile.solidStations[0],b=review.profile.solidStations.at(-1);
 need(near(a.odMm,s.diameter)&&near(a.effectiveWallMm,s.thickness)&&near(b.odMm,m.outletOdMm)&&near(b.effectiveWallMm,m.outletWallMm),'profile endpoints must match original exact annuli; no invented body thickness.');
 return {memberId:s.id,caseId:review.caseId,profile:structuredClone(review.profile)};
}
function validateWorkerRequest(q){
 need(record(q)&&record(q.profile)&&record(q.member)&&typeof q.memberId==='string'&&typeof q.caseId==='string'&&/^[a-f0-9]{64}$/.test(q.sourceSha256)&&/^[a-f0-9]{64}$/.test(q.nativeInputSha256),'exact source and native achieved frame receipt required.');
 validateProfile(q.profile);const e=q.member,p=e.pressure,a=e.taper?.start,b=e.taper?.end,rows=e.sections,L=e.lengthMm,x=q.profile.solidStations[0],y=q.profile.solidStations.at(-1);
 need(finite(L)&&L>0&&near(x.odMm,a?.od)&&near(x.effectiveWallMm,a?.effectiveWall)&&near(y.odMm,b?.od)&&near(y.effectiveWallMm,b?.effectiveWall)&&p?.taperBasis==='LOCAL_CYLINDER_TAPER_SCREEN'&&p.axialBasis==='CLOSED_END_EXTENSION'&&[p.internalMPa,p.externalMPa].every(n=>finite(n)&&n>=0),'native actual taper section or closed-end pressure differs from reviewed profile.');
 need(vec(e.localEndForces,12)&&vec(e.distributedLoad,3)&&Array.isArray(e.distributedVariation)&&e.distributedVariation.length===3&&e.distributedVariation.every(v=>vec(v,2)),'signed native end forces and explicit distributed polynomial required.');
 need(Array.isArray(rows)&&rows.length>=2&&rows[0].positionMm===0&&near(rows.at(-1).positionMm,L)&&rows.every((s,i)=>[s.positionMm,s.axialN,s.bendingResultantNmm,s.torsionNmm,s.shearYN,s.shearZN].every(finite)&&s.bendingResultantNmm>=0&&s.positionMm>=0&&s.positionMm<=L+1e-8&&(!i||s.positionMm>=rows[i-1].positionMm)),'complete actual signed section-force samples required.');
}
export function makeNativeLocalSolidRequest(review,geometry,frame,sourceSha256,nativeInputSha256){
 const f=frame?.results,e=f?.elementResults?.[review.memberId],s=geometry.segments.find(v=>v.id===review.memberId);
 const xyz=id=>{const n=geometry.nodes.find(v=>v.id===id);return [n?.x,n?.y,n?.z];},a=xyz(s?.startNodeId),b=xyz(s?.endNodeId),L=Math.hypot(...b.map((x,i)=>x-a[i])),matchPoint=(q,v)=>vec(q,3)&&vec(v,3)&&Math.hypot(...q.map((x,i)=>x-v[i]))<=1e-6;
 need(f&&['CALCULATED','PARTIAL'].includes(frame.status)&&f.contactConverged!==false&&e?.sourceMemberId===s?.id&&e.startNodeId===s.startNodeId&&e.endNodeId===s.endNodeId&&finite(L)&&L>0&&near(e.lengthMm,L)&&near(e.physicalLengthMm,L)&&matchPoint(a,f.nodeResults?.[s.startNodeId]?.pointMm)&&matchPoint(b,f.nodeResults?.[s.endNodeId]?.pointMm),'achieved current unsplit native reducer required.');
 const member={lengthMm:e.lengthMm,taper:e.recoverySection?.taper,pressure:{taperBasis:e.pressure?.taperBasis,axialBasis:e.pressure?.axialBasis,internalMPa:e.pressure?.internalMPa,externalMPa:e.pressure?.externalMPa},localEndForces:e.localEndForces,distributedLoad:e.distributedLoad,distributedVariation:e.distributedVariation,sections:e.sectionRecovery?.sections?.map(s=>({positionMm:s.positionMm,axialN:s.axialN,bendingResultantNmm:s.bendingResultantNmm,torsionNmm:s.torsionNmm,shearYN:s.shearYN,shearZN:s.shearZN}))};
 const q={sourceSha256,nativeInputSha256,memberId:review.memberId,caseId:review.caseId,profile:review.profile,member};validateWorkerRequest(q);return q;
}
export async function runReviewedNativeLocalSolidWorker(request){
 validateWorkerRequest(request);const [{solidIssue,localSolid,taperLoad},{solidForces}]=await Promise.all([import('../../vendors/pts-iso3d/src/iso3d/solvers/engine/frame/localSolid.js'),import('../../vendors/pts-iso3d/src/iso3d/solvers/engine/frame/harmonicSolid.js')]);const issue=solidIssue(request.profile);need(!issue,issue);const e=request.member,forces=solidForces(e);
 const result=localSolid(request.profile,e.lengthMm,e.pressure,taperLoad(e.sections),forces);
 need(result?.status==='PARTIAL'&&finite(result.stressMPa)&&result.stressMPa>=0&&finite(result.meshChangePct)&&finite(result.peak?.positionMm)&&result.peak.positionMm>=0&&result.peak.positionMm<=e.lengthMm&&result.fine?.uniform&&result.fine?.tangential,'source rotational kernel did not produce explicit bounded mesh evidence.');
 return {engine:PTS_ISO_UPSTREAM,inputSha256:await localSolidInputHash(request),engineeringQualified:false,result};
}
