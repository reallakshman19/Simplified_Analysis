import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {createHash} from 'node:crypto';
import {ISO_MATERIAL_CODES,ISO_MATERIAL_REVISION,validateIsoMaterialPack,matchIsoMaterial} from '../src/sketcher/material/isoMaterialLibrary.js';import {evaluateMaterial,materialIdentityForMember,previewMaterialAssignment,commitMaterialAssignment} from '../src/sketcher/material/materialReview.js';import {exportAuthoredUxml,parseAuthoredUxml} from '../src/sketcher/adapters/exportAuthoredUxml.js';
import {useSketchStore} from '../src/sketcher/SketcherStore.js';
const path=new URL('../public/iso-materials/v1/',import.meta.url),read=f=>JSON.parse(readFileSync(new URL(f,path),'utf8')),pack=read('code-3.json');
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-7);
test('ISO03 exact 23 source shard hashes, counts and null cell retention',()=>{
 const manifest=read('manifest.json'),sha=read('source-sha256.json');
 assert.equal(manifest.revision,ISO_MATERIAL_REVISION);assert.equal(Object.keys(sha.files).length,24);
 let records=0,rows=0;for(const code of ISO_MATERIAL_CODES){const f='code-'+code+'.json',bytes=readFileSync(new URL(f,path));assert.equal(createHash('sha256').update(bytes).digest('hex'),sha.files[f]);const d=validateIsoMaterialPack(JSON.parse(bytes),code);records+=d.materials.length;rows+=d.materials.reduce((x,r)=>x+r.rows.length,0);assert.equal(d.materials.length,manifest.codes[code]);}
 assert.equal(records,1592);assert.equal(rows,40615);
});
test('ISO03 independent B31.3 record106 Sc / two Sh, Sy, E, density, mean strain and unknown outside curve',()=>{
 const s={material:'ASTM A106 Gr. B',meta:{materialNumber:'106',materialCode:'B31.3'}},r=evaluateMaterial(pack,s,21,204,260);
 assert.equal(r.status,'MAPPED_PROVISIONAL');near(r.cold.allowableMPa,137.895);near(r.ope1.allowableMPa,137.206);near(r.ope2.allowableMPa,131);near(r.ope1.yieldMPa,206.153);near(r.ope1.elasticModulusMPa,188920);near(r.densityKgM3,7800);near(r.expansion.ope1,.00001278*(204-21));
 assert.equal(r.ope1.ultimateMPa,null);assert.equal(evaluateMaterial(pack,s,21,620,260).ope1.allowableMPa,null);assert.match(r.edition,/unspecified/);assert.equal(r.authority,'PROVISIONAL_SOURCE_DATA_ONLY');
 assert.equal(evaluateMaterial(pack,{...s,material:'A53 Grade A'},21,204,260).status,'UNMATCHED');
 const record=matchIsoMaterial(pack,s).record,bad={...pack,materials:[record,{...record,name:'Different grade',ordinal:99999}]};
 assert.equal(evaluateMaterial(bad,{material:'106',meta:{materialCode:'3'}},21,204,260).status,'AMBIGUOUS');
});
test('ISO03 explicit authored grade preview one owner/undo, authored UXML identity preserved, source and stale guarded',()=>{
 const frame={upAxis:'Z',lengthUnit:'mm'},doc={version:1,projectFrame:frame,nodes:{A:{pos:[0,0,0],type:'anchor'},B:{pos:[1000,0,0],type:'free'}},segments:[{id:'P',startNode:'A',endNode:'B',properties:{type:'PIPE',pipe:{od_mm:114.3,wall_mm:6.02,material:'Carbon Steel',dn_mm:100}}}],sourceModel:null};
 assert.ok(useSketchStore.getState().applyNativeDocument(doc));const original=useSketchStore.getState(),p=previewMaterialAssignment(original,'P',pack,106,'3','ASTM A106 Gr. B');assert.ok(p);assert.equal(p.newDensity,7800);assert.equal(original.segments[0].properties.pipe.material,'Carbon Steel');
 assert.equal(commitMaterialAssignment({...original,modelRevision:original.modelRevision+1},p,pack),null);assert.equal(previewMaterialAssignment({...original,sourceModel:{records:[]}},'P',pack,106,'3'),null);
 const tx=commitMaterialAssignment(original,p,pack);assert.ok(tx);useSketchStore.setState(tx);const live=useSketchStore.getState(),r=materialIdentityForMember(live,live.segments[0]);assert.equal(r.saved.number,106);assert.equal(r.saved.code,'3');
 const exported=exportAuthoredUxml(live,frame),raw=exported.graph.components.find(x=>x.type==='PIPE').rawAttributes;assert.equal(raw['MATERIAL-NUMBER'],'106');assert.equal(raw['MATERIAL-CODE'],'3');
 const reopened=parseAuthoredUxml(exported.text).native;assert.equal(reopened.segments[0].properties.materialLibraryIdentity.number,106);
 useSketchStore.getState().undo();assert.equal(useSketchStore.getState().segments[0].properties.pipe.material,'Carbon Steel');
});
test('ISO03 raw source identity aliases conflict and unknown source owner do not guess',()=>{
 const member={id:'P',sourceComponentUid:'C',properties:{pipe:{material:'A106-B'}}},s={sourceModel:{records:[{id:'C',raw:{rawAttributes:{MATERIAL:'A106-B','MATERIAL-NUMBER':'106','MATERIAL-CODE':'B31.3'}}}]}};
 const r=materialIdentityForMember(s,member);assert.equal(r.status,'READY');assert.equal(evaluateMaterial(pack,r.segment,21,204,260).identity.number,106);
 assert.equal(materialIdentityForMember({sourceModel:{records:[]}},member).status,'SOURCE_UNBOUND');
 const conflicted={sourceModel:{records:[{id:'C',raw:{rawAttributes:{MATERIAL:'A106-B','MATERIAL-NUMBER':'106','MAT-NO':'107'}}}]}};
 assert.equal(materialIdentityForMember(conflicted,member).status,'CONFLICT');
});
import {previewMaterialCases,commitMaterialCases,materialCaseReviewCurrent} from '../src/sketcher/material/materialCaseReview.js';
test('explicit three-state provisional material evidence persists without solver property override, stale guard',()=>{
 const frame={upAxis:'Z',lengthUnit:'mm'},doc={version:1,projectFrame:frame,nodes:{A:{pos:[0,0,0],type:'anchor'},B:{pos:[1000,0,0],type:'free'}},segments:[{id:'P',startNode:'A',endNode:'B',properties:{type:'PIPE',pipe:{od_mm:114.3,wall_mm:6.02,material:'A106-B',materialDensity_kg_m3:7850}}}],sourceModel:null};
 assert.ok(useSketchStore.getState().applyNativeDocument(doc));useSketchStore.getState().setSelectedSegmentId('P');const s=useSketchStore.getState(),p=previewMaterialCases(s,'P',pack,'3',[21,204,260],'User supplied reference','B31.3 edition to verify');assert.ok(p);const tx=commitMaterialCases(s,p,pack);assert.ok(tx);useSketchStore.setState(tx);
 const live=useSketchStore.getState(),r=materialCaseReviewCurrent(live,live.segments[0]);assert.ok(r.valid);near(r.scenarios.INSTALL.allowableMPa,137.895);near(r.scenarios.OPE1.allowableMPa,137.206);near(r.scenarios.OPE2.allowableMPa,131);assert.equal(r.editionVerified,false);assert.equal(live.segments[0].properties.pipe.materialDensity_kg_m3,7850);assert.equal(live.segments[0].properties.allowableMPa,undefined);
 const reopen=parseAuthoredUxml(exportAuthoredUxml(live,frame).text).native;assert.deepEqual(reopen.segments[0].properties.reviewedMaterialCases,r.valid?tx.segments[0].properties.reviewedMaterialCases:null);
 assert.equal(materialCaseReviewCurrent(live,{...live.segments[0],properties:{...live.segments[0].properties,pipe:{...live.segments[0].properties.pipe,material:'A53-A'}}}).valid,false);
});
import {prepareSourceImport} from '../src/core/geometry/adapters/prepareSourceImport.js';
test('actual WT01 source material review retains original owner and detects altered source record',()=>{
 const raw=readFileSync(new URL('./fixtures/uxml/editor-wt01-c2.uxml',import.meta.url),'utf8'),s={...prepareSourceImport('uxml',raw),interactionMode:'edit',modelRevision:1,interactionEpoch:1,history:{past:[],future:[]}},id=s.segments[0].id;s.selectedSegmentId=id;
 const p=previewMaterialCases(s,id,pack,'3',[21,204,260],'Provisional source reference','Edition unresolved');assert.ok(p);const tx=commitMaterialCases(s,p,pack);assert.ok(tx);const live={...s,...tx};assert.equal(live.sourceModel.rawText,raw);assert.ok(materialCaseReviewCurrent(live,live.segments[0]).valid);
 const bad=structuredClone(live),owner=bad.segments[0].properties.sourceComponentUid??bad.segments[0].sourceComponentUid;bad.sourceModel.records.find(r=>r.id===owner).raw.rawAttributes.MATERIAL='A53-A';assert.equal(materialCaseReviewCurrent(bad,bad.segments[0]).valid,false);
});
