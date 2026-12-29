/* Read-only, independently authored adversarial Stage 2 extension.
 * Run: node sk20-deep-probes.mjs /path/to/exact/candidate
 * No source or project files modified. All mutations are structured-cloned test inputs.
 */
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
const root=resolve(process.argv[2]||'candidate');
const [expectedHead,expectedTree]=process.argv.slice(3,5);
if(!/^[0-9a-f]{40}$/.test(expectedHead??'')||! /^[0-9a-f]{40}$/.test(expectedTree??''))throw Error('Exact candidate commit and tree required.');
const git=(...args)=>execFileSync('git',['-C',root,...args],{encoding:'utf8'}).trim();
if(git('rev-parse','HEAD')!==expectedHead||git('rev-parse','HEAD^{tree}')!==expectedTree||git('status','--porcelain','--untracked-files=no'))throw Error('Candidate identity or tracked cleanliness mismatch.');
const imp=p=>import(pathToFileURL(resolve(root,p)).href);
const {prepareSourceImport}=await imp('src/core/geometry/adapters/prepareSourceImport.js');
const {buildSketchAnalysisInput}=await imp('src/sketcher/adapters/sketchAnalysisInput.js');
const {sketchReadiness}=await imp('src/sketcher/adapters/sketchReadiness.js');
const {pushSketchToCalc}=await imp('src/sketcher/adapters/pushSketchToCalc.js');
const {useSketchStore}=await imp('src/sketcher/SketcherStore.js');
const {useAnalysisStore}=await imp('src/3d-analysis/AnalysisStore.js');
const {useAppStore}=await imp('src/store/appStore.js');
const {buildCalc3DProject,parseCalc3DProject}=await imp('src/3d-analysis/project/calc3DProject.js');
const {makeNativeSketch}=await imp('src/sketcher/adapters/nativeSketchFile.js');
const {authoredMechanicsHolds}=await imp('src/3d-analysis/store/authoredMechanicsHold.js');
const {sourceMechanicsHold}=await imp('src/sketcher/commands/sourceMechanicsHold.js');
const {canonicalGeometryToSketcher}=await imp('src/core/geometry/adapters/sketcherToCanonicalGeometry.js');
const {build3DSimplifiedModelContract}=await imp('src/3d-analysis/model/3dSimplifiedModelContract.js');
const {solvePcdLoadCases}=await imp('src/3d-analysis/solvers/pcdLoadCases.js');
const {frameInput}=await imp('src/3d-analysis/solvers/frameSupportLoads.js');
const {captureAnalysisInput}=await imp('src/3d-analysis/store/analysisInputSnapshot.js');
const {lastBackgroundRun,lastCodeStressRun,lastNozzleRun,lastFlangeRun}=await imp('src/3d-analysis/store/runAnalysis.js');
const {uxmlToCanonical}=await imp('src/core/geometry/adapters/uxmlToCanonical.js');
const {applySupportEdit}=await imp('src/3d-analysis/store/supportEdits.js');
const wt=readFileSync(resolve(root,'tests/fixtures/uxml/editor-wt01-c2.uxml'),'utf8');
const c=JSON.parse(readFileSync(resolve(root,'tests/fixtures/sk20/independent-control.json'),'utf8'));
const sha=s=>createHash('sha256').update(s).digest('hex'),clone=structuredClone;
const wtHash=sha(wt);if(wtHash!=='1c0e054500db018a9daae0ae6b2bd31bb837131d436994ed80e4b70b1088d95c')throw Error('WT01 fixture mismatch');
const calc=()=>useAnalysisStore.getState(),sketch=()=>useSketchStore.getState(),app=()=>useAppStore.getState();
globalThis.alert=message=>console.log('ALERT',message);
const rows=[], log=(id,expected,actual,pass,classification='assertion')=>{
 const r={id,expected,actual,pass,classification};rows.push(r);console.log(JSON.stringify(r));return r;
};
const state=()=>{const s=calc();return {holds:authoredMechanicsHolds(s),preview:s.importPreview,overall:s.overallResult??null,receipt:s.inputReceipt?.status??null,receiptScope:s.inputReceipt?.scope??null,calcMethod:s.calcMethod,supportMethod:s.supportLoadMethod,legs:s.legResults?.length??0,nodes:Object.keys(s.nodes).length,pieces:s.segments.length,archiveRawSHA:s.archivedSourceSketch?.document?.sourceModel?.rawText?sha(s.archivedSourceSketch.document.sourceModel.rawText):null,sourceScope:s.archivedSourceSketch?.scope??null,mode:s.modesResult?.status??null};};
const refused=s=>s.preview===true&&s.receipt===null&&s.overall===null;
const frame=axis=>app().setProjectFrame({upAxis:axis,lengthUnit:'mm'});
function importWT(axis='Z',scope='FULL_MODEL'){
 frame(axis);sketch().setInteractionMode?.('edit');
 if(!sketch().applySourceImport(prepareSourceImport('uxml',wt,{verticalAxis:axis})))throw Error('Real Sketcher import refused');
 if(scope==='CONNECTED_SELECTION')sketch().setSelectedNodeId('U24');
 if(!pushSketchToCalc(scope))throw Error('Real Sketcher handoff refused');
 return buildCalc3DProject({...calc(),projectFrame:app().projectFrame});
}
async function reopen(p,{modes=false}={}){
 try{
  const parsed=parseCalc3DProject(JSON.stringify(p));if(!calc().loadCalc3DProject(parsed))return {reject:true,reason:'load rejected'};
  const before=state();if(modes)await calc().runModes();const beforeMode=state().mode;
  calc().runAnalysis({manual:true});const after=state();
  return {before,beforeMode,after};
 }catch(e){return {reject:true,reason:e.message};}
}
const isHeld=r=>r.reject||refused(r.after);
const stripRows=p=>{for(const n of Object.values(p.model.nodes))if(n.rawProperties?.sketcherSourceMeta)delete n.rawProperties.sketcherSourceMeta.uxmlSupportRecords;};
const clearDiagnostics=p=>{delete p.importDiagnostics;};
const p0=importWT();
log('D01','Unmodified exact WT01 real import/handoff holds and preserves raw source',state(),refused(state())&&state().holds.length===2&&state().archiveRawSHA===wtHash);
for(const [id,description,mutate] of [
 ['D02','ordinary saved project',p=>{}],
 ['D03','diagnostics removed only',clearDiagnostics],
 ['D04','derived support rows removed only',stripRows],
 ['D05','derived rows + diagnostics removed',p=>{stripRows(p);clearDiagnostics(p)}],
 ['D06','derived declared flags forged false + diagnostics removed',p=>{clearDiagnostics(p);for(const n of Object.values(p.model.nodes))for(const r of n.rawProperties?.sketcherSourceMeta?.uxmlSupportRecords??[])r.declared=false}],
 ['D07','derived contract flags forged false + diagnostics removed',p=>{clearDiagnostics(p);for(const n of Object.values(p.model.nodes))for(const r of n.rawProperties?.sketcherSourceMeta?.uxmlSupportRecords??[])r.contract=false}],
 ['D08','derived support laws replaced by empty rows + diagnostics removed',p=>{clearDiagnostics(p);for(const n of Object.values(p.model.nodes))for(const r of n.rawProperties?.sketcherSourceMeta?.uxmlSupportRecords??[])r.rows=[]}],
 ['D09','only two unresolved source records removed, other nine kept + diagnostics removed',p=>{clearDiagnostics(p);for(const n of Object.values(p.model.nodes)){const m=n.rawProperties?.sketcherSourceMeta;if(m?.uxmlSupportRecords)m.uxmlSupportRecords=m.uxmlSupportRecords.filter(r=>!['S-05','S-06'].includes(r.componentId));}}],
 ['D10','forged source scope mismatch + derived rows and diagnostics removed',p=>{stripRows(p);clearDiagnostics(p);p.sourceAnalysisScope={...p.sourceAnalysisScope,scope:'CONNECTED_SELECTION'}}],
]){
 const p=clone(p0);mutate(p);
 const r=await reopen(p,{modes:id==='D05'});
 log(id,'Reject or HOLD: '+description+'; unchanged archived raw source',r,isHeld(r)&&(!(id==='D05')||r.reject||r.beforeMode==='UNDEFINED'));
}
const ps=importWT('Z','CONNECTED_SELECTION');
for(const [id,mutate] of [['D11',p=>{}],['D12',p=>{stripRows(p);clearDiagnostics(p)}]]){
 const p=clone(ps);mutate(p);const r=await reopen(p,{modes:id==='D12'});
 log(id,'Connected-selection archive: remain HOLD or reject',r,isHeld(r)&&(!(id==='D12')||r.reject||r.beforeMode==='UNDEFINED'));
}
const py=importWT('Y');
log('D13','Y-up real import retains 2 source-law holds',state(),refused(state())&&state().holds.length===2);
const ry=await reopen(py);log('D14','Y-up untouched native archive remains HOLD',ry,isHeld(ry));
const py1=clone(py);stripRows(py1);clearDiagnostics(py1);const ry1=await reopen(py1);log('D15','Y-up archive loss refuses manual run',ry1,isHeld(ry1));
/* Actual Sketcher user-edit API: remove source-bound nodes, not raw records. The original source
 * archive is retained and the entire now-edited full-model scope is explicitly sent. */
importWT();
const heldIds=Object.entries(sketch().nodes).filter(([,n])=>sourceMechanicsHold(n).length).map(([id])=>id);
const deletes=heldIds.map(id=>({id,ok:sketch().deleteNode(id)}));
const editedRead=sketchReadiness(sketch());
const sent=pushSketchToCalc('FULL_MODEL',{input:editedRead.input,previewOnly:editedRead.analysisStatus==='HOLD'});
const beforeEdit=state();calc().runAnalysis({manual:true});const afterEdit=state();
log('D16','Ordinary deletion of held source stations in full model does not silently clear unresolved source custody', {deletes,sent,readiness:editedRead.analysisStatus,custody:editedRead.issues.filter(x=>x.code==='ANALYSIS_SOURCE_SUPPORT_CUSTODY'),before:beforeEdit,after:afterEdit},!sent||refused(afterEdit));
/* Actual native Sketcher store file-loading action with test JSON copy; raw archive retained. */
importWT();
const nx=clone(makeNativeSketch(sketch(),app().projectFrame));for(const n of Object.values(nx.nodes))if(n.meta)delete n.meta.uxmlSupportRecords;nx.sourceDiagnostics=[];
const loaded=sketch().applyNativeDocument(nx);const nr=sketchReadiness(sketch());const pushed=pushSketchToCalc('FULL_MODEL',{input:nr.input,previewOnly:nr.analysisStatus==='HOLD'});const nativeBefore=state();calc().runAnalysis({manual:true});
log('D17','Edited native Sketcher JSON with raw source intact and deleted derived rows refuses run or import',{loaded,pushed,readiness:nr.analysisStatus,before:nativeBefore,after:state()},!loaded||!pushed||refused(state()));
/* Actual Viewer buttons use these public store/adapter steps. Do not claim a browser click. */
importWT();const canonical=sketch().exportToCanonicalGeometry();const v=canonicalGeometryToSketcher(canonical);
calc().importFromSketcher(v.nodes,v.segments,{designTemperature:canonical.summary?.designTemperature_F});const viewBefore=state();calc().runAnalysis({manual:true});
log('D18','Sketcher → Viewer canonical → Send to GC 3D retains the existing two source-law holds',{canonicalSource:canonical.source,before:viewBefore,after:state(),archivedSourceRetained:!!calc().archivedSourceSketch},refused(state())&&state().holds.length===2);
/* Other real import format/source with deferred source review: ordinary run and modal should not
 * publish an authoritative result while untouched review is outstanding. This is scope-extension
 * evidence, not a whole-model numerical benchmark. */
const bm=readFileSync(resolve(root,'tests/fixtures/uxml/lfea-bm1-drawing.uxml'),'utf8');
for(const [id,format,data] of [['D19','uxml',bm],['D20','pcf',`UNITS-CO-ORDS MM
UNITS-BORE MM
PIPELINE-REFERENCE SYNTHETIC-AUDIT
PIPE
    END-POINT 0 0 0 100
    END-POINT 1000 0 0 100
SUPPORT
    CO-ORDS 1000 0 0
    SKEY GUIDE
`]]){
 frame('Z');sketch().applySourceImport(prepareSourceImport(format,data,{verticalAxis:'Z'}));
 const r=sketchReadiness(sketch());const ok=pushSketchToCalc('FULL_MODEL',{input:r.input,previewOnly:r.analysisStatus==='HOLD'});
 const before=state();await calc().runModes();const modes=state().mode;calc().runAnalysis({manual:true});
 log(id,'Unmodified source with unresolved support and source review HOLD cannot publish ordinary receipt/modal result',{format,sourceSHA:sha(data),readiness:r.analysisStatus,deferRun:r.input.settings.deferRun,issues:r.issues.filter(x=>x.code.includes('SOURCE')||x.severity==='HOLD').slice(0,10),ok,before,modes,after:state()},r.analysisStatus!=='HOLD'||!ok||(refused(state())&&modes==='UNDEFINED'),'extended-source-scope');
}
/* Independent elastic solution (same nominal L, cross-section, mass and test E) for a spring
 * at cantilever tip: R=(P+k*delta_free)/(1+k*L^3/(3EI)).
 * Compare positive and zero behavior, and signed negative rejection or signed response.
 * Test-only parameters, not WT01 actual spring data. */
const springRow=prepareSourceImport('uxml',wt,{verticalAxis:'Z'}).nodes.U24.meta.uxmlSupportRecords;
const L=c.L_m,EI=c.test_modulus_MPa*1e6*c.I_m4,W=c.mass_kg*c.g_m_s2,flexMM=1000*L**3/(3*EI),freeMM=Math.abs(c.EB_tip_z_mm),k=30;
const near=(a,b,tol=1e-4)=>Number.isFinite(a)&&Math.abs(a-b)<=Math.max(1e-7,Math.abs(b)*tol);
for(const axis of ['Z','Y']){
 frame(axis);
 for(const [tag,P] of [['NEG',-100],['ZERO',0],['POS',100],['NULL',null],['UNDEF',undefined],['NAN',NaN],['INF',Infinity]]){
  const rec=clone(springRow),n={pos:[c.L_m*1000,0,0],type:'spring',supportType:'spring',spring_N_per_mm:k,spring_preload_N:P,meta:{uxmlSupportRecords:rec}};
  const graph={version:1,modelRevision:1,projectFrame:{upAxis:axis,lengthUnit:'mm'},nodes:{A:{pos:[0,0,0],type:'anchor'},B:n},segments:[{id:'P',startNode:'A',endNode:'B',properties:{type:'PIPE',od_mm:c.od_mm,wall_mm:c.wall_mm,material:'A106-B',materialDensity_kg_m3:c.steel_density,fluidDensity_kg_m3:c.fluid_density,insulationThickness_mm:c.insulation_mm,insulationDensity_kg_m3:c.insulation_density,operating:{designTemperature_C:21,designPressure_barg:0}}}],sourceModel:null};
  const input=buildSketchAnalysisInput(graph,'FULL_MODEL',{verticalAxis:axis});
  calc().importFromSketcher(input.nodes,input.segments,{...input.settings,deferRun:true});
  const st=calc(),holds=authoredMechanicsHolds(st),params={...st.params,E_psi:c.test_modulus_MPa/0.006894757293168,alpha_in_in_F:0,deltaT_F:0};
  const model=build3DSimplifiedModelContract({...st,params,source:'deep-audit-control'});
  const vaxis=axis.toLowerCase(),applied=Object.fromEntries(frameInput(model,axis).preloadOf);
  let actual={input:tag,preload: P??null,holds,applied};
  let pass=false;
  if(!Number.isFinite(P)){pass=holds.length>0;}
  else if(P<0&&holds.length){pass=true;}
  else{
    const res=solvePcdLoadCases(model,{verticalAxis:axis,params,pressure_MPa:0,elbows:'CHORDS'});
    const sus=res.cases.find(x=>x.id==='SUS'),ra=sus.rows.find(x=>x.nodeId==='A'),rb=sus.rows.find(x=>x.nodeId==='B'),disp=sus.nodeDisplacements.B;
    const R=(P+k*freeMM)/(1+k*flexMM),d=-freeMM+R*flexMM,m=(axis==='Z'?-1:1)*(W*L/2-R*L);
    const expected={root:W-R,spring:R,tip:d,rootMoment:m};
    actual={...actual,solver:res.status,root:ra.F_N[axis],spring:rb.F_N[axis],tip:disp['d'+vaxis+'_mm'],rootMoment:ra.M_Nm[axis==='Z'?'Y':'Z'],analytic:expected,springReport:res.springs?.[0]??null,variationNotes:res.notes?.filter(x=>x.includes('load variation'))};
    pass=res.status==='CALCULATED'&&near(actual.root,expected.root)&&near(actual.spring,R)&&near(actual.tip,d,.03)&&near(actual.rootMoment,m);
    if(P===0)log('D-ZERO-REPORT-'+axis,'Explicit installed zero preserved as 0; positive operating load implies variation 100%, not unknown',{report:actual.springReport,notes:actual.variationNotes},actual.springReport?.installed_N===0&&near(actual.springReport?.variation,1),'report-path');
  }
  log('D-SPRING-'+axis+'-'+tag,Number.isFinite(P)?'Signed analytical response or negative rejected':'Missing/nonfinite must remain HOLD',actual,pass);
 }
}
log('D21','Native Calc edit rejects negative preload; explicit zero and positive accepted',{negative:applySupportEdit({type:'spring',spring_preload_N:50},{spring_preload_N:-1}).spring_preload_N,zero:applySupportEdit({type:'spring',spring_preload_N:50},{spring_preload_N:0}).spring_preload_N,positive:applySupportEdit({type:'spring',spring_preload_N:50},{spring_preload_N:100}).spring_preload_N},applySupportEdit({type:'spring',spring_preload_N:50},{spring_preload_N:-1}).spring_preload_N===50&&applySupportEdit({type:'spring',spring_preload_N:50},{spring_preload_N:0}).spring_preload_N===0);
/* Source metadata omitted from nominal receipt fingerprint even though source scope is retained. */
importWT();
const receiptSnap=captureAnalysisInput(calc(),app().getResolvedEngineeringSettings(),999);
const changed={...calc(),archivedSourceSketch:{...calc().archivedSourceSketch,document:{...calc().archivedSourceSketch.document,sourceModel:{...calc().archivedSourceSketch.document.sourceModel,rawText:'test-only replacement'}}}};
log('D22','Changing archived raw source must change custody-sensitive input snapshot',{matchesAfterArchiveChange:receiptSnap.matches(changed,app().getResolvedEngineeringSettings()),fingerprint:receiptSnap.receipt.fingerprint},!receiptSnap.matches(changed,app().getResolvedEngineeringSettings()),'structural-custody');
/* Isolate incompletely projected *valid* source laws with raw UXML variants.
 * Source S-05 guide gap changed to zero and S-06 given hypothetical positive values
 * exclusively to isolate each new law. No modification of original source.
 * XML parsing/serialization is stdlib, not the candidate's UXML parser. */
function variant(kind){
 const script=`import sys,json,xml.etree.ElementTree as ET
r=ET.fromstring(sys.stdin.read())
mode=sys.argv[1]
for el in r.find('Supports'):
 d=json.loads(el.attrib['data'])
 if d['componentId']=='S-05': d['restraint']['additionalRestraints'][0]['gap']=0
 if d['componentId']=='S-01':
  if mode=='lateral-gap': d['restraint']['additionalRestraints']=[dict(kind='RESTRAINT',frame='GLOBAL',direction='X',unilateral=False,gap=5,stiffness=None)]
  if mode=='one-way': d['restraint']['additionalRestraints']=[dict(kind='RESTRAINT',frame='GLOBAL',direction='X+',unilateral=True,gap=2,stiffness=None)]
  if mode=='bilateral-rest': d['restraint']['unilateral']=False
 if d['componentId']=='S-02' and mode=='guide-stiffness': d['restraint']['stiffness']=500
 el.set('data',json.dumps(d,separators=(',',':')))
sys.stdout.write(ET.tostring(r,encoding='unicode'))`;
 return execFileSync('python3',['-c',script,kind],{input:wt,encoding:'utf8',maxBuffer:4e6});
}
for(const [id,kind,support] of [['D23','isolated-control','S-01'],['D24','lateral-gap','S-01'],['D25','one-way','S-01'],['D26','bilateral-rest','S-01'],['D27','guide-stiffness','S-02']]){
 frame('Z');const raw=variant(kind);sketch().applySourceImport(prepareSourceImport('uxml',raw,{verticalAxis:'Z'}));
 const ok=sketch().updateNode('U24',{spring_N_per_mm:30,spring_preload_N:100});
 const r=sketchReadiness(sketch()),owner=Object.entries(r.input.nodes).find(([,n])=>n.meta?.uxmlSupportRecords?.some(x=>x.componentId===support));
 const pushed=pushSketchToCalc('FULL_MODEL',{input:r.input,previewOnly:r.analysisStatus==='HOLD'});const after=state();
 const model=build3DSimplifiedModelContract({...calc(),source:'source-law-falsifier'});
 const projected=model.supports.find(x=>x.nodeId===owner?.[0]);
 const actual={kind,sourceSHA:sha(raw),editorAccepted:ok,pushed,readiness:r.analysisStatus,deferRun:r.input.settings.deferRun,owner:owner?.[0],sourceRows:owner?.[1]?.meta?.uxmlSupportRecords?.find(x=>x.componentId===support)?.rows,notes:r.input.settings.sourceDiagnostics.filter(x=>x.message.includes(support)),projected,after};
 log(id,kind==='isolated-control'?'Control: only test known S-05/S-06 laws resolved; no source-law hold':'Incomplete source law must be represented mechanically or held, not merely diagnosed',actual,kind==='isolated-control'?after.holds.length===0:refused(after),'raw-source-law-variant');
}
importWT();
const editorNegative=sketch().updateNode('U24',{spring_N_per_mm:30,spring_preload_N:-100});
const negRead=sketchReadiness(sketch());pushSketchToCalc('FULL_MODEL',{input:negRead.input,previewOnly:negRead.analysisStatus==='HOLD'});
log('D28','Actual Sketcher node edit rejects negative or preserves spring-specific HOLD',{accepted:editorNegative,nodePreload:sketch().nodes.U24.spring_preload_N,handoffPreload:calc().nodes.U24.spring_preload_N,holds:state().holds,stillArchive:state().archiveRawSHA===wtHash},!editorNegative||state().holds.some(x=>x.includes('S-06')));
/* Test just mismatched archive scope without removing rows: schema should reject contradictory
 * scope, although intact source-law rows still correctly hold the run. */
const mismatched=clone(p0);mismatched.sourceAnalysisScope={...mismatched.sourceAnalysisScope,scope:'CONNECTED_SELECTION'};
const rm=await reopen(mismatched);
log('D29','Mismatched saved source scope is rejected rather than merely tolerated',rm,rm.reject===true,'structural-custody');
// Full mode (the real public solve-mode setter), await the actual inline task completion.
// These are observations, not extra counted pass/fail tests or qualified plant loads.
const fullObservations=[];
for(const kind of ['isolated-control','lateral-gap','one-way','bilateral-rest','guide-stiffness']){
 frame('Z');calc().setSolveMode('FULL');
 const raw=variant(kind);sketch().applySourceImport(prepareSourceImport('uxml',raw,{verticalAxis:'Z'}));
 sketch().updateNode('U24',{spring_N_per_mm:30,spring_preload_N:100});
 const r=sketchReadiness(sketch());pushSketchToCalc('FULL_MODEL',{input:r.input,previewOnly:r.analysisStatus==='HOLD'});
 await lastBackgroundRun();await lastCodeStressRun();await lastNozzleRun();await lastFlangeRun();
 const s=calc(),lc=s.supportLoads?.loadCases;
 const obs={kind,state:state(),supportLoadStatus:lc?.status??null,cases:lc?.cases?.map(c=>({id:c.id,status:c.status,converged:c.contactConverged,rows:c.rows?.length??0,selected:c.rows?.filter(r=>['S-01','S-02','S-06'].includes(r.supportId)),selectedDisplacements:Object.fromEntries(Object.entries(c.nodeDisplacements??{}).filter(([n])=>['U4','U6','U24'].includes(n)))}))??[],reportModule:app().activeReportContext?.moduleId??null,reportStale:app().resultsStale,reportInputFingerprint:app().activeReportContext?.input?.inputReceipt?.fingerprint??null,currentFingerprint:s.inputReceipt?.fingerprint??null};
 fullObservations.push(obs);console.log('FULL_OBSERVATION '+JSON.stringify(obs));
}
const summary={fullObservations,candidate:git('rev-parse','HEAD'),tree:git('rev-parse','HEAD^{tree}'),clean:!git('status','--porcelain','--untracked-files=no'),tests:rows.length,passed:rows.filter(r=>r.pass).length,failed:rows.filter(r=>!r.pass).map(r=>r.id),rows};
console.log('SUMMARY_JSON '+JSON.stringify(summary));

// The earlier report printed observations; the gate now also enforces them.
if(summary.tests!==45||summary.passed!==45||summary.failed.length||!summary.clean)throw Error('Frozen deep Stage 2 assertions failed');
const positive=fullObservations.find(x=>x.kind==='isolated-control');
if(positive?.supportLoadStatus!=='CALCULATED'||positive.reportStale!==false||!positive.currentFingerprint||positive.reportInputFingerprint!==positive.currentFingerprint)throw Error('Positive isolated full Calc control missing current report');
for(const x of fullObservations.filter(x=>x.kind!=='isolated-control'))if(!x.state.holds.length||x.state.preview!==true||x.state.receipt!==null||x.state.overall!==null||x.supportLoadStatus!==null||x.state.mode!==null||x.currentFingerprint!==null||x.reportStale!==true)throw Error('Unsupported source law escaped HOLD: '+x.kind);
if(fullObservations.length!==5)throw Error('Full Calc observation count mismatch');
