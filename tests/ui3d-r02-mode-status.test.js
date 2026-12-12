import test from 'node:test';import assert from 'node:assert/strict';import {modeMesh,modalDisplayNote} from '../src/3d-analysis/advanced/modeShape.js';
const mode={frequencyHz:18.054,shape:{A:[0,0,0,0,0,0],B:[0,1,0,0,0,.001]},residual:6e-10},r={status:'CALCULATED',modeMesh:{points:{A:[0,0,0],B:[3000,0,0]},members:[{id:'S',startNodeId:'A',endNodeId:'B'}]}};
test('native result residual displayed',()=>assert.match(modalDisplayNote(mode,r),/6.000e-10/));
test('partial eigenpair explicit warning',()=>assert.match(modalDisplayNote(mode,{...r,status:'PARTIAL'}),/Partial/));
test('missing residual not fabricated',()=>assert.match(modalDisplayNote({...mode,residual:null},r),/not reported/));
test('no missing rotational component admitted',()=>assert.equal(modeMesh({...mode,shape:{...mode.shape,B:[0,1,0]}},r),null));
test('nonfinite vector rejected',()=>assert.equal(modeMesh({...mode,shape:{...mode.shape,B:[0,1,0,0,Infinity,0]}},r),null));
test('pure rotation not fabricated into translation',()=>assert.match(modalDisplayNote({...mode,shape:{...mode.shape,B:[0,0,0,0,1,0]}},r),/No complete/));
test('source result unchanged by display',()=>{const before=structuredClone({mode,r});modalDisplayNote(mode,r);assert.deepEqual({mode,r},before);});
