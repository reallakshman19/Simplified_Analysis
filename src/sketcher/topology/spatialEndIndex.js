import {connectedGroups} from './validateSketchTopology.js';
import {connectionIndex} from '../commands/connectionIndex.js';
import {liveSupportCustody} from '../commands/liveSupportCustody.js';
import {referenceReviewIndex,liveReferenceState} from '../commands/sourceReferenceReview.js';
export function connectivityInventory({nodes,segments,sourceModel},toleranceMm=1){
 if(!Number.isFinite(toleranceMm)||toleranceMm<0||toleranceMm>7)return null;
 const idx=connectionIndex(segments),groups=connectedGroups(nodes,segments),groupOf=new Map(groups.flatMap((g,i)=>g.nodeIds.map(id=>[id,i+1])));
 const positions=new Map(),grid=new Map(),ends=[],orphans=[],invalid=[];
 const cell=toleranceMm||1,coords=p=>toleranceMm?p.map(v=>Math.floor(v/cell)):p.map(v=>Object.is(v,-0)?0:v);
 for(const [id,n] of Object.entries(nodes)){
  if(!Array.isArray(n.pos)||n.pos.length!==3||!n.pos.every(Number.isFinite)){invalid.push(id);continue;}
  const degree=idx.byNode.get(id)?.length||0,sourceOwned=!!(n.sourceComponentUid||n.meta?.sourceBranchId||n.meta?.sourceSupportRecords?.length||n.meta?.uxmlSupportRecords?.length||n.meta?.sourceSupportEvidence?.length),protectedPort=sourceOwned||n.type!=='free'||!!(n.supportType||n.support||n.meta?.authoredSupport||n.meta?.internalPort||n.meta?.catalogueTeeGroup);
  const v={id,position:n.pos,degree,group:groupOf.get(id)??null,sourceOwned,protectedPort};
  positions.set(id,v);const k=coords(n.pos).join('|');if(!grid.has(k))grid.set(k,[]);grid.get(k).push(v);
  if(degree===1)ends.push(v);if(!degree)orphans.push(v);
 }
 const nearby=[];let examined=0,truncated=false;
 outer:for(const end of ends){const q=coords(end.position);for(let x=-1;x<=1;x++)for(let y=-1;y<=1;y++)for(let z=-1;z<=1;z++){
  if(!toleranceMm&&(x||y||z))continue;
  for(const other of grid.get([q[0]+x,q[1]+y,q[2]+z].join('|'))||[]){
   if(other.id===end.id||other.degree===1&&other.id<end.id)continue;
   if(++examined>250000||nearby.length>=25000){truncated=true;break outer;}
   const d=Math.hypot(...end.position.map((v,i)=>v-other.position[i]));if(d>toleranceMm)continue;
   nearby.push({a:end.id,b:other.id,distanceMm:d,status:sourceModel||end.protectedPort||other.protectedPort?'SOURCE_OR_PROTECTED':end.group===other.group?'SAME_GROUP':other.degree!==1?'NONTERMINAL':'REVIEW_ONLY'});
  }
 }}
 nearby.sort((a,b)=>a.distanceMm-b.distanceMm||a.a.localeCompare(b.a)||a.b.localeCompare(b.b));
 const refIndex=referenceReviewIndex(nodes,segments),references=(sourceModel?.links??[]).map(l=>({branchId:l.branchId,field:l.field,reference:l.reference,targetBranchId:l.targetBranchId,...liveReferenceState(nodes,segments,l,refIndex)}));
 return {groups,ends,orphans,invalid,nearby,references,custody:liveSupportCustody(nodes,segments,sourceModel),examined,truncated};
}
