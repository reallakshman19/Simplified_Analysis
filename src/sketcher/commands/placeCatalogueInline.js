import {retainedPipeProperties,newCatalogueComponentProperties} from './pipeMassCustody.js';
import {makeValveDimensionFrame} from './valveDimensionFrame.js';
// Exact catalogue length placement on an existing straight pipe; no assumed port dimensions.
export function placeCatalogueInline(state,id,result,ratio,facePort,valveEnvelope){
  const seg=state.segments.find(s=>s.id===id),row=result?.row,q=result?.query;
  if(!seg||!row||!q||!Number.isFinite(ratio)||ratio<=0||ratio>=1)return null;
  if((seg.properties?.type??seg.type)!=='PIPE'||!(/^(VALVE|FLANGE)_/.test(q.componentType)))return null;
  const nps=Number(seg.properties?.pipe?.nps??seg.properties?.nps??seg.nps);
  const dn=Number(seg.properties?.pipe?.dn_mm??seg.properties?.bore??seg.bore);
  if(!(nps>0||dn>0)|| (nps>0&&nps!==Number(q.nps)) || (dn>0&&!(Number(row.dn)>0&&dn===Number(row.dn))))return null;
  const wn=row.weldNeckEnvelope;
  if(q.componentType==='FLANGE_BLIND')return null;
  if(wn&&facePort!=='start'&&facePort!=='end')return null;
  const length=Number(q.componentType.startsWith('VALVE_')?row.faceToFace_mm:wn?.length??row.thickness_mm);
  // Flange thickness is disk thickness only, not weld-neck face-to-weld length.
  // Retain explicit dimensional basis so consumers cannot confuse it with a full body envelope.
  const a=state.nodes[seg.startNode]?.pos,b=state.nodes[seg.endNode]?.pos;
  if(!a||!b||!(length>0&&Number.isFinite(length)))return null;
  const L=Math.hypot(...a.map((v,i)=>b[i]-v)),lo=ratio-length/(2*L),hi=ratio+length/(2*L);
  if(!(lo>0&&hi<1))return null;
  let k=1;while(state.nodes[id+'-port-'+k]||state.nodes[id+'-port-'+(k+1)])k+=2;
  const n1=id+'-port-'+k,n2=id+'-port-'+(k+1),p=t=>a.map((v,i)=>v+(b[i]-v)*t);
  const used=new Set(state.segments.map(s=>s.id));let suffix=1;while(used.has(id+'-down-'+suffix)||used.has(id+'-component-'+suffix))suffix++;
  const cid=id+'-component-'+suffix,did=id+'-down-'+suffix;
  const axis=b.map((v,i)=>(v-a[i])/L);
  const cataloguePorts=[{nodeId:n1,role:'start',placementDirection:axis.map(v=>-v)},{nodeId:n2,role:'end',placementDirection:axis}];
  const section=Number.isFinite(row.od_mm)&&row.od_mm>0?{...seg.properties?.pipe,od_mm:row.od_mm,...(Number.isFinite(row.wall_mm)&&row.wall_mm>0?{wall_mm:row.wall_mm}:{})}:null;
  const valve=q.componentType.startsWith('VALVE_')?makeValveDimensionFrame(row,valveEnvelope,axis):null;
  const component={...seg,id:cid,startNode:n1,endNode:n2,length,type:q.componentType.startsWith('VALVE_')?'VALVE':'FLANGE',properties:{...newCatalogueComponentProperties(seg.properties,row.componentWeight_kg),type:q.componentType.startsWith('VALVE_')?'VALVE':'FLANGE',componentType:q.componentType,componentLength_mm:length,componentLengthBasis:q.componentType.startsWith('VALVE_')?'CATALOGUE_FACE_TO_FACE':wn?'CATALOGUE_WN_LENGTH':'CATALOGUE_DISK_THICKNESS_ONLY',...(wn?{flangeFacePort:facePort}:{}),...(valve?{valveDisplayEnvelope:valve}:{}),...(section?{pipe:section,od_mm:section.od_mm,...(section.wall_mm?{wall_mm:section.wall_mm}:{})}:{}),componentWeight_kg:row.componentWeight_kg??null,propertySource:result.source,catalogueRecord:row,catalogueQuery:q,cataloguePorts,ratingClass:q.rating,sourceParentSegmentId:id}};
  const sourceBranchId=seg.properties?.sourceBranchId??seg.sourceBranchId;
  const port=pos=>({pos,type:'free',...(sourceBranchId?{meta:{sourceBranchId,derivedFromSegmentId:id}}:{})});
  return {nodes:{...state.nodes,[n1]:port(p(lo)),[n2]:port(p(hi))},segments:state.segments.flatMap(s=>s.id===id?[{...seg,endNode:n1,length:L*lo,properties:retainedPipeProperties(seg.properties,lo)},component,{...seg,id:did,startNode:n2,length:L*(1-hi),properties:retainedPipeProperties(seg.properties,1-hi)}]:[s]),selectedSegmentId:cid};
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
