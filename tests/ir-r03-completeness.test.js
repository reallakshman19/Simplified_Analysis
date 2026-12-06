import test from 'node:test';
import assert from 'node:assert/strict';
import {solveSpatialFrame} from '../src/core/solvers/frame/solveSpatialFrame.js';
import {solvePlanarFrame} from '../src/core/solvers/frame/solvePlanarFrame.js';
import {solveEquipmentProject} from '../src/core/solvers/equipment/solveEquipmentProject.js';
import {exportEngineeringPcf,importEngineeringPcf} from '../src/core/pcfx/engineeringPcf.js';
import {canonicalGeometryToSketcher} from '../src/core/geometry/adapters/sketcherToCanonicalGeometry.js';
const close=(a,b,t=1e-7)=>assert.ok(Math.abs(a-b)<=t*Math.max(1,Math.abs(b)),a+' != '+b);
const beam={unit:'mm',source:'independent-beam',nodes:[{id:'A',x:0,y:0,z:0,meta:{sketcherSupport:{restraint:{x:true,y:true,z:true,rx:true}}}},{id:'B',x:1000,y:0,z:0,meta:{sketcherSupport:{restraint:{y:true,z:true}}}}],segments:[{id:'P',startNodeId:'A',endNodeId:'B',type:'PIPE',material:'Carbon Steel',meta:{od_mm:100,wall_mm:5,modulusMPa:200000,thermalStrain:0,massKg:100}}]};
test('simply supported uniformly loaded beam: exact internal moment and position in both frames',()=>{
 const s=solveSpatialFrame(beam,{accelerationMmS2:[0,-10000,0]}),p=solvePlanarFrame(beam,{accelerationMmS2:[0,-10000]});
 for(const r of [s,p]){assert.equal(r.status,'CALCULATED',JSON.stringify(r.warnings));const a=r.elementResults.P;close(a.sectionRecovery.maxBending.bendingResultantNmm,125000);close(a.sectionRecovery.maxBending.positionMm,500);close(a.governingPositionMm,500);close(a.nominalMaxEquivalentStressMPa,125000/(Math.PI/64*(100**4-90**4)/50));}
 close(s.elementResults.P.localEndForces[5],0);close(s.elementResults.P.localEndForces[11],0);
});
test('explicit pressure thrust is signed, counted once, and uses given effective area',()=>{
 const g=structuredClone(beam);g.nodes[0].restraint='ANCHOR';delete g.nodes[0].meta;delete g.nodes[1].meta;
 const s=solveSpatialFrame(g,{accelerationMmS2:[0,0,0],pressureThrusts:[{nodeId:'B',pressureMPa:2,effectiveAreaMm2:500,direction:[1,0,0]}]});
 assert.equal(s.status,'CALCULATED');close(s.nodeResults.A.reaction[0],-1000);close(s.pressureThrusts[0].forceN[0],1000);s.globalEquilibrium.forEach(v=>close(v,0));
 const bad=solveSpatialFrame(g,{accelerationMmS2:[0,0,0],pressureThrusts:[{nodeId:'B',pressureMPa:2,direction:[1,0,0]}]});assert.equal(bad.status,'PARTIAL');assert.equal(bad.pressureThrusts.length,0);
});
test('equipment preserves wrench when allowables or requested flange data are missing',()=>{
 const r=solveEquipmentProject(beam,{connections:[{id:'E',pointMm:[0,0,0],orientation:{radial:[1,0,0],longitudinal:[0,1,0]},flange:{},combinations:[{id:'C',terms:[{factor:1,wrench:{forceN:[10,20,30],momentNmm:[40,50,60],pointMm:[0,0,0]}}]}]}]});
 const c=r.connections.E.records.C;assert.equal(r.status,'PARTIAL');assert.equal(c.status,'PARTIAL');assert.deepEqual(c.local.forceN,[10,20,30]);assert.equal(c.vendor.status,'UNDEFINED');assert.equal(c.flange.legacyStatus,'UNDEFINED');
});
test('engineering PCF preserves original source and rejects lost member; absent bore stays absent',()=>{
 const g=structuredClone(beam);g.nodes.push({id:'C',x:2000,y:0,z:0});g.segments.push({...structuredClone(g.segments[0]),id:'Q',startNodeId:'B',endNodeId:'C'});g.provenance={sourceFile:'original.pcf'};
 const text=exportEngineeringPcf(g),reopened=importEngineeringPcf(text).geometry;assert.deepEqual(reopened.provenance,g.provenance);assert.equal(reopened.source,g.source);assert.equal(reopened.segments.length,2);assert.equal(canonicalGeometryToSketcher(g).segments[0].properties.bore,undefined);
 const lines=text.split(/\r?\n/),starts=lines.map((v,i)=>/^PIPE\s*$/.test(v)?i:-1).filter(i=>i>=0);assert.equal(starts.length,2);assert.throws(()=>importEngineeringPcf(lines.slice(0,starts[1]).join('\n')),/manifest/i);
});
