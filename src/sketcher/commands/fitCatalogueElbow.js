import {retainedPipeProperties} from './pipeMassCustody.js';
import {connectionIndex} from './connectionIndex.js';
import {multiSpanTransaction} from './multiSpanTransaction.js';
import {deriveSourceElbow90} from '../adapters/sourcePhysicalEvidence.js';
// Replace a real two-leg pipe corner by a source-sized circular bend. The
// original corner node becomes the arrival port; both original pipe IDs survive.
export function fitCatalogueElbow(state,nodeId,result){
  const row=result?.row,q=result?.query,n=state.nodes[nodeId];
  if(q?.componentType!=='ELBOW_90'||!n||n.meta?.sourceSupportRecords?.length||n.support||n.supportType||n.restraint&&Object.keys(n.restraint).length||!['free','elbow'].includes(n.type||'free'))return null;
  const index=connectionIndex(state.segments),spans=index.byNode.get(nodeId)||[];
  if(spans.length!==2||spans.some(s=>(s.properties?.type??s.type)!=='PIPE'||s.properties?.componentLengthBasis))return null;
  const radius=row.c2e_mm,od=row.od_mm;if(!(radius>od/2&&od>0))return null;
  const match=s=>{const p=s.properties||{},dn=Number(p.pipe?.dn_mm??p.dn_mm??p.bore??s.bore),nps=Number(p.pipe?.nps??p.nps);return (dn>0||nps>0)&&(!(dn>0)||dn===Number(row.dn))&&(!(nps>0)||nps===Number(q.nps));};
  if(!spans.every(match))return null;
  const branches=spans.map(s=>s.properties?.sourceBranchId??s.sourceBranchId??null);
  if(branches[0]!==branches[1])return null;
  const other=spans.map(s=>s.startNode===nodeId?s.endNode:s.startNode),v=n.pos;
  const rays=other.map(id=>state.nodes[id]?.pos?.map((x,i)=>x-v[i]));
  if(rays.some(r=>!r))return null;const lengths=rays.map(r=>Math.hypot(...r));if(lengths.some(l=>!(l>radius)))return null;
  const [u,w]=rays.map((r,i)=>r.map(x=>x/lengths[i]));
  if(Math.abs(u.reduce((s,x,i)=>s+x*w[i],0))>1e-8)return null;
  const arrival=v.map((x,i)=>x+radius*u[i]),departure=v.map((x,i)=>x+radius*w[i]),arc=deriveSourceElbow90(arrival,departure,v,'90degree',od);if(!arc)return null;
  let k=1;while(state.nodes[nodeId+'-bend-port-'+k]||index.byId.has(nodeId+'-bend-'+k))k++;
  const portId=nodeId+'-bend-port-'+k,bendId=nodeId+'-bend-'+k;
  const branch=branches[0],meta={...(n.meta||{}),derivedFromCorner:nodeId};
  const secondMeta={derivedFromCorner:nodeId,...(branch?{sourceBranchId:branch}:{})};
  const p0=spans[0].properties||{},section={...p0.pipe,od_mm:od,nps:q.nps,dn_mm:Number(row.dn),schedule:q.schedule};
  const bend={id:bendId,startNode:nodeId,endNode:portId,type:'ELBOW',length:radius*Math.PI/2,properties:{type:'ELBOW',componentType:'ELBOW_90',componentLengthBasis:'CATALOGUE_BEND_ARC',componentLength_mm:radius*Math.PI/2,od_mm:od,bore:Number(row.dn),nps:q.nps,schedule:q.schedule,material:p0.material,wall_mm:p0.pipe?.wall_mm??p0.wall_mm,pipe:section,componentWeight_kg:row.componentWeight_kg??null,catalogueRecord:row,catalogueQuery:q,propertySource:result.source,sourceElbowArc:{...arc,sweep:Math.PI/2,basis:'CATALOGUE_CENTER_TO_END'},...(branch?{sourceBranchId:branch}:{}),derivedFromCorner:nodeId}};
  const edit=(s,i)=>({...s,...(s.startNode===nodeId?{startNode:i?portId:nodeId}:{endNode:i?portId:nodeId}),length:lengths[i]-radius,properties:retainedPipeProperties(s.properties,(lengths[i]-radius)/lengths[i])});
  const tx=multiSpanTransaction(state,[{id:spans[0].id,segments:[edit(spans[0],0),bend]},{id:spans[1].id,segments:[edit(spans[1],1)]}],{[nodeId]:{...n,type:'free',pos:arrival,meta},[portId]:{type:'free',pos:departure,meta:secondMeta}});
  return tx?{...tx,selectedSegmentId:bendId}:null;
}
