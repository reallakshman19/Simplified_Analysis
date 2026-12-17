import {createRequire} from 'node:module';
import {resolve} from 'node:path';
const unit=v=>String(v??'').toUpperCase().replace(/[.\s·-]/gu,'');
const axis=([x,y,z])=>[x,-z,y];

// Case- and unit-checked witnesses, never solver inputs.
export function reviewedCaseOutputReference(bytes,checkout,review){
 const require=createRequire(resolve(checkout,'package.json'));
 const db=new (require('mdb-reader').default)(bytes), names=new Set(db.getTableNames());
 const expression='CASE '+review.caseNumber+' (SUS) '+review.expression;
 function read(table){
  if(!names.has(table))return {state:'missing-table',count:0,rows:[]};
  try{
   const rows=db.getTable(table).getData().filter(r=>r.LCASE_NUM===review.caseNumber&&r.CASE?.trim()===expression);
   return {state:rows.length?'available':'no-case-rows',count:rows.length,rows};
  }catch{return {state:'unreadable',count:0,rows:[]};}
 }
 function capture(info,field,key,units,sign){
  const rows=info.rows.flatMap(r=>{
   const value=[...'XYZ'].map(k=>r[field+k]);
   return Number.isSafeInteger(r.NODE)&&r.NODE>0&&unit(r[key])===units&&value.every(Number.isFinite)
    ?[{id:String(r.NODE),value:axis(value).map(x=>x*sign)}]:[];
  });
  return {state:info.state,count:info.count,rows};
 }
 const support=read('OUTPUT_RESTRAINTS_SUMMARY'), disp=read('OUTPUT_DISPLACEMENTS'), nozzle=read('OUTPUT_EQUIPMENT');
 const stress=read('OUTPUT_COMPONENT_STRESSES');
 return {force:capture(support,'F','FUNITS','N',-1),moment:capture(support,'M','MUNITS','NM',-1),
  displacement:capture(disp,'D','DUNITS','MM',1),nozzle:{state:nozzle.state,count:nozzle.count},
  stress:{state:stress.state,count:stress.count}};
}
