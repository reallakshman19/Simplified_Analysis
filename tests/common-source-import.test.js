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
  assert.equal(exportEditedUxml(source).text,bm1);
  source.segments.find(s=>s.id==='E40-45').properties.pipe={wall_mm:10};
  const result=exportEditedUxml(source);
  const expected=bm1.split('\n').map(l=>l.includes('E40-45')?l.replace('WALL-THICKNESS&quot;:9.525','WALL-THICKNESS&quot;:10'):l).join('\n');
  assert.equal(result.text,expected);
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
