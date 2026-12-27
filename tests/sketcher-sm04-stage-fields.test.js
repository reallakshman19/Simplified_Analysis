import test from 'node:test';
import assert from 'node:assert/strict';
import {newPtsStage,newPtsLoadRow,readPtsStageFields,readPtsHistoryControlFields,emptyPtsHistoryControls} from '../src/3d-analysis/PtsHistoryStageFields.js';
test('SM04 exact typed node loads distinguish zero and blank, validate identity, order and mechanics',()=>{
 const row=newPtsLoadRow();row.nodeId='N1';const stages=[{...newPtsStage(),id:'SUS',thermalMode:'OFF',thermalStrain:'0',loadRows:[row]},{...newPtsStage(),id:'OPE',thermalMode:'UNIFORM_STRAIN',thermalStrain:'.0003',loadRows:[]}];
 assert.equal(readPtsStageFields(stages,['N1'],'ADAPTIVE_HISTORY').ok,false);
 Object.keys(row.components).forEach(k=>row.components[k]='0');
 const v=readPtsStageFields(stages,['N1'],'ADAPTIVE_HISTORY');assert.equal(v.ok,true);assert.equal(v.stages[0].loads.N1.z,0);
 row.components.z='-300';assert.equal(readPtsStageFields(stages,['N1'],'ADAPTIVE_HISTORY').ok,false);
 assert.equal(readPtsStageFields(stages.slice().reverse(),['N1'],'ADAPTIVE_HISTORY').ok,false);
 assert.equal(readPtsStageFields(stages.slice(0,1),['unknown'],'INDEPENDENT').ok,false);
});
test('SM04 explicit empty, manual and cycle controls cannot silently become automatic',()=>{
 const c=emptyPtsHistoryControls();assert.equal(readPtsHistoryControlFields(c).ok,false);
 Object.assign(c,{incrementsMode:'MANUAL',operatingIncrements:'',rampSustained:'YES',warmStart:'NO',maxIterations:'10',forceToleranceN:'0.000001',gapToleranceMm:'0.0000001',thermalSubsteps:'1',refine:'YES',cycleMode:'NONE',sustainedFriction:'YES'});
 assert.equal(readPtsHistoryControlFields(c).ok,false);c.operatingIncrements='3';assert.equal(readPtsHistoryControlFields(c).ok,true);
 c.incrementsMode='AUTO';assert.equal(readPtsHistoryControlFields(c).controls.operatingIncrements,null);c.cycleMode='REVERSE';assert.equal(readPtsHistoryControlFields(c).ok,false);c.reverseThermalFactor='-0.5';assert.equal(readPtsHistoryControlFields(c).ok,true);
});
