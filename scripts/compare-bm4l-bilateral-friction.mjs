import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {prepareSourceImport} from '../src/core/geometry/adapters/prepareSourceImport.js';
import {withSupportProfile,buildSupportReview,createSupportDecision} from '../src/sketcher/commands/supportMapper.js';
import {buildSketchAnalysisInput} from '../src/sketcher/adapters/sketchAnalysisInput.js';
import {useAnalysisStore} from '../src/3d-analysis/AnalysisStore.js';
import {BM4L_ACCDB_SHA,convertBm4lAccdb} from './bm4l-accdb-projection.mjs';
import {build3DSimplifiedModelContract} from '../src/3d-analysis/model/3dSimplifiedModelContract.js';
import {loadCaseInput,solvePcdLoadCases} from '../src/3d-analysis/solvers/pcdLoadCases.js';
import {runPcdSolver} from '../src/core/pcd/pcdApi.js';
// Read-only diagnostic. Call with a local LFEA reader and the matching original source.
const [checkout,explicitAccdb,explicitProfile,...extra]=process.argv.slice(2);
if(!checkout||!explicitAccdb||!explicitProfile||extra.length)throw Error('Usage: node scripts/compare-bm4l-bilateral-friction.mjs <LFEA checkout> <BM4_L.ACCDB> <CAESAR profile JSON>');
const lfea=resolve(checkout),bytes=readFileSync(explicitAccdb);
const {readAccdbNamedTables}=await import(pathToFileURL(join(lfea,'src/core/fea-benchmarks/caesar-accdb-reader-core.js')).href);
const source=await convertBm4lAccdb(bytes,lfea);
const original=withSupportProfile(prepareSourceImport('uxml',source.uxml),[]);
const reviews=buildSupportReview(original,'Z');
original.sourceModel.supportMapping.decisions=Object.fromEntries(reviews.map(r=>[r.key,createSupportDecision(r,'accept')]));
const draft=buildSketchAnalysisInput(original,'FULL_MODEL',{verticalAxis:'Z'});
useAnalysisStore.getState().importFromSketcher(draft.nodes,draft.segments,{...draft.settings,deferRun:true});
const s=useAnalysisStore.getState(),model=build3DSimplifiedModelContract({nodes:s.nodes,segments:s.segments,verticalAxis:'Z'});
const modelFriction=model.supports.filter(r=>r.frictionFactor>0);
assert.equal(modelFriction.length,26);
assert.ok(modelFriction.every(r=>r.bilateralVerticalAxis==='Z'));
const profile=JSON.parse(readFileSync(explicitProfile,'utf8'));
const layer=profile.configurationAuthority.layers;
const file=layer.individualFile.settings, declared=layer.overallGlobalDefault.settings.FRICT_STIF;
assert.equal(declared.unit,'CAESAR_INTERNAL_ENGLISH_UNITS');
assert.equal(file.AMBIENT_TEMPERATURE.unit,'C');
assert.equal(file.BOURDON_PRESSURE,'TRANSLATION_AND_ROTATION');
assert.equal(file.RESTRAINT_DIRECTIONAL_BEHAVIOR,'BIDIRECTIONAL');
const stiffness=declared.value*4.4482216152605/25.4;
const options={verticalAxis:'Z',params:{installTemp_F:file.AMBIENT_TEMPERATURE.value*9/5+32},useMemberProcess:true,elbows:'ARCS',
 sourceMechanics:{pressure:file.BOURDON_PRESSURE,bend:'APP_D_PRESSURE'},
 tangentialStiffnessNPerMm:stiffness,frictionMultipliers:{SUS:layer.loadCase.cases.L13.FRICTION_MULTIPLIER,OPE:layer.loadCase.cases.L7.FRICTION_MULTIPLIER}};
assert.equal(options.frictionMultipliers.SUS,1);assert.equal(options.frictionMultipliers.OPE,1);
const built=loadCaseInput(model,options);
console.error('Mapped '+modelFriction.length+' two-way friction restraints; '+built.geometry.segments.length+' members; material/frame unqualified; starting replay');
const solution=solvePcdLoadCases(model,options); const equilibriumLimit=Math.max(.01,1e-6*[...built.masses.values()].reduce((sum,m)=>sum+m.knownWeight_N,0));
const controlFriction={SUS:layer.loadCase.cases.L6.FRICTION_MULTIPLIER,OPE:layer.loadCase.cases.L5.FRICTION_MULTIPLIER};
assert.deepEqual(controlFriction,{SUS:0,OPE:0});
const control=solvePcdLoadCases(model,{...options,frictionMultipliers:controlFriction});
assert.equal(control.cases.length,2,control.message);
const rawCases={};
for(const c of built.cases){
 const run=runPcdSolver('piping-load-cases',{geometry:built.geometry,baseSettings:{...built.baseSettings,elasticResidualTolerance:equilibriumLimit/1000},cases:[{...c,settings:{...c.settings,contactMaxIterations:80,traceCoupledFriction:true}}],ranges:[]});
 const f=run.results?.cases?.[c.id]?.frame; const trace=f?.results?.contact?.coupledFriction;const across=trace?.contactIds?.flatMap((id,i)=>/21610|22020/.test(id)?trace.tangentDofs.map((x,j)=>({...x,normalAt:id,influence:trace.normalInfluence[i][j]})).filter(x=>/21610|22020/.test(x.nodeId)&&id!==x.nodeId):[]);
 rawCases[c.id]={status:f?.status??run.status,residual:f?.results?.freeResidualMax??null,refinement:f?.results?.elasticResidualRefinement??null,converged:f?.results?.contactConverged??null,iterations:f?.results?.contact?.iterations??null,warnings:f?.warnings??[],residuals:f?.residualMetrics?.contact??null,coupled:trace?{iterations:trace.iterations,accepted:trace.accepted,columns:trace.linearInfluenceColumns,lawResidualN:trace.lawResidualN,across}:null};
}
const {OUTPUT_RESTRAINTS_SUMMARY,OUTPUT_DISPLACEMENTS}=await readAccdbNamedTables(bytes,['OUTPUT_RESTRAINTS_SUMMARY','OUTPUT_DISPLACEMENTS']);
const vec=(r,p)=>['X','Y','Z'].map(k=>Number(r[p+k]));
const axisMap=([x,y,z])=>[x,-z,y];
// CAESAR reports pipe-on-restraint; SA reports restraint-on-pipe.
const conv=v=>axisMap(v).map(x=>-x);
const list=rows=>[...new Set(rows)];
const unit=v=>v.trim().toLowerCase().replaceAll('.','');
const diff=(a,b)=>{const error=Math.hypot(...a.map((x,i)=>x-b[i]));return {actual:a,reference:b,error,pass:error<100||error<=.05*Math.hypot(...b)}};
const replays=[['OPE',7,solution],['SUS',13,solution],['OPE',5,control],['SUS',6,control]].map(([id,n,replay])=>{
 const c=replay.cases.find(x=>x.id===id),refs=OUTPUT_RESTRAINTS_SUMMARY.rows.filter(r=>r.LCASE_NUM===n),ds=OUTPUT_DISPLACEMENTS.rows.filter(r=>r.LCASE_NUM===n);
 assert.ok(refs.length===30&&ds.length===112);
 assert.ok(refs.every(r=>r.CASE===('CASE '+n+(id==='OPE'?' (OPE) W+T1+P1':' (SUS) W+P1'))));
 assert.deepEqual(list(refs.map(r=>unit(r.FUNITS))),['n']);
 assert.ok(list(refs.map(r=>unit(r.MUNITS))).every(u=>['n-m','n.m','nm','n*m','n m'].includes(u)));
 assert.deepEqual(list(ds.map(r=>unit(r.DUNITS))),['mm']);
 const byNode=new Map(c?.rows.map(r=>[r.nodeId.replace(/^N:/u,''),r]));
 assert.equal(byNode.size,c?.rows.length??0);
 const disp=new Map(Object.entries(c?.nodeDisplacements??{}).map(([id,v])=>[id.replace(/^N:/u,''),v]));
 const displacement=ds.flatMap(r=>{const q=disp.get(String(r.NODE));return q?[{node:r.NODE,deltaMm:Math.hypot(...axisMap(vec(r,'D')).map((x,i)=>x-[q.dx_mm,q.dy_mm,q.dz_mm][i]))}]:[];}).sort((a,b)=>b.deltaMm-a.deltaMm);
 const rows=refs.flatMap(r=>{const a=byNode.get(String(r.NODE));return a?[{node:r.NODE,force:diff(Object.values(a.F_N),conv(vec(r,'F'))),moment:diff(Object.values(a.M_Nm),conv(vec(r,'M')))}]:[]});
 return {case:n,expression:refs[0]?.CASE,status:c?.status??solution.status,converged:c?.contact?.converged??null,budget:c?.contact?.iterationBudget??null,
  iterations:c?.contact?.iterations??null,equilibriumResidualN:c?.contact?.equilibriumResidualN??null,contactCount:c?.contact?.states.length??0,references:refs.length,displacementReferences:ds.length,mapped:rows.length,
  forcePass:rows.filter(r=>r.force.pass).length,momentPass:rows.filter(r=>r.moment.pass).length,worstForce:Math.max(0,...rows.map(r=>r.force.error)),worstMoment:Math.max(0,...rows.map(r=>r.moment.error)),displacementMapped:displacement.length,worstDisplacement:displacement[0]??null,rows};
});
const subtract=(a,b)=>a.map((x,i)=>x-b[i]);
const increments=[[7,5],[13,6]].map(([onCase,offCase])=>{
 const on=replays.find(r=>r.case===onCase),off=replays.find(r=>r.case===offCase);
 const controls=new Map(off.rows.map(r=>[r.node,r]));
 return {onCase,offCase,rows:on.rows.map(row=>{
   const base=controls.get(row.node);
   assert.ok(base,'Missing corresponding control at node '+row.node);
   const actual=subtract(row.force.actual,base.force.actual),reference=subtract(row.force.reference,base.force.reference);
   return {node:row.node,actual,reference,delta:subtract(actual,reference)};
 })};
});
const summary={increments,basis:'Diagnostic SA project replay, not CAESAR qualification; application material curve and unreviewed frame basis',accdbSha256:BM4L_ACCDB_SHA,stiffness,equilibriumLimit,modelFriction:modelFriction.length,geometry:built.geometry.segments.length,status:solution.status,message:solution.message,rawCases,notes:solution.notes,replays};
console.log(JSON.stringify(summary,null,2));
