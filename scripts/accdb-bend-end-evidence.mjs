// Keep ACCDB declarations separate from applied factors. TYPE is on the bend
// row, not the neighbouring component or job name.
export function accdbBendEndEvidence(src){
 const rows=new Map(), owners=new Map(), uses=new Map();
 for(const el of src.sourceBundle.elementRecords){
  const pointer=el.rawAttributes?.BEND_PTR;
  if(!Number.isInteger(pointer)||pointer<=0)continue;
  uses.set(pointer,(uses.get(pointer)??0)+1);
  const key='BEND-'+el.accdbElementId;
  owners.set(key,(owners.get(key)??0)+1);
 }
 for(const row of (src.tables.INPUT_BENDS?.rows??[])){
  const matches=rows.get(row.BEND_PTR)??[];
  matches.push(row);
  rows.set(row.BEND_PTR,matches);
 }
 return new Map(src.sourceBundle.elementRecords.flatMap(el=>{
  const pointer=el.rawAttributes?.BEND_PTR;
  if(!Number.isInteger(pointer)||pointer<=0)return [];
  const matches=rows.get(pointer)??[];
  const key='BEND-'+el.accdbElementId;
  const issue=owners.get(key)!==1?'Duplicate element identity':
    uses.get(pointer)!==1?'Bend pointer is shared by multiple elements':
    matches.length>1?'Duplicate INPUT_BENDS pointer':
    matches.length===0?'No matching INPUT_BENDS row':null;
  const type=issue?null:(matches[0].TYPE??null);
  const count=[0,1,2].includes(type)?type:null;
  return [[key,{pointer,type,count,...(issue?{issue}:{})}]];
 }));
}
