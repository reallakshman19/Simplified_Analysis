// Native v14 uses two 5-field rows per reducer, owned by the element row-15
// reducer pointer. Retain the original directed outlet annulus and auxiliaries.
export function decodeCii14NativeReducers(sections,fields,elementCount,recordCount){
 try{
  const need=(ok,msg)=>{if(!ok)throw Error(msg);};
  need(Number.isInteger(recordCount)&&recordCount>=0,'Invalid native reducer count.');
  const e=sections.get('ELEMENTS'),r=sections.get('REDUCERS');
  if(!recordCount){need(!r||!r.rows.length,'Unexpected REDUCERS section.');return {status:'NATIVE_FIELDS_REVIEWED',rows:[]};}
  need(e?.rows.length===elementCount*15&&r?.rows.length===recordCount*2,'Native reducer layout disagrees with CONTROL.');
  const rows=[],seen=new Set();for(let i=0;i<elementCount;i++){
   const ptr=fields(e.rows[i*15+14],3).values[0];need(Number.isInteger(ptr)&&ptr>=0&&ptr<=recordCount,'Invalid native reducer pointer.');if(!ptr)continue;
   need(!seen.has(ptr),'Native reducer pointer has multiple owners.');seen.add(ptr);
   const a=fields(r.rows[(ptr-1)*2],5).values,b=fields(r.rows[(ptr-1)*2+1],5).values;
   need(a[0]>2*a[1]&&a[1]>0&&a[2]>=0&&a[2]<180,'Invalid native outlet annulus or declared angle.');
   const [from,to]=fields(e.rows[i*15],2).values;
   rows.push({element:i+1,record:ptr,from,to,sourceLine:r.line+(ptr-1)*2+1,outletOdMm:a[0],outletWallMm:a[1],alphaRawDegrees:a[2],knuckleRadiiMm:a.slice(3),additionalRaw:b,authority:a.slice(3).some(x=>x!==0)||b.some(x=>x!==0)?'NATIVE_REDUCER_AUXILIARY_REVIEW_REQUIRED':'NATIVE_DIRECTED_OUTLET_ANNULUS_ONLY'});
  }
  need(seen.size===recordCount,'Unowned native reducer row.');return {status:'NATIVE_FIELDS_REVIEWED',rows};
 }catch(e){return {status:'HOLD',message:String(e.message??e),rows:[]};}
}
