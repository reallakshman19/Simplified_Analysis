import test from 'node:test';
import assert from 'node:assert/strict';
import {loadBM01} from '../src/benchmarking/samples/bm01.js';
import {compareBM01Frame} from '../src/benchmarking/samples/bm01Frame.js';
import {solvePlanarFrame} from '../src/core/solvers/frame/solvePlanarFrame.js';
import {canonicalGeometryToSketcher,sketcherToCanonicalGeometry} from '../src/core/geometry/adapters/sketcherToCanonicalGeometry.js';
import {run2DScreeningSolver} from '../src/calc-extended/solver/run2DScreeningSolver.js';
test('BM01 coupled frame matches independent reference after Sketcher handoff',()=>{
 const s=canonicalGeometryToSketcher(loadBM01());const m=sketcherToCanonicalGeometry(s.nodes,s.segments);
 const r=compareBM01Frame(m);assert.equal(r.passed,r.total,JSON.stringify(r.rows.filter(x=>!x.passed)));
 assert.ok(r.result.freeResidualMax<.01);
 // A component-specific setting now takes precedence over the type default.
 const inherited=compareBM01Frame(m,{componentFactors:{VALVE:1,FLANGE:1}});assert.equal(inherited.passed,inherited.total);
 const modified=structuredClone(m);for(const e of modified.segments)if(['VALVE','FLANGE'].includes(e.type))e.meta.stiffnessFactor=1;
 const altered=compareBM01Frame(modified,{componentFactors:{VALVE:10,FLANGE:5}});assert.ok(altered.passed<altered.total);
 const cold=solvePlanarFrame(m,{tInstall:300,tOperate:100});assert.equal(cold.status,'CALCULATED');
});
test('Z common shear counted once and axis follows geometry',()=>{
 const inputs={material:'Carbon Steel',pipeSize:6,schedule:'40',tInstall:70,tOperate:400};
 const r=run2DScreeningSolver({shape:'Z-Shape',geometry:{Vx1:18,Vx2:12,Vy:24},inputs});
 assert.ok(Math.abs(r.axes.Y.force-116.00273010827334)<1e-6);
 const n=[[0,0],[0,18],[30,18],[30,30]].map(([x,y],i)=>({id:'n'+i,x,y,z:0}));
 const segments=n.slice(1).map((v,i)=>({id:'s'+i,startNodeId:n[i].id,endNodeId:v.id}));
 const args={nodes:n,segments,anchors:{anchor1:'n0',anchor2:'n3'},inputs};
 const rotated=run2DScreeningSolver(args);assert.equal(rotated.simplified2D.results.stats.axialAxis,'Y');
 const mirrored=run2DScreeningSolver({...args,nodes:n.map(v=>({...v,x:-v.x}))});
 assert.ok(Math.abs(rotated.axes.X.force+mirrored.axes.X.force)<1e-7);
});
