import {reviewAuthoredPtsInline} from './uxmlPtsNativeInlineReview.js';
import {reviewNativePtsContactShoe} from './uxmlPtsNativeContactReview.js';
import {reviewNativePtsSideLaw} from './uxmlPtsNativeSideLaw.js';
// The PTS "ISO project UXML" is a distinct, lossless editor format. Its
// anchors are XYZ arrays and members have direct endpoint IDs, unlike the
// public piping-adapter exchange. Geometry-only review is kept separate
// from solver authority; never treat the sample's catalogue mass or
// MEMBRANE_ONLY pressure as another default native basis.
const finite=Number.isFinite,vec=v=>Array.isArray(v)&&v.length===3&&v.every(finite);
const sub=(a,b)=>a.map((v,i)=>v-b[i]),norm=v=>Math.hypot(...v),dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const need=(ok,m)=>{if(!ok)throw Error('PTS native project review: '+m);};
const id=v=>typeof v==='string'&&v.length>0&&!['__proto__','prototype','constructor'].includes(v);
const unique=(rows)=>Array.isArray(rows)&&rows.every(r=>id(r?.id))&&new Set(rows.map(r=>r.id)).size===rows.length;
// Modern authored hold-down with two distinct positive gaps and finite
// equal normal rates. No canonical imported friction or bilateral law.
export function isModernFiniteHoldDown(a){
 const m=a?.meta,p=m?.isoSupport,c=m?.contacts,r=p?.clearances?.[0];
 const plain=(x,keys)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).every(k=>keys.includes(k));
 return a?.restraint==='FREE'&&plain(m,['isoSupport','contacts','sketcherSupport','fittingKind'])&&plain(p,['preset','tag','tangentAxis','supportCatalogId','supportLabel','clearances'])&&p.preset==='VERTICAL'&&['X','Y','Z'].includes(p.tangentAxis)&&Array.isArray(p.clearances)&&p.clearances.length===1&&plain(r,['role','axis','neg','pos'])&&r.role==='rest'&&r.axis==='Z'&&finite(r.neg)&&r.neg>0&&finite(r.pos)&&r.pos>0&&
  (!m.sketcherSupport||plain(m.sketcherSupport,['restraint'])&&plain(m.sketcherSupport.restraint,[]))&&unique(c)&&c.length===2&&c.every(x=>plain(x,['id','nodeId','axis','sign','gapMm','frictionCoefficient','normalStiffnessNPerMm'])&&x.nodeId===a.id&&x.axis==='z'&&[-1,1].includes(x.sign)&&x.id===a.id+':Z:'+(-x.sign)&&x.gapMm===(x.sign===1?r.neg:r.pos)&&x.frictionCoefficient===0&&finite(x.normalStiffnessNPerMm)&&x.normalStiffnessNPerMm>0)&&c[0].sign===-c[1].sign&&c[0].normalStiffnessNPerMm===c[1].normalStiffnessNPerMm;
}
// Explicit modern friction shoe, upper (-Z) normal. The complete raw
// law and optional signed source load remain in the immutable anchor.
export function isModernFiniteFrictionShoe(a){
 const m=a?.meta,p=m?.isoSupport,c=m?.contacts?.[0],only=(x,ks)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).every(k=>ks.includes(k));
 return a?.restraint==='FREE'&&only(m,['contacts','isoSupport','loads'])&&only(p,['preset','tag','tangentAxis','supportCatalogId','supportLabel'])&&p.preset==='FRICTION_SHOE'&&['X','Y'].includes(p.tangentAxis)&&Array.isArray(m.contacts)&&m.contacts.length===1&&only(c,['id','nodeId','axis','sign','gapMm','frictionCoefficient','normalStiffnessNPerMm','tangentialStiffnessNPerMm'])&&c.id===a.id+':shoe'&&c.nodeId===a.id&&c.axis==='z'&&c.sign===-1&&finite(c.gapMm)&&c.gapMm>=0&&c.gapMm<=100&&finite(c.frictionCoefficient)&&c.frictionCoefficient>0&&c.frictionCoefficient<=1&&finite(c.normalStiffnessNPerMm)&&c.normalStiffnessNPerMm>0&&c.normalStiffnessNPerMm<=1e6&&finite(c.tangentialStiffnessNPerMm)&&c.tangentialStiffnessNPerMm>0&&c.tangentialStiffnessNPerMm<=1e6&&(!Object.hasOwn(m,'loads')||only(m.loads,['x','y','z','mx','my','mz'])&&Object.values(m.loads).every(v=>finite(v)&&Math.abs(v)<=1e6));
}
// Modern frictionless compound with explicit strictly positive side
// gaps, a +Z rest and cardinal axial stop. No inferred side or stiffness.
export function isModernCompoundRestStop(a){
 const m=a?.meta,p=m?.isoSupport,c=m?.contacts,r=p?.clearances,only=(x,ks)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).every(k=>ks.includes(k));
 if(a?.restraint!=='FREE'||!only(m,['contacts','isoSupport','sketcherSupport','fittingKind'])||!only(p,['preset','tag','tangentAxis','supportCatalogId','supportLabel','clearances'])||!['REST_STOP','REST_GUIDE_STOP'].includes(p.preset)||!['X','Y'].includes(p.tangentAxis)||!Array.isArray(r)||!unique(c)||!only(m.sketcherSupport,['restraint'])||!only(m.sketcherSupport.restraint,[]))return false;
 const spec=[['rest','Z'],...(p.preset==='REST_GUIDE_STOP'?[['guide',p.tangentAxis==='X'?'Y':'X']]:[]),['stop',p.tangentAxis]];
 if(r.length!==spec.length||c.length!==2*spec.length-1)return false;
 return spec.every(([role,axis],i)=>{
  const q=r[i];if(!only(q,['role','axis','neg','pos'])||q.role!==role||q.axis!==axis||!finite(q.neg)||q.neg<=0||(role==='rest'?q.pos!=='free':!finite(q.pos)||q.pos<=0))return false;
  return [[1,q.neg],[-1,q.pos]].every(([sign,gap])=>gap==='free'? !c.some(x=>x.axis===axis.toLowerCase()&&x.sign===sign):c.some(x=>only(x,['id','nodeId','axis','sign','gapMm','frictionCoefficient'])&&x.id===a.id+':'+axis+':'+(-sign)&&x.nodeId===a.id&&x.axis===axis.toLowerCase()&&x.sign===sign&&x.gapMm===gap&&x.frictionCoefficient===0));
 });
}
export const isPtsNativeProject=g=>g?.adapter?.kind==='ISO3D_ROUNDTRIP_ADAPTER';
export const PTS_NATIVE_PROJECT_HOLD='Original PTS native project: physical solver, catalogue mass and pressure/thermal/support law equivalence require independent review. Geometry only.';
export function readPtsNativeProject(g,rawText){
 const state=g.adapter?.isoDocState;
 need(g.header?.source==='pipetools-iso3d-sketch/v1'&&state?.schema===g.header.source&&g.header.unit==='mm'&&state.unit==='mm'&&g.units?.coordinates==='MM'&&g.units?.length==='MM','unknown native project schema or units.');
 const contactReview=g.header.purpose==='geometry-review-only'&&g.diagnostics?.length>0&&g.diagnostics.every(d=>d.code==='UXML_CONTACT_UNSUPPORTED'&&d.severity==='warning'&&typeof d.message==='string');
 need(!g.sources?.length&&!g.lossContract?.length&&(!g.diagnostics?.length||contactReview),'review-only source archives or loss contracts need the original source workflow.');
 const reviewDiagnostics=contactReview?g.diagnostics.map(d=>({severity:'warn',code:d.code,message:d.message})):[];
 need(unique(g.anchors)&&unique(g.segments)&&unique(g.components)&&unique(g.supports)&&unique(g.ports)&&g.anchors.length>1&&g.anchors.length<=10000&&g.segments.length>0&&g.segments.length<=10000,'missing/duplicate IDs or excessive native geometry.');
 const nodes=Object.fromEntries(g.anchors.map(a=>{
  need(vec(a.point),'invalid XYZ at '+a.id);return [a.id,{pos:[...a.point],type:'free',meta:{sketcherType:'free',sourceRoles:[],ptsNativeAnchor:structuredClone(a)}}];
 }));
 const components=new Map(g.components.map(c=>[c.id,c])),anchors=new Map(g.anchors.map(a=>[a.id,a])),supports=new Map(),segments=[],records=[];
 const used=new Map(),portIndex=new Map(g.ports.map(r=>[r.id,r]));
 const valveEnds=new Set(g.segments.filter(s=>s.type==='VALVE').flatMap(s=>[s.startAnchorId,s.endAnchorId]));
 for(const s of g.segments){
  const c=components.get(s.componentId),a=nodes[s.startAnchorId]?.pos,b=nodes[s.endAnchorId]?.pos,m=s.meta??{};
  need(s.componentId===s.id&&c?.id===s.id&&c.type===s.type&&['PIPE','ELBOW','TEE','REDUCER','FLANGE','VALVE','GASKET','OLET'].includes(s.type)&&vec(a)&&vec(b)&&norm(sub(a,b))>1e-6&&s.diameter>0&&s.thickness>0&&s.diameter>2*s.thickness&&finite(s.diameter)&&finite(s.thickness)&&(id(s.material)||s.material==null||s.material==='')&&same(c.meta,s.meta)&&c.diameter===s.diameter&&c.thickness===s.thickness&&c.material===s.material,'unsupported or inconsistent member '+s.id);
  for(const [role,at] of [['EP1',s.startAnchorId],['EP2',s.endAnchorId]]){
   const p=portIndex.get(s.id+':'+role);need(p?.componentId===s.id&&p.anchorId===at&&p.role===role&&p.connectsTo===at,'member port identity differs: '+s.id);
   used.set(at,(used.get(at)??0)+1);
  }
  if(!id(s.material))reviewDiagnostics.push({severity:'warn',code:'PTS_NATIVE_MATERIAL_UNASSIGNED',message:s.id+': source material not supplied; no material assigned.'});
  const props={type:s.type,sourceComponentUid:s.id,od_mm:s.diameter,wall_mm:s.thickness,material:s.material,schedule:m.schedule??null,nps:m.nps??null,componentMechanicsReview:'GEOMETRY_ONLY_UNQUALIFIED',ptsNativeMember:structuredClone(s),
   ...(finite(m.densityKgM3)&&m.densityKgM3>0?{materialDensity_kg_m3:m.densityKgM3}:{}),
   ...(finite(m.insulationDensityKgM3)&&m.insulationDensityKgM3>=0?{insulationDensity_kg_m3:m.insulationDensityKgM3}:{}),
   ...(finite(m.fluidDensityKgM3)&&m.fluidDensityKgM3>=0?{fluidDensity_kg_m3:m.fluidDensityKgM3}:{}),
   ...(finite(m.insulationMm)&&m.insulationMm>=0?{insulationThickness_mm:m.insulationMm}:{}),
   ...(finite(m.tOperate)||finite(m.internalMPa)?{operating:{...(finite(m.tOperate)?{designTemperature_C:(m.tOperate-32)*5/9}:{}),...(finite(m.internalMPa)?{designPressure_barg:m.internalMPa*10}:{})}}:{})};
  if(finite(m.internalMPa)&&!finite(m.tOperate))reviewDiagnostics.push({severity:'warn',code:'PTS_NATIVE_PROCESS_INCOMPLETE',message:s.id+': source pressure retained; temperature not supplied.'});
  // These are source physical owner declarations, not an assignment of
  // native body mass or code authority. Preserve original raw owner/port
  // identity and require the dimensions needed to draw the body.
  if(s.type==='REDUCER'){
   need(finite(m.outletOdMm)&&finite(m.outletWallMm)&&m.outletWallMm>0&&m.outletOdMm>2*m.outletWallMm,'missing reducer outlet annulus '+s.id);
   props.outletOdMm=m.outletOdMm;props.outletWallMm=m.outletWallMm;
   props.reducerOutlet={od_mm:m.outletOdMm,wall_mm:m.outletWallMm};
  }
  if(s.type==='TEE')need(m.rigid===true&&id(m.massOwnerId)&&m.sourceComponentId===m.massOwnerId&&['EP1','EP2','BP'].includes(m.teePortRole)&&m.teeSectionVerified===true,'unverified tee arm owner '+s.id);
  if(['FLANGE','VALVE','GASKET'].includes(s.type)&&!(m.rigid===true&&id(m.sourceComponentId))){
   const review=reviewAuthoredPtsInline(s,norm(sub(a,b)),valveEnds);
   need(review,'unverified rigid inline body '+s.id);
   Object.assign(props,review.properties);
   reviewDiagnostics.push({severity:'warn',code:'PTS_NATIVE_INLINE_GEOMETRY',message:s.id+': '+review.message});
  }
  if(s.type==='OLET')need(id(m.sourceComponentId)&&[true,undefined,false].includes(m.rigid),'unverified OLET owner '+s.id);
  // Use exactly the editor's physical centre, normal and sweep; no radius
  // rounding or reconstruction from approximate 1.5D catalogue dimensions.
  if(s.type==='ELBOW'){
   const arc=m.arc,C=arc?.centerMm,N=arc?.normal,T=arc?.sweepRad,R=m.bendRadiusMm;
   need(vec(C)&&vec(N)&&Math.abs(norm(N)-1)<1e-9&&finite(T)&&T>0&&T<Math.PI&&finite(R)&&R>s.diameter/2,'missing exact elbow geometry '+s.id);
   const va=sub(a,C),vb=sub(b,C),u=va.map(v=>v/R),v=vb.map(v=>v/R);
   need(Math.abs(norm(va)-R)<1e-6&&Math.abs(norm(vb)-R)<1e-6&&Math.abs(dot(u,N))<1e-9&&Math.abs(dot(v,N))<1e-9&&Math.abs(dot(u,v)-Math.cos(T))<1e-9&&Math.abs(dot(cross(u,v),N)-Math.sin(T))<1e-9,'inconsistent physical arc '+s.id);
   props.sourceElbowArc={arrival:[...a],departure:[...b],center:[...C],radius:R,od:s.diameter,start:u,end:v,sweep:T,basis:'PTS_NATIVE_PROJECT_EXACT_ARC'};
  }else need(!m.arc,'straight member carries contradictory arc '+s.id);
  segments.push({id:s.id,startNode:s.startAnchorId,endNode:s.endAnchorId,properties:props});
  records.push({id:c.id,type:c.type,name:c.id,raw:c,entityIds:[s.id],ports:[anchors.get(s.startAnchorId),anchors.get(s.endAnchorId)],portReferences:[portIndex.get(s.id+':EP1'),portIndex.get(s.id+':EP2')]});
 }
 need(records.length===g.components.length&&g.ports.length===2*segments.length&&used.size===g.anchors.length,'unrepresented native component, port or orphan node.');
 // Owner junction continuity and exact three distinct tee ports. Do not
 // merge source members or spread an unknown component mass by proximity.
 const tees=new Map(),olets=new Map();
 for(const s of g.segments){const map=s.type==='TEE'?tees:s.type==='OLET'?olets:null;if(map){const owner=s.type==='TEE'?s.meta.massOwnerId:s.meta.sourceComponentId;map.set(owner,[...(map.get(owner)??[]),s]);}}
 for(const [owner,arms] of tees){const ends=arms.map(s=>[s.startAnchorId,s.endAnchorId]),center=ends[0].filter(n=>ends.every(q=>q.includes(n)));
  need(arms.length===3&&new Set(arms.map(s=>s.meta.teePortRole)).size===3&&center.length===1&&new Set(ends.flatMap(q=>q.filter(n=>n!==center[0]))).size===3,'inconsistent tee owner '+owner);
 }
 for(const [owner,arms] of olets){need(arms.length===2&&arms.filter(s=>s.meta.rigid===true).length===1&&arms[0].startAnchorId!==arms[0].endAnchorId&&[arms[0].startAnchorId,arms[0].endAnchorId].filter(n=>[arms[1].startAnchorId,arms[1].endAnchorId].includes(n)).length===1,'inconsistent OLET body/offset owner '+owner);}

 for(const s of g.supports){
  const a=anchors.get(s.supportAnchorId),n=nodes[s.supportAnchorId],kind=s.restraint;
  const legacyAnchor=kind==='ANCHOR'&&s.supportKind==='ANCHOR'&&a?.restraint==='ANCHOR'&&!a.meta?.isoSupport&&!s.meta?.isoSupport&&Object.keys(a.meta??{}).length===0&&!s.contacts?.length&&!s.springs;
  const legacyRest=kind==='FREE'&&s.supportKind==='FREE'&&(!a?.restraint||a.restraint==='FREE')&&!a?.meta?.isoSupport&&!s.meta?.isoSupport&&Object.keys(a?.meta??{}).every(k=>k==='contacts')&&Array.isArray(s.contacts)&&s.contacts.length===1&&!s.springs&&s.contacts.every(c=>Object.keys(c).every(k=>['id','nodeId','axis','sign','gapMm','frictionCoefficient','tangentialStiffnessNPerMm'].includes(k))&&c.id===a.id+':rest'&&c.nodeId===a.id&&c.axis==='z'&&c.sign===1&&finite(c.gapMm)&&c.gapMm>=0&&finite(c.frictionCoefficient)&&c.frictionCoefficient>=0&&finite(c.tangentialStiffnessNPerMm)&&c.tangentialStiffnessNPerMm>0);
  need(a&&n&&!supports.has(a.id)&&s.meta?.nodeId===a.id&&s.id==='SUP:'+a.id&&s.componentId==='ISO3D_SUP:'+a.id&&(a.restraint===kind||legacyRest)&&same(a.meta?.isoSupport,s.meta?.isoSupport)&&same(a.meta?.contacts,s.contacts)&&same(a.meta?.springs,s.springs),'unrepresented or inconsistent native support '+s.id);
  const preset=s.meta?.isoSupport?.preset,axis=kind.slice(-1).toLowerCase(),flags=Object.fromEntries(['x','y','z','rx','ry','rz'].map(k=>[k,false]));
  const fix=(keys)=>{for(const k of keys)flags[k]=true;};
  let type,kinds,rate,sideLaw;
  if(kind==='ANCHOR'&&(preset==='ANCHOR'||legacyAnchor)){type='anchor';kinds=['ANCHOR'];fix(Object.keys(flags));}
  else if(/^GUIDE_[XYZ]$/.test(kind)&&preset==='GUIDE'){type='guide';kinds=['GUIDE'];fix(['x','y','z'].filter(k=>k!==axis));}
  else if(/^STOP_[XYZ]$/.test(kind)&&preset==='STOP'){type='support';kinds=['LINESTOP'];fix([axis]);}
  else if(kind==='FREE'&&['GUIDE','STOP','GUIDE_STOP'].includes(preset)){
   sideLaw=reviewNativePtsSideLaw(a,s);
   need(sideLaw,'invalid explicit guide/stop law '+s.id);
   type=sideLaw.type;kinds=sideLaw.kinds;fix(sideLaw.hard);
   if(sideLaw.contacts.length||sideLaw.details.some(x=>x.includes('unset')))reviewDiagnostics.push({severity:'warn',code:'PTS_NATIVE_SIDE_CONTACT_REVIEW',message:s.id+': '+sideLaw.details.join(' · ')+'; source law retained for geometry review, not an eligible solver restraint.'});
  }else if(legacyRest){type='support';kinds=['REST'];
  }else if(kind==='FREE'&&['REST_STOP','REST_GUIDE_STOP'].includes(preset)){
   need(s.supportKind===preset&&isModernCompoundRestStop(a),'unsupported modern compound rest/stop '+s.id);type='support';kinds=preset==='REST_STOP'?['REST','LINESTOP']:['REST','GUIDE','LINESTOP'];
  }else if(kind==='FREE'&&preset==='FRICTION_SHOE'){
   need(s.supportKind==='FRICTION_SHOE'&&reviewNativePtsContactShoe(a),'invalid native signed friction shoe '+s.id);type='support';kinds=[s.contacts[0].sign===1?'FRICTION_SHOE':'HOLD_DOWN'];
  }else if(kind==='FREE'&&preset==='VERTICAL'){
   need(s.supportKind==='VERTICAL'&&isModernFiniteHoldDown(a),'unsupported modern finite hold-down '+s.id);type='support';kinds=['HOLD_DOWN'];
  }else if(kind==='FREE'&&['REST','REST_GUIDE'].includes(preset)){
   type=preset==='REST'?'support':'guide';kinds=preset==='REST'?['REST']:['REST','GUIDE'];const contacts=s.contacts;
   need(unique(contacts)&&contacts.length===(preset==='REST'?1:3)&&contacts.every(q=>q.nodeId===a.id&&['x','y','z'].includes(q.axis)&&[1,-1].includes(q.sign)&&finite(q.gapMm)&&q.gapMm>=0&&q.frictionCoefficient===0&&(!Object.hasOwn(q,'normalStiffnessNPerMm')||preset==='REST'&&finite(q.normalStiffnessNPerMm)&&q.normalStiffnessNPerMm>0))&&contacts.some(q=>q.axis==='z'&&q.sign===1),'unsupported original contact faces '+s.id);
   if(preset==='REST_GUIDE'){const q=contacts.filter(q=>q.axis!=='z');need(q.length===2&&q[0].axis===q[1].axis&&q[0].sign===-q[1].sign,'unrepresented opposed guide faces '+s.id);}
   // Unilateral / clearance faces are source laws, never ideal working DOFs.
  }else if(kind==='FREE'&&preset==='SPRING'){
   type='spring';kinds=['SPRING'];need(s.springs&&Object.keys(s.springs).length===1&&finite(s.springs.z)&&s.springs.z>0,'unrepresented spring rate '+s.id);rate=s.springs.z;
  }else need(false,'unsupported native support '+s.id);
  if(!legacyRest&&!sideLaw&&!['REST','REST_GUIDE','VERTICAL','FRICTION_SHOE','REST_STOP','REST_GUIDE_STOP'].includes(preset))need(!s.contacts?.length,'contradictory native contact law '+s.id);
  if(preset!=='SPRING')need(!s.springs||!Object.keys(s.springs).length,'contradictory native spring law '+s.id);
  const evidence={componentId:s.componentId,name:s.meta.isoSupport?.supportLabel||s.componentId,declared:true,contract:false,invalid:false,attributes:{},kinds,rows:[],nativePtsRestraint:kind,...(s.contacts?.length?{nativePtsContactLaws:structuredClone(s.contacts)}:{})};
  Object.assign(n,{type,supportType:type,supportTag:s.componentId,restraint:flags,...(rate?{spring_N_per_mm:rate}:{}),meta:{...n.meta,sketcherType:type,uxmlSupportRecords:[evidence],supportComponentUids:[s.componentId]}});
  supports.set(a.id,s);
  records.push({id:s.componentId,type:'SUPPORT',name:s.componentId,raw:s,entityIds:[a.id],ports:[a],restraintEvidence:{...evidence,nodeId:a.id}});
 }
 need(g.anchors.every(a=>!a.restraint||a.restraint==='FREE'||supports.has(a.id)),'unrepresented native anchor law.');
 return {nodes,segments,summary:{nativePtsProject:true},diagnostics:[{severity:'warn',code:'PTS_NATIVE_PROJECT_GEOMETRY_ONLY',message:PTS_NATIVE_PROJECT_HOLD},...reviewDiagnostics],sourceModel:{schema:'uxml-source/v1',rawText,ptsNativeProject:true,sourceFrame:{coordinates:'MM',verticalAxis:'Z',orientationBasis:'UXML_CONTRACT'},sourceSegments:g.segments,sourceSupports:g.supports,records,links:[],topologyHints:[]}};
}
