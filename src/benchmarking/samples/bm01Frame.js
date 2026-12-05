import reference from '../../../benchmarks/samples/BM-01/frame-reference.json' with {type:'json'};
import {solvePlanarFrame} from '../../core/solvers/frame/solvePlanarFrame.js';
export function compareBM01Frame(geometry,settings={}){
 const result=solvePlanarFrame(geometry,{tInstall:100,tOperate:300,...settings});
 const rows=Object.entries(reference.expected).map(([key,expected])=>{
  const [kind,id,field]=key.split('.');
  const actual=(kind==='element'?result.elementResults:result.nodeResults)[id]?.[field];
  const error=Number.isFinite(actual)?Math.abs(actual-expected):null;
  const tolerance=Math.max(reference.tolerance.abs,reference.tolerance.rel*Math.abs(expected));
  return {key,expected,actual:actual??null,error,tolerance,passed:error!==null&&error<=tolerance};
 });
 const passed=rows.filter(r=>r.passed).length;
 return {id:'BM-01-FRAME',scope:reference.basis,recordedAt:new Date().toISOString(),passed,total:rows.length,percent:100*passed/rows.length,rows,result};
}
