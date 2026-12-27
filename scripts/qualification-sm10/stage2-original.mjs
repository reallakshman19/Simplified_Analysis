// Candidate review only. Run: node stage2-probes.mjs <path-to-exact-checkout>
// Uses frozen STAGE1 control file; additional falsifiers do not change acceptance criteria.
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
const root=resolve(process.argv[2]);
const imp=p=>import(pathToFileURL(resolve(root,p)));
const {prepareSourceImport}=await imp('src/core/geometry/adapters/prepareSourceImport.js');
const {buildSketchAnalysisInput}=await imp('src/sketcher/adapters/sketchAnalysisInput.js');
const {sketchReadiness}=await imp('src/sketcher/adapters/sketchReadiness.js');
const {sourceMechanicsHold}=await imp('src/sketcher/commands/sourceMechanicsHold.js');
const {useAnalysisStore}=await imp('src/3d-analysis/AnalysisStore.js');
const {useSketchStore}=await imp('src/sketcher/SketcherStore.js');
const {pushSketchToCalc}=await imp('src/sketcher/adapters/pushSketchToCalc.js');
const {authoredMechanicsHolds}=await imp('src/3d-analysis/store/authoredMechanicsHold.js');
const {buildCalc3DProject,parseCalc3DProject}=await imp('src/3d-analysis/project/calc3DProject.js');
const {build3DSimplifiedModelContract}=await imp('src/3d-analysis/model/3dSimplifiedModelContract.js');
const {frameInput}=await imp('src/3d-analysis/solvers/frameSupportLoads.js');
const {solvePcdLoadCases}=await imp('src/3d-analysis/solvers/pcdLoadCases.js');
const {authorWt01}=await imp('tests/helpers/authorWt01.js');
const {useAppStore}=await imp('src/store/appStore.js');
const c=JSON.parse(readFileSync(resolve(root,'tests/fixtures/sk20/independent-control.json'),'utf8'));
const raw=readFileSync(resolve(root,'tests/fixtures/uxml/editor-wt01-c2.uxml'),'utf8');
const s=prepareSourceImport('uxml',raw,{verticalAxis:'Z'});
const app=useAppStore.getState();
const report=[];
const record=(id,expected,actual,pass)=>{const row={id,expected,actual,pass};report.push(row);console.log(JSON.stringify(row));};
const sha=x=>createHash('sha256').update(x).digest('hex');
const resetWT=()=>{useSketchStore.setState({interactionMode:'edit'});const a=useSketchStore.getState().applySourceImport(structuredClone(s));if(!a)throw Error('import failed');if(!pushSketchToCalc())throw Error('push failed');return useAnalysisStore.getState();};
const calcStatus=()=>{const x=useAnalysisStore.getState();return {holdCount:authoredMechanicsHolds(x).length,preview:x.importPreview,receipt:x.inputReceipt?.status??null,published:!!x.overallResult,legs:x.legResults?.length??null,sourceArchive:!!x.archivedSourceSketch};};
record('S2-01 exact source sha','frozen WT01 SHA',sha(raw),sha(raw)==='1c0e054500db018a9daae0ae6b2bd31bb837131d436994ed80e4b70b1088d95c');
let st=resetWT();record('S2-02 actual Sketcher store source handoff','HOLD 2, no result',calcStatus(),authoredMechanicsHolds(st).length===2&&!st.overallResult);
const support=build3DSimplifiedModelContract({...st,source:'stage2 source projection'}).supports;
const xyz=id=>Object.entries(support.find(n=>n.id===id).restraint).filter(([k,v])=>['x','y','z'].includes(k)&&v).map(([k])=>k);
record('S2-03 guide source projection','S-08 Y; S-05 Y/Z',[xyz('S-08'),xyz('S-05')],JSON.stringify([xyz('S-08'),xyz('S-05')])==='[["y"],["y","z"]]');
const doc=buildCalc3DProject({...st,projectFrame:app.projectFrame});
const persisted=JSON.parse(JSON.stringify(doc));
record('S2-04 saved project original editable source',true,persisted.awaitingReview&&!!persisted.editableSource,!!(persisted.awaitingReview&&persisted.editableSource));
useAnalysisStore.getState().loadCalc3DProject(parseCalc3DProject(persisted));
useAnalysisStore.getState().runAnalysis({manual:true});
record('S2-05 actual parser/reopen then manual Run','HOLD no receipt',calcStatus(),!useAnalysisStore.getState().inputReceipt&&!useAnalysisStore.getState().overallResult);
useAnalysisStore.setState({importDiagnostics:[]});
useAnalysisStore.getState().runAnalysis({manual:true});await useAnalysisStore.getState().runModes();
record('S2-06 diagnostic clear then ordinary + modal Run','HOLD and undefined modes',{...calcStatus(),modes:useAnalysisStore.getState().modesResult?.status},!useAnalysisStore.getState().inputReceipt&&useAnalysisStore.getState().modesResult?.status==='UNDEFINED');
const spring=s.nodes.U24;
for(const [id,rate,preload,want] of [['missing rate',null,0,true],['zero rate',0,0,true],['missing preload',30,null,true],['nonfinite preload',30,Infinity,true],['explicit zero',30,0,false],['positive preload',30,100,false],['negative preload',30,-100,true]]){
 const probe={...spring,spring_N_per_mm:rate,spring_preload_N:preload};
 const holds=sourceMechanicsHold(probe);
 // The native solver contract explicitly treats installed spring load as upward, >0.
 // Negative input must either map with signed result or refuse; current gate acceptance alone is adverse.
 record('S2-07 '+id,want?'HOLD/refuse unsupported':'accepted',holds,!!holds.length===want);
}
const scaled=sketchReadiness(authorWt01(2));
record('S2-08 authored 2x source-independent geometry remains HOLD','HOLD',scaled.analysisStatus,scaled.analysisStatus==='HOLD');
const forged=structuredClone(persisted);delete forged.importDiagnostics;
for(const n of Object.values(forged.model.nodes))if(n.rawProperties?.sketcherSourceMeta?.uxmlSupportRecords)delete n.rawProperties.sketcherSourceMeta.uxmlSupportRecords;
// Keep full original editableSource, native project and awaitingReview marker unchanged; only derived copies/diagnostics removed.
try{
 useAnalysisStore.getState().loadCalc3DProject(parseCalc3DProject(forged));const before=calcStatus();
 useAnalysisStore.getState().runAnalysis({manual:true});const after=calcStatus();
 record('S2-09 derived source custody removed but intact archive','Reject or HOLD/manual Run refusal',{before,after,archiveRaw:!!useAnalysisStore.getState().archivedSourceSketch?.document?.sourceModel?.rawText},!after.receipt&&!after.published);
}catch(e){record('S2-09 derived source custody removed but intact archive','Reject or HOLD/manual Run refusal',e.message,true);}
const fixture={version:1,projectFrame:{upAxis:'Z',lengthUnit:'mm'},nodes:{A:{pos:[0,0,0],type:'anchor'},B:{pos:[c.L_m*1000,0,0],type:'free'}},segments:[{id:'P',startNode:'A',endNode:'B',properties:{type:'PIPE',od_mm:c.od_mm,wall_mm:c.wall_mm,material:'A106-B',materialDensity_kg_m3:c.steel_density,fluidDensity_kg_m3:c.fluid_density,insulationThickness_mm:c.insulation_mm,insulationDensity_kg_m3:c.insulation_density,operating:{designTemperature_C:21,designPressure_barg:0}}}],sourceModel:null};
function solveFixture(f){
 const i=buildSketchAnalysisInput({...f,modelRevision:1});useAnalysisStore.getState().importFromSketcher(i.nodes,i.segments,{...i.settings,deferRun:true});const live=useAnalysisStore.getState(),params={...live.params,E_psi:c.test_modulus_MPa/0.006894757293168,alpha_in_in_F:0,deltaT_F:0};const m=build3DSimplifiedModelContract({...live,params,source:'stage2 test-only'});const r=solvePcdLoadCases(m,{verticalAxis:'Z',params,pressure_MPa:0,elbows:'CHORDS'});const sus=r.cases?.find(x=>x.id==='SUS');return {hold:authoredMechanicsHolds(live),status:r.status,preload:[...frameInput(m,'Z').preloadOf.entries()],R:sus?.rows??[],D:sus?.nodeDisplacements?.B??null};
}
const o=solveFixture(fixture),a=o.R.find(x=>x.nodeId==='A'),near=(x,y,t)=>Math.abs(x-y)<=Math.abs(y)*t;
record('S2-10 exact frozen control','signed Fz My and dz within frozen tolerance',{status:o.status,Fz:a.F_N.Z,My:a.M_Nm.Y,dz:o.D.dz_mm},near(a.F_N.Z,c.reaction_z_N,c.reaction_rel_tol)&&near(a.M_Nm.Y,c.reaction_y_Nm,c.reaction_rel_tol)&&near(o.D.dz_mm,c.EB_tip_z_mm,c.EB_tip_rel_tol)&&[a.F_N.X,a.F_N.Y,a.M_Nm.X,a.M_Nm.Z].every(x=>Math.abs(x)<1e-5));
function springCase(preload){
 const f=structuredClone(fixture);f.nodes.B={...f.nodes.B,type:'spring',supportType:'spring',spring_N_per_mm:30,spring_preload_N:preload,meta:{uxmlSupportRecords:structuredClone(spring.meta.uxmlSupportRecords)}};
 return solveFixture(f);
}
const neg=springCase(-100),zero=springCase(0),positive=springCase(100);
record('S2-11 test-only isolated source spring signed preload','negative refuses or produces nonzero signed preload effect',{negative:neg,zero,positive,negativeEqualsZero:JSON.stringify(neg.R)===JSON.stringify(zero.R)&&JSON.stringify(neg.D)===JSON.stringify(zero.D)},neg.hold.length>0||JSON.stringify(neg.R)!==JSON.stringify(zero.R)||JSON.stringify(neg.D)!==JSON.stringify(zero.D));
console.log('STAGE2_SUMMARY '+JSON.stringify({total:report.length,pass:report.filter(r=>r.pass).length,fail:report.filter(r=>!r.pass).map(r=>r.id)}));

if(report.length!==17||report.some(r=>!r.pass))throw Error('Frozen Stage 2 original assertions failed');
