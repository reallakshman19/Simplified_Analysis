import {createHash} from 'node:crypto';
import {readCaesarBendRanges} from './reviewed-sustained-ledger.mjs';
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
const [checkout,explicitAccdb,explicitProfile,reportPath,...extra]=process.argv.slice(2);
if(!checkout||!explicitAccdb||!explicitProfile||!reportPath||extra.length)throw Error('Usage: node scripts/compare-bm4l-thermal-flex.mjs <LFEA checkout> <BM4_L.ACCDB> <CAESAR profile JSON> <Miscdata_BM4_L.txt>');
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
const reportBytes=readFileSync(reportPath);
assert.equal(createHash('sha1').update('blob '+reportBytes.length+'\0').update(reportBytes).digest('hex'),'ef23d224925e4568185a360ecbe1ee62503f15ff','Wrong original CAESAR misc. report');
const report=reportBytes.toString('utf8');

const {OUTPUT_RESTRAINTS_SUMMARY,OUTPUT_DISPLACEMENTS,OUTPUT_GLOBAL_ELEMENT_FORCES,INPUT_BASIC_ELEMENT_DATA}=await readAccdbNamedTables(bytes,['OUTPUT_RESTRAINTS_SUMMARY','OUTPUT_DISPLACEMENTS','OUTPUT_GLOBAL_ELEMENT_FORCES','INPUT_BASIC_ELEMENT_DATA']);
const natural={...options,tangentialStiffnessNPerMm:175000};
const opt={...options,sourceMechanics:{...options.sourceMechanics,bend:'B31J_SMOOTH90_PRESSURE',thermalCurve:'B313_2022_C1M_A106B',useAccdbElastic:true},tangentialStiffnessNPerMm:175000};
const reference=readCaesarBendRanges(report);
assert.equal(reference.length,12);
const un=loadCaseInput(model,opt), au=un.sourceMechanicsAudit;
assert.equal(au.thermalCurve.applied,108,JSON.stringify(au.thermalCurve));
assert.equal(au.accdbElastic.applied,108,JSON.stringify(au.accdbElastic));
assert.equal(au.bends.length,12,JSON.stringify(au.smooth90Skipped));
for(const row of au.bends){
 const el=INPUT_BASIC_ELEMENT_DATA.rows.find(x=>x.ELEMENTID===Number(row.element.slice(5)));
 const found=reference.filter(x=>x.node===el.TO_NODE&&x.flangedEnds===0);
 assert.equal(found.length,1);
 for(const field of ['kInPlane','kOutOfPlane']){
   const r=found[0].factors[field];
   assert.ok(Math.abs(row.k-r.min)<.0005&&Math.abs(row.unpressurizedK-r.max)<.0005,JSON.stringify(row));
 }
}
const conv=([x,y,z])=>[-x,z,-y], map=([x,y,z])=>[x,-z,y], sub=(a,b)=>a.map((v,i)=>v-b[i]), norm=v=>Math.hypot(...v);
const metric=(a,b)=>{const d=norm(sub(a,b));return{d,pass:d<100||d<=.05*norm(b)};};
const snapshot=[];
for(const [name,setting,on] of [['baseline',natural,false],['selected',opt,false],['baseline',natural,true],['selected',opt,true]]){
 const cfg={...setting,frictionMultipliers:{OPE:on?1:0,SUS:on?1:0}};
 const q=solvePcdLoadCases(model,cfg);
 assert.equal(q.cases.length,2,q.message);
 const inp=loadCaseInput(model,cfg),tol=Math.max(.01,1e-6*[...inp.masses.values()].reduce((a,x)=>a+x.knownWeight_N,0));
 const raw=runPcdSolver('piping-load-cases',{geometry:inp.geometry,baseSettings:{...inp.baseSettings,elasticResidualTolerance:tol/1000},cases:inp.cases,ranges:[]});
 for(const c of q.cases){
  const n=c.id==='OPE'?(on?7:5):(on?13:6);
  const refs=OUTPUT_RESTRAINTS_SUMMARY.rows.filter(r=>r.LCASE_NUM===n),refD=OUTPUT_DISPLACEMENTS.rows.filter(r=>r.LCASE_NUM===n);
  assert.equal(refs.length,30);assert.equal(refD.length,112);
  const obs=new Map(c.rows.map(x=>[x.nodeId,x]));
  const f=refs.map(r=>({node:r.NODE,...metric(Object.values(obs.get('N:'+r.NODE).F_N),conv([r.FX,r.FY,r.FZ]))}));
  const m=refs.map(r=>metric(Object.values(obs.get('N:'+r.NODE).M_Nm),conv([r.MX,r.MY,r.MZ])));
  const all=raw.results.cases[c.id]?.frame?.results?.nodeResults;
  const dd=refD.filter(r=>all?.['N:'+r.NODE]).map(r=>({id:r.NODE,err:norm(sub(all['N:'+r.NODE].displacement.slice(0,3),map([r.DX,r.DY,r.DZ])))}));
  snapshot.push({name,n,force:f.filter(v=>v.pass).length,moment:m.filter(v=>v.pass).length,maxForce:f.reduce((a,b)=>a.d>b.d?a:b),maxMoment:Math.max(...m.map(x=>x.d)),physicalDisp:dd.length,maxDisp:Math.max(...dd.map(d=>d.err)),at20670:dd.find(d=>d.id===20670)?.err,converged:c.contact.converged,iterations:c.contact.iterations,eq:c.contact.equilibriumResidualN});
 }
 const h=raw.results.cases.OPE.frame.results.elementResults['N:20700~elbow::arc:18'],l=raw.results.cases.SUS.frame.results.elementResults['N:20700~elbow::arc:18'];
 const dd=sub(h.localEndForces.slice(6),l.localEndForces.slice(6)),global=(v)=>[0,1,2].map(i=>h.localAxes.reduce((p,row,j)=>p+row[i]*v[j],0)),F=global(dd.slice(0,3)),M=global(dd.slice(3));
 // Explicit CAESAR junction factor is for the validation only; not imposed on solver stresses.
 const e=INPUT_BASIC_ELEMENT_DATA.rows.find(e=>e.TO_NODE===20700),si=.9/(3.1*e.WALL_THICK/((e.DIAMETER-e.WALL_THICK)/2))**(2/3);
 const {A,Z}=h.recoverySection,stress=Math.hypot(Math.abs(F[0]/A)+si*Math.hypot(M[1],M[2])/Z,M[0]/Z);
 snapshot.push({name,rangeCase:on?15:14,diagnosticStress:stress});
}
console.log(JSON.stringify({snapshot,interval:au.thermalCurve.intervals,checks:{bend:au.bends.length,thermal:au.thermalCurve.applied,elastic:au.accdbElastic.applied}}));
