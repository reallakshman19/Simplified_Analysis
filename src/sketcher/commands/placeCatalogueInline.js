import {sk13Conflict} from '../masterDb/sk13Catalogue.js';
import {retainedPipeProperties} from './pipeMassCustody.js';
import {makeValveDimensionFrame} from './valveDimensionFrame.js';
import {connectionIndex,rigidSpan} from './connectionIndex.js';
import {numericNps} from '../masterDb/normalizedFlangeLookup.js';

const valveFamilies=new Set(['VALVE_GATE','VALVE_GLOBE','VALVE_BUTTERFLY_WAFER','VALVE_SWING_CHECK','VALVE_WAFER_CHECK','VALVE_CONTROL']);
const flangeFamilies=new Set(['FLANGE_WN']);
const finitePoint=p=>Array.isArray(p)&&p.length===3&&p.every(Number.isFinite);
const baseProps=p=>Object.fromEntries(['pipe','nps','dn_mm','bore','od_mm','wall_mm','schedule','material','sourceBranchId'].filter(k=>p[k]!=null).map(k=>[k,p[k]]));
function protectedNode(n){
  return !n||!['free',undefined].includes(n.type)||Boolean(n.support||n.supportType&&n.supportType!=='free'||n.supportTag||n.sourceComponentUid||n.ownerId||Object.values(n.restraint??{}).some(Boolean)||
    Object.entries(n.meta??{}).some(([k,v])=>/source|owner|support/i.test(k)&&v!=null&&(!Array.isArray(v)||v.length)));
}
function endpointAllowed(state,index,nodeId){
  const node=state.nodes[nodeId];
  if(protectedNode(node)||index.byNode.get(nodeId)?.length!==1)return false;
  if((state.sourceModel?.links??[]).some(l=>[l.sourceNode,l.targetNode,l.canonicalSourceNode,l.canonicalTargetNode].includes(nodeId)))return false;
  if((state.sourceModel?.records??[]).some(r=>r.entityIds?.includes(nodeId)))return false;
  return !Object.entries(state.nodes).some(([id,n])=>id!==nodeId&&finitePoint(n.pos)&&Math.hypot(...n.pos.map((x,i)=>x-node.pos[i]))<1e-7);
}
function planInline(state,id,length,station,details){
  if(state.interactionMode==='view')return null;
  const index=connectionIndex(state.segments),seg=index.byId.get(id),p=seg?.properties??{};
  if(!seg||rigidSpan(seg)||(p.type??seg.type)!=='PIPE'||p.catalogueGroupId||seg.catalogueGroupId||p.ownerId||seg.ownerId||p.sourceElbowArc||seg.arc||!(Number.isFinite(length)&&length>0))return null;
  // Unknown or negative explicit whole-pipe mass cannot be safely repartitioned.
  for(const m of [p.massKg,p.componentWeight_kg,p.component?.componentWeight_kg])if(m!=null&&(!Number.isFinite(m)||m<0))return null;
  if(p.component?.weightIncludesBody||seg.massKg!=null||seg.componentWeight_kg!=null)return null;
  const a=state.nodes[seg.startNode]?.pos,b=state.nodes[seg.endNode]?.pos;
  if(!finitePoint(a)||!finitePoint(b))return null;
  const L=Math.hypot(...a.map((v,i)=>b[i]-v));
  if(!(L>length))return null;
  const legacy=typeof station==='number', datum=legacy?'center':station?.datum, d=legacy?station*L:station?.station_mm;
  if(!Number.isFinite(d)||!['start','center','end'].includes(datum)||d<0||d>L)return null;
  let lo=d-(datum==='start'?0:datum==='center'?length/2:length),hi=lo+length;
  // A tiny numerical tolerance is used only to normalize arithmetic at an exact endpoint.
  const eps=1e-8;
  if(lo< -eps||hi>L+eps)return null;
  if(Math.abs(lo)<=eps)lo=0;
  if(Math.abs(hi-L)<=eps)hi=L;
  const atStart=lo===0,atEnd=hi===L;
  if(atStart&&atEnd||legacy&&(atStart||atEnd))return null;
  if(atStart&&!endpointAllowed(state,index,seg.startNode)||atEnd&&!endpointAllowed(state,index,seg.endNode))return null;
  const axis=b.map((v,i)=>(v-a[i])/L);
  // A separate protected station located on the occupied interval cannot silently become buried in a fitting.
  if(Object.entries(state.nodes).some(([nid,n])=>{
    if(nid===seg.startNode||nid===seg.endNode||!protectedNode(n)||!finitePoint(n.pos))return false;
    const v=n.pos.map((x,i)=>x-a[i]),projection=v.reduce((sum,x,i)=>sum+x*axis[i],0);
    return projection>=lo-eps&&projection<=hi+eps&&Math.hypot(...v.map((x,i)=>x-projection*axis[i]))<=eps;
  }))return null;
  let k=1;while(state.nodes[id+'-port-'+k]||state.nodes[id+'-port-'+(k+1)])k+=2;
  const n1=atStart?seg.startNode:id+'-port-'+k,n2=atEnd?seg.endNode:id+'-port-'+(k+1);
  let suffix=1;while(index.byId.has(id+'-down-'+suffix)||index.byId.has(id+'-component-'+suffix))suffix++;
  const cid=id+'-component-'+suffix,did=id+'-down-'+suffix;
  const cataloguePorts=[{nodeId:n1,role:'start',placementDirection:axis.map(v=>-v)},{nodeId:n2,role:'end',placementDirection:axis}];
  const sourceBranchId=p.sourceBranchId??seg.sourceBranchId;
  const component={id:cid,startNode:n1,endNode:n2,length,type:details.type,properties:{
    ...baseProps(p),...(sourceBranchId?{sourceBranchId}:{}),...details.properties(axis),type:details.type,componentLength_mm:length,
    componentWeight_kg:details.weight??null,cataloguePorts,sourceParentSegmentId:id,
    inlinePlacement:{datum,station_mm:d,start_mm:lo,end_mm:hi,sourcePipeLength_mm:L},
  }};
  const port=distance=>({pos:a.map((v,i)=>v+axis[i]*distance),type:'free',meta:{derivedFromSegmentId:id,...(sourceBranchId?{sourceBranchId}:{})}});
  const nodes={...state.nodes,...(!atStart?{[n1]:port(lo)}:{}),...(!atEnd?{[n2]:port(hi)}:{})};
  const props=(fraction,role)=>({...retainedPipeProperties(p,fraction),sourceParentSegmentId:p.sourceParentSegmentId??id,sourceSplitRole:role});
  const upstream={...seg,endNode:n1,length:lo,properties:props(lo/L,'INLINE_RETAINED_UPSTREAM')};
  const downstream={...seg,id:atStart?id:did,startNode:n2,length:L-hi,properties:props((L-hi)/L,'INLINE_RETAINED_DOWNSTREAM')};
  return {nodes,segments:state.segments.flatMap(s=>s.id===id?[...(!atStart?[upstream]:[]),component,...(!atEnd?[downstream]:[])]:[s]),selectedSegmentId:cid};
}

// Exact physical catalogue length. Numeric ratio remains the legacy interior center datum;
// explicit stations are millimetres from the selected pipe's live start node.
export function placeCatalogueInline(state,id,result,station,facePort,valveEnvelope){
  const seg=state.segments.find(s=>s.id===id),row=result?.row,q=result?.query;
  if(!seg||!row||row.referenceOnly||!q||sk13Conflict(q)||typeof result.source!=='string'||!result.source.trim()||row.dataStatus&&!['READY','PARTIAL'].includes(row.dataStatus)||row.componentType&&row.componentType!==q.componentType)return null;
  const isValve=valveFamilies.has(q.componentType);
  if(!isValve&&!flangeFamilies.has(q.componentType))return null;
  const nps=numericNps(seg.properties?.pipe?.nps??seg.properties?.nps??seg.nps);
  const dn=Number(seg.properties?.pipe?.dn_mm??seg.properties?.bore??seg.bore);
  if(!(nps>0||dn>0)|| (nps>0&&nps!==numericNps(q.nps)) || (dn>0&&!(Number(row.dn)>0&&dn===Number(row.dn))))return null;
  if(row.nps!=null&&numericNps(row.nps)!==numericNps(q.nps))return null;
  if(row.componentWeight_kg!=null&&(!Number.isFinite(row.componentWeight_kg)||row.componentWeight_kg<0))return null;
  const wn=row.weldNeckEnvelope;
  if(wn&&facePort!=='start'&&facePort!=='end')return null;
  const length=isValve?row.faceToFace_mm:wn?.length??row.thickness_mm;
  if(row.sourceFieldBasis){
    const dim=row.sourceFieldBasis[isValve?'faceToFace_mm':'thickness_mm'];
    if(!wn&&(!dim||!['SOURCE_VALUE','DERIVED_VALUE'].includes(dim[1])||dim[0]!==length))return null;
    const weight=row.sourceFieldBasis.componentWeight_kg;
    if(row.componentWeight_kg!=null&&(!weight||!['SOURCE_VALUE','DERIVED_VALUE'].includes(weight[1])||weight[0]!==row.componentWeight_kg))return null;
  }
  return planInline(state,id,length,station,{type:isValve?'VALVE':'FLANGE',weight:row.componentWeight_kg,properties:axis=>{
    const section=Number.isFinite(row.od_mm)&&row.od_mm>0?{...seg.properties?.pipe,od_mm:row.od_mm,...(Number.isFinite(row.wall_mm)&&row.wall_mm>0?{wall_mm:row.wall_mm}:{})}:null;
    const valve=isValve?makeValveDimensionFrame(row,valveEnvelope,axis):null;
    return {componentType:q.componentType,...(row.sk13GeometryOnly||q.componentType!=='VALVE_GATE'&&q.componentType!=='FLANGE_WN'?{componentMechanicsReview:'GEOMETRY_ONLY_UNQUALIFIED'}:{}),componentLengthBasis:isValve?'CATALOGUE_FACE_TO_FACE':wn?'CATALOGUE_WN_LENGTH':'CATALOGUE_DISK_THICKNESS_ONLY',...(wn?{flangeFacePort:facePort}:{}),...(valve?{valveDisplayEnvelope:valve}:{}),...(section?{pipe:section,od_mm:section.od_mm,...(section.wall_mm?{wall_mm:section.wall_mm}:{})}:{}),propertySource:result.source,catalogueRecord:row,catalogueQuery:q,ratingClass:q.rating};
  }});
}

// User-authored rigid body: explicit length and body mass, labelled as user evidence.
// No stiffness, body envelope, catalogue pressure rating or unproven dimensions are invented.
export function placeCustomRigidInline(state,id,dimensions,station){
  const {length_mm,mass_kg,label}=dimensions??{};
  if(!Number.isFinite(length_mm)||length_mm<=0||!Number.isFinite(mass_kg)||mass_kg<0||typeof label!=='string'||!label.trim())return null;
  return planInline(state,id,length_mm,station,{type:'RIGID',weight:mass_kg,properties:()=>({componentType:'CUSTOM_RIGID',componentMechanicsReview:'GEOMETRY_ONLY_UNQUALIFIED',componentLengthBasis:'USER_EXPLICIT_LENGTH',customRigidLabel:label.trim(),massKg:mass_kg,massBasis:'USER_EXPLICIT_BODY_MASS',propertySource:'USER_EXPLICIT_LENGTH_AND_BODY_MASS',component:{weightIncludesBody:true}})});
}

// Live port vectors come from current graph endpoints, never stale placement metadata.
export function currentCataloguePorts(segment,nodes){
  const ports=segment.properties?.cataloguePorts;
  if(!Array.isArray(ports)||!ports.length||ports.length>2)return [];
  const a=nodes[segment.startNode]?.pos,b=nodes[segment.endNode]?.pos;
  if(!a||!b)return [];
  const v=b.map((x,i)=>x-a[i]),length=Math.hypot(...v);
  if(!(length>0))return [];
  return ports.filter(p=>['start','end'].includes(p.role)).map(p=>p.role==='start'?{...p,nodeId:segment.startNode,position:a,direction:v.map(x=>-x/length)}:{...p,nodeId:segment.endNode,position:b,direction:v.map(x=>x/length)});
}
