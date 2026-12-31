// Native CII14 rigid weight and owner pointers, independent of rounded UXML
// component mass. The type code is a raw enumeration; no material, stiffness,
// pressure, insulation multiplier, or installed COG is inferred here.
export function decodeCii14NativeRigids(sections,fields,elementCount,recordCount){
 try{
  const need=(ok,msg)=>{if(!ok)throw Error(msg);};
  need(Number.isInteger(recordCount)&&recordCount>=0,'Invalid native rigid count.');
  const e=sections.get('ELEMENTS'),r=sections.get('RIGID');
  if(!recordCount){need(!r||!r.rows.length,'Unexpected RIGID section.');return {status:'NATIVE_FIELDS_REVIEWED',rows:[],recordCount:0};}
  need(e?.rows.length===elementCount*15&&r?.rows.length===recordCount,'Native rigid record count/layout disagrees with CONTROL.');
  const rows=[],seen=new Set();
  for(let i=0;i<elementCount;i++){
   const ptr=fields(e.rows[15*i+12],6).values[1];
   need(Number.isInteger(ptr)&&ptr>=0&&ptr<=recordCount,'Invalid native rigid pointer.');
   if(!ptr)continue;
   need(!seen.has(ptr),'Rigid weight pointer is multiply owned; cannot allocate a unique body weight.');
   seen.add(ptr);
   const [weightN,typeCode]=fields(r.rows[ptr-1],2).values;
   need(weightN>=0&&Number.isInteger(typeCode)&&typeCode>=0,'Invalid native rigid body weight or type.');
   const [from,to,x,y,z]=fields(e.rows[15*i],5).values;
   const lengthMm=Math.hypot(x,y,z);
   need(Number.isInteger(from)&&Number.isInteger(to)&&from!==to&&lengthMm>0,'Invalid native rigid owner span.');
   rows.push({element:i+1,record:ptr,sourceLine:r.line+ptr,from,to,lengthMm,weightN,typeCode,dryBodyMassKg:weightN/9.80665,
    zeroWeight:weightN===0,authority:'NATIVE_DRY_BODY_WEIGHT_ONLY'});
  }
  need(seen.size===recordCount,'Unowned native rigid record.');
  return {status:'NATIVE_FIELDS_REVIEWED',recordCount,rows};
 }catch(e){return {status:'HOLD',message:String(e.message??e),rows:[]};}
}
