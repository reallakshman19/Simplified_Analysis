import {multiSupportHold} from '../commands/authoredSupport.js';
import {toUxmlXml,fromUxmlXml} from '../../core/pcd/pcdApi.js';
import {axesBlock,toStored,fromStored} from '../../vendors/uxml-axes/uxml-axes.mjs';
import {physicalMemberLength} from './physicalMemberLength.js';
import {elbowRenderPose} from './sourcePhysicalEvidence.js';
import {analysisProperties} from './analysisProperties.js';
import {validateNativeSketch} from './nativeSketchFile.js';
import {validateSketchTopology} from '../topology/validateSketchTopology.js';
import {checkProjectFrame} from '../../core/geometry/projectFrame.js';
import {connectionIndex} from '../commands/connectionIndex.js';
export const AUTHORED_SCHEMA='sketcher-authored-uxml/v2';
export const AUTHORED_LEGACY_SCHEMA='sketcher-authored-uxml/v1';
const asPoint=v=>({x:v[0],y:v[1],z:v[2]});
const arr=p=>[p.x,p.y,p.z];
const clone=v=>JSON.parse(JSON.stringify(v));
const id=(...v)=>v.map(s=>encodeURIComponent(String(s))).join(':');
const nativeNode=n=>{const {pos,...rest}=n;return clone(rest);};
const nativeSpan=s=>{const {startNode,endNode,...meta}=s;return clone(meta);};
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const stable=x=>JSON.stringify(x,(_k,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
export function authoredUxmlGraph(state,projectFrame,{schema=AUTHORED_SCHEMA}={}){
 const v2=schema===AUTHORED_SCHEMA;if(!v2&&schema!==AUTHORED_LEGACY_SCHEMA)throw Error('Unknown authored UXML schema.');
 const frame=checkProjectFrame(projectFrame),up='+'+frame.upAxis;if(up==='+X')throw Error('UXML axes contract supports Y-up and Z-up only.');
 if(state.sourceModel)throw Error('Use edited-source UXML export for imported source graphs. Authored export requires source-independent model.');
 validateNativeSketch(state);if(!state.segments.length||!validateSketchTopology(state.nodes,state.segments).ok)throw Error('Resolve empty/invalid authored topology before export.');
 const {nodes,segments}=state,idx=connectionIndex(segments);
 if(Object.keys(nodes).some(n=>!idx.byNode.get(n)?.length))throw Error('Detached nodes cannot be silently omitted; attach or remove before neutral export.');
 if(Object.values(nodes).some(n=>n.sourceComponentUid||n.meta?.sourceSupportRecords?.length||n.meta?.uxmlSupportRecords?.length)||segments.some(s=>s.sourceComponentUid||s.properties?.sourceComponentUid||s.properties?.sourceBranchId))throw Error('Source-owned entities require original-source export custody.');
 const doc={schemaVersion:'uxml-topology-v1',profile:'UXML-TOPOLOGY-FULL',header:{createdBy:'Simplified_Analysis Sketcher',authoredSchema:schema,projectFrame:frame,axes:axesBlock('Simplified_Analysis',up),workingPlane:state.workingPlane??'XY',workingElevation:state.workingElevation??0,designTemperature:state.designTemperature??null,...(state.sketchCaseProfile?{authoredCaseProfile:clone(state.sketchCaseProfile)}:{})},units:{coordinates:'MM',bore:'MM',length:'MM',weight:'KG',pressure:'kPa',temperature:'C',rotation:'DEGREES'},adapter:{schema:'piping-adapter/v1',idNamespace:'SA-AUTHORED',authoredSchema:schema},components:[],anchors:[],ports:[],segments:[],supports:[],topologyHints:[],lossContract:[],diagnostics:[],pipelines:[]};
 const loss=(entity,field,message)=>doc.lossContract.push({entity,field,status:'REVIEW_REQUIRED',message});
 if(state.sketchCaseProfile)loss('PROJECT','caseProfile','Sketcher case profile preserved as authored metadata only; peer solver case semantics not verified.');
 const groups=new Map(),portsAt=new Map(),anchorsByOwner=new Map(),nodeSeen=new Map(),nodeOrder=new Map(Object.keys(nodes).map((n,i)=>[n,i])),memberOrder=new Map(segments.map((m,i)=>[m.id,i]));
 for(const s of segments){const group=s.properties?.catalogueGroupId,owner=id('C',group??s.id);if(!groups.has(owner))groups.set(owner,[]);groups.get(owner).push(s);}
 function anchor(owner,nodeId,role){
  const k=owner+'|'+nodeId;if(anchorsByOwner.has(k))return anchorsByOwner.get(k);
  const a={id:id(owner,'A',nodeId),componentId:owner,role,point:toStored(asPoint(nodes[nodeId].pos),up),authoredNodeId:nodeId,authoredNodeOrder:nodeOrder.get(nodeId),authoredNodeFields:nativeNode(nodes[nodeId]),confidence:'EXPLICIT_ENGINEERING'};
  doc.anchors.push(a);anchorsByOwner.set(k,a.id);nodeSeen.set(nodeId,true);return a.id;
 }
 function port(owner,nodeId,role,bore,anchorId){const p={id:id(owner,'P',nodeId),componentId:owner,anchorId,role,bore:bore??null,connectsTo:'ENDPOINT',maxDegree:1,authoredNodeId:nodeId,connectedPortIds:[],diagnostics:[]};doc.ports.push(p);if(!portsAt.has(nodeId))portsAt.set(nodeId,[]);portsAt.get(nodeId).push(p);return p.id;}
 const section=s=>{const p=s.properties??{},q=p.pipe??{},ap=analysisProperties(p),od=q.od_mm??p.od_mm,wall=q.wall_mm??p.wall_mm,bore=q.dn_mm??p.dn_mm??p.bore??null;
  if(!finite(od)||!finite(wall)||!(od>2*wall&&wall>0))loss(s.id,'section','Physical OD or wall not verified; no substitute.');
  const raw=Object.fromEntries(Object.entries({'OUTSIDE-DIAMETER':od,'WALL-THICKNESS':wall,MATERIAL:ap.material,SCHEDULE:q.schedule??p.schedule,'TEMPERATURE-1':ap.designTemperature_C,'PRESSURE-1':finite(ap.designPressure_barg)?ap.designPressure_barg*100:undefined,'MATERIAL-DENSITY-KG-M3':ap.materialDensity_kg_m3,'FLUID-DENSITY-KG-M3':ap.fluidDensity_kg_m3,'INSULATION-THICKNESS':ap.insulationThickness_mm,'INSULATION-DENSITY-KG-M3':ap.insulationDensity_kg_m3,'DRY-MASS-KG':p.massKg??ap.componentWeight_kg}).filter(([,v])=>v!=null));
  if(ap.ratingClass!=null)raw['RATING']=ap.ratingClass;
  if(p.lineId!=null)raw['LINE-NUMBER']=p.lineId;
  const materialIdentity=p.materialLibraryIdentity; if(materialIdentity&&materialIdentity.name===ap.material&&typeof materialIdentity.code==='string'&&Number.isInteger(materialIdentity.number)){raw['MATERIAL-NUMBER']=String(materialIdentity.number);raw['MATERIAL-CODE']=materialIdentity.code;}
  return {bore,raw,geometry:{...(finite(od)?{odMm:od}:{}),...(finite(wall)?{wallThicknessMm:wall}:{})}};};
 for(const [owner,spans] of groups){
  const isGroup=spans.length>1,first=v2&&isGroup?spans.find(s=>s.properties?.cataloguePortRole==='run')??spans[0]:spans[0],p=first.properties??{},type=String(p.type??first.type??'PIPE').toUpperCase(),sec=section(first),anchorIds=[],portIds=[],segmentIds=[],teePortProperties={};
  if(isGroup&&(!spans.every(s=>s.properties?.catalogueGroupId===p.catalogueGroupId&&String(s.properties.type).toUpperCase()==='TEE')||spans.length!==3))throw Error(owner+': unknown multi-leg component ownership.');
  const shared=isGroup?spans[0].startNode:null;if(isGroup&&!spans.every(s=>s.startNode===shared)&&!spans.every(s=>s.endNode===shared))throw Error(owner+': tee legs do not share one explicit centre.');
  let runIndex=0;
  if(isGroup&&spans.filter(s=>s.properties?.cataloguePortRole==='branch').length!==1)throw Error(owner+': explicit tee branch role missing.');
  for(const [i,s] of spans.entries()){
   const sx=s===first?sec:section(s),len=physicalMemberLength(s,nodes);if(!len||!finite(len.materialLengthMm)||len.materialLengthMm<=0)throw Error(s.id+': invalid span length.');
   const outer=isGroup?s.startNode===shared?s.endNode:s.startNode:null;
   const role=isGroup?(String(s.properties?.cataloguePortRole).toLowerCase().includes('branch')?'BP':(++runIndex===1?'EP1':'EP2')):null;
   if(v2&&isGroup){
    const {odMm:od,wallThicknessMm:wall}=sx.geometry;
    if(!(finite(od)&&finite(wall)&&wall>0&&od>2*wall))throw Error(s.id+': explicit reducing/equal tee arm section required for neutral export; use native Save.');
    if(role==='BP'){sec.geometry.branchOdMm=od;sec.geometry.branchWallThicknessMm=wall;}
    else if(od!==sec.geometry.odMm||wall!==sec.geometry.wallThicknessMm)throw Error(owner+': unequal run-arm sections cannot be represented by neutral tee contract; use native Save.');
    const line=s.properties?.lineId??s.properties?.pipelineRef;
    teePortProperties[role]={rawAttributes:{...sx.raw,...(line!=null?{'PIPELINE-REFERENCE':line}:{})},normalized:{schedule:sx.raw.SCHEDULE??''}};
   }
   const a=anchor(owner,s.startNode,isGroup?s.startNode===shared?'CP':role:type==='OLET'?'HOST_CENTER':'EP1'),b=anchor(owner,s.endNode,isGroup?s.endNode===shared?'CP':role:'EP2');
   if(isGroup){const outerAnchor=outer===s.startNode?a:b;portIds.push(port(owner,outer,role,sx.bore,outerAnchor));}else{portIds.push(port(owner,s.startNode,type==='OLET'?'HOST_CENTER':'EP1',sx.bore,a),port(owner,s.endNode,'EP2',sx.bore,b));}
   if(!anchorIds.includes(a))anchorIds.push(a);if(!anchorIds.includes(b))anchorIds.push(b);
   const arc=elbowRenderPose(s,nodes);if(type==='ELBOW'&&!arc)throw Error(s.id+': physical bend lacks valid radius/tangents.');
   if(arc){const centre=toStored(asPoint(arc.center),up),arcId=id(owner,'ARC_CENTER');doc.anchors.push({id:arcId,componentId:owner,role:'ARC_CENTER',point:centre,confidence:'EXPLICIT_ENGINEERING'});anchorIds.push(arcId);sec.geometry.bendRadiusMm=arc.radius;sec.geometry.bendSweepDegrees=(arc.sweep??Math.PI/2)*180/Math.PI;sec.raw['BEND-RADIUS-MM']=arc.radius;
    const normal=[arc.start[1]*arc.end[2]-arc.start[2]*arc.end[1],arc.start[2]*arc.end[0]-arc.start[0]*arc.end[2],arc.start[0]*arc.end[1]-arc.start[1]*arc.end[0]],norm=Math.hypot(...normal),u=normal.map(x=>x/norm),v=[u[1]*arc.start[2]-u[2]*arc.start[1],u[2]*arc.start[0]-u[0]*arc.start[2],u[0]*arc.start[1]-u[1]*arc.start[0]],takeout=arc.radius*Math.tan((arc.sweep??Math.PI/2)/2);
    if(!finite(takeout)||!v.every(finite))throw Error(s.id+': invalid bend plane.');
    const cp=id(owner,'CP');doc.anchors.push({id:cp,componentId:owner,role:'CP',point:toStored(asPoint(nodes[s.startNode].pos.map((x,j)=>x+v[j]*takeout)),up),confidence:'EXPLICIT_ENGINEERING'});anchorIds.push(cp);
   }
   if(type==='OLET'&&finite(s.properties?.hostCentreToSurface_mm)){const aa=nodes[s.startNode].pos,bb=nodes[s.endNode].pos,f=s.properties.hostCentreToSurface_mm/len.chordMm,base=id(owner,'OLET_BASE');doc.anchors.push({id:base,componentId:owner,role:'EP1',point:toStored(asPoint(aa.map((x,j)=>x+(bb[j]-x)*f)),up),confidence:'EXPLICIT_ENGINEERING'});anchorIds.push(base);sec.geometry.hostCentreToSurfaceMm=s.properties.hostCentreToSurface_mm;sec.geometry.physicalBodyHeightMm=s.properties.physicalBodyHeight_mm;}
   const seg={id:id('S',s.id),componentId:owner,type, startAnchorId:a,endAnchorId:b,bore:sx.bore,length:len.materialLengthMm,lengthUnit:'MM',authoredMemberId:s.id,authoredMemberOrder:memberOrder.get(s.id),authoredMemberFields:nativeSpan(s),diagnostics:[]};doc.segments.push(seg);segmentIds.push(seg.id);
   if(s.properties?.reviewedMaterialCases)loss(s.id,'reviewedMaterialCases','Provisional material case evidence only; edition authority and solver compilation unverified.');
   if(s.properties?.reviewedWaterDensity)loss(s.id,'reviewedWaterDensity','IF97 fixed-density state and all-cases confirmation retained as authored metadata; peer state-law semantics unverified.');
   if(s.properties?.reviewedGc3dWall)loss(s.id,'reviewedGc3dWall','GC3D local wall screening inputs retained as authored metadata only; peer wall-law semantics not verified.');
   if(s.properties?.neutralExchangeHold)loss(s.id,'neutralExchangeHold',s.properties.neutralExchangeHold);
   if(s.properties?.componentMechanicsReview==='GEOMETRY_ONLY_UNQUALIFIED')loss(s.id,'mechanics','Dimensional geometry only; no qualified mechanical mapping.');
  }
  doc.components.push({id:owner,type:isGroup?'TEE':type,normalizedType:isGroup?'TEE':type,name:first.id,bore:sec.bore,boreUnit:'MM',pipelineRef:p.lineId??p.pipelineRef??'',rawAttributes:sec.raw,derived:{engineeringGeometry:sec.geometry,...(v2&&isGroup?{pipeToolsTeePortProperties:teePortProperties}:{}),...(p.authoredDimensions?{dimensions:p.authoredDimensions}:{})},anchorIds,portIds,segmentIds,confidence:'EXPLICIT_ENGINEERING',diagnostics:[]});
 }
 for(const [nodeId,n] of Object.entries(nodes)){
  const law=n.meta?.authoredSupport,kind=law?.law?.kind??String(n.supportType??n.type).toUpperCase();
  if(!law&&!['ANCHOR','REST','SUPPORT','GUIDE','SPRING','LINE_STOP','HOLD_DOWN'].includes(kind))continue;
  const owner=id('SUP',nodeId),a=anchor(owner,nodeId,'SUPPORT_POINT'),hostCandidates=(idx.byNode.get(nodeId)||[]).filter(s=>['PIPE','TUBE'].includes(String(s.properties?.type??s.type).toUpperCase())).map(s=>({componentId:id('C',s.properties?.catalogueGroupId??s.id),segmentId:id('S',s.id),stationMm:s.startNode===nodeId?0:physicalMemberLength(s,nodes).materialLengthMm,distanceMm:0,confidence:'EXPLICIT_ENGINEERING'}));
  const l=law?.law,externalKind=l?.version===2?'SKETCHER_MULTI_REVIEW':kind==='SUPPORT'?'REST':kind==='LINE_STOP'?'LINESTOP':kind;
  let rows=[];
  if(l?.version===2){
   // The shared neutral contract does not encode independent general signed
   // contact/spring stacks. Retain distinct custom review rows and native
   // witness; do not label them as standard REST/GUIDE that peers could infer.
   for(const r of l.rows){
    const vector=r.axis?arr(toStored(asPoint(['X','Y','Z'].map(x=>Number(x===r.axis))),up)):null;
    const direction=vector?['X','Y','Z'][vector.findIndex(Boolean)]:null,sign=vector?vector.find(Boolean):1;
    const core={kind:'SKETCHER_MULTI_REVIEW',authoredKind:r.kind,authoredRowId:r.id,frame:'GLOBAL',projectAxis:r.axis??null,frictionCoefficient:r.frictionCoefficient};
    if(r.kind==='ANCHOR')rows.push({...core,direction:null,unilateral:false});
    else if(r.kind==='SPRING')rows.push({...core,direction,unilateral:false,stiffness:r.springRate_N_per_mm,preload_N:r.preload_N});
    else{
     const faces=[[1,r.positiveGap_mm],[-1,r.negativeGap_mm]];
     for(const [face,gap] of faces)if(gap!==null)rows.push({...core,direction:direction+(sign*face<0?'+':'-'),unilateral:true,gap,movementFace:face>0?'+':'-',storedMovementDirection:direction+(sign*face>0?'+':'-')});
     if(faces.every(([,gap])=>gap===null))rows.push({...core,direction,unilateral:false,gap:null,undeclaredFaces:true});
    }
   }
   loss(nodeId,'supportLaw','Independent signed support rows retained as authored-review extension; neutral peer mechanical interpretation is unqualified.');
   const why=multiSupportHold(nodeId,n,nodes,segments,frame.upAxis);
   if(why)loss(nodeId,'supportStationReview',why);
  }else if(l){const axis=l.axis?toStored(asPoint(['X','Y','Z'].map(x=>Number(x===l.axis))),up):null,direction=axis?['X','Y','Z'][arr(axis).findIndex(Boolean)]:null,sign=axis?arr(axis).find(Boolean):1;
   if(l.kind==='ANCHOR')rows=[{kind:'ANCHOR',frame:'GLOBAL',unilateral:false}];
   else if(l.kind==='SPRING')rows=[{kind:'SPRING',frame:'GLOBAL',direction,unilateral:false,stiffness:l.springRate_N_per_mm,preload_N:l.preload_N}];
   else for(const [face,gap] of [[1,l.positiveGap_mm],[-1,l.negativeGap_mm]])if(gap!==null)rows.push({kind:externalKind,frame:'GLOBAL',direction:direction+(sign*face>0?'+':'-'),unilateral:true,gap,frictionCoefficient:l.frictionCoefficient});
   if(Array.isArray(l.additionalRestraints))rows.push(...l.additionalRestraints.map(x=>({...x,gap:x.gap_mm??null})));
   if(law.status==='HOLD')loss(nodeId,'supportLaw','Signed support retained in authored metadata; no qualified native restraint.');
  }else{if(kind==='ANCHOR')rows=[{kind:'ANCHOR',frame:'GLOBAL',unilateral:false}];else{rows=[{kind:externalKind,frame:'GLOBAL',direction:kind==='REST'||kind==='SUPPORT'?'Z':null,unilateral:kind==='REST'||kind==='SUPPORT',gap:n.gap_mm??null,stiffness:n.spring_N_per_mm??null,frictionCoefficient:n.frictionFactor??null}];loss(nodeId,'supportLaw','Legacy native support fields retained; independent signed source rows not fully declared.');}}
  if(!hostCandidates.length)loss(nodeId,'supportHost','No verified straight pipe host; exact station and restraint metadata retained.');
  else if(v2&&hostCandidates.length!==1)loss(nodeId,'peerSupportHost','More than one exact adjacent host; neutral peer restraint mapping may hold. No host or mechanical law inferred.');
  const restraint=rows[0]?{...rows[0],...(rows.length>1?{additionalRestraints:rows.slice(1)}:{})}:null;
  doc.supports.push({id:owner+':SUPPORT',componentId:owner,supportAnchorId:a,supportKind:externalKind,hostCandidates,restraint,diagnostics:[]});
  doc.components.push({id:owner,type:'SUPPORT',name:n.supportTag??nodeId,rawAttributes:{'SUPPORT-KIND':externalKind,'ENGINEERING-RESTRAINTS':JSON.stringify(rows)},anchorIds:[a],portIds:[],segmentIds:[],supportId:owner+':SUPPORT',confidence:'EXPLICIT_ENGINEERING',diagnostics:[]});
 }
 for(const [nodeId,ports] of portsAt){for(const p of ports)p.connectedPortIds=ports.filter(q=>q!==p).map(q=>q.id);if(ports.length>1)doc.topologyHints.push({id:id('J',nodeId),kind:'AUTHORED_SHARED_NODE',nodeId,portIds:ports.map(p=>p.id),confidence:'EXPLICIT_ENGINEERING'});}
 return doc;
}
export function exportAuthoredUxml(state,projectFrame){const graph=authoredUxmlGraph(state,projectFrame);return {text:toUxmlXml(graph),loss:graph.lossContract,components:graph.components.length,segments:graph.segments.length,supports:graph.supports.length,graph};}
export function parseAuthoredUxml(text){
 const doc=fromUxmlXml(text),frame=doc.header?.projectFrame,schema=doc.header?.authoredSchema;if(![AUTHORED_SCHEMA,AUTHORED_LEGACY_SCHEMA].includes(schema)||doc.adapter?.authoredSchema!==schema||doc.units?.coordinates!=='MM')throw Error('Not an authored Sketcher UXML contract.');
 checkProjectFrame(frame);if(stable(doc.header.axes)!==stable(axesBlock('Simplified_Analysis','+'+frame.upAxis)))throw Error('Authored UXML axes witness mismatch.');let nodes=Object.create(null);const segments=[],anchorMap=new Map(),nodeOrder=new Map();
 for(const a of doc.anchors){if(anchorMap.has(a.id))throw Error('Duplicate authored anchor');anchorMap.set(a.id,a);if(!a.authoredNodeId)continue;
  const node={...a.authoredNodeFields,pos:arr(fromStored(a.point,'+'+frame.upAxis))};if(nodes[a.authoredNodeId]&&stable(nodes[a.authoredNodeId])!==stable(node))throw Error('Conflicting authored node/port witness.');nodes[a.authoredNodeId]=node;nodeOrder.set(a.authoredNodeId,a.authoredNodeOrder);}
 nodes=Object.fromEntries(Object.entries(nodes).sort(([a],[b])=>nodeOrder.get(a)-nodeOrder.get(b)));
 for(const s of [...doc.segments].sort((a,b)=>a.authoredMemberOrder-b.authoredMemberOrder)){const a=anchorMap.get(s.startAnchorId),b=anchorMap.get(s.endAnchorId);if(!a?.authoredNodeId||!b?.authoredNodeId||s.authoredMemberFields?.id!==s.authoredMemberId)throw Error('Authored segment owner/port missing.');
  segments.push({...s.authoredMemberFields,startNode:a.authoredNodeId,endNode:b.authoredNodeId});}
 const native={version:1,nodes,segments,projectFrame:frame,workingPlane:doc.header.workingPlane,workingElevation:doc.header.workingElevation,designTemperature:doc.header.designTemperature,...(doc.header.authoredCaseProfile?{sketchCaseProfile:doc.header.authoredCaseProfile}:{}),sourceModel:null};
 validateNativeSketch(native);const rebuilt=authoredUxmlGraph(native,frame,{schema});
 for(const k of ['components','anchors','ports','segments','supports','topologyHints','lossContract'])if(stable(doc[k])!==stable(rebuilt[k]))throw Error('Authored UXML '+k+' witness mismatch; no partial import.');
 return {native,loss:doc.lossContract};
}
