import {buildSketchAnalysisInput} from '../src/sketcher/adapters/sketchAnalysisInput.js';
import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import crypto from 'node:crypto';
import {sk13CatalogueManifest as m,SK13_FAMILIES,resolveSk13Rows,sk13Conflict} from '../src/sketcher/masterDb/sk13Catalogue.js';
import {placeCatalogueInline} from '../src/sketcher/commands/placeCatalogueInline.js';
import {fitBlindFlange} from '../src/sketcher/commands/fitBlindFlange.js';
import {inlineInsertionTransaction} from '../src/sketcher/commands/segmentTransactions.js';
import {swapGraphPatch} from '../src/sketcher/commands/graphPatchHistory.js';
import {resolveNormalizedFlange} from '../src/sketcher/masterDb/normalizedFlangeLookup.js';
const root=new URL('../src/sketcher/masterDb/data/sk13/',import.meta.url);
const rows=Object.fromEntries(SK13_FAMILIES.map(t=>{const file=m.supplementFiles[t],b=fs.readFileSync(new URL(file.file,root));assert.equal(crypto.createHash('sha256').update(b).digest('hex'),file.sha256);return [t,JSON.parse(b)];}));
const q=r=>({componentType:r.key[0],nps:r.key[1],...(/^(FLANGE|VALVE)_/.test(r.key[0])?{rating:Number(r.key[2]),facing:r.key[3]}:{schedule:r.key[2]})});
const fixture=(r)=>({nodes:{A:{pos:[0,0,0],type:'free'},B:{pos:[4000,0,0],type:'free'}},segments:[{id:'P',type:'PIPE',startNode:'A',endNode:'B',length:4000,properties:{type:'PIPE',nps:r.key[1],bore:r.dn,wall_mm:6,od_mm:114.3,massKg:40}}],history:{past:[],future:[]},interactionMode:'edit'});
test('SK13 exact public inventory, hashes, rights exclusion and source provenance',()=>{
 assert.equal(m.publicNormalizedRows,7519);assert.equal(m.nonlistedNormalizedRows,9799);assert.equal(m.entireNormalizedRows,17318);assert.equal(m.sourcePolicyStatus,'SOURCE_RIGHTS_NEED_OWNER_VERIFICATION');
 assert.equal(Object.values(m.families).reduce((n,v)=>n+v.publicExactKeys,0),6408);assert.equal(Object.values(m.families).reduce((n,v)=>n+v.representedByLegacyKey,0),6292);
 const all=Object.values(rows).flat();assert.equal(all.length,116);
 assert.equal(new Set(all.map(r=>JSON.stringify(r.key))).size,116);
 assert.equal(all.filter(r=>r.geometry).length,47);assert.equal(all.filter(r=>!r.geometry).length,69);
 for(const r of all){assert.equal(resolveSk13Rows(q(r),rows[r.key[0]]).row.id,r.id);assert.equal(resolveSk13Rows(q(r),[r,r]),null);
  for(const p of r.provenance){assert.ok(m.publicInputs[p.path]);assert.equal(p.sha256,m.publicInputs[p.path].sha256);assert.ok(p.row!=null&&p.source&&p.dataset);}
  assert.equal(resolveSk13Rows({...q(r),nps:999},rows[r.key[0]]),null);}
 assert.equal(Object.keys(m.nonlistedCountsOnly).length,22);assert.ok(!Object.keys(m.publicInputs).some(p=>p.includes('docs/Pipedata/Database')));
});
test('SK13 all 47 dimensional placements remain geometry-only and undo exactly',()=>{
 let count=0;
 for(const r of Object.values(rows).flat().filter(r=>r.geometry)){
  const result=resolveSk13Rows(q(r),rows[r.key[0]]),s=fixture(r);let tx,length;
  if(r.key[0]==='FLANGE_BLIND'){length=r.dimensions.blind_thickness_mm[0];tx=fitBlindFlange(s,'B',result);}
  else {length=r.key[0]==='FLANGE_WN'?r.dimensions.wn_length_mm[0]:r.dimensions.faceToFace_mm[0];const next=placeCatalogueInline(s,'P',result,{datum:'start',station_mm:1000},'start');assert.ok(next,JSON.stringify(r.key));tx=inlineInsertionTransaction(s,'P',next);}
  assert.ok(tx,JSON.stringify(r.key));const part=tx.segments.find(v=>v.properties?.catalogueQuery?.componentType===r.key[0]);assert.ok(part);
  assert.equal(part.length,length);assert.equal(part.properties.componentMechanicsReview,'GEOMETRY_ONLY_UNQUALIFIED');assert.equal(part.properties.componentWeight_kg,r.dimensions.componentWeight_kg?.[0]??null);
  assert.equal(part.properties.propertySource,result.source);assert.equal(buildSketchAnalysisInput({...s,...tx}).settings.deferRun,true);
  assert.equal(tx.segments.reduce((n,v)=>n+v.length,0),4000);
  const undo=swapGraphPatch(tx.nodes,tx.segments,tx.history.past.at(-1));assert.deepEqual(undo.nodes,s.nodes);assert.deepEqual(undo.segments,s.segments);
  const redo=swapGraphPatch(undo.nodes,undo.segments,undo.inverse);assert.deepEqual(redo.nodes,tx.nodes);assert.deepEqual(redo.segments,tx.segments);count++;
 }
 assert.equal(count,47);
});
test('SK13 69 reference-only rows and missing fields cannot place or invent values',()=>{
 let count=0;
 for(const r of Object.values(rows).flat().filter(r=>!r.geometry)){
  const result=resolveSk13Rows(q(r),rows[r.key[0]]);assert.ok(result.row.referenceOnly);const s=fixture(r);
  assert.equal(placeCatalogueInline(s,'P',result,{datum:'start',station_mm:1000},'start'),null);
  assert.equal(fitBlindFlange(s,'B',result),null);
  for(const k of ['faceToFace_mm','wn_length_mm','blind_thickness_mm','socket_depth_mm','thread_length_mm','componentWeight_kg'])if(!r.dimensions[k])assert.equal(result.row[k],undefined);
  count++;
 }
 assert.equal(count,69);
});
test('SK13 conflicting five class 600 WN RF lengths cannot be newly placed even using legacy receipt',()=>{
 const flanges=JSON.parse(fs.readFileSync(new URL('../src/vendors/pcd/data/normalized/flanges.json',import.meta.url)));
 assert.equal(m.holds.length,5);assert.deepEqual(m.holds.map(h=>h.key[1]).sort((a,b)=>a-b),[2,4,6,8,10]);
 for(const h of m.holds){const query={componentType:h.key[0],nps:h.key[1],rating:Number(h.key[2]),facing:h.key[3]};assert.equal(sk13Conflict(query),h);assert.equal(sk13Conflict({...query,facing:'RTJ'}),null);
  const old=resolveNormalizedFlange(query,{flanges});assert.ok(old);const s=fixture({key:h.key,dn:old.row.dn});assert.equal(placeCatalogueInline(s,'P',old,{datum:'start',station_mm:1000},'start'),null);
  assert.notEqual(h.alternatives[0].wnLength_mm,h.alternatives[1].wnLength_mm);
 }
});
import {reviewDoc,clashRequest} from '../src/sketcher/review/sketchReview.js';
import {runClashReview} from '../src/sketcher/review/clashReview.js';
test('ISO01B actual catalogue WN maximum OD bound; unknown outside dimension and altered length withheld',()=>{
 const r=rows.FLANGE_WN.find(x=>x.geometry&&x.dimensions.flange_od_mm),s=fixture(r),result=resolveSk13Rows(q(r),rows.FLANGE_WN),tx=placeCatalogueInline(s,'P',result,{datum:'start',station_mm:1000},'start'),m={...s,...tx},f=m.segments.find(x=>x.properties.type==='FLANGE');
 const doc=reviewDoc(m,{allowBare:true}),body=doc.segments.find(x=>x.id===f.id);assert.equal(body.meta.envelopeOdMm,r.dimensions.flange_od_mm[0]);assert.ok(!doc.uncovered.some(x=>x.id===f.id));
 const od=body.meta.envelopeOdMm,dist=od/2+50+10,m2={...m,nodes:{...m.nodes,E:{pos:[1000,dist,0]},F:{pos:[1000+f.length,dist,0]}},segments:[...m.segments,{id:'Q',startNode:'E',endNode:'F',properties:{type:'PIPE',od_mm:100,insulationThickness_mm:0}}]};
 const clash=runClashReview(clashRequest(m2,{}, {caseId:'DRAWN',allowBare:true,clearanceMm:20})),hit=clash.rows.find(x=>x.ids.includes('Q')&&x.ids.includes(f.id));assert.ok(hit);assert.ok(Math.abs(hit.drawnMm-10)<1e-8);
 const bad=structuredClone(m);bad.nodes[f.endNode].pos[0]+=.1;assert.ok(reviewDoc(bad,{allowBare:true}).uncovered.some(x=>x.id===f.id));
});
