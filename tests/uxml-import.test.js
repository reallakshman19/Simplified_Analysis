// UXML import (GLB-PCF-2.5-Editor "Export UXML") into 3D Calc. The two fixtures were written by the
// editor's own export code (reallakshman19/GLB-PCF-2.5-Editor at c9b0020):
// - glb-pcf-route-z.uxml: a drafted route (Export UXML of the route engine): 6" Sch 40,
//   (0,0,0) -> (6000,0,0) -> (6000,4000,0) -> (6000,4000,3000), anchors at both ends, a rest at
//   3000 mm and a rest+guide at mid second run. Pipes run corner to corner, elbows over the corners.
// - glb-pcf-pcf-scene.uxml: a PCF-style scene: 4" Sch 40, flange-valve-flange between pipe ends,
//   a tee with a branch, an elbow whose pipes stop short of the corner, five supports.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { exportEditedUxml } from '../src/sketcher/adapters/exportEditedUxml.js';
import { sourceRestraintGlyphs } from '../src/core/geometry/adapters/sourceRestraintGlyphs.js';
import { uxmlToCanonical } from '../src/core/geometry/adapters/uxmlToCanonical.js';
import { uxmlSupport } from '../src/core/geometry/adapters/uxmlSupports.js';
import { uxmlProcessProperties } from '../src/core/geometry/adapters/uxmlProcess.js';
import { fromUxmlXml,toUxmlXml } from '../src/vendors/pcd/src/index.js';
import { canonicalGeometryToSketcher } from '../src/core/geometry/adapters/sketcherToCanonicalGeometry.js';
import { analysisToSketcher } from '../src/3d-analysis/project/analysisToSketcher.js';
import { supportRows, supportRowsUpdate } from '../src/sketcher/commands/supportRows.js';
import { solveSupportLoads } from '../src/3d-analysis/solvers/supportLoadMethods.js';
import { DEFAULT_WEIGHT_SETTINGS } from '../src/3d-analysis/solvers/weightDefaults.js';
import { useAnalysisStore } from '../src/3d-analysis/AnalysisStore.js';
import { build3DSimplifiedModelContract } from '../src/3d-analysis/model/3dSimplifiedModelContract.js';

const fixture = (name) => readFileSync(new URL(`./fixtures/uxml/${name}`, import.meta.url), 'utf8');
const lengthOf = (g, s) => { const a = g.nodes.find((n) => n.id === s.startNodeId), b = g.nodes.find((n) => n.id === s.endNodeId); return Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z); };
const at = (g, x, y, z) => g.nodes.find((n) => Math.hypot(n.x - x, n.y - y, n.z - z) < 1e-6);
const near = (a, b, label, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${label}: ${a} vs ${b}`);

const NOT_STATED = 'AXES_NOT_STATED: this UXML does not say which way is up; it was read as Z up.';
test('drafted route: one connected route, corners kept sharp, supports cut the pipe', () => {
  const { geometry: g, notes } = uxmlToCanonical(fixture('glb-pcf-route-z.uxml'));
  assert.equal(g.segments.length, 5);
  assert.equal(g.nodes.length, 6);
  near(g.segments.reduce((s, x) => s + lengthOf(g, x), 0), 13000, 'route length'); // 6000 + 4000 + 3000
  // 6" Sch 40 (ASME B36.10): OD 6.625 in = 168.275 mm, wall 0.280 in = 7.112 mm.
  for (const s of g.segments) { near(s.meta.od_mm, 168.275, 'OD', 1e-9); near(s.meta.wall_mm, 7.112, 'wall', 1e-9); assert.equal(s.meta.schedule, '40'); }
  assert.equal(at(g, 0, 0, 0).restraint, 'ANCHOR');
  assert.equal(at(g, 3000, 0, 0).restraint, 'SUPPORT');
  assert.equal(at(g, 6000, 2000, 0).restraint, 'GUIDE');
  assert.equal(at(g, 6000, 4000, 3000).restraint, 'ANCHOR');
  assert.equal(at(g, 6000, 0, 0).restraint, 'FREE');
  assert.deepEqual(notes, [NOT_STATED, '2 elbow(s) drawn over a pipe corner: tangent evidence retained separately from the straight route.']);
});

test('PCF-style scene: inline parts, tee branch, elbow legs, line stop, rest gap', () => {
  const { geometry: g, supportExtras, notes } = uxmlToCanonical(fixture('glb-pcf-pcf-scene.uxml'));
  const types = g.segments.map((s) => s.type).sort();
  assert.deepEqual(types.filter((t) => t !== 'PIPE'), ['ELBOW', 'ELBOW', 'FLANGE', 'FLANGE', 'VALVE']);
  assert.equal(g.nodes.length, 16);
  // 4" Sch 40: OD 4.500 in = 114.3 mm, wall 0.237 in = 6.0198 mm.
  for (const s of g.segments) { near(s.meta.od_mm, 114.3, 'OD', 1e-9); near(s.meta.wall_mm, 6.0198, 'wall', 1e-9); }
  const tee = at(g, 4150, 0, 0);
  assert.deepEqual(tee.meta.sourceRoles, ['tee-origin']);
  assert.equal(g.segments.filter((s) => s.startNodeId === tee.id || s.endNodeId === tee.id).length, 3);
  assert.deepEqual(at(g, 6152.4, 0, 0).meta.sourceRoles, ['centre-point']);
  assert.equal(at(g, 2100, 0, 0).restraint, 'FREE'); // flange-valve joint
  const stop = at(g, 5000, 0, 0);
  assert.equal(stop.restraint, 'SUPPORT');
  assert.deepEqual(stop.meta.sketcherSupport.restraint, { x: true }); // the pipe axis
  assert.deepEqual(supportExtras, { [at(g, 1000, 0, 0).id]: { gap_mm: 2 } });
  assert.deepEqual(notes, [NOT_STATED, '1 guide(s) have no rest in the file, so they hold the pipe sideways only and carry no weight: S5. Tick Rest on them in the Sketcher if they should.']);
  // Everything is one connected piece.
  const adj = new Map(g.nodes.map((n) => [n.id, []]));
  for (const s of g.segments) { adj.get(s.startNodeId).push(s.endNodeId); adj.get(s.endNodeId).push(s.startNodeId); }
  const seen = new Set(['U1']), stack = ['U1'];
  while (stack.length) for (const m of adj.get(stack.pop())) if (!seen.has(m)) { seen.add(m); stack.push(m); }
  assert.equal(seen.size, g.nodes.length);
});

test('support kinds: editor tokens to 3D Calc kinds; unknown kept free with a note', () => {
  const s = (kind) => uxmlSupport({ id: 'S', rawAttributes: { 'SUPPORT-KIND': kind } }, null, 'y', 'z');
  assert.equal(s('ANCHOR').sketcherType, 'anchor');
  assert.equal(s('REST').sketcherType, 'support');
  assert.equal(s('REST+GUIDE').sketcherType, 'guide');
  assert.equal(s('GUIDE').sketcherType, 'guide');
  assert.equal(s('SPRING').sketcherType, 'spring');
  assert.match(s('SPRING').note, /enter its rate/);
  assert.deepEqual(s('REST+LINESTOP').flags, { y: true });
  assert.deepEqual(s('LINESTOP').flags, { y: true, z: false });
  assert.equal(s('HANGER').sketcherType, 'free');
  assert.match(s('HANGER').note, /does not know/);
});

// glb-pcf-route-z.uxml has a REST at x = 3000 on a pipe along X. kinds/rows replace what it says; extra adds a second support there.
const routeWith = (kind, declared = null, extra = null) => {
  const graph = fromUxmlXml(fixture('glb-pcf-route-z.uxml'));
  const c = graph.components.find((x) => x.type === 'SUPPORT' && x.rawAttributes['SUPPORT-KIND'] === 'REST');
  const set = (part, value, partRows) => {
    for (const k of ['SUPPORT-KIND', 'SUPPORT_KIND', 'SUBTYPE', 'TYPE', 'ENGINEERING-RESTRAINTS']) delete part.rawAttributes[k];
    part.rawAttributes['SUPPORT-KIND'] = value;
    if (partRows) part.rawAttributes['ENGINEERING-RESTRAINTS'] = JSON.stringify(partRows);
  };
  graph.supports = graph.supports.filter((x) => x.componentId !== c.id);
  if (extra) {
    const twin = structuredClone(c); twin.id = 'TWIN'; twin.name = 'TWIN'; twin.rawAttributes['SUPPORT-NAME'] = 'TWIN'; set(twin, extra);
    graph.components.push(twin);
    for (const a of (graph.anchors || []).filter((x) => x.componentId === c.id)) graph.anchors.push({ ...structuredClone(a), id: a.id + ':TWIN', componentId: 'TWIN' });
  }
  set(c, kind, declared);
  return toUxmlXml(graph);
};
const held = (text, verticalAxis = 'Z') => {
  const { geometry, notes } = uxmlToCanonical(text, { verticalAxis });
  return { node: at(geometry, 3000, 0, 0), notes: notes.filter((x) => /no rest in the file/.test(x)) };
};

test('a guide without a rest holds the pipe sideways only; a rest anywhere at that point keeps the weight', () => {
  const lateral = { kind: 'GUIDE', frame: 'PIPE', direction: 'LATERAL', unilateral: false };
  const lone = held(routeWith('GUIDE', [lateral]));
  assert.equal(lone.node.restraint, 'GUIDE');
  assert.deepEqual(lone.node.meta.sketcherSupport.restraint, { z: false });
  assert.match(lone.notes[0], /sideways only and carry no weight: R1/);
  assert.deepEqual(held(routeWith('GUIDE')).node.meta.sketcherSupport.restraint, { z: false }, 'kind only, no rows');
  // Down only, sideways and along the pipe carry no weight either.
  const down = { kind: 'RESTRAINT', frame: 'GLOBAL', direction: 'Z-', unilateral: true };
  assert.equal(held(routeWith('GUIDE+LINESTOP', [lateral, down])).node.meta.sketcherSupport.restraint.z, false);

  // The same support lists the rest: as a token or as a row.
  for (const text of [routeWith('REST+GUIDE'), routeWith('GUIDE', [lateral, { kind: 'REST', frame: 'GLOBAL', direction: 'Z', unilateral: true }])]) {
    const both = held(text);
    assert.equal(both.node.restraint, 'GUIDE'); assert.notEqual(both.node.meta.sketcherSupport.restraint.z, false); assert.deepEqual(both.notes, []);
  }
  // The rest is a support of its own at the same point, or the file lists a part that may carry the weight.
  for (const [text, named] of [
    [routeWith('GUIDE', [lateral], 'REST'), /keep carrying weight.*R1 \(TWIN\)/],
    [routeWith('GUIDE+HANGER', [lateral]), /keep carrying weight.*R1 \(HANGER\)/],
    [routeWith('GUIDE', [lateral, { kind: 'RESTRAINT', frame: 'GLOBAL', direction: 'CUSTOM', unilateral: false, vector: [0, 0.6, 0.8] }]), /R1 \(RESTRAINT\)/],
    [routeWith('GUIDE', [{ ...lateral, reference: [0, 0, 1] }]), /R1 \(a guide row with its own direction\)/],
  ]) { const kept = held(text); assert.notEqual(kept.node.meta.sketcherSupport.restraint.z, false); assert.match(kept.notes[0] ?? '', named); }
  // Two guides at one point still carry nothing.
  assert.equal(held(routeWith('GUIDE', [lateral], 'GUIDE')).node.meta.sketcherSupport.restraint.z, false);
});

test('a guide without a rest: its weight goes to the other supports, and Rest in the Sketcher brings it back', () => {
  const store = useAnalysisStore, lateral = [{ kind: 'GUIDE', frame: 'PIPE', direction: 'LATERAL', unilateral: false }];
  const solve = (text) => {
    const result = uxmlToCanonical(text, { verticalAxis: store.getState().verticalAxis });
    assert.equal(store.getState().importFromUxmlResult(result), true);
    const s = store.getState(), id = at(result.geometry, 3000, 0, 0).id;
    const model = build3DSimplifiedModelContract({ nodes: s.nodes, segments: s.segments, fittingData: s.fittingData, params: s.params, verticalAxis: s.verticalAxis, source: 'test' });
    const loads = solveSupportLoads(model, { method: 'THREE_MOMENT', weightDefaults: { ...DEFAULT_WEIGHT_SETTINGS } }).supportReactions;
    return { id, s, model, at: loads.find((r) => r.nodeId === id), total: loads.reduce((sum, r) => sum + (r.knownReaction_N || 0), 0) };
  };
  const rest = solve(routeWith('REST')), guide = solve(routeWith('GUIDE', lateral));
  assert.ok(rest.at.knownReaction_N > 1000); assert.equal(guide.at.notVertical, true); assert.equal(guide.at.knownReaction_N || 0, 0);
  near(guide.total, rest.total, 'the same weight is carried', 1e-6 * rest.total);
  const support = guide.model.supports.find((p) => p.nodeId === guide.id);
  assert.deepEqual([support.type, support.restraint.x, support.restraint.y, support.restraint.z], ['guide', false, true, false]);
  const sketched = analysisToSketcher(guide.s.nodes, guide.s.segments).nodes[guide.id];
  assert.deepEqual(supportRows(sketched).map((r) => [r.kind, r.on]), [['REST', false], ['GUIDE', true]]);
  assert.equal(supportRowsUpdate(sketched, 'REST', true).restraint.z, undefined, 'ticking Rest holds the vertical again');
});

test('file guards: XML prolog read, unknown units and non-UXML refused', () => {
  const text = fixture('glb-pcf-route-z.uxml');
  assert.equal(uxmlToCanonical(`<?xml version="1.0" encoding="UTF-8"?>\n${text}`).geometry.segments.length, 5);
  assert.throws(() => uxmlToCanonical(text.replace('&quot;coordinates&quot;:&quot;MM&quot;', '&quot;coordinates&quot;:&quot;FURLONG&quot;')), /does not read/);
  assert.throws(() => uxmlToCanonical('<PCF/>'), /UXML root element not found/);
});

test('3D Calc: the drafted route imports with its supports, gap and section, and runs', () => {
  const store = useAnalysisStore;
  const result = uxmlToCanonical(fixture('glb-pcf-pcf-scene.uxml'), { verticalAxis: store.getState().verticalAxis });
  assert.equal(store.getState().importFromUxmlResult(result), true);
  const s = store.getState();
  assert.equal(s.segments.length, 15);
  const model = build3DSimplifiedModelContract({ nodes: s.nodes, segments: s.segments, fittingData: s.fittingData, params: s.params, verticalAxis: s.verticalAxis, source: 'test' });
  const byPoint = (x) => model.supports.find((p) => Math.abs(model.nodes[p.nodeId].point.x_mm - x) < 1e-6 && Math.abs(model.nodes[p.nodeId].point.y_mm) < 1e-6);
  assert.deepEqual(model.supports.map((p) => p.type).sort(), ['anchor', 'anchor', 'guide', 'support', 'support']);
  assert.equal(byPoint(1000).gap_mm, 2);
  assert.equal(byPoint(5000).restraint.x, true); // line stop: pipe axis held
  assert.equal(byPoint(5000).restraint.z, true); // and the rest holds the vertical
  near(s.segments[0].od_mm, 114.3, 'OD in the store', 1e-9);
  assert.equal(s.overallResult, 'BRANCH_SCREENING_ONLY'); // a tee routes 3D Calc to branch screening
  // The drafted Z-route has no branch: GC3D runs on its legs.
  assert.equal(store.getState().importFromUxmlResult(uxmlToCanonical(fixture('glb-pcf-route-z.uxml'))), true);
  assert.ok(store.getState().legResults.length > 0, 'GC3D legs');
});

// A row-only support is source evidence, not permission to assign new solver DOFs.
test('row-only UXML retains parallel restraint rows, explicit zero and source metadata through Sketcher and 3D Calc', () => {
  const text=fixture('glb-pcf-route-z.uxml');
  const graph=fromUxmlXml(text);
  const source=graph.components.find(c=>c.type==='SUPPORT'&&c.rawAttributes['SUPPORT-KIND']==='REST');
  const declared=[
    {kind:'REST',frame:'GLOBAL',direction:'Z',unilateral:true,gap:0,friction:0.3},
    {kind:'GUIDE',frame:'PIPE',direction:'LATERAL_2',reference:[0,0,1],stiffness:240},
    {kind:'LINESTOP',frame:'PIPE',direction:'AXIAL',gap:2},
  ];
  source.rawAttributes={...source.rawAttributes,'ENGINEERING-RESTRAINTS':JSON.stringify(declared)};
  for (const alias of ['SUPPORT-KIND','SUPPORT_KIND','SUBTYPE','TYPE']) delete source.rawAttributes[alias];
  graph.supports=graph.supports.filter(row=>row.componentId!==source.id);
  const result=uxmlToCanonical(toUxmlXml(graph));
  const n=at(result.geometry,3000,0,0);
  assert.equal(n.restraint,'FREE');
  assert.deepEqual(n.meta.uxmlSupportRecords[0].rows,declared);
  assert.deepEqual(n.meta.uxmlSupportRecords[0].kinds,['REST','GUIDE','LINESTOP']);
  assert.deepEqual(canonicalGeometryToSketcher(result.geometry).nodes[n.id].meta.uxmlSupportRecords[0].rows,declared);
  assert.equal(useAnalysisStore.getState().importFromUxmlResult(result),true);
  const state=useAnalysisStore.getState();
  assert.deepEqual(analysisToSketcher(state.nodes,state.segments).nodes[n.id].meta.uxmlSupportRecords[0].rows,declared);
  assert.equal(state.nodes[n.id].supportType,'');
  assert.equal(state.importPreview,true);
});

test('LFEA BM1 UXML: ten row-only supports attach, with friction and source IDs retained', () => {
  const result=uxmlToCanonical(fixture('lfea-bm1-drawing.uxml'));
  assert.equal(result.geometry.summary.supports,0);
  assert.equal(result.geometry.segments.length,15);
  const pipe=result.geometry.segments.find(s=>s.sourceComponentId==='E40-45');
  assert.equal(pipe.meta.od_mm,323.850006);
  assert.equal(pipe.meta.wall_mm,9.525);
  assert.equal(pipe.meta.schedule,null);
  assert.ok(result.geometry.segments.every(s=>s.meta.od_mm > 2 * s.meta.wall_mm));
  assert.equal(result.sourceRestraints.length,10);
  assert.equal(result.sourceRestraints.filter(r=>r.nodeId).length,10);
  assert.deepEqual(result.sourceRestraints.filter(r=>r.rows.some(row=>row.friction===0.3)).map(r=>r.name),['S70','S80']);
});

// The export always states its axes (uxml-axes/1); everything else in the file must stay as it was.
const body=text=>text.replace(/\r?\n {2}<Header data="[^"]*"\/>/u,'');
test('editable UXML: one BM1 canvas wall edit changes only its source component',()=>{
  const rawText=fixture('lfea-bm1-drawing.uxml');
  const before=canonicalGeometryToSketcher(uxmlToCanonical(rawText).geometry);
  const input={...before,sourceModel:{schema:'uxml-source/v1',rawText}};
  assert.equal(body(exportEditedUxml(input).text),rawText);
  const segment=before.segments.find(s=>s.id==='E40-45');
  segment.properties.pipe={wall_mm:10};
  const updated=exportEditedUxml(input);
  assert.equal(updated.changedComponents,1);
  assert.deepEqual(updated.componentChanges,[{sourceId:'E40-45',fields:[{field:'wallThicknessMm',before:9.525,after:10,unit:'mm'}]}]);
  const a=rawText.split('\n'),b=body(updated.text).split('\n');
  assert.equal(a.length,b.length);
  const changed=a.flatMap((line,i)=>line===b[i]?[]:[i]);
  assert.equal(changed.length,1);
  assert.match(a[changed[0]],/E40-45/);
  assert.equal(b[changed[0]],a[changed[0]].replace('WALL-THICKNESS&quot;:9.525','WALL-THICKNESS&quot;:10'));
  const reopened=uxmlToCanonical(updated.text);
  assert.equal(reopened.geometry.segments.find(s=>s.id==='E40-45').meta.wall_mm,10);
  assert.deepEqual(reopened.sourceRestraints,uxmlToCanonical(rawText).sourceRestraints);
  before.nodes[segment.startNode].pos[0]+=5;
  assert.throws(()=>exportEditedUxml(input),/position/);
});

test('direction glyphs use vector geometry, separate rows and refuse ambiguous or unproven directions',()=>{
  const id='P',point={pos:[0,0,0],meta:{uxmlSupportRecords:[{
    componentId:'S',name:'S',rows:[
      {kind:'REST',frame:'GLOBAL',direction:'Z',unilateral:true},
      {kind:'LINESTOP',frame:'PIPE',direction:'AXIAL'},
      {kind:'GUIDE',frame:'PIPE',direction:'LATERAL'},
      {kind:'GENERIC',frame:'GLOBAL',direction:'X',unilateral:true},
    ],
  }]}};
  const nodes={P:point,A:{pos:[10,10,0]},B:{pos:[-10,-10,0]},C:{pos:[0,0,10]}};
  const pipe=endNode=>({startNode:'P',endNode,compType:'PIPE',od_mm:114});
  const r=sourceRestraintGlyphs(id,point,nodes,[pipe('A'),pipe('B')]);
  assert.equal(r.diameter,114);
  assert.deepEqual(r.items.map(item=>[item.kind,item.dir?.map(v=>v===0?0:Math.round(v*1000))??null,item.oneWay]),[
    ['REST',[0,0,1000],true],['LINESTOP',[707,707,0],false],['GUIDE',[-707,707,0],false],['GENERIC',null,true],
  ]);
  assert.equal(sourceRestraintGlyphs(id,point,nodes,[pipe('A'),pipe('C')]).items[1].dir,null);
  assert.ok(sourceRestraintGlyphs(id,point,nodes,[]).items.every(item=>item.dir===null));
});

test('editable UXML: moving BM1 S80 preserves explicit pipe endpoints, restraint rows and every other source byte',()=>{
  const rawText=fixture('lfea-bm1-drawing.uxml');
  const original=uxmlToCanonical(rawText);
  const sketch=canonicalGeometryToSketcher(original.geometry);
  const id=original.sourceRestraints.find(r=>r.name==='S80').nodeId;
  const from=[-3824.025719,10732.406738,5826.124902];
  const to=[-3824.025719,10857.406738,5826.124902];
  assert.deepEqual(sketch.nodes[id].pos,from);
  sketch.nodes[id].pos=to;
  const result=exportEditedUxml({...sketch,sourceModel:{schema:'uxml-source/v1',rawText}});
  assert.equal(result.changedNodes,1);
  assert.equal(result.changedAnchors,3);
  assert.equal(result.changedComponents,0);
  const expectedIds=['E70-80:EP2','E80-90:EP1','S80:SUPPORT_POINT'];
  const expectedText=rawText.split('\n').map(line=>expectedIds.some(key=>line.includes('&quot;id&quot;:&quot;'+key+'&quot;'))
    ?line.replace('&quot;y&quot;:10732.406738','&quot;y&quot;:10857.406738'):line).join('\n');
  assert.equal(body(result.text),expectedText);
  assert.deepEqual(result.anchorChanges.map(a=>a.sourceId).sort(),expectedIds.sort());
  assert.ok(result.anchorChanges.every(a=>JSON.stringify(a.before)===JSON.stringify(from)&&JSON.stringify(a.after)===JSON.stringify(to)));
  const reopened=uxmlToCanonical(result.text);
  assert.deepEqual(reopened.sourceRestraints,original.sourceRestraints);
  assert.equal(reopened.geometry.segments.length,15);
  assert.equal(reopened.geometry.summary.supports,0);
  assert.deepEqual(canonicalGeometryToSketcher(reopened.geometry).nodes[id].pos,to);
});

test('editable UXML: refuse transverse, reversed, duplicated and near-but-distinct source coordinates',()=>{
  const source=fixture('lfea-bm1-drawing.uxml');
  const setup=(rawText=source)=>{
    const original=uxmlToCanonical(rawText);
    const id=original.sourceRestraints.find(r=>r.name==='S80').nodeId;
    const sketch=canonicalGeometryToSketcher(original.geometry);
    return {node:sketch.nodes[id],input:{...sketch,sourceModel:{schema:'uxml-source/v1',rawText}}};
  };
  const side=setup();
  side.node.pos[0]+=1;
  assert.throws(()=>exportEditedUxml(side.input),/original pipe axis/);
  const reverse=setup();
  reverse.node.pos[1]=18000;
  assert.throws(()=>exportEditedUxml(reverse.input),/reversing/);
  const graph=fromUxmlXml(source);
  const anchor=graph.anchors.find(a=>a.id==='S80:SUPPORT_POINT');
  anchor.point.y+=0.5;
  const near=setup(toUxmlXml(graph));
  near.node.pos[1]+=125;
  assert.throws(()=>exportEditedUxml(near.input),/not exactly coincident/);
  anchor.point.y-=0.5;
  graph.anchors.push(structuredClone(anchor));
  const duplicate=setup(toUxmlXml(graph));
  duplicate.node.pos[1]+=125;
  assert.throws(()=>exportEditedUxml(duplicate.input),/identity.*ambiguous/);
});

const declaredStiffness=(source,kind={})=>source.replace(
  /^.*&quot;id&quot;:&quot;E10-20&quot;.*$/m,
  line=>line.replace('&quot;rawAttributes&quot;:{','&quot;rawAttributes&quot;:{&quot;ENGINEERING-STIFFNESS&quot;:'+
    JSON.stringify(JSON.stringify({version:1,basis:'EQUIVALENT_CIRCULAR_SECTION',od_mm:439.927988,wall_mm:92.71,source:'BM1 declaration fixture',
      physical:{od_mm:273.049988,wall_mm:9.271,length_mm:104.775002},...kind})).replaceAll('"','&quot;')+','));
test('explicit UXML stiffness attaches only to its unique declared body and survives handoff',()=>{
  const text=fixture('lfea-bm1-drawing.uxml');
  const base=uxmlToCanonical(text);
  assert.equal(base.geometry.segments.some(s=>s.meta.sourceStiffness),false);
  const enriched=uxmlToCanonical(declaredStiffness(text));
  const declared=enriched.geometry.segments.filter(s=>s.meta.sourceStiffness);
  assert.deepEqual(declared.map(s=>s.id),['E10-20']);
  const sketch=canonicalGeometryToSketcher(enriched.geometry);
  const state=useAnalysisStore;
  state.getState().importFromSketcher(sketch.nodes,sketch.segments,{sourceFormat:'uxml'});
  const model=build3DSimplifiedModelContract(state.getState());
  const flange=model.segments.find(s=>s.id==='E10-20');
  assert.equal(flange.sourceStiffness.sourceComponentId,'E10-20');
  assert.equal(flange.sourceStiffness.section.wall_mm,92.71);
  near(flange.pipe.wall_mm,9.271,'physical wall');
});
test('invalid or stale UXML stiffness is reported, never rebound to edited dimensions',()=>{
  const text=fixture('lfea-bm1-drawing.uxml');
  for(const edits of [{wall_mm:0},{source:''},{physical:{od_mm:273.049988,wall_mm:9.3,length_mm:104.775002}}]){
    const state=uxmlToCanonical(declaredStiffness(text,edits));
    assert.equal(state.geometry.segments.some(s=>s.meta.sourceStiffness),false);
    assert.match(state.notes.join(' '),/E10-20: ENGINEERING-STIFFNESS retained in source but not applied/);
  }
});

test('stiffness choices are per declaration, validated on save, and not used by other methods',async()=>{
  const {stiffnessChoiceKey}=await import('../src/3d-analysis/model/componentStiffnessChoices.js');
  const {applyLoadCaseEdit,normalizeLoadCases}=await import('../src/3d-analysis/model/loadCases.js');
  const {supportLoadOptionsOf}=await import('../src/3d-analysis/store/supportLoadOptions.js');
  const current=uxmlToCanonical(declaredStiffness(fixture('lfea-bm1-drawing.uxml'))).geometry.segments.find(s=>s.id==='E10-20').meta.sourceStiffness;
  const key=stiffnessChoiceKey(current);
  assert.notEqual(key,stiffnessChoiceKey({...current,source:'different document'}));
  const {loadCases}=applyLoadCaseEdit({},null,{useMemberProcess:true,componentStiffnessChoices:{[key]:{mode:'OVERRIDE',section:{od_mm:450,wall_mm:95}},'["invalid"]':{mode:'OVERRIDE',section:{od_mm:10,wall_mm:5}}}});
  assert.equal(Object.keys(loadCases.componentStiffnessChoices).length,1);
  assert.deepEqual(normalizeLoadCases(JSON.parse(JSON.stringify(loadCases))).componentStiffnessChoices,loadCases.componentStiffnessChoices);
  assert.deepEqual(supportLoadOptionsOf({supportLoadMethod:'LOAD_CASES_PCD',loadCases}).cases.componentStiffnessChoices,loadCases.componentStiffnessChoices);
  assert.equal(supportLoadOptionsOf({supportLoadMethod:'FLEX_PCD',loadCases}).cases.componentStiffnessChoices,undefined);
  assert.equal(supportLoadOptionsOf({supportLoadMethod:'LOAD_CASES_PCD',loadCases:{...loadCases,useMemberProcess:false}}).cases.componentStiffnessChoices,undefined);
});

// WT-01 walkthrough S-01: the editor writes process values as bare numbers under the document
// <Units> header (temperature C, pressure kPa). They were all rejected as "not applied".
test('bare process numbers use the document <Units> header; inline units still win; no header still rejects', () => {
  const read = (attrs, units) => uxmlProcessProperties({ id: 'P', type: 'PIPE', rawAttributes: attrs }, true, undefined, undefined, units);
  const header = { temperature: 'C', pressure: 'kPa', length: 'MM' };
  const ok = read({ 'TEMPERATURE-1': 250, 'TEMPERATURE-2': '180', 'PRESSURE-1': 1500, 'CORROSION-ALLOWANCE': 1.5 }, header);
  assert.deepEqual(ok.bad, []);
  const p = ok.properties.sourceProcess;
  assert.equal(p.temperature_C, 250); assert.equal(p.temperature2_C, 180); near(p.pressure_MPa, 1.5, 'kPa -> MPa'); assert.equal(p.corrosion_mm, 1.5);
  const imperial = read({ 'TEMPERATURE-1': 482, 'PRESSURE-1': 150, 'CORROSION-ALLOWANCE': 0.0625 }, { temperature: 'F', pressure: 'PSIG', length: 'IN' }).properties.sourceProcess;
  near(imperial.temperature_C, 250, 'F -> C'); near(imperial.pressure_MPa, 1.0342135939752, 'psig -> MPa', 1e-9); near(imperial.corrosion_mm, 1.5875, 'in -> mm');
  assert.equal(read({ 'TEMPERATURE-1': '120 C' }, { temperature: 'F' }).properties.sourceProcess.temperature_C, 120, 'inline unit wins');
  assert.deepEqual(read({ 'TEMPERATURE-1': 250, 'PRESSURE-1': 1500 }, null).bad, ['TEMPERATURE-1', 'PRESSURE-1'], 'no declared unit: still rejected');
  assert.deepEqual(read({ 'TEMPERATURE-1': 250 }, { temperature: 'K' }).bad, ['TEMPERATURE-1'], 'unknown declared unit: rejected');
  assert.deepEqual(read({ 'TEMPERATURE-1': -300 }, header).bad, ['TEMPERATURE-1'], 'below absolute zero: rejected');
});

test('editor UXML with header units carries T1, P1 and corrosion into imported members', () => {
  const g = fromUxmlXml(fixture('glb-pcf-route-z.uxml'));
  assert.equal(g.units.temperature, 'C'); assert.equal(g.units.pressure, 'kPa');
  for (const c of g.components) if (c.type === 'PIPE') c.rawAttributes = { ...c.rawAttributes, 'TEMPERATURE-1': 250, 'PRESSURE-1': 1500, 'CORROSION-ALLOWANCE': 1.5 };
  const { geometry, notes } = uxmlToCanonical(toUxmlXml(g));
  assert.equal((notes.text ?? []).filter((t) => /process fields not applied/.test(t)).length, 0);
  for (const s of geometry.segments) {
    const p = s.meta.sourceProcess;
    assert.equal(p.temperature_C, 250, s.id); near(p.pressure_MPa, 1.5, s.id); assert.equal(p.corrosion_mm, 1.5, s.id);
  }
});

test('WT-01 S-11: REST with an additional GUIDE imports as a guide; rows alone still assign nothing', () => {
  const component = { name: 'S-05', rawAttributes: { 'SUPPORT-KIND': 'REST' } };
  const support = { supportKind: 'REST', restraint: { kind: 'REST', additionalRestraints: [{ kind: 'GUIDE', direction: 'LATERAL', gap: 3 }] } };
  const m = uxmlSupport(component, support, 'y', 'z');
  assert.equal(m.kind, 'GUIDE'); assert.equal(m.sketcherType, 'guide'); assert.equal(m.restraint, 'GUIDE');
  assert.match(m.note, /lateral gap 3 mm/);
  assert.equal(uxmlSupport(component, { supportKind: 'REST', restraint: { kind: 'REST' } }, 'y', 'z').kind, 'REST');
  const rowOnly = { name: 'R', rawAttributes: { 'ENGINEERING-RESTRAINTS': JSON.stringify([{ kind: 'GUIDE' }]) } };
  assert.equal(uxmlSupport(rowOnly, { restraint: { additionalRestraints: [{ kind: 'GUIDE' }] } }, 'y', 'z').kind, null);
});

test('WT-01 S-10: inline parts with a size but no schedule take OD and wall from the adjacent pipe', () => {
  const g = fromUxmlXml(fixture('glb-pcf-pcf-scene.uxml'));
  for (const c of g.components) {
    if (c.type === 'PIPE') c.rawAttributes = { ...c.rawAttributes, SCHEDULE: '80' };
    if (['F1', 'V1', 'F2'].includes(c.id)) { const { SCHEDULE: _drop, ...rest } = c.rawAttributes; c.rawAttributes = rest; }
  }
  const { geometry, notes } = uxmlToCanonical(toUxmlXml(g));
  const seg = (id) => geometry.segments.find((s) => s.id === id);
  const pipe = seg('P1');
  assert.equal(pipe.meta.schedule, '80');
  for (const id of ['F1', 'V1', 'F2']) {
    const s = seg(id);
    assert.equal(s.meta.od_mm, pipe.meta.od_mm, id); assert.equal(s.meta.wall_mm, pipe.meta.wall_mm, id);
    assert.equal(s.meta.schedule, '80', id); assert.equal(s.meta.sectionSource, 'ADJACENT_PIPE', id); assert.equal(s.thickness, pipe.meta.wall_mm, id);
  }
  const text = notes.text ?? notes;
  assert.ok(text.some((t) => /3 inline part\(s\).*adjacent NPS 4 Sch 80/.test(t)), JSON.stringify(text));
  assert.ok(!text.some((t) => /No schedule in the file/.test(t)), JSON.stringify(text));
  // Disagreeing pipes on either side: the part is not guessed.
  const h = fromUxmlXml(fixture('glb-pcf-pcf-scene.uxml'));
  for (const c of h.components) {
    if (c.id === 'P1') c.rawAttributes = { ...c.rawAttributes, SCHEDULE: '80' };
    if (c.id === 'P2') c.rawAttributes = { ...c.rawAttributes, SCHEDULE: '40' };
    if (['F1', 'V1', 'F2'].includes(c.id)) { const { SCHEDULE: _drop, ...rest } = c.rawAttributes; c.rawAttributes = rest; }
  }
  const mixed = uxmlToCanonical(toUxmlXml(h)).geometry.segments.find((s) => s.id === 'V1');
  assert.notEqual(mixed.meta.sectionSource, 'ADJACENT_PIPE');
});
