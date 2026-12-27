const finite=Number.isFinite;
const value=x=>typeof x==='object'&&x!==null?x.value:x;
const sourced=(row,key,leaf)=>typeof leaf==='object'&&leaf!==null?leaf.basis==='SOURCE_VALUE':row.valueBasis?.[key]==='SOURCE_VALUE';
const catalogFamilies=new Set(['PIPE','FITTING','REDUCER','FLANGE','VALVE','OLET','GASKET','SUPPORT']);
const familyForType=type=>{const t=String(type??'').toUpperCase();return ['ELBOW','BEND','TEE'].includes(t)?'FITTING':catalogFamilies.has(t)?t:null;};
// FITTING is a family, not proof that an elbow and tee are interchangeable.
export function catalogRowMatchesMember(seg={},row={}){
 const expected=familyForType(seg.type),family=String(row.componentType??row.componentFamily??row.family??String(row.id??'').split('|')[0]).toUpperCase();
 if(expected&&catalogFamilies.has(family)&&expected!==family)return false;
 const t=String(seg.type??'').toUpperCase(),sub=String(row.subtype??String(row.id??'').split('|')[1]??'').toUpperCase();
 if(['ELBOW','BEND','TEE'].includes(t)&&/^(ELBOW|BEND|TEE)(_|$)/.test(sub))return t==='TEE'?sub.startsWith('TEE'):!sub.startsWith('TEE');
 return true;
}
export function resolveComponentMass(seg={},rows=[]){
 const meta=seg.meta??{},id=meta.catalogRowId;
 const expected=familyForType(seg.type),claimed=String(id??'').split('|')[0].toUpperCase();
 const sourceOwned=['ENRICHED_SOURCE','SOURCE_VALUE','IMPORTED_UNVERIFIED'].includes(meta.massBasis);
 const mismatch=family=>expected&&catalogFamilies.has(family)&&family!==expected;
 const unavailable=message=>({massKg:null,basis:'UNAVAILABLE',source:null,catalogRowId:id??null,warnings:[message]});
 if(mismatch(claimed)&&((meta.massKg==null&&meta.massKgPerM==null)||sourceOwned))return unavailable('Catalog component family incompatible with '+seg.id+': '+claimed+' for '+expected);
 if(sourceOwned&&id){const candidate=rows.find(r=>r.id===id);if(candidate&&!catalogRowMatchesMember(seg,candidate))return unavailable('Source-owned mass has incompatible component subtype: '+id);}
 if(meta.massKg!=null){
   if(!finite(meta.massKg)||meta.massKg<0)throw Error('Invalid explicit component mass on '+seg.id);
   return {massKg:meta.massKg,basis:sourceOwned&&meta.massSource?meta.massBasis:'USER_OVERRIDE',source:sourceOwned?meta.massSource??null:null,sourceRow:sourceOwned?meta.massSourceRow??null:null,weightKey:sourceOwned?meta.massWeightKey??null:null,catalogRowId:id??null,warnings:[...(mismatch(claimed)?['Catalog identity incompatible with '+seg.id+'; explicit user mass retained without catalog attribution.']:[]),...(meta.massBasis==='IMPORTED_UNVERIFIED'?['Imported dry mass has no original source provenance: '+seg.id]:[])]};
 }
 if(meta.massKgPerM!=null&&!sourceOwned){
  if(!finite(meta.massKgPerM)||meta.massKgPerM<0)throw Error('Invalid explicit mass per metre on '+seg.id);
  return {massKg:null,massKgPerM:meta.massKgPerM,basis:'USER_OVERRIDE',source:null,catalogRowId:id??null,warnings:mismatch(claimed)?['Catalog identity incompatible; explicit user mass rate retained.']:[]};
 }
 if(!id&&meta.detachedOwner)return unavailable('Imported component mass ownership invalidated by route edit: '+seg.id+'; explicit replacement mass or catalog required.');
 if(!id)return {massKg:null,basis:'GEOMETRIC_ESTIMATE',source:null,catalogRowId:null,warnings:[]};
 const matches=rows.filter(r=>r.id===id);
 if(matches.length!==1)return {massKg:null,basis:'UNAVAILABLE',catalogRowId:id,warnings:['Exact component mass row missing or ambiguous: '+id]};
 const row=matches[0],rowFamily=String(row.componentType??row.componentFamily??row.family??claimed).toUpperCase();
 if(!catalogRowMatchesMember(seg,row))return unavailable('Catalog component subtype or family incompatible with '+seg.id+': '+id);
 if(mismatch(rowFamily))return unavailable('Catalog source row family incompatible with '+seg.id+': '+rowFamily+' for '+expected);
 if(catalogFamilies.has(claimed)&&catalogFamilies.has(rowFamily)&&claimed!==rowFamily)return unavailable('Catalog ID and source row family disagree: '+id);
 // Pipe tables contain dry mass per unit length, never a component total.
 if(rowFamily==='PIPE'){
  const pipe=meta.pipe??{},od=pipe.od_mm??meta.od_mm??seg.diameter,wall=pipe.wall_mm??meta.wall_mm??seg.thickness;
  const sourceOd=value(row.odMm??row.dimensions?.odMm),sourceWall=value(row.wallMm??row.dimensions?.wallMm);
  if(![od,wall,sourceOd,sourceWall].every(finite)||Math.abs(od-sourceOd)>1e-6||Math.abs(wall-sourceWall)>1e-6)return unavailable('Exact PIPE row dimensions differ from modeled section or are unavailable: '+id);
  const leaf=row.weightKgPerM??row.weights?.weightKgPerM,rate=value(leaf),key='weightKgPerM';
  if((!meta.catalogWeightKey||meta.catalogWeightKey===key)&&finite(rate)&&rate>0&&sourced(row,key,leaf))return {massKg:null,massKgPerM:rate,basis:'SOURCE_VALUE',catalogRowId:id,weightKey:key,source:row.source??row.provenance?.source??null,sourceRow:row.sourceRow??row.sourceRowNumber??row.provenance?.sourceRow??null,warnings:row.catalogIdentityConflict?['Catalog identity has conflicting source fields: '+id]:[]};
  return unavailable('Source-backed dry PIPE weight per metre unavailable: '+id);
 }
 const entries=Object.entries({...row.weights,...(row.weightKg!=null?{weightKg:row.weightKg}:{})})
   .filter(([key,leaf])=>/Kg$/.test(key)&&finite(value(leaf))&&value(leaf)>0&&sourced(row,key,leaf));
 const selected=meta.catalogWeightKey?entries.find(([k])=>k===meta.catalogWeightKey):entries.length===1?entries[0]:null;
 if(!selected)return {massKg:null,basis:'UNAVAILABLE',catalogRowId:id,availableWeightKeys:entries.map(([k])=>k),warnings:['Component weight missing or multiple variants; select an exact source weight field: '+id]};
 const [weightKey,leaf]=selected;
 return {massKg:value(leaf),basis:'SOURCE_VALUE',catalogRowId:id,weightKey,source:row.source??row.provenance?.source??null,sourceRow:row.sourceRow??row.sourceRowNumber??row.provenance?.sourceRow??null,warnings:row.catalogIdentityConflict?['Catalog identity has conflicting source fields; documented later-pack row retained: '+id]:[]};
}
