import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {engineeringRows,engineeringIndex,visibleEngineeringRows,engineeringPage,previewEngineeringBatch,commitEngineeringBatch,ENGINEERING_FIELDS} from '../src/sketcher/commands/engineeringTable.js';
import {prepareSourceImport} from '../src/core/geometry/adapters/prepareSourceImport.js';
import {supportEngineeringEvidence} from '../src/sketcher/commands/nativeEngineeringEvidence.js';
import {geometryWallEvidence} from '../src/3d-analysis/model/geometryWallEvidence.js';
import {resolveEffectivePipeSection} from '../src/core/solvers/gc3d/GC3DCalcEngine.js';
const wt=()=>({...prepareSourceImport('uxml',readFileSync(new URL('./fixtures/uxml/editor-wt01-c2.uxml',import.meta.url),'utf8'),{verticalAxis:'Z'}),verticalAxis:'Z',interactionMode:'edit',modelRevision:1,interactionEpoch:1,history:{past:[],future:[]}});

test('SM07A/B actual WT01: sections, raw pipeline, source corrosion and unbound Calc wall remain different; no new editable fields',()=>{
 const s=wt(),before=JSON.stringify(s.sourceModel),m=engineeringRows(s)[0],x=m.engineering;
 assert.deepEqual(m.section,[200,219.1,8.18,'40','A106-B']);
 assert.equal(x.section.pipelineRef,'WT01-A');assert.equal(m.line,'UNASSIGNED');assert.equal(x.section.sourceOwner,s.segments[0].properties.sourceComponentUid);
 assert.equal(x.wall.sourceCorrosion_mm,1.5);assert.equal(x.wall.effectiveWall_mm,null);assert.equal(x.wall.millTolerance_pct,null);
 assert.equal(m.fields.pressure_barg,null);assert.equal(m.sourceProcess.pressure_barg,15);assert.equal(m.effective.pressure_barg,null);
 assert.equal(x.mass.workingComponentWeight_kg,null);assert.deepEqual(ENGINEERING_FIELDS,['temperature_C','pressure_barg','fluidDensity_kg_m3','insulation_mm','insulationDensity_kg_m3','material','materialDensity_kg_m3','schedule']);
 assert.equal(previewEngineeringBatch(s,{ids:[m.id],mode:'overwrite',source:'manual',values:{corrosion_mm:0}}).ok,false);
 assert.equal(previewEngineeringBatch(s,{ids:[m.id],mode:'overwrite',source:'manual',values:{od_mm:1}}).ok,false);
 assert.equal(previewEngineeringBatch(s,{ids:[m.id],mode:'overwrite',source:'manual',values:{schedule:'STD'}}).ok,false);
 const p=previewEngineeringBatch(s,{ids:[m.id],mode:'overwrite',source:'manual',values:{pressure_barg:0}});
 assert.ok(p.ok);const committed=commitEngineeringBatch(s,p);assert.equal(committed.history.past.length,1);
 const edit=engineeringRows({...s,...committed})[0];assert.equal(edit.fields.pressure_barg,0);assert.equal(edit.engineering.process.workingPressureBasis,'USER_REVIEWED');
 assert.equal(edit.sourceProcess.pressure_barg,15);assert.equal(JSON.stringify(s.sourceModel),before);
});

test('SM07A/B exact source support compound law, working preset, source directions, blank preload are distinct; page preserves exact rows',()=>{
 const s=wt(),rows=engineeringRows(s,'supports');assert.equal(rows.length,11);
 const g=rows.find(r=>r.tag==='S-05').supportEngineering;
 assert.equal(g.sourceLaws.length,2);assert.deepEqual(g.sourceLaws.map(r=>r.kind),['REST','GUIDE']);assert.equal(g.sourceLaws[1].gap,3);
 assert.equal(g.sourceLaws[1].frame,'PIPE');assert.equal(g.sourceLaws[1].direction,'LATERAL');assert.equal(g.sourceLaws[1].unilateral,false);
 const spring=rows.find(r=>r.tag==='S-06').supportEngineering;
 assert.equal(spring.springRate_N_per_mm,null);assert.equal(spring.preload_N,null);
 const review=engineeringRows(s,'support review').filter(r=>r.review.recordId==='S-05');assert.equal(review.length,2);assert.equal(review[1].supportReviewEngineering.sourceLaw.gap,3);
 assert.equal(review[1].supportReviewEngineering.sourceLaw.index,1);
 const visible=visibleEngineeringRows(engineeringIndex(s,'supports'),{query:'S-05'});
 assert.deepEqual(engineeringPage(s,visible).rows,rows.filter(r=>r.tag==='S-05'));
});

test('SM07A/B native support field precedence mirrors exact handoff including explicit zero and null, no guessed spring law',()=>{
 const s={nodes:{A:{pos:[0,0,0]},B:{pos:[1000,0,0]}},segments:[{id:'M',startNode:'A',endNode:'B'}],verticalAxis:'Y'};
 const n={type:'spring',supportType:'spring',properties:{spring_N_per_mm:30,spring_preload_N:100,restraint:{y:true},gap_mm:0},spring_N_per_mm:null,spring_preload_N:0,support:{frictionFactor:0},frictionFactor:.4};
 const r=supportEngineeringEvidence(s,'A',n);
 assert.equal(r.gap_mm,0);assert.equal(r.frictionFactor,0);assert.equal(r.springRate_N_per_mm,null);assert.equal(r.preload_N,0);assert.equal(r.nativeDofs.y,true);
 assert.deepEqual(r.hostIds,['M']);assert.equal(r.upAxis,'Y');
});

test('SM07A/B existing GC3D wall evidence matches native resolver and independent formula; source, working and implicit defaults distinguished',()=>{
 const segment={id:'S',length_in:1000/25.4,od_in:114.3/25.4,wt_in:6.02/25.4,rawProperties:{sourceProcess:{format:'UXML',corrosion_mm:1.5,caseIndex:1}}};
 const params={corrosionAllowance_in:1/25.4,millTolerance_pct:12.5},before=JSON.stringify(segment);
 const result=geometryWallEvidence(segment,params),sec=resolveEffectivePipeSection(segment,params);
 assert.equal(result.sourceCorrosion_mm,1.5);assert.ok(Math.abs(result.effectiveWall_mm-4.2675)<1e-10);assert.equal(result.effectiveWall_mm,sec.effectiveWallIn*25.4);
 assert.equal(result.corrosionBasis,'Calc project input');assert.ok(Math.abs(result.corrosion_mm-1)<1e-12);
 const local=geometryWallEvidence({...segment,corrosionAllowance_in:0},params);assert.equal(local.corrosion_mm,0);assert.equal(local.corrosionBasis,'Member input');
 const implicit=geometryWallEvidence(segment);assert.match(implicit.corrosionBasis,/Implicit.*not verified/);assert.equal(implicit.corrosion_mm,0);
 const invalid=geometryWallEvidence({...segment,corrosionAllowance_in:20},params);assert.equal(invalid.effectiveWall_mm,null);assert.equal(invalid.status,'GC3D_EFFECTIVE_WALL_INVALID');assert.equal(invalid.corrosionBasis,'Member input');
 assert.equal(JSON.stringify(segment),before);
});
