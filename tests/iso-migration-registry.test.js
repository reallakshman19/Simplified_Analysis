import assert from 'node:assert/strict';import test from 'node:test';
import {ISO3D_SOLVER_IDS} from '../vendor/iso-draw/src/iso3d/solvers/isoSolverRegistry.js';
import {ISO3D_UI_SOLVER_MODES,restoreIsoSolverMode} from '../vendor/iso-draw/pipetools/js/iso3d/isoUiModes.js';
test('all thirteen donor registry methods accounted for without silently broadening Check mode',()=>{
 const direct=['spatial-frame-3d','piping-load-cases','gc3d-cantilever','branch-screening','contact-history'];
 const companion=['modal-frame-3d','straight-pipe-pressure-design'];
 const apiOnly=['physical-flexibility-cases','physical-flexibility-3d','piping-stress-project','response-spectrum-3d','equipment-loads','simplified-2d'];
 const all=[...direct,...companion,...apiOnly];assert.equal(new Set(all).size,13);assert.deepEqual([...ISO3D_SOLVER_IDS].sort(),all.sort());
 assert.deepEqual(ISO3D_UI_SOLVER_MODES.map(x=>x.id),['AUTO','ISO_CASES','spatial-frame-3d','gc3d-cantilever']);for(const id of ISO3D_SOLVER_IDS)if(!ISO3D_UI_SOLVER_MODES.some(m=>m.id===id))assert.equal(restoreIsoSolverMode(id),'AUTO',id);
 assert.equal(restoreIsoSolverMode('unsupported'),'AUTO');
});
