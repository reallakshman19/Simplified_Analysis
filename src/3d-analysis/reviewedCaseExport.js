import {reviewedCaseCoverage} from './reviewedCaseCoverage.js';
import {bm3WhatIf} from './model/bm3ReviewSettings.js';

// Report only values already shown by the reviewed-case workflow. Never include
// the uploaded files, generated model, or solver input payload in the download.
export function reviewedCaseExport(job, result, overrides=null,elbow=null) {
 const project=job.project, review=project.sustainedReplay;
 if(!review||result?.error||result?.caseId!=='BM3-L'+review.caseNumber||
    !Array.isArray(result.rows)||!Array.isArray(result.bendFactors)||!Number.isFinite(result.residual))return null;
 const pressure=[...new Set(project.mechanicalInputs?.members?.map(m=>m.pressuresMPa?.[0]).filter(Number.isFinite)??[])];
 const mode=(project.projectionOverride||bm3WhatIf(elbow,overrides,review.caseNumber))?'what-if':'source';
 const sections=result.sustainedStress?.declared??[];
 const byId=new Map(sections.map(section=>[section.id,section]));
 const ref=mode==='source'?job.reference??[]:[];
 const bendComparison=[],straightReferenceOnly=[];
 for(const row of ref) {
  const origin={id:row.id,bend:row.owner,station:row.station,node:row.node,
   referenceMPa:row.stressMPa,sourceRow:row.sourceRow??null};
  if(row.straight){straightReferenceOnly.push(origin);continue;}
  const computed=byId.get(row.id), sa=Number.isFinite(computed?.stressMPa)?computed.stressMPa:null;
  bendComparison.push({...origin,saMPa:sa,deltaMPa:sa===null?null:sa-row.stressMPa,
   ...(sa===null?{reason:computed?.reason??'No SA stress at this section.'}:{})});
 }
 return {schema:'sa-reviewed-case-results/v1',mode,source:{
   job:project.name,files:{model:job.sourceFiles?.model??null,report:job.sourceFiles?.report??null},
   accdbSha256:job.expectedDigest,reportSha256:review.reportSha256,profileSha256:project.jobProfileSha256,
   uxmlSha256:job.uxmlSha256??null,projectionRevision:project.reviewedProjection??null},
  case:{id:result.caseId,number:review.caseNumber,category:'Sustained',expression:review.expression,
   edition:project.edition,sourceEdition:project.sourceEdition??project.edition,...(project.projectionOverride?{mechanicsOverride:project.projectionOverride}:{}),ambientC:review.ambientC,appliedAmbientC:result.effectiveSettings?.ambientC??overrides?.ambientC??review.ambientC,appliedP1MPa:pressure,sourceBourdon:project.bourdon,
   appliedBourdon:overrides?.bourdon??project.bourdon},
  units:{force:'N',moment:'N·m',stress:'MPa',pressure:'MPa',ambient:'°C',axisBasis:'SA project XYZ (Z up)'},
  ...(result.effectiveSettings?{appliedSettings:result.effectiveSettings}:{}),
  coverage:reviewedCaseCoverage(job,result,overrides,elbow),equilibriumResidualN:result.residual,supportLoads:result.rows,bendFactors:result.bendFactors,
  sustainedSections:sections,caesar:{status:mode==='what-if'?'excluded-for-what-if':ref.length?'included':'unavailable',
   bendComparison,straightReferenceOnly},scope:'Engineering diagnostic; not a code compliance check.'};
}
