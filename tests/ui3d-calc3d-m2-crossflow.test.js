import test from 'node:test';import assert from 'node:assert/strict';import {crossflowForce} from '../src/3d-analysis/advanced/windCrossflow.js';
const f=(direction,extra={})=>crossflowForce({a:[0,0,0],b:[3000,0,0],od_mm:200,insulation_mm:0,pressure_Pa:1000,drag:1,direction,...extra});const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-8);
test('perpendicular wind 600 N',()=>assert.deepEqual(f([0,1,0]).F_N,[0,600,0]));
test('parallel flow zero',()=>assert.equal(f([1,0,0]).force_N,0));
test('45-degree native crossflow 300 N in perpendicular direction',()=>{const r=f([1,1,0]);close(r.force_N,300);close(r.F_N[0],0);close(r.F_N[1],300);});
test('reverse flow reverses force',()=>assert.deepEqual(f([0,-1,0]).F_N,[0,-600,0]));
test('50 mm insulation raises perpendicular load to 900 N',()=>close(f([0,1,0],{insulation_mm:50}).force_N,900));
test('invalid or incomplete engineering inputs not replaced',()=>{assert.equal(f([0,0,0]),null);assert.equal(f([0,1,0],{insulation_mm:null}),null);});
test('scaling pressure and Cd preserves signed direction and magnitude',()=>close(f([0,0,-4],{pressure_Pa:2000,drag:2}).F_N[2],-2400));
