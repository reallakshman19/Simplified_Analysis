import test from 'node:test';
import assert from 'node:assert/strict';
import {solveSpatialFrame} from '../src/core/solvers/frame/solveSpatialFrame.js';
import {solvePlanarFrame} from '../src/core/solvers/frame/solvePlanarFrame.js';
import {resolveFrameSettings} from '../src/core/settings/resolveFrameSettings.js';
import {solveRackProject} from '../src/core/solvers/piperack/solveRackProject.js';
import {loadBM03} from '../src/benchmarking/samples/bm03.js';
const close=(a,b,tol=1e-7)=>assert.ok(Math.abs(a-b)<=tol*Math.max(1,Math.abs(b)),a+' != '+b);
test('planar/spatial parity under uniform weight, bending flexibility and rotational springs',()=>{
 const L=1000,E=200000,od=100,wall=5,I=Math.PI/64*(od**4-(od-2*wall)**4);
 for(const f of [.5,1,2]){
 const g={unit:'mm',nodes:[{id:'A',x:0,y:0,z:0,restraint:'ANCHOR'},{id:'B',x:L,y:0,z:0,meta:{loads:{y:1000},springs:{rz:200000}}}],segments:[{id:'P',startNodeId:'A',endNodeId:'B',type:'PIPE',meta:{od_mm:od,wall_mm:wall,modulusMPa:E,thermalStrain:-.0001,bendingFlexibility:f,densityKgM3:7850,fluidDensityKgM3:800,insulationMm:20,insulationDensityKgM3:120}}]};
 const p=solvePlanarFrame(g,{accelerationMmS2:[0,-9806.65]}),s=solveSpatialFrame(g,{accelerationMmS2:[0,-9806.65,0]});
 assert.equal(p.status,'CALCULATED',JSON.stringify(p.warnings));assert.equal(s.status,'CALCULATED');
 for(const id of ['A','B']){const n=p.nodeResults[id],m=s.nodeResults[id];[n.uxMm,n.uyMm,n.rzRad,n.fxN,n.fyN,n.mzNmm].forEach((v,i)=>close(v,[m.displacement[0],m.displacement[1],m.displacement[5],m.reaction[0],m.reaction[1],m.reaction[5]][i]));}
 close(p.totalMassKg,s.totalMassKg);
 const noSpring=structuredClone(g);delete noSpring.nodes[1].meta.springs;const noWeight=solvePlanarFrame(noSpring,{accelerationMmS2:[0,0]});close(noWeight.nodeResults.B.uyMm,1000*L**3*f/(3*E*I));
 }
});
test('nested case overrides retain other fields and explicit zero',()=>{
 const r=resolveFrameSettings({}, {nodeOverrides:{A:{loads:{x:5,mz:10}},B:{springs:{z:2}}}},{nodeOverrides:{A:{loads:{x:0}}}});
 assert.deepEqual(r.values.nodeOverrides,{A:{loads:{x:0,rz:10}},B:{springs:{z:2}}});assert.equal(r.origins['nodeOverrides.A.loads.x'],'load-case');
});
test('rack bay-specific wall and envelope reach actual generated segments',()=>{
 const p=loadBM03(),line=p.lines[0],bay=p.globalSettings.bays[1].id;
 line.bayOverrides={...line.bayOverrides,[bay]:{...line.bayOverrides?.[bay],corrosionMm:1,millTolerance:12.5,insulationThk:160,flangeOdMm:800}};
 const r=solveRackProject(p),geo=r.geometries[line.id],seg=geo.segments.find(s=>s.id.startsWith(line.id+'-'+bay+'-'));
 assert.equal(seg.meta.corrosionMm,1);assert.equal(seg.meta.millTolerance,12.5);assert.equal(seg.meta.insulationMm,160);
 const pos=r.layout.layout.find(l=>l.id===line.id),item=r.bayResults[1].lines.find(l=>l.id===line.id);assert.ok(pos.envelopeRadiusMm>=400);assert.ok(item.section.effectiveWallIn<item.section.wallIn);
 const frame=r.frameResults[line.id];assert.equal(frame.status,'CALCULATED',JSON.stringify(frame.warnings));const od=seg.meta.od_mm,t=seg.meta.wall_mm*.875-1;close(frame.elementResults[seg.id].areaMm2,Math.PI*(od**2-(od-2*t)**2)/4);
});

import {run2DScreeningSolver} from '../src/calc-extended/solver/run2DScreeningSolver.js';
test('invalid explicit allowable does not replace physical response or invent a comparison',()=>{for(const [shape,geometry] of [['L-Shape',{Vx:20,Vy:15}],['Z-Shape',{Vx1:20,Vx2:10,Vy:15}],['U-Loop',{L:60,W:15,H:20}]]){const input={shape,geometry,inputs:{material:'Carbon Steel',pipeSize:6,schedule:'40',tInstall:70,tOperate:300}};const good=run2DScreeningSolver({...input,constraints:{maxStress:20000}}),bad=run2DScreeningSolver({...input,constraints:{maxStress:0}});assert.ok(good.simplified2D,JSON.stringify(good.diagnostics));assert.equal(bad.status,'SCREENING_ONLY');assert.equal(bad.simplified2D.results.stats.ratio,null);assert.equal(bad.simplified2D.results.stats.Lreq,null);for(const k of ['X','Y','Z']){assert.equal(bad.axes[k].force,good.axes[k].force);assert.equal(bad.axes[k].stress,good.axes[k].stress);assert.equal(bad.axes[k].maxStress,null);assert.equal(bad.axes[k].status,'UNDEFINED');}}});
