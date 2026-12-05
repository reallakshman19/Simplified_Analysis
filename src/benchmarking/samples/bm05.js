import project from '../../../benchmarks/samples/BM-05/project.json' with {type:'json'};
import reference from '../../../benchmarks/samples/BM-05/expected-results.json' with {type:'json'};
import {solveEquipmentProject} from '../../core/solvers/equipment/solveEquipmentProject.js';
import {loadBM02} from './bm02.js';
export const loadBM05=()=>({geometry:loadBM02(),project:structuredClone(project)});
export function compareBM05(geometry,settings){
 const result=solveEquipmentProject(geometry,settings);
 const rows=Object.entries(reference.expected).map(([key,expected])=>{
  const [id,c,...tail]=key.split('.');
  const actual=tail.reduce((a,k)=>a?.[k],result.connections[id]?.records[c]);
  const error=Number.isFinite(actual)?Math.abs(actual-expected):null,tolerance=Math.max(reference.tolerance.abs,Math.abs(expected)*reference.tolerance.relative);
  return {key,expected,actual:actual??null,error,tolerance,passed:error!==null&&error<=tolerance};
 });
 const passed=rows.filter(x=>x.passed).length;
 return {id:reference.id,scope:reference.basis,recordedAt:new Date().toISOString(),passed,total:rows.length,percent:100*passed/rows.length,rows,result};
}
