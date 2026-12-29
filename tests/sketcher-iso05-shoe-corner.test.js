import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import {fromUxmlXml,toUxmlXml} from '../src/core/pcd/pcdApi.js';import {prepareSourceImport} from '../src/core/geometry/adapters/prepareSourceImport.js';import {previewSourceShoeCorner,commitSourceShoeCorner} from '../src/sketcher/commands/sourceShoeCornerReview.js';import {buildSketchAnalysisInput} from '../src/sketcher/adapters/sketchAnalysisInput.js';import {physicalMemberLength} from '../src/sketcher/adapters/physicalMemberLength.js';
const raw=fs.readFileSync('tests/fixtures/uxml/editor-wt01-c2.uxml','utf8').replace(/^\s*<\?xml[^>]*\?>\s*/i,'');
function fixture(conflict=false){const g=fromUxmlXml(raw),c=g.components.find(x=>x.id==='S-01'),s=g.supports.find(x=>x.componentId===c.id),a=g.anchors.find(x=>x.id===s.supportAnchorId),elbow=g.components.find(x=>x.type==='ELBOW'),corner=g.anchors.find(x=>x.componentId===elbow.id&&x.role==='CP');s.supportKind='SHOE';s.restraint={};s.hostCandidates=[];a.point=corner.point;Object.assign(c.rawAttributes,{TYPE:'ANCHOR',KIND:conflict?'GUIDE':'ANCHOR',supportType:'ANCHOR','SUPPORT-KIND':'SHOE',SUPPORT_KIND:'SHOE'});delete c.rawAttributes['ENGINEERING-RESTRAINTS'];return {...prepareSourceImport('uxml',toUxmlXml(g)),interactionMode:'edit',modelRevision:1,interactionEpoch:1,history:{past:[],future:[]}};}
test('ISO05E1 original source SHOE at exact WT01 90-degree elbow corner; all three explicit attachments exact; midpoint splits physical arc, massless arm, raw support custody, HOLD',()=>{
 for(const choice of ['inlet','midpoint','outlet']){
  const s=fixture(),p=previewSourceShoeCorner(s,'S-01',choice);assert.ok(p,choice);const tx=commitSourceShoeCorner(s,p);assert.ok(tx);const r=p.receipt;assert.equal(r.radiusMm,250);assert.deepEqual(tx.nodes[r.anchorNodeId].pos,[3000,0,1000]);assert.equal(tx.nodes[r.anchorNodeId].type,'anchor');assert.ok(Math.abs(r.armLengthMm-(choice==='midpoint'?250*(Math.SQRT2-1):250))<1e-9);const arm=tx.segments.find(e=>e.id===r.armId);assert.equal(arm.properties.componentWeight_kg,0);assert.equal(arm.properties.fluidDensity_kg_m3,0);const arcs=r.arcIds.map(id=>tx.segments.find(e=>e.id===id));assert.ok(Math.abs(arcs.reduce((n,e)=>n+physicalMemberLength(e,tx.nodes).materialLengthMm,0)-250*Math.PI/2)<1e-9);assert.equal(arcs.length,choice==='midpoint'?2:1);assert.equal(tx.history.past.length,1);assert.equal(tx.sourceModel.rawText,s.sourceModel.rawText);assert.deepEqual(tx.nodes[r.anchorNodeId].meta.uxmlSupportRecords,s.nodes[r.anchorNodeId].meta.uxmlSupportRecords);assert.equal(buildSketchAnalysisInput({...s,...tx}).settings.deferRun,true);
 }
});
test('ISO05E1 conflict, forged support/source, changed corner or stale preview refuses',()=>{
 const s=fixture(),p=previewSourceShoeCorner(s,'S-01','midpoint');assert.ok(p);assert.equal(commitSourceShoeCorner({...s,modelRevision:2},p),null);assert.equal(previewSourceShoeCorner(fixture(true),'S-01','midpoint'),null);const q=structuredClone(s);q.nodes[p.receipt.anchorNodeId].pos[0]+=.01;assert.equal(previewSourceShoeCorner(q,'S-01','midpoint'),null);
});

test('original raw corner hold survives removal of editable markers',()=>{
 const s=fixture(),tx=commitSourceShoeCorner(s,previewSourceShoeCorner(s,'S-01','midpoint')),q=structuredClone({...s,...tx});delete q.sourceModel.shoeCornerReviews;
 for(const n of Object.values(q.nodes))if(n.meta)delete n.meta.reviewedShoeCorner;
 for(const e of q.segments){delete e.properties.componentMechanicsReview;delete e.properties.reviewedShoeCorner;}
 const handoff=buildSketchAnalysisInput(q);assert.ok(handoff.settings.sourceCriticalHolds.some(x=>x.includes('Original source SHOE corner')));
});
import {useAnalysisStore} from '../src/3d-analysis/AnalysisStore.js';
import {withRunsPaused} from '../src/3d-analysis/store/runAnalysis.js';
import {build3DSimplifiedModelContract} from '../src/3d-analysis/model/3dSimplifiedModelContract.js';
import {segmentMass} from '../src/3d-analysis/solvers/segmentMass.js';
test('actual Calc handoff keeps zero gravity mass for reviewed offset',()=>{
 const s=fixture(),tx=commitSourceShoeCorner(s,previewSourceShoeCorner(s,'S-01','midpoint'));
 withRunsPaused(()=>useAnalysisStore.getState().importFromSketcher(tx.nodes,tx.segments,{sourceFormat:'uxml',deferRun:true}));
 const state=useAnalysisStore.getState(),model=build3DSimplifiedModelContract(state),arm=model.segments.find(e=>e.id===tx.sourceModel.shoeCornerReviews[0].armId);
 assert.ok(arm);const mass=segmentMass(arm);assert.equal(mass.knownMass_kg,0);assert.equal(mass.incomplete,false);
});
