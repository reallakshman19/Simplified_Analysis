import {projectContactResults} from './supportResultProjection.js';

// A rate-independent, already accepted quasistatic equilibrium is a valid
// zero-increment continuation at EXACTLY identical effective inputs.
// Use no force/displacement threshold; non-JSON inputs fall back to solving.
export function exactContactInputKey(settings){
 try{
  return JSON.stringify(settings,(_,v)=>{
   if(typeof v==='number'&&!Number.isFinite(v)||typeof v==='function'||typeof v==='symbol'||typeof v==='bigint')throw Error('Nonportable input');
   if(v&&typeof v==='object'&&!Array.isArray(v)&&Object.getPrototypeOf(v)!==Object.prototype&&Object.getPrototypeOf(v)!==null)throw Error('Nonportable input');
   // JSON normally conflates explicit undefined with missing; decline reuse.
   if(v===undefined)throw Error('Undefined input');
   return v;
  });
 }catch{return null;}
}
export function unchangedContactIncrement(previous,mapped){
 const r=previous?.results,old=r?.contact?.records;
 if(previous?.status!=='CALCULATED'||!r.contact.converged||r.contact.history!=null||r.contactHistory!=null||
  !Array.isArray(old)||!old.length||old.length!==mapped.length)return null;
 const byId=new Map(mapped.map(c=>[c.id,c]));
 // Limit this continuation to finite tangential spring/slider records.
 // Other support formulations use their normal solution path.
 if(old.some(c=>!byId.has(c.id)||c.nodeId!==byId.get(c.id).nodeId||
  !Number.isFinite(c.tangentialStiffnessNPerMm)||c.tangentialStiffnessNPerMm<=0||
  !Array.isArray(c.slipMm)||!Array.isArray(c.slipGlobalMm)||
  !['OPEN','STICK','SLIP','NORMAL'].includes(c.mode)))return null;
 const records=old.map(c=>({...c,referenceDisplacementMm:[...byId.get(c.id).referenceDisplacementMm],
  slipMm:c.slipMm.map(()=>0),slipGlobalMm:c.slipGlobalMm.map(()=>0)}));
 const projection=projectContactResults(records),group=new Map();
 for(const c of records){if(!group.has(c.nodeId))group.set(c.nodeId,[]);group.get(c.nodeId).push(c);}
 const nodeResults=Object.fromEntries(Object.entries(r.nodeResults).map(([id,n])=>[id,{...n,contacts:group.get(id)??[]}]));
 const statistics={...r.solverStatistics,resultBasis:'UNCHANGED_ACCEPTED_EQUILIBRIUM',
  factorizations:0,reusedFactorizations:0,linearSolves:0,evictions:0,stepCounts:{factorizations:0,reusedFactorizations:0,linearSolves:0}};
 delete statistics.linearRefinement;
 const {executionProfile,...rest}=r;
 return {...previous,residualMetrics:{...previous.residualMetrics,contact:projection.residual},
  results:{...rest,nodeResults,contact:{...r.contact,records,iterations:0,resultBasis:'UNCHANGED_ACCEPTED_EQUILIBRIUM'},
   contactResults:projection.results,contactSpringEnergyNmm:projection.springEnergyNmm,solverStatistics:statistics}};
}
