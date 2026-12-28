// Bounded original native support laws. Import display flags never supply
// mechanical restraint authority for a unilateral face.
import {isModernFiniteHoldDown,isModernCompoundRestStop} from '../../core/geometry/adapters/uxmlPtsNativeProject.js';
const finite=Number.isFinite;
const requireValid=(ok,id)=>{if(!ok)throw Error('Unreviewed source node load, restraint or support '+id);};
const plain=(r,keys)=>r&&typeof r==='object'&&!Array.isArray(r)&&Object.keys(r).every(k=>keys.includes(k));
export function reviewedNativeSupport(anchor){
 const {id,restraint='FREE',meta={}}=anchor,p=meta.isoSupport,preset=p?.preset;
 const ordinary=['FREE','ANCHOR'].includes(restraint)||/^(GUIDE|STOP)_[XYZ]$/.test(restraint);
 requireValid(ordinary,id);
 if(restraint!=='FREE'||!p){
  requireValid(plain(meta,['isoSupport','fittingKind'])&&(!p||plain(p,['preset','tag','tangentAxis','supportCatalogId','supportLabel'])),id);
  return {contacts:[],meta:structuredClone(meta),restraint};
 }
 requireValid(plain(meta,['isoSupport','contacts','springs','sketcherSupport','fittingKind'])&&plain(p,['preset','tag','tangentAxis','supportCatalogId','supportLabel','clearances']),id);
 if(['REST_STOP','REST_GUIDE_STOP'].includes(preset)){
  requireValid(isModernCompoundRestStop(anchor),id);
  return {contacts:structuredClone(meta.contacts),meta:structuredClone(meta),restraint};
 }
 if(preset==='VERTICAL'){
  requireValid(isModernFiniteHoldDown(anchor),id);
  return {contacts:structuredClone(meta.contacts),meta:structuredClone(meta),restraint};
 }
 if(preset==='SPRING'){
  requireValid(plain(meta.springs,['z'])&&finite(meta.springs.z)&&meta.springs.z>0&&!meta.contacts&&!meta.sketcherSupport&&!p.clearances,id);
  return {contacts:[],meta:structuredClone(meta),restraint};
 }
 requireValid(['REST','REST_GUIDE'].includes(preset)&&!meta.springs&&Array.isArray(meta.contacts)&&meta.contacts.length===(preset==='REST'?1:3)&&new Set(meta.contacts.map(c=>c.id)).size===meta.contacts.length,id);
 const c=meta.contacts;requireValid(c.every(x=>plain(x,['id','nodeId','axis','sign','gapMm','frictionCoefficient','normalStiffnessNPerMm'])&&typeof x.id==='string'&&x.id&&x.nodeId===id&&['x','y','z'].includes(x.axis)&&[-1,1].includes(x.sign)&&finite(x.gapMm)&&x.gapMm>=0&&x.frictionCoefficient===0&&(!Object.hasOwn(x,'normalStiffnessNPerMm')||preset==='REST'&&finite(x.normalStiffnessNPerMm)&&x.normalStiffnessNPerMm>0)),id);
 const rest=c.filter(x=>x.axis==='z');requireValid(rest.length===1&&rest[0].sign===1,id);
 if(preset==='REST_GUIDE'){
  const side=c.filter(x=>x.axis!=='z'),axis=p.tangentAxis==='X'?'y':p.tangentAxis==='Y'?'x':null;
  requireValid(axis&&side.length===2&&side.every(x=>x.axis===axis)&&side[0].sign===-side[1].sign&&side.every(x=>x.gapMm>0),id);
 }
 requireValid(!meta.sketcherSupport||plain(meta.sketcherSupport,['restraint'])&&plain(meta.sketcherSupport.restraint,[]) ,id);
 if(p.clearances){
  requireValid(Array.isArray(p.clearances)&&p.clearances.length===(preset==='REST'?1:2),id);
  for(const row of p.clearances){
   requireValid(plain(row,['role','axis','neg','pos'])&&['rest','guide'].includes(row.role)&&['X','Y','Z'].includes(row.axis),id);
   for(const [sign,gap] of [[1,row.neg],[-1,row.pos]])requireValid(gap==='free'?!c.some(x=>x.axis===row.axis.toLowerCase()&&x.sign===sign):c.some(x=>x.axis===row.axis.toLowerCase()&&x.sign===sign&&x.gapMm===gap),id);
  }
  requireValid(new Set(p.clearances.map(r=>r.axis)).size===p.clearances.length&&p.clearances.some(r=>r.role==='rest'&&r.axis==='Z'&&r.pos==='free')&&p.clearances.every(r=>r.role==='rest'?r.axis==='Z':r.axis!=='Z'),id);
 }else requireValid(preset==='REST',id);
 return {contacts:structuredClone(c),meta:structuredClone(meta),restraint};
}
