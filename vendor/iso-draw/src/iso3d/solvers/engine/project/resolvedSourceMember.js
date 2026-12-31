// Resolve one source component and its inherited physical section before solver-specific assembly.
import {liveCatalogMember} from './catalogAuthority.js';
import {applyMemberCatalogSection} from '../props/catalogSection.js';
import {parentMember,sliceSection,sectionBasis} from '../adapters/memberPartition.js';
import {cross,dot} from '../flexibility/vector.js';
const vec=v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite);
const sub=(a,b)=>a.map((v,i)=>v-b[i]),mul=(a,s)=>a.map(v=>v*s),norm=v=>Math.hypot(...v),xyz=n=>[n.x,n.y,n.z];
// Main stored center-only bends as minor arcs. Derive the unique oriented
// minor-arc plane for that specific legacy contract; never override explicit arcs.
function normalizePhysicalInput(member,a,b,warnings){
 const meta={...member.meta},legacy=meta.fittingProperties;
 if(!meta.localPlaneNormal&&meta.localZDirection)meta.localPlaneNormal=meta.localZDirection;
 if(!meta.bendFactors&&legacy&&['inPlaneFlexibility','outOfPlaneFlexibility','inPlaneSif','outOfPlaneSif'].some(k=>legacy[k]!=null)){
  meta.bendFactors={flexibilityInPlane:legacy.inPlaneFlexibility,flexibilityOutOfPlane:legacy.outOfPlaneFlexibility,sifInPlane:legacy.inPlaneSif,sifOutOfPlane:legacy.outOfPlaneSif,source:legacy.source??null};
 }
 const arc=meta.arc;
 if(arc&&arc.normal==null&&arc.sweepRad==null&&vec(arc.centerMm)&&a&&b){
  const u=sub(xyz(a),arc.centerMm),v=sub(xyz(b),arc.centerMm),R=norm(u),N=cross(u,v),n=norm(N);
  if(R>0&&Math.abs(norm(v)-R)<=Math.max(1e-5,R*1e-7)&&n>1e-10*R*R){
   meta.arc={...arc,normal:mul(N,1/n),sweepRad:Math.atan2(n,dot(u,v))};
   warnings.push(member.id+': center-only legacy bend interpreted as the minor arc, matching Main convention.');
  }
 }
 return {...member,meta};
}
export function resolveSourceMember(source,settings,byId){
 const member=liveCatalogMember({...source,type:String(source.type??'PIPE').toUpperCase()},settings),interval=member.meta?.sourceInterval;
 const partitioned=interval&&member.meta?.useCatalogSection===true;
 const resolved=applyMemberCatalogSection(partitioned?parentMember(member):member,settings.componentRows??[]);
 const parent=partitioned?{...resolved.member,meta:{...resolved.member.meta,sourceSection:sectionBasis(resolved.member)}}:resolved.member;
 const sectioned=partitioned?sliceSection(parent,...interval):parent,warnings=[...resolved.warnings];
 if(sectioned.meta?.auxiliarySource?.section&&!sectioned.meta.sectionSource)sectioned.meta={...sectioned.meta,sectionSource:{basis:'DECLARED_AUXILIARY_SOURCE',...sectioned.meta.auxiliarySource.section}};
 const original=normalizePhysicalInput(sectioned,byId.get(sectioned.startNodeId),byId.get(sectioned.endNodeId),warnings);
 return {member:original,warnings};
}
export function applyOwnedMemberMass(original,entry){
 const {mass,meta:ownedMeta}=entry;
 return {...original,meta:{...original.meta,...ownedMeta,massBasis:mass.basis,massSource:mass.source,massSourceRow:mass.sourceRow??null,massWeightKey:mass.weightKey??null,catalogRowId:mass.catalogRowId,massKg:mass.massKg??undefined,massKgPerM:mass.massKgPerM??undefined}};
}
