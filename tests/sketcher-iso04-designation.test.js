import test from 'node:test';import assert from 'node:assert/strict';
import {previewDesignations,commitDesignations,previewNodeName,commitNodeName} from '../src/sketcher/commands/designationReview.js';
import {useSketchStore} from '../src/sketcher/SketcherStore.js';import {exportAuthoredUxml,parseAuthoredUxml} from '../src/sketcher/adapters/exportAuthoredUxml.js';
const frame={upAxis:'Z',lengthUnit:'mm'},p={type:'PIPE',od_mm:114.3,wall_mm:6.02,lineId:'L1',ratingClass:'150',pipe:{od_mm:114.3,wall_mm:6.02,material:'A106-B',dn_mm:100}};
function fixture(){return {version:1,projectFrame:frame,nodes:Object.fromEntries(['A','B','C','D','E','F'].map((id,i)=>[id,{pos:[i*1000,0,0],type:i===0?'anchor':'free'}])),segments:[{id:'P',startNode:'A',endNode:'B',properties:p},{id:'Q',startNode:'B',endNode:'C',properties:p},{id:'V',startNode:'C',endNode:'D',properties:{...p,type:'VALVE',ratingClass:'300',catalogueRecord:{id:'test'}}},{id:'R',startNode:'D',endNode:'E',properties:{...p,lineId:'L2'}},{id:'S',startNode:'E',endNode:'F',properties:p}],sourceModel:null};}
test('ISO04 designation cascade stops at line boundary, protects catalogue rating, atomic one Undo',()=>{
 assert.ok(useSketchStore.getState().applyNativeDocument(fixture()));const s=useSketchStore.getState(),orig=s.segments,pr=previewDesignations(s,{id:'P',values:{lineId:'L9',ratingClass:'CL 600'},cascade:true});
 assert.ok(pr.ok);assert.deepEqual(pr.changes.map(x=>x.id),['P','Q','V']);assert.equal(pr.changes[2].after.ratingClass,'300');assert.ok(pr.skipped.some(x=>x.id==='R'));assert.ok(pr.skipped.some(x=>x.id==='V'));assert.deepEqual(s.segments,orig);
 assert.equal(commitDesignations({...s,modelRevision:s.modelRevision+1},pr),null);const tx=commitDesignations(s,pr);assert.ok(tx);useSketchStore.setState(tx);const live=useSketchStore.getState();assert.equal(live.segments[1].properties.ratingClass,'600');assert.equal(live.segments[2].properties.ratingClass,'300');assert.equal(live.segments[3].properties.lineId,'L2');assert.equal(live.segments[4].properties.lineId,'L1');useSketchStore.getState().undo();assert.deepEqual(useSketchStore.getState().segments,orig);
});
test('ISO04 exact node name metadata and authored neutral material/rating/line identity without geometry changes',()=>{
 const f=fixture();f.segments=f.segments.slice(0,2);f.nodes={A:f.nodes.A,B:f.nodes.B,C:f.nodes.C};assert.ok(useSketchStore.getState().applyNativeDocument(f));const s=useSketchStore.getState(),r=previewNodeName(s,'B','Bend station');assert.ok(r.ok);assert.equal(commitNodeName({...s,interactionMode:'view'},r),null);const tx=commitNodeName(s,r);assert.ok(tx);assert.deepEqual(tx.nodes.B.pos,s.nodes.B.pos);useSketchStore.setState(tx);
 const d=previewDesignations(useSketchStore.getState(),{id:'P',values:{lineId:'L7',ratingClass:'150'},cascade:true});const t=commitDesignations(useSketchStore.getState(),d);useSketchStore.setState(t);const exported=exportAuthoredUxml(useSketchStore.getState(),frame),c=exported.graph.components.find(c=>c.type==='PIPE');assert.equal(c.rawAttributes['LINE-NUMBER'],'L7');assert.equal(c.rawAttributes.RATING,'150');const reopened=parseAuthoredUxml(exported.text).native;assert.equal(reopened.nodes.B.meta.nodeName,'Bend station');assert.deepEqual(reopened.nodes.B.pos,s.nodes.B.pos);
});
test('ISO04 explicit current owner lock and catalogue rating refused',()=>{
 const f=fixture(),s={...f,interactionMode:'edit',history:{past:[],future:[]},modelRevision:1,interactionEpoch:1};assert.equal(previewDesignations(s,{id:'V',values:{ratingClass:'900'}}).ok,false);
 const locked={...s,segments:s.segments.map(m=>m.id==='P'?{...m,manualLock:true}:m)};assert.equal(previewDesignations(locked,{id:'P',values:{lineId:'L3'}}).ok,false);
 assert.equal(previewNodeName(s,'B','bad\nname').ok,false);
});
