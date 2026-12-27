// Explicit source corner evidence, not a nominal long-radius assumption.
import {deriveSourceElbow90} from '../adapters/sourcePhysicalEvidence.js';
const mag=x=>Math.hypot(...x);
const sub=(a,b)=>a.map((v,i)=>v-b[i]);
const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);
const finite=p=>Array.isArray(p)&&p.length===3&&p.every(Number.isFinite);
export function reviewedSourceCorner(nodes,segments,nodeId){
  const n=nodes[nodeId],touch=segments.filter(s=>s.startNode===nodeId||s.endNode===nodeId),records=n?.meta?.uxmlElbows??[];
  if(!n||!['free','elbow'].includes(n.type)||touch.length!==2||records.length!==1||n.support||n.supportType||Object.keys(n.restraint??{}).length||n.meta?.uxmlSupportRecords?.length||n.meta?.sourceSupportRecords?.length)return null;
  const record=records[0],corner=record.corner,tangents=record.tangents,od=record.pipe?.od_mm;
  if(!record.sourceId||!finite(corner)||!finite(n.pos)||mag(sub(corner,n.pos))>1e-6||!Array.isArray(tangents)||tangents.length!==2||!tangents.every(finite))return null;
  if(!touch.every(s=>s.properties?.type==='PIPE'&&s.properties?.sourceComponentUid&&(s.properties?.od_mm??s.properties?.pipe?.od_mm)===od))return null;
  const arc=deriveSourceElbow90(...tangents,corner,'90degree',od);
  if(!arc)return null;
  const matches=[];
  for(const s of touch){
    const farId=s.startNode===nodeId?s.endNode:s.startNode,far=nodes[farId]?.pos;
    if(!finite(far))return null;
    const d=sub(far,corner),length=mag(d);
    const choices=tangents.map((t,i)=>({i,v:sub(t,corner)})).filter(({v})=>Math.abs(dot(d,v)/(length*mag(v))-1)<1e-8);
    if(choices.length!==1||!(length>arc.radius+1e-6))return null;
    // Conservatively account for the source tangent of another corner sharing this leg.
    const otherRecords=nodes[farId]?.meta?.uxmlElbows??[];
    let cutback=0;
    for(const other of otherRecords)for(const t of other.tangents??[]){
      if(!finite(t))return null;
      const v=sub(t,far),l=mag(v);
      if(l>0&&dot(v,d)/(l*length)<-1+1e-8)cutback=Math.max(cutback,l);
    }
    if(length<=arc.radius+cutback+1e-6)return null;
    matches.push(choices[0].i);
  }
  return new Set(matches).size===2?{radius_mm:arc.radius,angle_deg:90,tangents,sourceId:record.sourceId}:null;
}
