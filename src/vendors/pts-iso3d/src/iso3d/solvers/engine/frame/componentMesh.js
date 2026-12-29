import {resolveSourceMember,applyOwnedMemberMass} from '../project/resolvedSourceMember.js';
import {projectPhysicalSections} from './physicalResultProjection.js';
import {resolveOwnedMasses} from './componentMassOwnership.js';
import {compileStraightPhysicalMember,centerDefinition,hasExplicitCenter,sanitizePhysicalOptions} from './physicalMemberMesh.js';
import {massForSegment} from '../props/sectionProps.js';
import {fittingContext,resolveFittingProperties,applyFittingResolution} from '../project/resolvedFittingProperties.js';
import { cross,dot } from './stiffness3d.js';
import {resolveContactSpecs} from './contactSpecs.js';
const vec=v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite);
const sub=(a,b)=>a.map((v,i)=>v-b[i]);
const add=(a,b)=>a.map((v,i)=>v+b[i]);
const mul=(a,s)=>a.map(v=>v*s);
const norm=v=>Math.hypot(...v);
const xyz=n=>[n.x,n.y,n.z];
const point=(id,p,meta={})=>({id,x:p[0],y:p[1],z:p[2],restraint:'FREE',meta});
export function prepareComponentMesh(geometry,settings={}){
 const nodes=(geometry.nodes??[]).map(n=>({...n,meta:{...n.meta}})),segments=[],sourceSegments=[],map={},warnings=[];
 let incompleteMass=false,incompleteFitting=false;
 const byId=new Map(nodes.map(n=>[n.id,n])),ids=new Set((geometry.segments??[]).map(s=>s.id));
 const reserve=(id,set)=>{if(set.has(id))throw Error('Generated mesh ID conflicts with source ID: '+id);set.add(id);return id;};
 const nodeIds=new Set(byId.keys());
 const makeNode=(id,p)=>{reserve(id,nodeIds);const n=point(id,p);nodes.push(n);byId.set(id,n);return id;};
 const makeMember=id=>reserve(id,ids);
 const addMass=(id,m)=>{const n=byId.get(id);n.meta={...n.meta,componentPointMasses:[...(n.meta?.componentPointMasses??[]),m]};};
 const nativeRequested=settings.arcFormulation==='native';
 const nativeStatic=nativeRequested&&!settings.modalAnalysis&&!settings.responseSpectrum&&!settings.incrementalContact&&!settings.contactLoadStages&&!settings.frozenContactStates&&!(settings.contactLoadPath&&settings.contactLoadPath!=='SINGLE_INCREMENT')&&!resolveContactSpecs(nodes,settings).length&&!settings.wind&&!settings.pressureSurfaces?.length;
 const originals=(geometry.segments??[]).map(source=>{
  const resolved=resolveSourceMember(source,settings,byId),original=resolved.member;
  sourceSegments.push(original);warnings.push(...resolved.warnings);
  const a=byId.get(original.startNodeId),b=byId.get(original.endNodeId),safe=a&&b?sanitizePhysicalOptions(original,a,b,settings):{member:original,warnings:[],partial:false};
  warnings.push(...safe.warnings);incompleteMass ||= safe.partial;
  incompleteMass ||= original.meta?.useCatalogSection===true&&original.meta.sectionSource?.basis!=='CATALOG_PIPE_SECTION';return safe.member;
 });
 const context=fittingContext({...geometry,segments:originals},settings),owned=resolveOwnedMasses(originals,byId,settings);warnings.push(...owned.warnings);incompleteMass ||= owned.incomplete===true;
 for(const original of originals){
  const entry=owned.byMember.get(original.id),{mass}=entry;
  warnings.push(...mass.warnings);
  incompleteMass ||= mass.basis==='UNAVAILABLE';
  const source=applyOwnedMemberMass(original,entry),a=byId.get(source.startNodeId),b=byId.get(source.endNodeId);
  if(!a||!b)throw Error('Missing endpoint for '+source.id);
  const fitting=resolveFittingProperties(source,a,b,settings,context),s=applyFittingResolution(source,fitting),meta=s.meta,type=s.type;
  warnings.push(...fitting.warnings.map(w=>s.id+': '+w));incompleteFitting ||= fitting.automaticUnavailable;
  const arc=meta.arc;
  if(arc){
   if(!['BEND','ELBOW','ARC','PIPE'].includes(type))throw Error('Arc geometry is not a bend on '+s.id);
   if(!vec(arc.centerMm)||!vec(arc.normal)||!Number.isFinite(arc.sweepRad)||Math.abs(arc.sweepRad)<1e-8||Math.abs(arc.sweepRad)>=2*Math.PI)throw Error('Invalid circular arc on '+s.id);
   const c=arc.centerMm,n=mul(arc.normal,1/norm(arc.normal)),u=sub(xyz(a),c),R=norm(u),v=cross(n,u);
   if(!Number.isFinite(R)||!(R>0)||!vec(n)||Math.abs(dot(n,u))>1e-7*R)throw Error('Invalid arc plane on '+s.id);
   const at=t=>add(c,add(mul(u,Math.cos(t*arc.sweepRad)),mul(v,Math.sin(t*arc.sweepRad))));
   if(norm(sub(at(1),xyz(b)))>Math.max(1e-5,R*1e-7))throw Error('Arc end does not agree with centre, axis and sweep on '+s.id);
   const maxAngle=meta.arcMaxAngleDeg??settings.arcMaxAngleDeg??5;
   if(!Number.isFinite(maxAngle)||maxAngle<=0||maxAngle>45)throw Error('Arc mesh angle must be in (0,45] degrees.');
   const native=nativeStatic&&!meta.wind&&!meta.rigid;
   if(nativeRequested&&!native)warnings.push(s.id+': native static arc not applicable to this load definition; existing chord formulation retained.');
   const count=native?1:Math.max(2,Math.ceil(Math.abs(arc.sweepRad)*180/Math.PI/maxAngle));
   if(count>4096)throw Error('Arc mesh exceeds 4096 members; increase mesh angle.');
   const factor=fitting.scalarFlexibility,df=fitting.factors??undefined,sif=fitting.scalarSif;
   const lengthMm=R*Math.abs(arc.sweepRad);
   if(meta.rigidEndOffsetsMm?.some(v=>v!==0)){warnings.push(s.id+': rigid end offsets on curved members not represented; arc retained.');incompleteMass=true;}
   let center=null;if(hasExplicitCenter(meta)){const f=meta.massCenter?.positionFraction??meta.massCenterFraction??settings.rigidMassCenterFraction??.5,tangent=mul(cross(n,sub(at(f),c)),Math.sign(arc.sweepRad));center=centerDefinition({...s,meta:{...meta,localPlaneNormal:n}},tangent,settings);}
   const cuts=[...Array.from({length:count+1},(_,i)=>i/count),...(center?[center.fraction]:[])].sort((a,b)=>a-b).filter((t,i,a)=>i===0||t-a[i-1]>1e-12);
   const nodesAt=cuts.map((t,i)=>i===0?s.startNodeId:i===cuts.length-1?s.endNodeId:makeNode(s.id+'::arc-node:'+i,at(t)));
   const centerMass=center?massForSegment(s,lengthMm,settings):null,dry=centerMass?.steelKg??0;
   if(center)addMass(nodesAt[cuts.findIndex(t=>Math.abs(t-center.fraction)<=1e-12)],{id:s.id,massKg:dry,offsetMm:center.offset,inertiaKgMm2:center.inertia,source:mass.source,basis:mass.basis});
   const children=[],stations=[];
   for(let i=1;i<cuts.length;i++){
    const fraction=cuts[i]-cuts[i-1],id=makeMember(s.id+'::arc:'+i);
    const m={...meta,arc:undefined,nativeArc:native?{centerMm:c,normal:n,sweepRad:arc.sweepRad*fraction}:undefined,...(native?{sourceMemberId:meta.sourceMemberId??s.id}:{}),localPlaneNormal:n,bendFactors:df,bendingFlexibility:factor,bendingStressFactor:sif,physicalLengthMm:lengthMm*fraction,massCenter:undefined,massCenterFraction:undefined,massCenterOffsetMm:undefined,inertiaKgMm2:undefined};
    if(center){m.massKg=0;m.dryMassUnavailable=centerMass?.dryMassKnown===false;delete m.massKgPerM;}else if(meta.massKg!=null)m.massKg=meta.massKg*fraction;
    segments.push({...s,id,startNodeId:nodesAt[i-1],endNodeId:nodesAt[i],type:'PIPE',meta:m});children.push(id);stations.push({childId:id,startMm:lengthMm*cuts[i-1],endMm:lengthMm*cuts[i],reversed:false,kind:'ELASTIC'});
   }
   map[s.id]={children,stations,kind:'CIRCULAR_ARC_MESH',formulation:native?'NATIVE_CIRCULAR_FLEXIBILITY':'CHORD_MESH',radiusMm:R,sweepRad:arc.sweepRad,lengthMm,pointMassKg:dry,meshAngleDeg:Math.abs(arc.sweepRad)*180/Math.PI/count,directionalFactors:df??null,fittingResolution:fitting};
  }else{
   if(['ELBOW','BEND','ARC','TEE','OLET','VALVE','FLANGE'].includes(type)&&meta.rigid!==true&&!original.meta?.bendingFlexibility&&!original.meta?.stiffnessFactor)warnings.push(s.id+': '+type+' represented by straight-member section stiffness; supply component geometry or sourced stiffness data.');
   const physical=compileStraightPhysicalMember(s,a,b,settings,makeNode,makeMember,addMass);
   if(physical){segments.push(...physical.children);map[s.id]={...physical,children:physical.children.map(c=>c.id),kind:'PHYSICAL_STATION_MESH',fittingResolution:fitting};}
   else{const L=meta.physicalLengthMm??norm(sub(xyz(b),xyz(a)));segments.push(s);map[s.id]={children:[s.id],lengthMm:L,stations:[{childId:s.id,startMm:0,endMm:L,reversed:false,kind:meta.rigid===true||type==='RIGID'?'RIGID':'ELASTIC'}],kind:type==='REDUCER'?'TAPERED_MEMBER':'STRAIGHT_MEMBER',fittingResolution:fitting};}
  }
 }
 return {geometry:{...geometry,nodes,segments},pressureGeometry:{...geometry,segments:sourceSegments},map,warnings,incompleteMass,incompleteFitting};
}
export function collectComponentResults(result,map){
 const records={};
 for(const [id,m] of Object.entries(map)){
  const children=m.children.map(k=>result.elementResults[k]).filter(Boolean);
  const rigidChildren=m.children.map(k=>result.rigidResults?.[k]).filter(Boolean);
  const projection=projectPhysicalSections(result,m);
  const masses=[...children.map(e=>e.mass),...rigidChildren.map(e=>e.mass).filter(Boolean)];
  const dryUnknown=masses.some(v=>v.steelKg==null||v.dryMassKnown===false),knownDryKg=masses.reduce((s,v)=>s+(v.steelKg??0),m.pointMassKg??0),fluidKg=masses.reduce((s,v)=>s+v.fluidKg,0),insulationKg=masses.reduce((s,v)=>s+v.insKg,0);
  const massBreakdown={dryKg:dryUnknown?null:knownDryKg,knownDryKg,fluidKg,insulationKg,hasUnknownDryMass:dryUnknown,pointDryKg:m.pointMassKg??0};
  if(!children.length){if(rigidChildren.length)records[id]={...m,...projection,massBreakdown,nominalMaxEquivalentStressMPa:null,massKg:rigidChildren.reduce((sum,r)=>sum+(r.mass?.totalKg??0),0)+(m.pointMassKg??0),massBasis:rigidChildren[0].mass?.basis??null,massSource:rigidChildren[0].mass?.source??null};continue;}
  const governing=children.reduce((a,b)=>b.nominalMaxEquivalentStressMPa>a.nominalMaxEquivalentStressMPa?b:a);
  const intensified=children.reduce((a,b)=>b.intensifiedMaxEquivalentStressMPa>a.intensifiedMaxEquivalentStressMPa?b:a);
  records[id]={...m,...projection,massBreakdown,sectionSource:children[0].sectionSource??null,resolvedFittingStressMPa:m.fittingResolution?.stressFactors?intensified.intensifiedMaxEquivalentStressMPa:null,intensifiedMaxEquivalentStressMPa:intensified.intensifiedMaxEquivalentStressMPa,intensifiedGoverningMemberId:intensified.id,nominalMaxEquivalentStressMPa:governing.nominalMaxEquivalentStressMPa,governingMemberId:governing.id??m.children[children.indexOf(governing)],
    lengthMm:m.lengthMm??children.reduce((s,e)=>s+e.lengthMm,0),massKg:children.reduce((s,e)=>s+e.mass.totalKg,0)+rigidChildren.reduce((s,r)=>s+r.mass.totalKg,0)+(m.pointMassKg??0),massBasis:children[0].mass.basis,massSource:children[0].mass.source,massSourceStatus:children[0].mass.sourceStatus??null,massSourceRow:children[0].mass.sourceRow??null,massWeightKey:children[0].mass.weightKey??null,catalogRowId:children[0].mass.catalogRowId??null};
 }
 return records;
}
