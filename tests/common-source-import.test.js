import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {prepareSourceImport,sourceFormatForFile} from '../src/core/geometry/adapters/prepareSourceImport.js';
import {buildSketchAnalysisInput} from '../src/sketcher/adapters/sketchAnalysisInput.js';
import {useSketchStore} from '../src/sketcher/SketcherStore.js';
import {useAnalysisStore} from '../src/3d-analysis/AnalysisStore.js';
import {uxmlToCanonical} from '../src/core/geometry/adapters/uxmlToCanonical.js';
import {exportEditedUxml} from '../src/sketcher/adapters/exportEditedUxml.js';
import {classifySolverTopology} from '../src/core/solvers/routing/classifySolverTopology.js';

const bm1=readFileSync(new URL('./fixtures/uxml/lfea-bm1-drawing.uxml',import.meta.url),'utf8');
// Port-role witness derived from E1/T1 coordinates in the project PCF-style UXML fixture.
const pcf=`UNITS-CO-ORDS MM
UNITS-BORE MM
PIPELINE-REFERENCE TEST-SHARED-IMPORT
PIPE
    END-POINT 2500 0 0 100
    END-POINT 4000 0 0 100
TEE
    END-POINT 4000 0 0 100
    END-POINT 4300 0 0 100
    CENTRE-POINT 4150 0 0
    BRANCH1-POINT 4150 150 0 80
PIPE
    END-POINT 4300 0 0 100
    END-POINT 6000 0 0 100
PIPE
    END-POINT 4150 150 0 80
    END-POINT 4150 2000 0 80
SUPPORT
    CO-ORDS 4150 2000 0
    SKEY GUIDE
`;
const staged=[{name:'B1',children:[
  {type:'PIPE',name:'Core pipe',attributes:{APOS:{x:0,y:0,z:0},LPOS:{x:1000,y:0,z:0}}},
  {type:'SUPPORT',name:'S1',attributes:{CMPSUPTYPE:'LS-150',POS:{x:500,y:0,z:0}}},
  {type:'PIPE',name:'Unrepresented item',attributes:{}},
]}];

const calc=()=>useAnalysisStore.getState();
function model(input){
  calc().importFromSketcher(input.nodes,input.segments,input.settings);
  const {nodes,segments,params,fittingData,importPreview}=calc();
  return {nodes,segments,params,fittingData,importPreview};
}

test('one source contract feeds both direct and Sketcher-to-analysis paths for all three formats',()=>{
  const original=calc();
  try {
    for(const [format,payload] of [['uxml',bm1],['staged',staged],['pcf',pcf]]){
      const source=prepareSourceImport(format,payload);
      const before=model(buildSketchAnalysisInput(source));
      useSketchStore.getState().applySourceImport(source);
      const sketch=useSketchStore.getState();
      assert.equal(sketch.sourceModel.format,format);
      assert.equal(sketch.sourceModel.importSchema,'engineering-source-import/v1');
      assert.deepEqual(sketch.sourceModel.records,source.sourceModel.records);
      const after=model(buildSketchAnalysisInput(sketch));
      assert.deepEqual(after,before,format);
      assert.ok(after.importPreview,format);
      assert.ok(Object.values(after.nodes).every(n=>!n.restraint||Object.values(n.restraint).every(x=>!x)),format);
    }
  } finally {useAnalysisStore.setState(original);}
});

// The export always states its axes (uxml-axes/1); everything else in the file must stay as it was.
const body=text=>text.replace(/\r?\n {2}<Header data="[^"]*"\/>/u,'');
test('source contract keeps BM1 hidden bend tangents and 12 support rows; section edit stays scoped',()=>{
  const source=prepareSourceImport('uxml',bm1);
  assert.equal(source.segments.length,15);
  const bend=source.sourceModel.records.find(r=>r.id==='BEND-50');
  assert.deepEqual(bend.ports.map(a=>[a.id,a.role]),[['BEND-50:EP1','EP1'],['BEND-50:EP2','EP2'],['BEND-50:CP','CP']]);
  assert.deepEqual(bend.entityIds,[]);
  const supports=source.sourceModel.records.filter(r=>r.restraintEvidence);
  assert.equal(supports.length,10);
  assert.equal(supports.reduce((n,r)=>n+r.restraintEvidence.rows.length,0),12);
  assert.equal(supports.find(r=>r.id==='S90').restraintEvidence.rows.length,2);
  assert.equal(body(exportEditedUxml(source).text),bm1);
  source.segments.find(s=>s.id==='E40-45').properties.pipe={wall_mm:10};
  const result=exportEditedUxml(source);
  const expected=bm1.split('\n').map(l=>l.includes('E40-45')?l.replace('WALL-THICKNESS&quot;:9.525','WALL-THICKNESS&quot;:10'):l).join('\n');
  assert.equal(body(result.text),expected);
  const reopened=prepareSourceImport('uxml',result.text);
  assert.equal(reopened.segments.find(s=>s.id==='E40-45').properties.wall_mm,10);
});

test('source contract keeps staged unrepresented records and exact PCF tee run/branch ports',()=>{
  const s=prepareSourceImport('staged',JSON.stringify(staged));
  assert.equal(s.summary.records,3);
  assert.equal(s.summary.unrepresented,1);
  assert.equal(s.summary.supportRecognition.LINESTOP,1);
  const p=prepareSourceImport('pcf',pcf);
  const t=p.sourceModel.records.find(r=>r.type==='TEE');
  assert.deepEqual(t.ports.map(a=>[a.role,a.point.x,a.point.y]),[['end-1',4000,0],['end-2',4300,0],['centre',4150,0],['branch-1',4150,150]]);
  assert.deepEqual(p.segments.filter(s=>t.entityIds.includes(s.id)).map(s=>s.properties.segmentRole),['tee-run','tee-run','tee-branch-1']);
  const off=prepareSourceImport('pcf',pcf.replace('CO-ORDS 4150 2000 0','CO-ORDS 4152 2000 0'));
  assert.equal(off.segments.length,p.segments.length);
  assert.equal(off.sourceModel.records.find(r=>r.type==='SUPPORT').attachmentStatus,'UNATTACHED');
  assert.equal(buildSketchAnalysisInput(off).settings.deferRun,true);
  assert.equal(sourceFormatForFile('Line.PCF'),'pcf');
  assert.throws(()=>prepareSourceImport('pcf',pcf.replace('UNITS-CO-ORDS MM','UNITS-CO-ORDS UNKNOWN')),/unit/i);
  assert.throws(()=>prepareSourceImport('uxml',bm1.replace('BEND-60&quot;,&quot;type','BEND-50&quot;,&quot;type')),/duplicated/);
});

test('shared UXML analysis preserves established material, gap and restraint inputs on the original Z route',()=>{
  const file=readFileSync(new URL('./fixtures/uxml/glb-pcf-route-z.uxml',import.meta.url),'utf8');
  const initial=calc();
  const project=()=>{
    const s=calc();
    return {
      sections:s.segments.map(({id,startNode,endNode,material,od_mm,wall_mm,compType})=>({id,startNode,endNode,material,od_mm,wall_mm,compType})),
      nodes:Object.fromEntries(Object.entries(s.nodes).map(([id,n])=>[id,{pos:n.pos,restraint:n.restraint,supportType:n.supportType,gap:n.gap_mm??null}])),
      material:[s.params.E_psi,s.params.alpha_in_in_F,s.params.Sa_psi],
    };
  };
  try{
    calc().importFromUxmlResult(uxmlToCanonical(file,{verticalAxis:initial.verticalAxis}));
    const previous=project();
    useAnalysisStore.setState(initial);
    model(buildSketchAnalysisInput(prepareSourceImport('uxml',file,{verticalAxis:initial.verticalAxis})));
    assert.deepEqual(project(),previous);
  }finally{useAnalysisStore.setState(initial);}
});
test('PCF tee ports identify the one junction without guessing edited or ambiguous branch directions',()=>{
  const source=prepareSourceImport('pcf',pcf);
  const original=calc();
  try{
    const assembled=model(buildSketchAnalysisInput(source));
    assert.deepEqual(Object.keys(assembled.nodes).filter(id=>assembled.nodes[id].type==='tee'),['N3']);
    const topology=classifySolverTopology(assembled);
    assert.equal(topology.route,'BRANCH_SCREENING');
    assert.deepEqual(topology.branchDetails[0].mainSegmentIds,['S2','S3']);
    assert.equal(topology.branchDetails[0].branchSegmentId,'S4');
    const moved=structuredClone(assembled);
    moved.nodes.N4.pos=[4300,50,0];
    const rerouted=classifySolverTopology(moved);
    assert.equal(rerouted.route,'BLOCKED');
    assert.equal(rerouted.diagnostics[0].code,'BRANCH_JUNCTION_UNRESOLVED');
    const four=prepareSourceImport('pcf',pcf.replace('BRANCH1-POINT 4150 150 0 80',
      'BRANCH1-POINT 4150 150 0 80\n    BRANCH2-POINT 4150 -150 0 80'));
    assert.ok(!Object.values(four.nodes).some(n=>n.type==='tee'));
  }finally{useAnalysisStore.setState(original);}
});

test('BM1 case 1 attaches distinct member load inputs without replacing them with global values',async()=>{
  const {loadCaseInput,solvePcdLoadCases}=await import('../src/3d-analysis/solvers/pcdLoadCases.js');
  const {build3DSimplifiedModelContract}=await import('../src/3d-analysis/model/3dSimplifiedModelContract.js');
  const {buildSupportReview,createSupportDecision}=await import('../src/sketcher/commands/supportMapper.js');
  const source=prepareSourceImport('uxml',bm1),initial=calc();
  try{
    const decisions=Object.fromEntries(buildSupportReview(source).map(row=>[row.key,createSupportDecision(row,'accept')]));
    source.sourceModel.supportMapping={rules:[],decisions};
    const calcModel=model(buildSketchAnalysisInput(source));
    const prepared=build3DSimplifiedModelContract(calcModel);
    assert.equal(prepared.segments.filter(s=>s.sourceProcess).length,15);
    const first=prepared.segments.find(s=>s.id==='E10-20'),second=prepared.segments.find(s=>s.id==='E40-45');
    assert.deepEqual([first.sourceProcess.temperature_C,first.sourceProcess.pressure_MPa],[82,2.1]);
    assert.deepEqual([second.sourceProcess.temperature_C,second.sourceProcess.pressure_MPa],[120,2.15]);
    assert.deepEqual([second.pipe.materialDensity_kg_m3,second.contents.fluidDensity_kg_m3,second.insulation.thickness_mm,second.insulation.density_kg_m3],[7833,800,50,2100]);
    assert.equal(first.component.weightIncludesBody,true);
    assert.ok(first.component.componentWeight_kg>0);
    const options={useMemberProcess:true,params:{...calcModel.params,installTemp_F:69.8},pressure_MPa:9,elbows:'CHORDS'};
    const deck=loadCaseInput(prepared,options);
    assert.equal(deck.baseSettings.thermalStrain,undefined);
    assert.equal(deck.baseSettings.pressure,undefined);
    assert.equal(deck.processMissing.length,0);
    assert.deepEqual(deck.geometry.segments.filter(s=>['E10-20','E40-45'].includes(s.id)).map(s=>[s.id,s.meta.tOperate,s.meta.pressure.internalMPa,s.meta.sourceCorrosionMm]).sort(),[['E10-20',179.6,2.1,1],['E40-45',248,2.15,1]]);
    const missing=structuredClone(prepared);
    delete missing.segments[0].sourceProcess.pressure_MPa;
    assert.match(solvePcdLoadCases(missing,options).message,/Missing or invalid imported T1\/P1.*No global values were substituted/);
    assert.match(solvePcdLoadCases(prepared,{...options,params:{}}).message,/installation temperature/);
    const invalid=prepareSourceImport('uxml',bm1.replace('82 C','82 bananas'));
    assert.ok(invalid.diagnostics.some(d=>d.message.includes('TEMPERATURE-1')));
  }finally{useAnalysisStore.setState(initial);}
});

test('BM1 uses both witnessed elbow tangencies and settles coupled sustained friction without changing its laws',async()=>{
  const {loadCaseInput,solvePcdLoadCases}=await import('../src/3d-analysis/solvers/pcdLoadCases.js');
  const {build3DSimplifiedModelContract}=await import('../src/3d-analysis/model/3dSimplifiedModelContract.js');
  const {buildSupportReview,createSupportDecision}=await import('../src/sketcher/commands/supportMapper.js');
  const source=prepareSourceImport('uxml',bm1),initial=calc();
  try{
    source.sourceModel.supportMapping={rules:[],decisions:Object.fromEntries(buildSupportReview(source).map(row=>[row.key,createSupportDecision(row,'accept')]))};
    const calcModel=model(buildSketchAnalysisInput(source)),prepared=build3DSimplifiedModelContract(calcModel);
    const options={useMemberProcess:true,params:{...calcModel.params,installTemp_F:69.8}};
    const deck=loadCaseInput(prepared,options);
    const arcs=deck.geometry.segments.filter(s=>s.meta.elbow);
    assert.deepEqual(arcs.map(s=>s.meta.elbow.sourceElbowId),['BEND-50','BEND-60']);
    assert.deepEqual(arcs.map(s=>s.meta.pressure.internalMPa),[2.15,2.1]);
    for(const s of arcs)assert.ok(Math.abs(s.meta.elbow.radius_mm-457.199982)<1e-5);
    const tampered=structuredClone(prepared);
    tampered.nodes.U3.raw.rawProperties.sketcherSourceMeta.uxmlElbows[0].tangents[0][1]+=3;
    assert.deepEqual(loadCaseInput(tampered,options).geometry.segments.filter(s=>s.meta.elbow).map(s=>s.meta.elbow.sourceElbowId),['BEND-60']);
    const result=solvePcdLoadCases(prepared,{...options,code:{edition:'ASME B31.3-2022',source:'',corrosion_mm:1}});
    const audit=result.stationAudit;
    assert.equal(audit.codeEdition,'ASME B31.3-2022');
    for(const c of audit.cases){
      const bend=c.rows.filter(r=>r.sourceId==='BEND-50');
      assert.equal(bend.length,36);
      assert.equal(bend[0].station_mm,0);
      assert.ok(Math.abs(bend.at(-1).station_mm-457.199982*Math.PI/2)<1e-6);
      assert.ok(bend.at(-1).moment_Nm.every(Number.isFinite));
      const mid=bend.filter(r=>Math.abs(r.station_mm-457.199982*Math.PI/4)<1e-6);
      assert.equal(mid.length,2,'both side stations kept separately');
    }
    const piece=result.code.find(c=>c.id==='SUS').rows.find(r=>r.segmentId==='elbow U3').pieces.at(-1);
    assert.ok(piece.position_mm>650,'last elbow mesh piece station is not reported in its first interval');
    const sustained=result.cases.find(c=>c.id==='SUS');
    assert.equal(sustained.contact.converged,true);
    assert.ok(sustained.contact.iterations>80);
    assert.ok(sustained.contact.iterationBudget<=320);
    assert.equal(result.softRotationSprings,false);
    for(const id of ['U5','U6']){
      const s=sustained.contact.states.find(x=>x.nodeId===id);
      assert.equal(s.mode,'SLIP');
      assert.ok(Math.abs(s.frictionLimit_N-0.3*s.normalReaction_N)<1e-7);
      assert.ok(Math.abs(Math.hypot(...s.friction_N)-s.frictionLimit_N)<1e-5);
      assert.ok(s.friction_N.reduce((a,x,i)=>a+x*s.slip_mm[i],0)<0);
    }
    assert.ok(sustained.contact.equilibriumResidualN<0.001);
  }finally{useAnalysisStore.setState(initial);}
});

test('solver station map handles reversed subpieces and refuses an unknown distance',async()=>{
 const {stationMm}=await import('../src/3d-analysis/solvers/pcdStationAudit.js');
 assert.equal(stationMm({start:100,end:140,length:38,reversed:true},0),140);
 assert.equal(stationMm({start:100,end:140,length:38,reversed:true},38),100);
 assert.equal(stationMm({start:100,end:140,length:38,reversed:false},42),null);
 assert.equal(stationMm(null,0),null);
});
