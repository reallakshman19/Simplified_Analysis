// Source comparator adapted to exact current target result receipts. Separate
// homogeneous signed vector channels; no N/Nmm/rotation combination.
import {compareBenchmarkVectors} from './source/isoBenchmarkComparison.js';
import {projectCaseResults} from '../adapters/sketchCaseResults.js';
const channels={'movement':{mode:'movement',field:'delta',unit:'mm',convention:'translation'},'force':{mode:'support',field:'force',unit:'N'},'moment':{mode:'support',field:'moment',unit:'N m'}};
const finite=Number.isFinite,vec=v=>Array.isArray(v)&&v.length===3&&v.every(finite);
const hold=reason=>({status:'NOT_ASSESSED',rows:[],reason,engineeringQualified:false});
export function reviewBenchmarkVectors(sketch,calc,caseId,reference,pointToleranceMm,relativeTolerance,absoluteTolerance){
 const spec=channels[reference?.metric];
 if(!spec||reference.caseId!==caseId||reference.unit!==spec.unit||reference.frame!=='GLOBAL_XYZ'||reference.upAxis!==calc.verticalAxis||!['X','Y','Z'].includes(reference.upAxis)||typeof reference.source!=='string'||!reference.source.trim())return hold('Reference must name source, case, metric, units, global XYZ and matching up-axis.');
 if(spec.convention?reference.convention!==spec.convention:!['reaction','action'].includes(reference.convention))return hold('Explicit reference sign convention required (reaction on pipe or load on support).');
 if(!Array.isArray(reference.rows)||!reference.rows.length||reference.rows.length>1000||reference.rows.some(r=>!vec(r?.pointMm)||!vec(r?.value)))return hold('1–1000 explicit signed reference rows required.');
 if(![pointToleranceMm,relativeTolerance,absoluteTolerance].every(v=>finite(v)&&v>=0)||pointToleranceMm>10||relativeTolerance>1)return hold('Enter explicit bounded point, relative and absolute tolerances before comparing.');
 const result=projectCaseResults(sketch,calc,{mode:spec.mode,caseId,convention:reference.convention});
 if(result.status!=='CURRENT_CASE_RESULTS')return hold('A settled, current exact Calc case receipt is required.');
 if(result.rows.length>5000)return hold('Candidate exceeds 5,000-row comparison bound.');
 const candidate=result.rows.filter(r=>r.status==='CALCULATED'&&vec(r.anchor)&&vec(r[spec.field])).map(r=>({id:r.id,pointMm:r.anchor,value:r[spec.field]}));
 // All supplied reference positions are critical; a plausible resultant or
 // global RMS cannot hide a reversed component at any reference station.
 const comparison=compareBenchmarkVectors(candidate,reference.rows,{pointToleranceMm,relativeTolerance,absoluteTolerance,criticalReferenceIds:reference.rows.map(r=>r.id)});
 const rows=comparison.critical.map(r=>({id:r.candidateId??('reference:'+r.referenceId),kind:r.candidateId?'node':'reference',nodeId:r.candidateId,detail:String(r.referenceId)+' · '+(r.passed?'MATCH':'DIFFERENCE / NOT MATCHED')+' · '+r.components.map(c=>'XYZ'[c.component]+': '+c.actual+' vs '+c.expected+' '+spec.unit+' (Δ '+c.absError+')').join(' / ')}));
 return {status:comparison.issues.length?'NOT_ASSESSED':comparison.passed?'NUMERIC_MATCH':'NUMERIC_DIFFERENCE',reason:comparison.coverage.matched+'/'+comparison.coverage.reference+' matched reference positions · '+comparison.issues.length+' issues · not engineering release',basis:reference.source+' · '+reference.metric+' '+reference.unit+' · '+reference.convention+' · '+result.method,caseId,fingerprint:calc.inputReceipt?.fingerprint??null,engineeringQualified:false,rows,comparison,reference,thresholds:{pointToleranceMm,relativeTolerance,absoluteTolerance}};
}
