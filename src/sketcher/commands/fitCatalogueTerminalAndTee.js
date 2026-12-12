import {retainedPipeProperties} from './pipeMassCustody.js';
import {connectionIndex} from './connectionIndex.js';
import {multiSpanTransaction} from './multiSpanTransaction.js';
const length=v=>Math.hypot(...v);
const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);
const sub=(a,b)=>a.map((v,i)=>v-b[i]);
const scaleAdd=(a,v,l)=>a.map((x,i)=>x+v[i]*l);
const pipe=s=>(s.properties?.type??s.type)==='PIPE'&&!s.properties?.componentLengthBasis;
const attached=n=>!!(n?.meta?.sourceSupportRecords?.length||n?.support||n?.supportType||Object.values(n?.restraint||{}).some(Boolean)||['anchor','guide','support'].includes(n?.type));
const sizeMatches=(s,q,row)=>{
  const p=s.properties||{},dn=Number(p.pipe?.dn_mm??p.dn_mm??p.bore??s.bore),nps=Number(p.pipe?.nps??p.nps),sch=p.pipe?.schedule??p.schedule;
  return (dn>0||nps>0)&&(!(dn>0)||dn===Number(row.dn))&&(!(nps>0)||nps===Number(q.nps))&&(!sch||String(sch)===String(q.schedule));
};
function uniqueId(base,used){let id=base,i=1;while(used.has(id))id=base+'-'+i++;used.add(id);return id;}
function portNode(s,id,pos){const branch=s.properties?.sourceBranchId??s.sourceBranchId;return {type:'free',pos,meta:{derivedFromSegmentId:s.id,derivedFromNodeId:id,...(branch?{sourceBranchId:branch}:{})}};}
function replaceEndpoint(s,nodeId,portId,remaining,original){return {...s,...(s.startNode===nodeId?{startNode:portId}:{endNode:portId}),length:remaining,properties:retainedPipeProperties(s.properties,remaining/original)};}
function section(s,row,q){const p=s.properties||{};return {...p.pipe,od_mm:row.od_mm,dn_mm:Number(row.dn),nps:q.nps,schedule:q.schedule};}
function componentProps(s,result,type,basis,L,extra){const row=result.row,q=result.query,p=s.properties||{},branch=p.sourceBranchId??s.sourceBranchId;
  return {type,componentType:q.componentType,componentLengthBasis:basis,componentLength_mm:L,od_mm:row.od_mm,bore:Number(row.dn),nps:q.nps,schedule:q.schedule,
    pipe:section(s,row,q),material:p.material,wall_mm:p.pipe?.wall_mm??p.wall_mm,propertySource:result.source,catalogueRecord:row,catalogueQuery:q,
    sourceParentSegmentId:s.id,...(branch?{sourceBranchId:branch}:{}),catalogueEnvelopeOnly:true,...extra};
}
function incident(state,nodeId,result,count){
  const n=state.nodes[nodeId],row=result?.row,q=result?.query,index=connectionIndex(state.segments),spans=index.byNode.get(nodeId)||[];
  if(!n||!row||!q||attached(n)||spans.length!==count||!(row.od_mm>0)||!spans.every(s=>pipe(s)&&sizeMatches(s,q,row)))return null;
  const rays=spans.map(s=>{const other=s.startNode===nodeId?s.endNode:s.startNode,pos=state.nodes[other]?.pos;const v=pos?sub(pos,n.pos):null,L=v?length(v):0;return {s,L,u:L>0?v.map(x=>x/L):null};});
  if(rays.some(r=>!r.u))return null;return {n,row,q,rays,index};
}
// Exact cap external extent only: source does not define the curved head profile.
// Preserve the original terminal identity; create a real weld port inboard.
export function fitCatalogueCap(state,nodeId,result,variant){
  if(result?.query?.componentType!=='CAP')return null;
  const data=incident(state,nodeId,result,1);if(!data)return null;
  const {n,row,rays,index}=data,[ray]=rays,L=variant==='E1'?row.overCapE1_mm:variant==='E'?row.overCap_mm:null;
  if(!(L>0&&ray.L>L))return null;
  const portId=uniqueId(nodeId+'-cap-weld',new Set(Object.keys(state.nodes))),capId=uniqueId(nodeId+'-cap',new Set(index.byId.keys()));
  const pos=scaleAdd(n.pos,ray.u,L),pipeSeg=replaceEndpoint(ray.s,nodeId,portId,ray.L-L,ray.L);
  const cap={id:capId,startNode:portId,endNode:nodeId,type:'CAP',length:L,properties:componentProps(ray.s,result,'CAP','CATALOGUE_CAP_'+variant,L,{componentWeight_kg:row.componentWeight_kg??null,cataloguePorts:[{nodeId:portId,role:'start',placementDirection:ray.u}],catalogueCapVariant:variant})};
  const tx=multiSpanTransaction(state,[{id:ray.s.id,segments:[pipeSeg,cap]}],{[portId]:portNode(ray.s,nodeId,pos),[nodeId]:{...n,type:'free'}});
  return tx?{...tx,selectedSegmentId:capId}:null;
}
// Three exact source-sized tangent ports. No guessed crotch profile or mass distribution.
// Total catalogue weight is owned by the group at the central node, not each leg.
export function fitCatalogueTee(state,nodeId,result){
  if(result?.query?.componentType!=='TEE_STRAIGHT')return null;
  const data=incident(state,nodeId,result,3);if(!data)return null;
  const {n,row,rays,index}=data;
  const pair=[[0,1],[0,2],[1,2]].find(([i,j])=>Math.abs(dot(rays[i].u,rays[j].u)+1)<1e-8);
  if(!pair)return null;const branch=[0,1,2].find(i=>!pair.includes(i));
  if(pair.some(i=>Math.abs(dot(rays[i].u,rays[branch].u))>1e-8))return null;
  const dims=rays.map((_,i)=>i===branch?row.branchC2e_mm:row.c2e_mm);
  if(dims.some((d,i)=>!(d>0&&rays[i].L>d)))return null;
  const nodesUsed=new Set(Object.keys(state.nodes)),spansUsed=new Set(index.byId.keys()),groupId=uniqueId(nodeId+'-tee',spansUsed);
  const ports=[],edits=[],nodePatch={};
  for(let i=0;i<3;i++){
    const ray=rays[i],L=dims[i],portId=uniqueId(groupId+'-port-'+i,nodesUsed),legId=uniqueId(groupId+'-leg-'+i,spansUsed),role=i===branch?'branch':'run';
    const pos=scaleAdd(n.pos,ray.u,L);ports.push({nodeId:portId,legId,role,direction:ray.u,centerToEndMm:L});
    nodePatch[portId]=portNode(ray.s,nodeId,pos);
    const leg={id:legId,startNode:nodeId,endNode:portId,type:'TEE',length:L,properties:componentProps(ray.s,result,'TEE','CATALOGUE_TEE_CENTER_TO_END',L,{catalogueGroupId:groupId,cataloguePortRole:role,cataloguePorts:[{nodeId:portId,role:'end',placementDirection:ray.u}],componentWeight_kg:null})};
    edits.push({id:ray.s.id,segments:[replaceEndpoint(ray.s,nodeId,portId,ray.L-L,ray.L),leg]});
  }
  nodePatch[nodeId]={...n,type:'tee',meta:{...n.meta,catalogueTeeGroup:{id:groupId,ports,catalogueRecord:row,catalogueQuery:result.query,source:result.source,componentWeight_kg:row.componentWeight_kg??null,massAssignment:'GROUP_TOTAL_NOT_DISTRIBUTED'}}};
  const tx=multiSpanTransaction(state,edits,nodePatch);
  return tx?{...tx,selectedNodeId:nodeId}:null;
}
