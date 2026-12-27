import {validatePtsHistoryControls} from './run/ptsIsoHistoryPlan.js';

export const PTS_STAGE_DOFS=['x','y','z','rx','ry','rz'];
export const newPtsStage=()=>({id:'',thermalMode:'',thermalStrain:'',loadRows:[]});
export const newPtsLoadRow=()=>({nodeId:'',components:Object.fromEntries(PTS_STAGE_DOFS.map(k=>[k,'']))});
export const emptyPtsHistoryControls=()=>({incrementsMode:'',operatingIncrements:'',rampSustained:'',warmStart:'',maxIterations:'',forceToleranceN:'',gapToleranceMm:'',thermalSubsteps:'',refine:'',cycleMode:'',reverseThermalFactor:'',sustainedFriction:''});
const numeric=v=>typeof v==='string'&&v.trim()!==''&&Number.isFinite(Number(v))?Number(v):null;
const choice=v=>v==='YES'?true:v==='NO'?false:null;
export function readPtsStageFields(stages,nodeIds,path){
 const issues=[],ids=new Set(),nodes=new Set(nodeIds),output=[];
 if(!['INDEPENDENT','HISTORY','ADAPTIVE_HISTORY'].includes(path))issues.push('Select a diagnostic path.');
 if(!stages.length||stages.length>32||path==='INDEPENDENT'&&stages.length!==1||path==='ADAPTIVE_HISTORY'&&stages.length!==2)issues.push(path==='ADAPTIVE_HISTORY'?'Adaptive thermal history requires exactly two ordered stages: cold and hot.':'Provide one independent stage or 1–32 explicitly ordered history stages.');
 for(const [i,s] of stages.entries()){
  const label='Stage '+(i+1);
  if(!/^[A-Za-z0-9_-]{1,80}$/.test(s.id)||ids.has(s.id))issues.push(label+': unique stage ID (letters, numbers, underscore or dash) required.');
  ids.add(s.id);
  const strain=numeric(s.thermalStrain);
  if(!['OFF','UNIFORM_STRAIN'].includes(s.thermalMode)||strain===null||s.thermalMode==='OFF'&&strain!==0)issues.push(label+': select thermal basis and enter finite strain (0 for OFF).');
  const loads=Object.create(null);
  for(const row of s.loadRows){
   if(!nodes.has(row.nodeId)||Object.hasOwn(loads,row.nodeId)){issues.push(label+': select exact, unique live node IDs for loads.');continue;}
   const entries=PTS_STAGE_DOFS.map(k=>[k,numeric(row.components[k])]);
   if(entries.some(([,v])=>v===null)){issues.push(label+' / '+row.nodeId+': every signed component requires an explicit number; enter 0 when absent.');continue;}
   loads[row.nodeId]=Object.fromEntries(entries);
  }
  output.push({id:s.id,thermalMode:s.thermalMode,thermalStrain:strain,loads:Object.fromEntries(Object.entries(loads))});
 }
 if(path==='ADAPTIVE_HISTORY'&&output.length===2){
  if(output[0].thermalMode!=='OFF'||output[1].thermalMode!=='UNIFORM_STRAIN')issues.push('Adaptive thermal path must begin with OFF / zero, then explicit uniform operating strain.');
  const normalized=s=>nodeIds.map(id=>PTS_STAGE_DOFS.map(k=>s.loads[id]?.[k]??0));
  if(JSON.stringify(normalized(output[0]))!==JSON.stringify(normalized(output[1])))issues.push('Adaptive thermal path must keep the same mechanical nodal loads at cold and hot stages.');
 }
 return {ok:!issues.length,issues,stages:output};
}
export function readPtsHistoryControlFields(fields){
 const controls={operatingIncrements:fields.incrementsMode==='AUTO'?null:numeric(fields.operatingIncrements),rampSustained:choice(fields.rampSustained),warmStart:choice(fields.warmStart),maxIterations:numeric(fields.maxIterations),forceToleranceN:numeric(fields.forceToleranceN),gapToleranceMm:numeric(fields.gapToleranceMm),thermalSubsteps:numeric(fields.thermalSubsteps),refine:choice(fields.refine),reverseThermalFactor:fields.cycleMode==='NONE'?null:numeric(fields.reverseThermalFactor),sustainedFriction:choice(fields.sustainedFriction)};
 const issues=validatePtsHistoryControls(controls);
 if(!['AUTO','MANUAL'].includes(fields.incrementsMode)||fields.incrementsMode==='MANUAL'&&controls.operatingIncrements===null)issues.push('Explicit automatic or manual increment count required.');
 if(!['NONE','REVERSE'].includes(fields.cycleMode)||fields.cycleMode==='REVERSE'&&controls.reverseThermalFactor===null)issues.push('Choose single operating leg or explicit reverse thermal factor.');
 return {ok:!issues.length,issues,controls};
}
