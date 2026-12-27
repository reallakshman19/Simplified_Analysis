// SK-01: conservative, source-safe planner. No coordinate-derived source joins.
import {connectedGroups,validateSketchTopology} from './validateSketchTopology.js';
import {connectionIndex} from '../commands/connectionIndex.js';
import {recordNodeChanges} from '../commands/nodeChanges.js';

export const MAX_REPAIR_TOLERANCE_MM=7;
const MIN_LENGTH=1e-6;
const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
const sub=(a,b)=>a.map((x,i)=>x-b[i]);
const mag=x=>Math.hypot(...x);
const unit=x=>mag(x)>MIN_LENGTH?x.map(v=>v/mag(x)):null;
const point=p=>Array.isArray(p)&&p.length===3&&p.every(Number.isFinite);
const kind=s=>String(s?.properties?.type??s?.type??'').toUpperCase();
const inhabited=value=>value!==null&&value!==undefined&&value!==false&&value!==''&&(!(typeof value==='object')||Object.keys(value).length>0);
const protectedNode=n=>!n||n.type!=='free'||Object.entries(n).some(([k,v])=>!['pos','type'].includes(k)&&inhabited(v));
const protectedSpan=s=>kind(s)!=='PIPE'||Object.entries({...s,...s.properties,...s.properties?.pipe}).some(([k,v])=>/source|manualLock|rigid|componentLength|owner|support|restraint|port|arc|massKg|weight_kg|weightKg/i.test(k)&&inhabited(v));
const section=s=>{const p={...s,...s.properties,...s.properties?.pipe};return {
  dn:p.dn_mm??p.bore??p.dn,nps:p.nps,od:p.od_mm??p.odMm,wall:p.wall_mm??p.wt,schedule:p.schedule,material:p.material,rating:p.ratingClass??p.rating,
}};
function compatible(a,b){
  const x=section(a),y=section(b);
  const known=['dn','nps','od'].some(k=>Number.isFinite(Number(x[k]))&&Number(x[k])>0&&Number(x[k])===Number(y[k]));
  if(!known)return false;
  return Object.keys(x).every(k=>!inhabited(x[k])&&!inhabited(y[k])||String(x[k]??'').trim().toUpperCase()===String(y[k]??'').trim().toUpperCase());
}
const fail=(reason,base={})=>({ok:false,reason,pairs:[],rejected:[],...base});
export function planAutoConnect({nodes={},segments=[],sourceModel=null,modelRevision,toleranceMm=1}={}){
  const basis={nodes,segments,sourceModel,modelRevision,toleranceMm};
  if(typeof toleranceMm!=='number'||!Number.isFinite(toleranceMm)||toleranceMm<0||toleranceMm>MAX_REPAIR_TOLERANCE_MM)return fail('Set an explicit tolerance from 0 to '+MAX_REPAIR_TOLERANCE_MM+' mm.',basis);
  // Until source-record-specific repair review is available, preserve every imported model.
  if(sourceModel)return fail('Imported/source-owned graph: use Source Reference Review; proximity repair is not permitted.',basis);
  if(Object.values(nodes).some(n=>!point(n?.pos))||new Set(segments.map(s=>s.id)).size!==segments.length||!validateSketchTopology(nodes,segments).ok)return fail('Resolve existing invalid topology before connecting free ends.',basis);
  const groups=new Map(connectedGroups(nodes,segments).flatMap((g,i)=>g.nodeIds.map(id=>[id,i])));
  const {byNode}=connectionIndex(segments);
  // Search all finite endpoint stations (including protected nodes); an ambiguous
  // nearby station must not become a unique match by excluding its owner.
  const ends=Object.keys(nodes).sort().filter(id=>point(nodes[id].pos));
  const degree1=new Set(ends.filter(id=>byNode.get(id)?.length===1));
  const cell=toleranceMm||1;
  const grid=new Map();
  const bucket=p=>toleranceMm===0?p.map(x=>Object.is(x,-0)?0:x):p.map(x=>Math.floor(x/cell));
  const key=p=>p.join('|');
  for(const id of ends){const k=key(bucket(nodes[id].pos));if(!grid.has(k))grid.set(k,[]);grid.get(k).push(id);}
  const nearby=new Map(ends.map(id=>[id,[]])),all=[];
  let examined=0;
  for(const id of ends){
    const p=nodes[id].pos,q=bucket(p);
    for(let x=-1;x<=1;x++)for(let y=-1;y<=1;y++)for(let z=-1;z<=1;z++){
      if(toleranceMm===0&&(x||y||z))continue;
      const k=key([q[0]+x,q[1]+y,q[2]+z]);
      for(const other of grid.get(k)||[]){
        if(other<=id||!degree1.has(id)&&!degree1.has(other))continue;
        if(++examined>250000)return fail('Dense or ambiguous neighbourhood; reduce tolerance or divide model into reviewed systems.',{...basis,examined});
        const distance=mag(sub(nodes[other].pos,p));
        if(distance<=toleranceMm){nearby.get(id).push(other);nearby.get(other).push(id);all.push({keep:id,drop:other,distanceMm:distance});}
      }
    }
  }
  const pairs=[],rejected=[];
  // A same-group tiny pipe, supported endpoint or fitting is never admissible.
  for(const pair of all){
    const {keep,drop}=pair,ka=nodes[keep],kb=nodes[drop],a=byNode.get(keep)?.[0],b=byNode.get(drop)?.[0];
    const far=(s,id)=>s?nodes[s.startNode===id?s.endNode:s.startNode]?.pos:null;
    const av=far(a,keep),bv=far(b,drop);
    let reason=null;
    if(groups.get(keep)===groups.get(drop))reason='SAME_CONNECTED_GROUP';
    else if(!degree1.has(keep)||!degree1.has(drop)||protectedNode(ka)||protectedNode(kb)||protectedSpan(a)||protectedSpan(b))reason='PROTECTED_OR_NONPIPE';
    else if(nearby.get(keep).length!==1||nearby.get(drop).length!==1)reason='AMBIGUOUS_NEARBY_ENDS';
    else if(!compatible(a,b))reason='SECTION_OR_MATERIAL_UNVERIFIED';
    else if(!point(av)||!point(bv))reason='INVALID_POSITION';
    else{
      const au=unit(sub(av,ka.pos)),bu=unit(sub(bv,kb.pos)),newBu=unit(sub(bv,ka.pos));
      const gap=sub(kb.pos,ka.pos),len=mag(gap);
      const collinear=len===0||Math.abs(Math.abs(dot(unit(gap)??au??[0,0,0],au??[0,0,0]))-1)<=1e-8;
      if(!au||!bu||!newBu||dot(au,bu)>-1+1e-8||dot(bu,newBu)<1-1e-8||!collinear)reason='NONAXIAL_OR_CUTBACK';
      else if(mag(sub(bv,ka.pos))<=MIN_LENGTH)reason='COLLAPSED_PIPE';
    }
    const detail={...pair,id:JSON.stringify([keep,drop]),keepMember:a?.id??null,dropMember:b?.id??null,groups:[groups.get(keep),groups.get(drop)]};
    if(reason)rejected.push({...detail,reason});else pairs.push(detail);
  }
  return {...basis,ok:pairs.length>0,pairs,rejected,examined,groupCount:new Set(groups.values()).size,reason:pairs.length?'Review eligible pairs before applying.':'No unambiguous compatible free pipe ends within tolerance.'};
}
export function applyAutoConnect(plan,state,selectedIds){
  const {nodes,segments}=state;
  if(!plan?.ok||plan.nodes!==nodes||plan.segments!==segments||plan.sourceModel!==(state.sourceModel??null)||plan.modelRevision!==state.modelRevision)return fail('Repair preview is missing or stale.');
  if(!Array.isArray(selectedIds)||!selectedIds.length||new Set(selectedIds).size!==selectedIds.length)return fail('Select eligible repair pairs.');
  const fresh=planAutoConnect({...state,toleranceMm:plan.toleranceMm});
  const byId=new Map(fresh.pairs.map(p=>[p.id,p])),chosen=selectedIds.map(id=>byId.get(id)),groups=new Set();
  for(const p of chosen){if(!p||p.groups.some(g=>groups.has(g)))return fail('Pair became invalid or overlaps another selected connected group. Review separately.');p.groups.forEach(g=>groups.add(g));}
  const remap=new Map(chosen.map(p=>[p.drop,p.keep]));
  const nextNodes={...nodes};
  for(const id of remap.keys())delete nextNodes[id];
  const nextSegments=segments.map(s=>remap.has(s.startNode)||remap.has(s.endNode)?{...s,startNode:remap.get(s.startNode)??s.startNode,endNode:remap.get(s.endNode)??s.endNode}:s);
  if(!validateSketchTopology(nextNodes,nextSegments).ok)return fail('Candidate topology failed validation; nothing was changed.');
  return {ok:true,nodes:recordNodeChanges(nodes,nextNodes,[...remap.keys()]),segments:nextSegments,pairs:chosen,remap:Object.fromEntries(remap),groupCountBefore:plan.groupCount,groupCountAfter:connectedGroups(nextNodes,nextSegments).length};
}
