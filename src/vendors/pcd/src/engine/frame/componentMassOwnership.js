import {resolveComponentMass} from '../props/componentMass.js';
import {parentMember} from '../adapters/memberPartition.js';
import {massForSegment} from '../props/sectionProps.js';
import {hasExplicitCenter,centerDefinition} from './physicalMemberMesh.js';
const xyz=n=>[n.x,n.y,n.z];
const length=(s,nodes)=>{const a=nodes.get(s.startNodeId),b=nodes.get(s.endNodeId);if(!a||!b)throw Error('Missing endpoint for '+s.id);const arc=s.meta?.arc;const arcLength=arc&&Array.isArray(arc.centerMm)&&Number.isFinite(arc.sweepRad)?Math.hypot(...xyz(a).map((v,i)=>v-arc.centerMm[i]))*Math.abs(arc.sweepRad):null;return s.meta?.physicalLengthMm??arcLength??Math.hypot(b.x-a.x,b.y-a.y,b.z-a.z);};
// Resolve source total once; use existing uniform developed-length allocation.
// Preserve explicit rigid parent COG, fluid and inertia ownership.
// Resolve physical-owner total independently of child ordering. A child override
// is accepted only when its scope is explicitly declared. Legacy copied totals
// are retained in the editable source and interpreted provisionally once.
export function ownerMassInput(list,representative){
 const warnings=[],id=representative.meta?.massOwnerId??representative.id;
 const m={...representative.meta};delete m.massKg;delete m.massKgPerM;
 const specifications=list.filter(s=>s.meta?.massOwnerSpec).map(s=>s.meta.massOwnerSpec);
 const specs=specifications.map(s=>JSON.stringify(Object.fromEntries(Object.entries(s).sort(([a],[b])=>a.localeCompare(b)))));
 const spec=specs.length&&new Set(specs).size===1?specifications[0]:null;
 if(specifications.length&&!spec)warnings.push(id+': conflicting owner specifications; using geometric mass estimate where available.');
 if(spec)Object.assign(m,spec);
 const allClaims=list.filter(s=>s.meta?.massScope!=='CHILD'&&(s.meta?.massKg!=null||s.meta?.massKgPerM!=null));
 const scoped=allClaims.filter(s=>s.meta?.massScope==='OWNER'),claims=scoped.length?scoped:allClaims;
 if(scoped.length&&allClaims.some(s=>s.meta?.massScope!=='OWNER'))warnings.push(id+': explicit owner edit supersedes unscoped legacy inputs.');
 if(claims.length){
  const values=claims.map(s=>[s.meta.massKg??null,s.meta.massKgPerM??null]);
  const distinct=new Set(values.map(v=>JSON.stringify(v)));
  if((!spec||scoped.length)&&distinct.size===1&&values[0].filter(v=>v!==null).length===1){
   delete m.massKg;delete m.massKgPerM;
   if(scoped.length)Object.assign(m,{massBasis:'USER_OVERRIDE',massSource:null,massSourceRow:null,massWeightKey:null});
   const [total,rate]=values[0];if(total!==null)m.massKg=total;else m.massKgPerM=rate;
   if(claims.some(s=>s.meta.massScope!=='OWNER'))warnings.push(id+': unscoped mass input interpreted once as physical owner mass; select owner or child scope to confirm.');
  }else if(spec&&distinct.size===1&&values[0][0]===(spec.massKg??null)&&values[0][1]===(spec.massKgPerM??null)){
   if(claims.some(s=>s.meta.massScope!=='OWNER'))warnings.push(id+': copied owner mass input ignored on subdivisions; confirm mass scope.');
  }else warnings.push(id+': conflicting mass totals/rates retained in source; existing owner specification or geometric estimate used, not summed.');
 }
 return {meta:m,warnings};
}

export function resolveOwnedMasses(members,nodes,settings={}){
 const groups=new Map(),out=new Map(),warnings=[];let incomplete=false;
 for(const s of members){const key=s.meta?.massOwnerId??'member:'+s.id;if(!groups.has(key))groups.set(key,[]);groups.get(key).push(s);}
 for(const [key,list] of groups){
  if(list.length===1&&!list[0].meta?.massOwnerSpec){out.set(list[0].id,{mass:resolveComponentMass(list[0],settings.componentRows??[]),meta:{}});continue;}
  if(list.some(s=>s.meta?.ownerEditConflict)){incomplete=true;warnings.push(key+': conflicting physical owner edits, original mass basis retained.');}
  const sorted=[...list].sort((a,b)=>Number(!!a.meta?.branch)-Number(!!b.meta?.branch)||String(a.id).localeCompare(String(b.id))),rep=sorted[0],parent=parentMember(rep),input=ownerMassInput(list,parent),owner={...parent,meta:input.meta};
  warnings.push(...input.warnings);incomplete ||= input.warnings.length>0;
  const resolved=resolveComponentMass(owner,settings.componentRows??[]),ls=list.map(s=>length(s,nodes)),total=ls.reduce((a,b)=>a+b,0);
  if(!(total>0&&Number.isFinite(total)))throw Error('Invalid physical owner length '+key);
  const sameSource=list.every(s=>s.meta?.sourceSegmentId===rep.meta?.sourceSegmentId&&!s.meta?.branch),explicit=hasExplicitCenter(owner.meta),flexible=list.every(s=>s.type!=='RIGID'&&s.meta?.rigid!==true);
  if(resolved.massKg!=null&&list.length>1&&!explicit)warnings.push(key+': source dry total allocated once using existing uniform developed-length mass basis.');
  const rigid=list.every(s=>(s.type==='RIGID'||s.meta?.rigid===true)&&s.meta?.sourceSegmentId===rep.meta?.sourceSegmentId);
  const a=nodes.get(rep.meta?.sourceStartNodeId),b=nodes.get(rep.meta?.sourceEndNodeId);let center=null;
  if(rigid&&a&&b){
   const suppliedCenter=centerDefinition(owner,xyz(b).map((v,i)=>v-xyz(a)[i]),settings),f=suppliedCenter?.fraction??settings.rigidMassCenterFraction??.5,off=suppliedCenter?.offset??[0,0,0];
   if(!Number.isFinite(f)||f<0||f>1||!Array.isArray(off)||off.length!==3||!off.every(Number.isFinite))throw Error('Invalid rigid owner COG '+key);
   center=xyz(a).map((v,i)=>v+(xyz(b)[i]-v)*f+off[i]);
  }
  let ownerCenter=null,chosen=null,dry=null;
  if(flexible&&explicit&&sameSource&&a&&b&&list.every(s=>Array.isArray(s.meta?.sourceInterval))){
   ownerCenter=centerDefinition(owner,xyz(b).map((v,i)=>v-xyz(a)[i]),settings);
   chosen=list.find(s=>ownerCenter.fraction>=s.meta.sourceInterval[0]&&(ownerCenter.fraction<s.meta.sourceInterval[1]||ownerCenter.fraction===1&&s.meta.sourceInterval[1]===1));
   if(chosen)dry=resolved.massKg??(resolved.massKgPerM!=null?resolved.massKgPerM*total/1000:list.reduce((sum,s,i)=>sum+massForSegment(s,ls[i],settings).steelKg,0));
  }
  if(flexible&&explicit&&!chosen){incomplete=true;warnings.push(key+': COG across multiple physical source members is ambiguous; distributed mass retained with warning.');}
  list.forEach((s,i)=>{
   const f=ls[i]/total,meta={},override=s.meta?.massScope==='CHILD'&&(s.meta?.massKg!=null||s.meta?.massKgPerM!=null);
   if(center){
    if(!override){const a=xyz(nodes.get(s.startNodeId));meta.massCenter=undefined;meta.massCenterFraction=0;meta.massCenterOffsetMm=center.map((v,j)=>v-a[j]);}
    // Dry child mass scope cannot transfer ownership of the parent's fluid or inertia.
    for(const k of ['fluidVolumeMm3','fluidMassKg'])if(Number.isFinite(owner.meta[k]))meta[k]=owner.meta[k]*f;
    if(Array.isArray(owner.meta.inertiaKgMm2))meta.inertiaKgMm2=owner.meta.inertiaKgMm2.map(v=>v*f);
    if(override&&hasExplicitCenter(s.meta)&&(owner.meta.fluidMassKg>0||owner.meta.fluidVolumeMm3>0)){incomplete=true;warnings.push(s.id+': child dry COG and allocated fluid share use one resultant centre; separate fluid COG is not established.');}
   }
   if(flexible&&explicit&&!override){Object.assign(meta,{massCenter:undefined,massCenterFraction:undefined,massCenterOffsetMm:undefined,inertiaKgMm2:undefined});if(chosen===s){const [lo,hi]=s.meta.sourceInterval;Object.assign(meta,{massCenterFraction:(ownerCenter.fraction-lo)/(hi-lo),massCenterOffsetMm:ownerCenter.offset,inertiaKgMm2:ownerCenter.inertia});}}
   const mass=override?resolveComponentMass(s,settings.componentRows??[]):chosen?{...resolved,massKg:chosen===s?dry:0,massKgPerM:null}:{...resolved,massKg:resolved.massKg==null?null:resolved.massKg*f};
   if(override)warnings.push(s.id+': explicit child mass overrides allocated owner share.');
   out.set(s.id,{mass,meta});
  });
 }
 return {byMember:out,warnings,incomplete};
}
