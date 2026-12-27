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
export const isPtsNativeProject=g=>g?.adapter?.kind==='ISO3D_ROUNDTRIP_ADAPTER';
export const PTS_NATIVE_PROJECT_HOLD='Original PTS native project: physical solver, catalogue mass and pressure/thermal/support law equivalence require independent review. Geometry only.';
export function readPtsNativeProject(g,rawText){
 const state=g.adapter?.isoDocState;
 need(g.header?.source==='pipetools-iso3d-sketch/v1'&&state?.schema===g.header.source&&g.header.unit==='mm'&&state.unit==='mm'&&g.units?.coordinates==='MM'&&g.units?.length==='MM','unknown native project schema or units.');
 need(!g.sources?.length&&!g.lossContract?.length&&!g.diagnostics?.length,'review-only source archives or loss contracts need the original source workflow.');
 need(unique(g.anchors)&&unique(g.segments)&&unique(g.components)&&unique(g.supports)&&unique(g.ports)&&g.anchors.length>1&&g.anchors.length<=10000&&g.segments.length>0&&g.segments.length<=10000,'missing/duplicate IDs or excessive native geometry.');
 const nodes=Object.fromEntries(g.anchors.map(a=>{
  need(vec(a.point),'invalid XYZ at '+a.id);return [a.id,{pos:[...a.point],type:'free',meta:{sketcherType:'free',sourceRoles:[],ptsNativeAnchor:structuredClone(a)}}];
 }));
 const components=new Map(g.components.map(c=>[c.id,c])),anchors=new Map(g.anchors.map(a=>[a.id,a])),supports=new Map(),segments=[],records=[];
 const used=new Map(),portIndex=new Map(g.ports.map(r=>[r.id,r]));
 for(const s of g.segments){
  const c=components.get(s.componentId),a=nodes[s.startAnchorId]?.pos,b=nodes[s.endAnchorId]?.pos,m=s.meta??{};
  need(s.componentId===s.id&&c?.id===s.id&&c.type===s.type&&['PIPE','ELBOW'].includes(s.type)&&vec(a)&&vec(b)&&norm(sub(a,b))>1e-6&&s.diameter>0&&s.thickness>0&&s.diameter>2*s.thickness&&finite(s.diameter)&&finite(s.thickness)&&id(s.material)&&same(c.meta,s.meta)&&c.diameter===s.diameter&&c.thickness===s.thickness&&c.material===s.material,'unsupported or inconsistent member '+s.id);
  for(const [role,at] of [['EP1',s.startAnchorId],['EP2',s.endAnchorId]]){
   const p=portIndex.get(s.id+':'+role);need(p?.componentId===s.id&&p.anchorId===at&&p.role===role&&p.connectsTo===at,'member port identity differs: '+s.id);
   used.set(at,(used.get(at)??0)+1);
  }
  const props={type:s.type,sourceComponentUid:s.id,od_mm:s.diameter,wall_mm:s.thickness,material:s.material,schedule:m.schedule??null,nps:m.nps??null,componentMechanicsReview:'GEOMETRY_ONLY_UNQUALIFIED',ptsNativeMember:structuredClone(s),
   ...(finite(m.fluidDensityKgM3)&&m.fluidDensityKgM3>=0?{fluidDensity_kg_m3:m.fluidDensityKgM3}:{}),
   ...(finite(m.insulationMm)&&m.insulationMm>=0?{insulationThickness_mm:m.insulationMm}:{}),
   ...(finite(m.tOperate)?{operating:{designTemperature_C:(m.tOperate-32)*5/9,...(finite(m.internalMPa)?{designPressure_barg:m.internalMPa*10}:{})}}:{})};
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
 for(const s of g.supports){
  const a=anchors.get(s.supportAnchorId),n=nodes[s.supportAnchorId],kind=s.restraint;
  need(a&&n&&!supports.has(a.id)&&s.meta?.nodeId===a.id&&s.id==='SUP:'+a.id&&s.componentId==='ISO3D_SUP:'+a.id&&a.restraint===kind&&same(a.meta?.isoSupport,s.meta?.isoSupport)&&['ANCHOR','GUIDE_X','GUIDE_Y','GUIDE_Z'].includes(kind),'unrepresented or inconsistent native support '+s.id);
  const type=kind==='ANCHOR'?'anchor':'guide',axis=kind.slice(-1).toLowerCase();
  const flags=Object.fromEntries(['x','y','z','rx','ry','rz'].map(k=>[k,type==='anchor'||k.length===1&&k!==axis]));
  const evidence={componentId:s.componentId,name:s.componentId,declared:true,contract:false,invalid:false,attributes:{},kinds:[type==='anchor'?'ANCHOR':'GUIDE'],rows:[],nativePtsRestraint:kind};
  Object.assign(n,{type,supportType:type,supportTag:s.componentId,restraint:flags,meta:{...n.meta,sketcherType:type,uxmlSupportRecords:[evidence],supportComponentUids:[s.componentId]}});
  supports.set(a.id,s);
  records.push({id:s.componentId,type:'SUPPORT',name:s.componentId,raw:s,entityIds:[a.id],ports:[a],restraintEvidence:{...evidence,nodeId:a.id}});
 }
 need(g.anchors.every(a=>!a.restraint||a.restraint==='FREE'||supports.has(a.id)),'unrepresented native anchor law.');
 return {nodes,segments,summary:{nativePtsProject:true},diagnostics:[{severity:'warn',code:'PTS_NATIVE_PROJECT_GEOMETRY_ONLY',message:PTS_NATIVE_PROJECT_HOLD}],sourceModel:{schema:'uxml-source/v1',rawText,ptsNativeProject:true,sourceFrame:{coordinates:'MM',verticalAxis:'Z',orientationBasis:'UXML_CONTRACT'},sourceSegments:g.segments,sourceSupports:g.supports,records,links:[],topologyHints:[]}};
}
