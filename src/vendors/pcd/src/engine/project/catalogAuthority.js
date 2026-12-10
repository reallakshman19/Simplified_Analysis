// Frozen source data is reproducible; LIVE uses only the currently resolved rows.
export const isLiveCatalog=s=>s?.catalogAuthority==='LIVE';
export function applyCatalogAuthority(settings={},liveRows=[]){
 return isLiveCatalog(settings)?{...settings,componentRows:Array.isArray(liveRows)?liveRows:[]}:settings;
}
const sourced=new Set(['SOURCE_VALUE','ENRICHED_SOURCE']);
export function clearSourceMass(meta={}){
 if(!meta.catalogRowId||!sourced.has(meta.massBasis))return meta;
 const next={...meta};
 for(const k of ['massKg','massKgPerM','massBasis','massSource','massSourceRow','massWeightKey'])delete next[k];
 return next;
}
export function liveCatalogMember(member,settings){
 if(!isLiveCatalog(settings))return member;
 const original=member.meta??{},meta={...clearSourceMass(original)};
 if(original.massOwnerSpec)meta.massOwnerSpec=clearSourceMass(original.massOwnerSpec);
 return {...member,meta};
}
export function setRackCatalogAuthority(route,authority,rows){
 if(!route||!['LIVE','FROZEN'].includes(authority))return route;
 const settings={...route.settings,catalogAuthority:authority};
 if(authority==='LIVE')delete settings.componentRows;
 else settings.componentRows=Array.isArray(rows)?JSON.parse(JSON.stringify(rows)):[];
 const geometry=authority==='LIVE'||isLiveCatalog(route.settings)?{...route.geometry,segments:(route.geometry.segments??[]).map(s=>liveCatalogMember(s,{catalogAuthority:'LIVE'}))}:route.geometry;
 return {...route,geometry,settings,revision:(route.revision??0)+1};
}
