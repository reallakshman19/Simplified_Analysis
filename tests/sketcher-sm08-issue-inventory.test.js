import test from 'node:test';import assert from 'node:assert/strict';
import {typedIssue,sketchIssueInventory,issueCounts} from '../src/diagnostics/issueInventory.js';
import {buildErrorCheck} from '../src/3d-analysis/model/errorCheck.js';
import {sketchReadiness} from '../src/sketcher/adapters/sketchReadiness.js';
const sketch=()=>({modelRevision:7,nodes:{A:{pos:[0,0,0],type:'anchor'},B:{pos:[100,0,0],type:'free'}},segments:[{id:'P',startNode:'A',endNode:'B',properties:{type:'PIPE'}}]});
const calc=()=>({nodes:{A:{pos:[0,0,0],type:'anchor'},B:{pos:[2540,0,0],type:'spring',spring_N_per_mm:5}},segments:[{id:'P',startNode:'A',endNode:'B',compType:'PIPE',length_mm:2540,length_in:100,od_in:6.625,wt_in:.28,material:'A106-B',materialDensity_kg_m3:7850,fluidDensity_kg_m3:0}],verticalAxis:'Z',calcMethod:'PER_LEG',supportLoadMethod:'THREE_MOMENT',params:{E_psi:28e6,alpha_in_in_F:6.5e-6,deltaT_F:300},analysisRevision:4});
test('actual Sketcher readiness projections retain HOLD, exact entity/field owner, no false case and no mutation',()=>{
 const s=sketch(),before=structuredClone(s),r=sketchReadiness(s),rows=sketchIssueInventory(r,s,'FULL_MODEL'),section=rows.find(x=>x.code==='SECTION_REQUIRED');
 assert.equal(r.analysisStatus,'HOLD');assert.equal(section.severity,'BLOCK');assert.equal(section.nativeSeverity,'HOLD');assert.deepEqual(section.entity,{kind:'member',id:'P'});assert.deepEqual(section.fields,['od_mm','wall_mm']);assert.equal(section.field,null);assert.equal(section.table,'sections');assert.equal(section.scope,'FULL_MODEL');assert.equal(section.revision,7);assert.equal(section.method,null);assert.equal(section.caseId,null);
 assert.equal(rows.find(x=>x.code==='OPERATING_REVIEW').severity,'WARNING');assert.deepEqual(s,before);
 assert.deepEqual(rows,sketchIssueInventory(r,s,'FULL_MODEL'));
 const duplicate={...s,segments:[...s.segments,s.segments[0]]};assert.equal(sketchIssueInventory(r,duplicate,'FULL_MODEL').find(x=>x.code==='SECTION_REQUIRED').entity,null);
});
test('Calc native info and source holds are different, plus immutable persisted source custody with exact native message',()=>{
 const s=calc();s.importDiagnostics=[{severity:'warn',code:'ANALYSIS_SOURCE_MECHANICS_HOLD',message:'Source law unreviewed',data:{nodeId:'B'}}];s.sourceCriticalHolds=['Retained source refused'];const before=structuredClone(s),r=buildErrorCheck(s);
 const held=r.issues.find(x=>x.code==='ANALYSIS_SOURCE_MECHANICS_HOLD'),persisted=r.issues.find(x=>x.code==='SOURCE_CUSTODY_HOLD'),info=r.issues.find(x=>x.code==='SPRING_PRELOAD_MISSING');
 assert.equal(held.severity,'BLOCK');assert.equal(held.nativeSeverity,'warning');assert.equal(held.owner,'Sketcher source review');assert.equal(persisted.message,'Retained source refused');assert.equal(persisted.entity,null);assert.equal(info.severity,'INFO');assert.equal(info.field,'spring_preload_N');assert.equal(info.owner,'Calc Support Editor');assert.deepEqual(info.entity,{kind:'node',id:'B'});assert.ok(r.issueCounts.BLOCK>=2);assert.deepEqual(s,before);assert.equal(r.groups.find(x=>x.code===held.code).level,'warning');
});
test('historical/unbound runs are not counted as current and case is carried only when provided',()=>{
 const s=calc();s.runActivity={revision:3,status:'done'};s.solverDiagnostics=[{code:'EXAMPLE_DIAGNOSTIC',severity:'error',message:'Earlier run',data:{segmentId:'P',caseId:'SUS'}}];let r=buildErrorCheck(s),i=r.issues.find(x=>x.code==='EXAMPLE_DIAGNOSTIC');
 assert.equal(i.currency,'HISTORICAL');assert.equal(i.revision,3);assert.equal(i.caseId,'SUS');assert.equal(r.issueCounts.HISTORICAL,1);assert.equal(r.issueCounts.BLOCK,0);
 s.runActivity={status:'done'};r=buildErrorCheck(s);assert.equal(r.issues.find(x=>x.code==='EXAMPLE_DIAGNOSTIC').currency,'UNBOUND');assert.equal(r.issueCounts.UNBOUND,1);
 s.runActivity={revision:4,status:'done'};r=buildErrorCheck(s);assert.equal(r.issues.find(x=>x.code==='EXAMPLE_DIAGNOSTIC').currency,'CURRENT');assert.equal(r.issueCounts.BLOCK,1);
});
test('typed identity retains same code on different entity, field or case, no guesses',()=>{
 const base={surface:'3D Calc',code:'SOMETHING_NEW',message:'raw',nativeSeverity:'warn',stage:'Run',scope:'FULL_MODEL',method:'SAMPLE',revision:9,entity:{kind:'segment',id:'X'}};
 const a=typedIssue(base),b=typedIssue({...base,caseId:'EXP'});assert.notEqual(a.key,b.key);assert.equal(a.field,null);assert.deepEqual(a.fields,[]);assert.equal(a.owner,'Native diagnostic evidence');assert.deepEqual(issueCounts([a,b]),{BLOCK:0,WARNING:2,INFO:0,HISTORICAL:0,UNBOUND:0});
});
test('EF02 logical issue identity survives revision and measured evidence changes; occurrence and repair guard remain distinct',()=>{
 const base={surface:'Sketcher',code:'CII14_STATION_COORDINATE_CONFLICT',message:'Measured 0.01 mm',nativeSeverity:'warn',stage:'Source',scope:'FULL_MODEL',revision:1,entity:{kind:'node',id:'N2'},evidence:{station:'20',referenceNodeId:'N1',anchorIds:['x'],distanceMm:.01}};
 const a=typedIssue(base),b=typedIssue({...base,revision:2,message:'Measured 0.02 mm',evidence:{...base.evidence,distanceMm:.02}});
 assert.equal(a.logicalId,b.logicalId);assert.notEqual(a.key,b.key);assert.equal(a.repair.mode,'GRAPHICAL_REVIEW');assert.notEqual(a.logicalId,typedIssue({...base,entity:{kind:'node',id:'N3'}}).logicalId);
 assert.equal(typedIssue({...base,code:'ANALYSIS_SOURCE_CRITICAL_HOLD'}).repair.mode,'SOURCE_REVIEW_REQUIRED');
 assert.equal(typedIssue({...base,code:'SECTION_REQUIRED',entity:{kind:'member',id:'M'}}).repair.mode,'FIELD_REVIEW');
 assert.equal(typedIssue({...base,code:'UNKNOWN_NATIVE'}).repair.mode,'DIAGNOSTIC_ONLY');
});
