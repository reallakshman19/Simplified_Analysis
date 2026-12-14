import {createRequire} from 'node:module';
import {resolve} from 'node:path';

// Reference-only read. The returned rows are never part of the worker input.
export function reviewedSustainedReference(bytes, checkout, project, inputTables){
 const bends=project.mechanicalInputs.bends.filter(b=>b.flangedEnds?.correction);
 if(!bends.length)return [];
 const load=createRequire(resolve(checkout,'package.json'));
 const MdbReader=load('mdb-reader').default;
 const database=new MdbReader(bytes);
 if(!database.getTableNames().includes('OUTPUT_COMPONENT_STRESSES'))return [];
 const output=database.getTable('OUTPUT_COMPONENT_STRESSES').getData();
 const caseNumber=project.sustainedReplay.caseNumber;
 const eligible=output.filter(r=>r.LCASE_NUM===caseNumber&&r.CASE?.trim()===('CASE '+caseNumber+' (SUS) W+P1')&&
  r.STRESS_UNITS?.trim().toUpperCase()==='MPA'&&/B31\.3\s*-\s*2022/u.test(r.PIPING_CODE??''));
 const positiveNode=(input,angle)=>{
  const m=[1,2,3].filter(k=>input['ANGLE'+k]===angle&&Number.isInteger(input['NODE'+k])&&input['NODE'+k]>0);
  return m.length===1?input['NODE'+m[0]]:null;
 };
 return bends.flatMap(b=>{
  const declared=inputTables.INPUT_BENDS.rows.filter(row=>row.BEND_PTR===b.flangedEnds.pointer);
  if(declared.length!==1)return [];
  const inlet=positiveNode(declared[0],0),mid=positiveNode(declared[0],45),outlet=Number(b.sourceNode);
  if(!inlet||!mid||!outlet||new Set([inlet,mid,outlet]).size!==3)return [];
  const rows=(from,to)=>eligible.filter(row=>(from==null||row.FROM_NODE===from)&&(to==null||row.TO_NODE===to));
  const value=(match,side)=>match.length===1&&Number.isFinite(match[0]['CODE_STRESS'+side])?match[0]['CODE_STRESS'+side]:null;
  const first=rows(inlet,mid),second=rows(mid,outlet);
  const records=[
   ['start','Inlet tangent',inlet,first,'F'],['mid-in','Midpoint, incoming',mid,first,'T'],
   ['mid-out','Midpoint, outgoing',mid,second,'F'],['end','Outlet tangent',outlet,second,'T'],
   ['straight-in','Inlet side, straight pipe',inlet,rows(null,inlet),'T'],
   ['straight-out','Outlet side, straight pipe',outlet,rows(outlet,null),'F'],
  ];
  return records.flatMap(([suffix,station,node,match,side])=>{
   if(match.length!==1)return [];
   const r=match[0],flangeSide=suffix.startsWith('straight');
   if(flangeSide&&![r['SIFIN'+side],r['SIFOUT'+side],r['SIFTORS'+side],r['SIFAXL'+side]].every(v=>v===1))return [];
   const stressMPa=value(match,side);
   return stressMPa==null?[]:[{id:b.owner+'-'+suffix,owner:b.owner,station,node,stressMPa,straight:flangeSide,
    sourceRow:{table:"OUTPUT_COMPONENT_STRESSES",caseNumber,from:r.FROM_NODE,to:r.TO_NODE,column:"CODE_STRESS"+side}}];
  });
 });
}
