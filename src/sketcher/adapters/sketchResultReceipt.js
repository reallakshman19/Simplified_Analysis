import {witnessMatchesSketch} from './sketchAnalysisInput.js';
export function resultHandoffWitness(calc){return {nodes:calc.nodes,segments:calc.segments,params:calc.params,loadCases:calc.loadCases,sketcherInput:calc.sketcherInput};}
export function projectSketchResults(sketch,calc){
 const receipt=calc.inputReceipt,w=calc.sketcherResultWitness,binding=calc.sketcherInput;
 const none=status=>({status,rows:[],receipt:receipt??null});
 if(!binding||!w)return none('NO_HANDOFF');
 if(!receipt||receipt.status!=='current'||calc.sketcherOutOfDate||calc.importPreview||receipt.sketchRevision!==binding.revision||receipt.revision!==calc.analysisRevision||receipt.method!==calc.calcMethod)return none('STALE_OR_HELD');
 if(w.sketcherInput!==binding||w.nodes!==calc.nodes||w.segments!==calc.segments||w.params!==calc.params||w.loadCases!==calc.loadCases)return none('CALC_ONLY_INPUT_CHANGED');
 if(binding.revision!==sketch.modelRevision&&!(binding.scope==='CONNECTED_SELECTION'&&witnessMatchesSketch(sketch,calc.upstreamScopeWitness,calc.verticalAxis)))return none('STALE_OR_HELD');
 const nodeIds=new Set(Object.keys(calc.nodes)),spans=new Map(calc.segments.map(s=>[s.id,s])),sketchSpans=new Map(sketch.segments.map(s=>[s.id,s]));
 const rows=[],seen=new Set(),dup=new Set();const insert=r=>{const k=r.kind+':'+r.id;if(seen.has(k)){dup.add(k);return;}seen.add(k);rows.push(r);};
 for(const r of calc.nodeResults??[]){const n=sketch.nodes[r.nodeId],c=calc.nodes[r.nodeId];if(!n||!nodeIds.has(r.nodeId)||!c?.pos?.every((v,i)=>v===n.pos[i])||!Number.isFinite(r.ratio)||r.ratio<0||!Number.isFinite(r.SE_psi)||!Number.isFinite(r.SA_psi)||r.SA_psi<=0||!['PASS','FAIL','PASSED','FAILED'].includes(String(r.result).toUpperCase()))continue;
  insert({kind:'node',id:r.nodeId,ratio:r.ratio,stress_psi:r.SE_psi,allowable_psi:r.SA_psi,status:r.result,label:'Screen ratio '+r.ratio.toFixed(3)});}
 for(const r of calc.legResults??[]){const s=sketchSpans.get(r.legId),c=spans.get(r.legId);if(!s||!c||s.startNode!==c.startNode||s.endNode!==c.endNode||!Number.isFinite(r.Sb_psi))continue;insert({kind:'member',id:r.legId,stress_psi:r.Sb_psi,status:'METHOD_RESULT',label:'Bending '+(r.Sb_psi*.006894757293168).toFixed(2)+' MPa'});}
 const unique=rows.filter(r=>!dup.has(r.kind+':'+r.id));
 return {status:unique.length?'CURRENT_METHOD_RESULTS':'NO_MAPPED_RESULTS',receipt,rows:unique,scope:receipt.scope,method:calc.activeSolver??'SCREENING',requestedMethod:receipt.method,overallStatus:calc.overallResult,caseBasis:'GC3D/branch screening diagnostic, not the selected code-stress or load-case envelope'};
}
