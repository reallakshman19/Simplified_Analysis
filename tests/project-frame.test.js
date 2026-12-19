import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PROJECT_AXES,sourceOrientation,mapPoint,axisMappingText,lengthToDisplay,lengthFromDisplay} from '../src/core/geometry/projectFrame.js';
import {prepareSourceImport} from '../src/core/geometry/adapters/prepareSourceImport.js';
import {exportEditedUxml} from '../src/sketcher/adapters/exportEditedUxml.js';
import {sourceRestraintGlyphs} from '../src/core/geometry/adapters/sourceRestraintGlyphs.js';
import {buildSketchAnalysisInput} from '../src/sketcher/adapters/sketchAnalysisInput.js';
import {useAppStore} from '../src/store/appStore.js';
import {useAnalysisStore} from '../src/3d-analysis/AnalysisStore.js';
import {useSketchStore} from '../src/sketcher/SketcherStore.js';
import {parseCalc3DProject,buildCalc3DProject} from '../src/3d-analysis/project/calc3DProject.js';

const raw=readFileSync(new URL('./fixtures/uxml/lfea-bm1-drawing.uxml',import.meta.url),'utf8');
const c=()=>useAnalysisStore.getState(),a=()=>useAppStore.getState();

test('all nine source/project axis pairs are exact, right-handed and reversible',()=>{
  for(const up of PROJECT_AXES)for(const target of PROJECT_AXES){
    const o=sourceOrientation(up,target);
    const basis=o.columns;
    const det=basis[0][0]*(basis[1][1]*basis[2][2]-basis[1][2]*basis[2][1])-basis[0][1]*(basis[1][0]*basis[2][2]-basis[1][2]*basis[2][0])+basis[0][2]*(basis[1][0]*basis[2][1]-basis[1][1]*basis[2][0]);
    assert.equal(det,1);
    assert.deepEqual(mapPoint(PROJECT_AXES.map(x=>Number(x===up)),o),PROJECT_AXES.map(x=>Number(x===target)));
    const p=[-215.123456,0,9008.6235];
    assert.deepEqual(mapPoint(mapPoint(p,o),o,true),p);
  }
  const transform=sourceOrientation('Z','Y');
  assert.deepEqual(mapPoint([2,3,5],transform),[2,5,-3]);
  assert.equal(axisMappingText(transform),'X → +X · Y → −Z · Z → +Y');
  assert.equal(lengthToDisplay(25.4,'in'),1);
  assert.equal(lengthFromDisplay(2,'in'),50.8);
  assert.throws(()=>sourceOrientation('-Y','Z'),/positive/);
});

test('two explicitly declared orientations have the same analytical coordinates; unarmed import does not rotate',()=>{
  const pc=(x,y,z)=>`UNITS-CO-ORDS MM\nUNITS-BORE MM\nPIPE\n    END-POINT 0 0 0 100\n    END-POINT ${x} ${y} ${z} 100\n`;
  const frame=sourceOrientation('Y','Z');
  const fromY=prepareSourceImport('pcf',pc(100,300,0),{verticalAxis:'Z',orientation:frame});
  const fromZ=prepareSourceImport('pcf',pc(100,0,300));
  const unarmed=prepareSourceImport('pcf',pc(100,300,0));
  assert.deepEqual(buildSketchAnalysisInput(fromY).geometry.nodes,buildSketchAnalysisInput(fromZ).geometry.nodes);
  assert.deepEqual(Object.values(unarmed.nodes).at(-1).pos,[100,300,0]);
  assert.equal(unarmed.sourceModel.sourceFrame.verticalAxis,null);
  assert.equal(fromY.sourceModel.sourceFrame.verticalAxis,'Y');
  assert.throws(()=>prepareSourceImport('pcf',pc(1,2,3),{verticalAxis:'X',orientation:frame}),/changed/);
});

// The export always states its axes (uxml-axes/1); everything else in the file must stay as it was.
const body=text=>text.replace(/\r?\n {2}<Header data="[^"]*"\/>/u,'');
test('BM1 restraint vectors rotate, while original rows and UXML coordinates stay in source axes',()=>{
  const source=prepareSourceImport('uxml',raw,{verticalAxis:'Y',orientation:sourceOrientation('Z','Y')});
  const record=source.sourceModel.records.find(r=>r.id==='S80');
  const id=record.restraintEvidence.nodeId,n=source.nodes[id];
  assert.deepEqual(n.pos,[-3824.025719,5826.124902,-10732.406738]);
  assert.equal(record.restraintEvidence.rows[0].direction,'Z');
  assert.equal(n.meta.uxmlSupportRecords[0].rows[0].direction,'Y');
  assert.deepEqual(sourceRestraintGlyphs(id,n,source.nodes,source.segments,'Y').items[0].dir,[0,1,0]);
  assert.equal(body(exportEditedUxml(source).text),raw);
  n.pos[2]=-10857.406738;
  const written=exportEditedUxml(source);
  assert.equal(written.changedAnchors,3);
  assert.equal(body(written.text),raw.replaceAll('&quot;y&quot;:10732.406738','&quot;y&quot;:10857.406738'));
  assert.equal(prepareSourceImport('uxml',written.text).nodes[id].pos[1],10857.406738);
});

test('gravity-only changes keep model coordinates, invalidate analysis, and display units do not run it',()=>{
  const initial=c(),frame=a().projectFrame;
  try{
    a().setProjectFrame({upAxis:'Z',lengthUnit:'mm'});
    const src=prepareSourceImport('uxml',raw);
    const input=buildSketchAnalysisInput(src);
    c().importFromSketcher(input.nodes,input.segments,input.settings);
    const revision=c().analysisRevision, nodes=c().nodes;
    a().setProjectFrame({upAxis:'Z',lengthUnit:'in'});
    assert.equal(c().analysisRevision,revision);
    a().setProjectFrame({upAxis:'Y',lengthUnit:'in'});
    assert.equal(c().verticalAxis,'Y');
    assert.equal(c().nodes,nodes);
    assert.equal(c().analysisRevision,revision+1);
    assert.equal(c().overallResult,null);
    assert.equal(c().importPreview,true);
  } finally {a().setProjectFrame(frame);useAnalysisStore.setState(initial);}
});

test('native Sketcher and 3D Calc reload saved axes and units without rotating again',()=>{
  const initial=c(),frame=a().projectFrame;
  try{
    const saved={upAxis:'Y',lengthUnit:'in'};
    const source=prepareSourceImport('uxml',raw,{verticalAxis:'Y',orientation:sourceOrientation('Z','Y')});
    const doc=JSON.parse(JSON.stringify({...source,projectFrame:saved}));
    assert.equal(useSketchStore.getState().applyNativeDocument(doc),true);
    assert.deepEqual(useSketchStore.getState().nodes,doc.nodes);
    assert.deepEqual(a().projectFrame,saved);
    const input=buildSketchAnalysisInput(source);
    c().importFromSketcher(input.nodes,input.segments,input.settings);
    const snapshot=buildCalc3DProject({...c(),projectFrame:saved});
    a().setProjectFrame({upAxis:'X',lengthUnit:'mm'});
    assert.equal(c().loadCalc3DProject(parseCalc3DProject(snapshot)),true);
    assert.deepEqual(a().projectFrame,saved);
    assert.deepEqual(c().nodes,snapshot.model.nodes);
    assert.equal(c().importPreview,true);
    assert.deepEqual(c().sourceOrientationReceipt.appliedOrientation,source.sourceModel.appliedOrientation);
    assert.throws(()=>parseCalc3DProject({...snapshot,projectFrame:{upAxis:'U',lengthUnit:'in'}}),/Invalid project/);
  } finally {a().setProjectFrame(frame);useAnalysisStore.setState(initial);}
});
