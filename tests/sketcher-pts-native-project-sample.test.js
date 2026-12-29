import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import {createHash} from 'node:crypto';
import {prepareSourceImport} from '../src/core/geometry/adapters/prepareSourceImport.js';import {fromUxmlXml,toUxmlXml} from '../src/core/pcd/pcdApi.js';import {mapPoint} from '../src/core/geometry/projectFrame.js';
import {useSketchStore} from '../src/sketcher/SketcherStore.js';import {useAnalysisStore} from '../src/3d-analysis/AnalysisStore.js';import {pushSketchToCalc} from '../src/sketcher/adapters/pushSketchToCalc.js';import {lastBackgroundRun,lastCodeStressRun} from '../src/3d-analysis/store/runAnalysis.js';import {authoredMechanicsHolds} from '../src/3d-analysis/store/authoredMechanicsHold.js';
import {uxmlSourceKinds} from '../src/core/geometry/adapters/uxmlSupportEvidence.js';
import {browserTree} from '../src/3d-analysis/browser/browserTree.js';
import {buildSketchAnalysisInput} from '../src/sketcher/adapters/sketchAnalysisInput.js';
const base='tests/fixtures/uxml/pts-sample-loop/',raw=fs.readFileSync(base+'native-project.uxml','utf8'),exchange=fs.readFileSync(base+'ordinary-exchange.uxml','utf8'),ref=JSON.parse(fs.readFileSync(base+'source-oracle.json','utf8'));
const hash=x=>createHash('sha256').update(x).digest('hex'),near=(a,b)=>assert.ok(Math.abs(a-b)<1e-7*Math.max(1,Math.abs(b)),a+' != '+b);
test('actual PTS Sample Loop native project retains all source IDs, exact physical arcs, mass and process authority, in both orientations',()=>{
 assert.equal(hash(raw),ref.nativeProjectSha256);assert.equal(hash(exchange),ref.exchangeSha256);
 for(const up of ['Z','Y']){
  const p=prepareSourceImport('uxml',raw,{verticalAxis:up}),map=v=>up==='Z'?v:mapPoint(v,p.sourceModel.appliedOrientation);
  assert.equal(p.sourceModel.ptsNativeProject,true);assert.equal(p.sourceModel.rawText,raw);assert.equal(Object.keys(p.nodes).length,6);assert.equal(p.segments.length,5);
  for(const n of ref.nodes){assert.deepEqual(p.nodes[n.id].pos,map(n.point));if(n.restraint)assert.equal(p.nodes[n.id].meta.ptsNativeAnchor.restraint,n.restraint);}
  for(const m of ref.members){const got=p.segments.find(s=>s.id===m.id);assert.equal(got.startNode,m.start);assert.equal(got.endNode,m.end);assert.equal(got.properties.od_mm,m.diameter);assert.equal(got.properties.wall_mm,m.thickness);assert.equal(got.properties.ptsNativeMember.meta.massKgPerM??null,m.massKgPerM);assert.equal(got.properties.ptsNativeMember.meta.axialBasis,m.axialBasis);assert.equal(got.properties.ptsNativeMember.meta.tOperate,m.operatingF);if(m.arc){const a=got.properties.sourceElbowArc;near(a.radius,m.radius);assert.deepEqual(a.center,map(m.arc.centerMm));near(a.sweep,m.arc.sweepRad);}}
  assert.equal(buildSketchAnalysisInput(p,'FULL_MODEL',{verticalAxis:up}).settings.deferRun,true);
 }
 const ex=prepareSourceImport('uxml',exchange);assert.equal(Object.keys(ex.nodes).length,4);assert.equal(ex.segments.length,3);
 for(const [id,c] of Object.entries(ref.originalCases)){const reopened=ref.nativeReopenedCases[id];near(reopened.massKg,c.massKg);for(const [node,n] of Object.entries(c.nodes)){n.displacement.forEach((v,i)=>near(v,reopened.nodes[node].displacement[i]));n.reaction.forEach((v,i)=>near(v,reopened.nodes[node].reaction[i]));}}
 near(ref.originalCases.SUS.massKg,368.6798319964095);near(ref.exchangeReopenedCases.SUS.massKg,541.5991769719238);assert.notEqual(ref.originalCases.SUS.massKg,ref.exchangeReopenedCases.SUS.massKg);
 assert.equal(ref.originalMassLedger.filter(r=>r.unavailableDry&&!r.assumedDry).length,3);assert.equal(ref.exchangeMassLedger.filter(r=>r.assumedDry).length,3);near(ref.exchangeMassLedger.filter(r=>r.assumedDry).reduce((v,r)=>v+r.knownDryKg,0),ref.exchangeReopenedCases.SUS.massKg-ref.originalCases.SUS.massKg);
});
test('actual original project handoff retains exact 6 nodes and 5 members, including both physical arcs, and native result remains withheld',async()=>{
 const p=prepareSourceImport('uxml',raw);assert.ok(useSketchStore.getState().applySourceImport(p));assert.ok(pushSketchToCalc());await lastBackgroundRun();await lastCodeStressRun();
 const s=useAnalysisStore.getState();assert.equal(Object.keys(s.nodes).length,6);assert.equal(s.segments.length,5);assert.equal(s.segments.filter(m=>m.rawProperties.ptsNativeMember.meta.arc).length,2);assert.equal(s.archivedSourceSketch.document.sourceModel.rawText,raw);assert.ok(authoredMechanicsHolds(s).some(h=>h.startsWith('Original PTS native project:')));assert.equal(s.importPreview,true);assert.equal(s.overallResult,null);assert.equal(s.supportLoads,null);
 const tree=browserTree({nodes:s.nodes,segments:s.segments,elbowPlan:{arcs:[],sharp:[]},verticalAxis:'Z'});assert.equal(tree.find(x=>x.key==='supports').rows.length,2);assert.ok(tree.find(x=>x.key==='nodes').rows.find(x=>x.id==='N5').text.includes('Guide (source)'));assert.deepEqual(uxmlSourceKinds([{nativePtsRestraint:'GUIDE_Y',rows:[]},null]),[]);
 const archive=structuredClone(s.archivedSourceSketch);delete archive.document.sourceModel.ptsNativeProject;assert.ok(authoredMechanicsHolds({...s,archivedSourceSketch:archive,importDiagnostics:[],sourceCriticalHolds:[]}).some(h=>h.startsWith('Original PTS native project:')));
});
test('native project rejects inconsistent port, duplicate ID, malformed arc, unsupported support and missing component instead of dropping source inputs',()=>{
 const bad=[g=>g.ports[0].anchorId='N5',g=>g.anchors.push(g.anchors[0]),g=>{const s=g.segments.find(x=>x.type==='ELBOW');s.meta.arc.centerMm[0]+=10;g.components.find(x=>x.id===s.id).meta=s.meta;},g=>g.supports[0].restraint='SPRING',g=>g.components.pop()];
 for(const edit of bad){const g=fromUxmlXml(raw);edit(g);assert.throws(()=>prepareSourceImport('uxml',toUxmlXml(g)),/PTS native project review/);}
});
