// Geometry-only native shoe admission, distinct from reviewed solver authority.
const finite=Number.isFinite;
const only=(x,ks)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).every(k=>ks.includes(k));
export function reviewNativePtsContactShoe(a){
 const m=a?.meta,p=m?.isoSupport,c=m?.contacts?.[0];
 return a?.restraint==='FREE'&&only(m,['contacts','isoSupport','loads'])&&only(p,['preset','tag','tangentAxis','supportCatalogId','supportLabel'])&&p.preset==='FRICTION_SHOE'&&['X','Y'].includes(p.tangentAxis)&&Array.isArray(m.contacts)&&m.contacts.length===1&&only(c,['id','nodeId','axis','sign','gapMm','frictionCoefficient','normalStiffnessNPerMm','tangentialStiffnessNPerMm'])&&c.id===a.id+':shoe'&&c.nodeId===a.id&&c.axis==='z'&&[1,-1].includes(c.sign)&&finite(c.gapMm)&&c.gapMm>=0&&finite(c.frictionCoefficient)&&c.frictionCoefficient>=0&&['normalStiffnessNPerMm','tangentialStiffnessNPerMm'].every(k=>!Object.hasOwn(c,k)||finite(c[k])&&c[k]>0)&&(!Object.hasOwn(m,'loads')||only(m.loads,['x','y','z','mx','my','mz'])&&Object.values(m.loads).every(finite));
}
export function nativePtsContactLaws(node){
 const meta=node?.rawProperties?.sketcherSourceMeta??node?.meta;
 const rows=meta?.uxmlSupportRecords?.flatMap(r=>r.nativePtsContactLaws??[])??[];
 return rows.length?rows:meta?.ptsNativeAnchor?.meta?.contacts??[];
}
export const sourceReactionLabel=c=>[1,-1].includes(c.sign)&&['x','y','z'].includes(c.axis)?(c.bilateral?'±':c.sign>0?'+':'−')+c.axis.toUpperCase():'Direction unresolved';
