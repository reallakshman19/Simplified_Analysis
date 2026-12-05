import p04 from '../../../benchmarks/samples/BM-04/project.json' with {type:'json'};
import p07 from '../../../benchmarks/samples/BM-07/project.json' with {type:'json'};
import p08 from '../../../benchmarks/samples/BM-08/project.json' with {type:'json'};
import p09 from '../../../benchmarks/samples/BM-09/project.json' with {type:'json'};
import p10 from '../../../benchmarks/samples/BM-10/project.json' with {type:'json'};
import p12 from '../../../benchmarks/samples/BM-12/project.json' with {type:'json'};
import references from '../../../benchmarks/samples/specialist-expected-results.json' with {type:'json'};
import {solveSpatialFrame} from '../../core/solvers/frame/solveSpatialFrame.js';
const projects={'BM-04':p04,'BM-07':p07,'BM-08':p08,'BM-09':p09,'BM-10':p10,'BM-12':p12};
export const specialistIds=Object.keys(projects);
export const loadSpecialist=id=>structuredClone(projects[id]);
export function compareSpecialist(id,geometry,settings){
 const reference=references[id],result=solveSpatialFrame(geometry,settings);
 const rows=Object.entries(reference.expected).map(([key,expected])=>{
  const [kind,id,...tail]=key.split('.'),actual=key==='totalMassKg'?result.totalMassKg:tail.reduce((a,k)=>a?.[k],(kind==='node'?result.nodeResults:result.elementResults)?.[id]);
  const tolerance=Math.max(key.includes('displacement')?reference.tolerance.displacementAbs:reference.tolerance.abs,Math.abs(expected)*reference.tolerance.relative),error=Number.isFinite(actual)?Math.abs(actual-expected):null;
  return {key,expected,actual:actual??null,error,tolerance,passed:error!==null&&error<=tolerance};
 });const passed=rows.filter(r=>r.passed).length;
 return {id,scope:reference.basis,passed,total:rows.length,percent:100*passed/rows.length,rows,result};
}
