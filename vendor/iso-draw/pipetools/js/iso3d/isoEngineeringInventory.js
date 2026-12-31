// Enumerate actual records rather than relying on a static list of known columns.
export function engineeringInventory(doc,config,ready,settings,iso){
  const rows=[];
  function visit(layer,owner,path,value,jump,target){
    if(value && typeof value==='object'){
      const keys=Object.keys(value);
      if(keys.length){
        for(const k of keys)visit(layer,owner,path?path+'.'+k:k,value[k],jump,target);
        return;
      }
    }
    const display=value===null?'null':value===undefined?'unset':typeof value==='object'?JSON.stringify(value):value;
    rows.push({id:rows.length,cells:[layer,owner,path,display],value:{layer,owner,path,value},readonly:true,jump,target,field:path});
  }
  for(const [sheet,key] of [['Members','segments'],['Nodes','nodes']]){
    for(const r of doc[key])visit('Stored',r.id,'',r,sheet,r.id);
    for(const r of ready.geometry[key])visit('Compiled',r.id,'',r,sheet,r.id);
  }
  if(ready.geometry.junctions)visit('Compiled','Solver','junctions',ready.geometry.junctions,'Settings','Solver');
  for(const [id,profile] of Object.entries(doc.caseInputs??{})){
    const active=['hydrotest','OPE2','operatingRange','registry'].includes(id);
    visit(active?'Stored':'Archived',id,'',profile,active?'Cases':undefined,id);
  }
  visit('Stored','Solver','',config,'Settings','Solver');
  for(const [key,v] of Object.entries(settings)){
    if(key.startsWith('bundled'))visit('Library','Solver',key,v);
  }
  for(const [key,v] of Object.entries(ready.baseSettings)){
    if(key==='contacts')for(const face of v)visit('Compiled',face.nodeId,'contact',face,'Nodes',face.nodeId);
    else visit('Compiled','Solver',key,v,key==='engineeringData'?'Cases':'Settings',key==='engineeringData'?'registry':'Solver');
  }
  // Catalog assets are read-only. Piece assignments are edited on the member.
  for(const r of [...(iso.catalog?.pipeRows??[]),...(iso.catalog?.rows??[])])
    visit('Catalog',r.id??r.rowId??'Reference','',r);
  for(const [id,c] of Object.entries(iso.job?.raw?.raw?.results?.cases??{})){
    const layer='Previous run · '+id;
    const profile=id==='HYD'?'hydrotest':id==='OPE2'?'OPE2':null;
    for(const [k,v] of Object.entries(c.effectiveSettings??{})){
      if(!['componentRows','engineeringData'].includes(k))visit(layer,id,k,v,profile?'Cases':'Settings',profile??'Solver');
    }
    for(const [key,el] of Object.entries(c.frame?.results?.elementResults??{})){
      const owner=el.sourceMemberId??key;
      for(const k of ['internalMPa','externalMPa','axialBasis']){
        if(el.pressure?.[k]!=null)visit(layer,key,'pressure.'+k,el.pressure[k],profile?'Cases':'Members',profile??owner);
      }
    }
  }
  return {cols:['Layer','Owner','Field path','Value'],rows};
}
