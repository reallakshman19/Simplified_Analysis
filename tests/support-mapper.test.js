import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {prepareSourceImport} from '../src/core/geometry/adapters/prepareSourceImport.js';
import {buildSupportReview,createSupportDecision,previewSupportDecision,applyReviewedSupports,normalizeSupportRule} from '../src/sketcher/commands/supportMapper.js';
import {buildSketchAnalysisInput} from '../src/sketcher/adapters/sketchAnalysisInput.js';
import {useAppStore} from '../src/store/appStore.js';
import {useSketchStore} from '../src/sketcher/SketcherStore.js';
import {useAnalysisStore} from '../src/3d-analysis/AnalysisStore.js';
import {build3DSimplifiedModelContract} from '../src/3d-analysis/model/3dSimplifiedModelContract.js';
import {loadCaseInput} from '../src/3d-analysis/solvers/pcdLoadCases.js';
const raw=readFileSync(new URL('./fixtures/uxml/lfea-bm1-drawing.uxml',import.meta.url),'utf8');
const bm=()=>prepareSourceImport('uxml',raw);
const review=(m,id)=>buildSupportReview(m).filter(r=>r.recordId===id);
function pick(model,row,action,override){
 model.sourceModel.supportMapping??={rules:[],decisions:{}};
 model.sourceModel.supportMapping.decisions[row.key]=createSupportDecision(row,action,override);
}
const point=(x,y=0)=>({x,y,z:0});
const span=(a,b)=>({type:'PIPE',attributes:{APOS:a,LPOS:b}});
function staged(t=false,off=false){
 return prepareSourceImport('staged',[{name:'fixture',children:[
   span(point(0),point(1000)),span(point(1000),point(2000)),
   ...(t?[span(point(1000),point(1000,1000))]:[]),
   {type:'SUPPORT',attributes:{CMPSUPTYPE:'LS-150',SUPPORT_TAG:'LS01',POS:point(1000,off?35:0),NODEGAP:'0',NODESTIFF:'0',NODEFRICTION:'0.3'}}]}]);
}

test('recognized staged stop is not assigned; explicit two-way override sends only the verified axial direction',()=>{
 const m=staged(),r=buildSupportReview(m)[0];
 assert.equal(r.hit.ruleId,'builtin-ls');
 assert.equal(r.rawFields.NODEGAP,'0');
 assert.throws(()=>createSupportDecision(r,'accept'),/does not declare contact sense/);
 assert.deepEqual(applyReviewedSupports(m,'Z').projected,[]);
 pick(m,r,'override',{kind:'LINESTOP',sense:'two-way',gap:0,axis:'X'});
 const p=applyReviewedSupports(m,'Z');
 assert.deepEqual(p.nodes[r.nodeId].restraint,{x:true,y:false,z:false,rx:false,ry:false,rz:false});
 assert.equal(p.nodes[r.nodeId].gap_mm,0);
 assert.equal(p.nodes[r.nodeId].frictionFactor,null);
 assert.equal(m.nodes[r.nodeId].supportType,undefined);
});

test('conflicting explicit rules and off-pipe or ambiguous support records stay visible and unassigned',()=>{
 const m=staged(true),r=buildSupportReview(m)[0];
 assert.throws(()=>createSupportDecision(r,'override',{kind:'LINESTOP',sense:'two-way'}),/unique straight host/);
 const x=r.hosts.find(h=>h.axis[0]===1).id;
 assert.equal(previewSupportDecision(r,{kind:'LINESTOP',sense:'two-way',host:x}).restraint.x,true);
 const rule=normalizeSupportRule({id:'user-conflict',source:'staged',field:'CMPSUPTYPE',pattern:'LS-150',match:'equals',kind:'GUIDE'});
 m.sourceModel.supportMapping={rules:[rule],decisions:{}};
 const conflict=buildSupportReview(m)[0];
 assert.equal(conflict.conflict,true);
 assert.ok(conflict.matches.some(m=>m.ruleId==='user-conflict'));
 assert.throws(()=>createSupportDecision(conflict,'accept'),/conflicting rules/);
 const off=buildSupportReview(staged(false,true))[0];
 assert.equal(off.location,'Off pipe');
 assert.throws(()=>createSupportDecision(off,'override',{kind:'REST',sense:'one-way'}),/Attach/);
 assert.equal(createSupportDecision(off,'leave').action,'leave');
});

test('BM1 S90 carries two distinct accepted rows, no premature transfer, matching physical contact and hold',()=>{
 const m=bm(),[rest,guide]=review(m,'S90');
 assert.equal(rest.kind,'REST');assert.equal(guide.kind,'GUIDE');
 pick(m,rest,'accept');
 assert.equal(applyReviewedSupports(m,'Z').projected.length,0);
 assert.equal(applyReviewedSupports(m,'Z').diagnostics[0].code,'SUPPORT_MAPPING_COMPOUND_REVIEW');
 pick(m,guide,'accept');
 const projected=applyReviewedSupports(m,'Z');
 assert.equal(projected.projected[0].rows.length,2);
 assert.deepEqual(projected.nodes[rest.nodeId].restraint,{x:true,y:false,z:true,rx:false,ry:false,rz:false});
 assert.deepEqual(projected.nodes[rest.nodeId].meta.uxmlSupportRecords[0].rows,m.nodes[rest.nodeId].meta.uxmlSupportRecords[0].rows);
 const initial=useAnalysisStore.getState(),input=buildSketchAnalysisInput(m);
 try{
   initial.importFromSketcher(input.nodes,input.segments,input.settings);
   const s=useAnalysisStore.getState();
   const model=build3DSimplifiedModelContract({...s,verticalAxis:'Z'});
   const station=model.supports.find(x=>x.nodeId===rest.nodeId);
   assert.equal(station.restraint.x,true);
   assert.equal(station.restraint.z,true);
   const deck=loadCaseInput(model,{verticalAxis:'Z',params:s.params});
   assert.ok(Object.values(deck.baseSettings.nodeOverrides).some(n=>n.contact?.axis==='z'));
   const solverNode=deck.geometry.nodes.find(n=>n.id===rest.nodeId);
   assert.equal(solverNode.meta.sketcherSupport.restraint.x,true);
   assert.equal(solverNode.meta.sketcherSupport.restraint.z,false);
 }finally{useAnalysisStore.setState(initial);}
});

test('leave unmapped, duplicate directional laws and changed attachment/axis cannot silently transfer',()=>{
 const m=bm(),[rest,guide]=review(m,'S90');
 pick(m,rest,'accept');
 pick(m,guide,'leave');
 assert.equal(applyReviewedSupports(m,'Z').nodes[rest.nodeId].restraint.x,false);
 pick(m,guide,'override',{kind:'REST',sense:'one-way'});
 assert.equal(applyReviewedSupports(m,'Z').projected.length,0);
 assert.match(applyReviewedSupports(m,'Z').diagnostics[0].message,/same direction/);
 const s80=review(m,'S80')[0];pick(m,s80,'accept');
 assert.equal(applyReviewedSupports(m,'Z').nodes[s80.nodeId].frictionFactor,0.3);
 assert.equal(applyReviewedSupports(m,'Z').nodes[s80.nodeId].gap_mm,null);
 const saved=JSON.parse(JSON.stringify(m));
 assert.equal(applyReviewedSupports(saved,'Z').nodes[s80.nodeId].frictionFactor,0.3);
 const staleAxis=applyReviewedSupports(saved,'Y');
 assert.ok(staleAxis.diagnostics.some(d=>d.code==='SUPPORT_MAPPING_STALE'&&d.data.recordId==='S80'));
 assert.equal(staleAxis.projected.length,0);
 saved.nodes[s80.nodeId].pos[1]+=0.1;
 assert.ok(applyReviewedSupports(saved,'Z').diagnostics.some(d=>d.code==='SUPPORT_MAPPING_STALE'&&d.data.recordId==='S80'));
});

test('project rules cross source imports, but row decisions do not',()=>{
 const app=useAppStore.getState(),sk=useSketchStore.getState();
 const rule=normalizeSupportRule({id:'user-profile-test',source:'all',field:'CMPSUPTYPE',pattern:'LS-150',match:'equals',kind:'GUIDE'});
 try{
   app.setSupportRules([rule]);
   const m=bm(),r=review(m,'S80')[0];
   pick(m,r,'accept');m.sourceModel.supportMapping.rules=[rule];
   const saved=sk.applySourceImport(m);
   assert.equal(Object.keys(saved.sourceModel.supportMapping.decisions).length,1);
   const next=sk.applySourceImport(staged());
   assert.deepEqual(next.sourceModel.supportMapping.rules,[rule]);
   assert.deepEqual(next.sourceModel.supportMapping.decisions,{});
   assert.equal(buildSupportReview(next)[0].conflict,true);
 }finally{useSketchStore.setState(sk);app.setSupportRules(app.supportRules);}
});
test('BM1 explicitly declared terminal anchors require review, then reach both solver contracts with six fixed DOFs',()=>{
 const m=bm(),anchors=['S10','S150'].map(id=>review(m,id)[0]);
 assert.equal(applyReviewedSupports(m,'Z').projected.length,0);
 const initial=useAnalysisStore.getState();
 try{
  for(const row of anchors){
   assert.deepEqual(row.declared,{kind:'ANCHOR',frame:'GLOBAL',direction:null});
   assert.equal(m.nodes[row.nodeId].type,'free');
   pick(m,row,'accept');
  }
  const input=buildSketchAnalysisInput(m);
  initial.importFromSketcher(input.nodes,input.segments,input.settings);
  const calc=useAnalysisStore.getState();
  const model=build3DSimplifiedModelContract({...calc,verticalAxis:'Z'});
  const deck=loadCaseInput(model,{verticalAxis:'Z',params:calc.params});
  for(const row of anchors){
   const held={x:true,y:true,z:true,rx:true,ry:true,rz:true};
   assert.equal(calc.nodes[row.nodeId].type,'anchor');
   assert.deepEqual(calc.nodes[row.nodeId].restraint,held);
   assert.deepEqual(model.supports.find(s=>s.nodeId===row.nodeId).restraint,held);
   assert.deepEqual(deck.geometry.nodes.find(n=>n.id===row.nodeId).meta.sketcherSupport.restraint,held);
   assert.equal(calc.nodes[row.nodeId].gap_mm,null);
   assert.equal(calc.nodes[row.nodeId].frictionFactor,null);
   assert.ok(!calc.importDiagnostics.some(d=>d.code==='SOURCE_TERMINAL_RESTRAINT_UNRESOLVED'&&d.data.nodeId===row.nodeId));
  }
 }finally{useAnalysisStore.setState(initial);}
 const row=anchors[0];
 for(const patch of [{format:'pcf',declared:null},{declared:{...row.declared,referenceNode:'P2'}},{declared:{...row.declared,direction:'X'}},{declared:{...row.declared,unilateral:true}},{declared:{...row.declared,unilateral:'true'}}]){
   assert.throws(()=>createSupportDecision({...row,...patch},'accept'),/explicit fixed global anchor/);
 }
 assert.throws(()=>createSupportDecision({...row,values:{gap:2}},'accept'),/contact properties/);
});
