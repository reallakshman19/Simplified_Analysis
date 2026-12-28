// Bounded original CII14 radius ownership witness for the reference path.
// Preserve raw radius and element pointer; angle/flexibility/code not inferred.
export function decodeCii14NativeBends(sections,fields,elementCount,recordCount){
 try{
  const need=(ok,msg)=>{if(!ok)throw Error(msg);};
  need(Number.isInteger(recordCount)&&recordCount>=0,'Invalid native bend count.');
  const e=sections.get('ELEMENTS'),b=sections.get('BEND');
  if(!recordCount){need(!b||!b.rows.length,'Unexpected BEND section.');return {status:'NATIVE_FIELDS_REVIEWED',rows:[]};}
  need(e?.rows.length===elementCount*15&&b?.rows.length===recordCount*3,'Native bend layout disagrees with CONTROL.');
  const rows=[],seen=new Set();
  for(let i=0;i<elementCount;i++){
   const ptr=fields(e.rows[15*i+12],6).values[0];
   need(Number.isInteger(ptr)&&ptr>=0&&ptr<=recordCount,'Invalid native bend pointer.');
   if(!ptr)continue;
   need(!seen.has(ptr),'Native bend pointer has multiple owners.');
   seen.add(ptr);
   const radiusMm=fields(b.rows[(ptr-1)*3],1).values[0];need(radiusMm>0,'Nonpositive native bend radius.');
   rows.push({element:i+1,record:ptr,radiusMm,sourceLine:b.line+(ptr-1)*3+1});
  }
  need(seen.size===recordCount,'Unowned native bend record.');
  return {status:'NATIVE_FIELDS_REVIEWED',rows};
 }catch(e){return {status:'HOLD',message:String(e.message??e),rows:[]};}
}
