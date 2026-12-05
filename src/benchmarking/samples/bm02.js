import model from '../../../benchmarks/samples/BM-02/model.json' with {type:'json'};
import settings from '../../../benchmarks/samples/BM-02/settings.json' with {type:'json'};
import reference from '../../../benchmarks/samples/BM-02/expected-results.json' with {type:'json'};
import {solveSpatialFrame} from '../../core/solvers/frame/solveSpatialFrame.js';
export const loadBM02=()=>structuredClone(model);
export const bm02Settings=()=>structuredClone(settings);
export function compareBM02(geometry,overrides={}){
 const result=solveSpatialFrame(geometry,{...settings,...overrides});
 const rows=Object.entries(reference.expected).map(([key,expected])=>{
  const [kind,id,...tail]=key.split('.');
  const actual=key==='totalMassKg'?result.totalMassKg:tail.reduce((a,k)=>a?.[k],(kind==='node'?result.nodeResults:result.elementResults)[id]);
  const t=reference.tolerances;
  const abs=key.includes('.displacement.')?t.displacementAbs:key.includes('.mass.')||key==='totalMassKg'?t.massAbs:t.forceMomentAbs;
  const tolerance=Math.max(abs,t.relative*Math.abs(expected)),error=Number.isFinite(actual)?Math.abs(actual-expected):null;
  return {key,expected,actual:actual??null,error,tolerance,passed:error!==null&&error<=tolerance};
 });
 const passed=rows.filter(r=>r.passed).length;
 return {id:'BM-02-SPATIAL',scope:reference.basis,recordedAt:new Date().toISOString(),passed,total:rows.length,percent:100*passed/rows.length,rows,result};
}
