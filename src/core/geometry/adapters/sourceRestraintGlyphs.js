// Display only. Rows of the shared UXML contract take their direction from its own module
// (directionsHeld); the editor's older rows keep LFEA's reference and sense fields.
// Nothing here assigns restraints to the solver.
import {directionsHeld} from '../../../vendors/uxml-axes/uxml-axes.mjs';
import {mapPoint,sourceOrientation} from '../projectFrame.js';
const axes={X:[1,0,0],Y:[0,1,0],Z:[0,0,1]};
const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const unit=value=>{
  const p=Array.isArray(value)?value:value&&[value.x,value.y,value.z];
  if(!p||p.length!==3||!p.every(Number.isFinite))return null;
  const n=Math.hypot(...p);return n>1e-9?p.map(v=>v/n):null;
};
const flip=(v,s)=>v?.map(x=>x*s)??null;
const xyz=p=>({x:p[0],y:p[1],z:p[2]}),list=v=>[v.x,v.y,v.z];
/** The directions a contract row holds, in project axes; [] when its pipe is not known. */
function contractDirections(row,tangent,verticalAxis){
  try{
    if(row.frame!=='PIPE')return directionsHeld(row).map(list);
    const turn=sourceOrientation('Z',verticalAxis);
    return directionsHeld(row,tangent&&xyz(mapPoint(tangent,turn,true))).map(v=>mapPoint(list(v),turn));
  }catch{return [];}
}

export function sourceRestraintGlyphs(id,node,nodes,segments,verticalAxis='Z') {
  const meta=node?.meta??node?.rawProperties?.sketcherSourceMeta??{};
  const up=axes[verticalAxis]??axes.Z;
  let linked=false,od=0;
  const dirs=[],owned=new Map();
  for(const span of segments){
    const other=span.startNode===id?span.endNode:span.endNode===id?span.startNode:null;
    if(other==null)continue;
    linked=true;
    if(String(span.properties?.type??span.compType??span.type).toUpperCase()!=='PIPE')continue;
    const p=nodes[other]?.pos,d=p&&unit(p.map((v,i)=>v-node.pos[i]));
    if(d){
      dirs.push(d);
      const owner=span.properties?.sourceComponentUid??span.sourceComponentUid;
      if(owner!=null)owned.set(owner,[...(owned.get(owner)??[]),d]);
    }
    const section=span.properties?.pipe?.od_mm??span.properties?.od_mm??span.od_mm;
    if(Number.isFinite(section)&&section>od)od=section;
  }
  const common=list=>{
    const first=list[0];
    return first&&list.every(d=>Math.abs(dot(d,first))>1-1e-8)?flip(first,first.find(v=>Math.abs(v)>1e-8)<0?-1:1):null;
  };
  const tangent=common(dirs);
  const lateral=ref=>tangent&&(ref
    ?unit(ref.map((v,i)=>v-dot(ref,tangent)*tangent[i]))
    :unit(cross(up,tangent)));
  const out=[];
  for(const record of meta.uxmlSupportRecords??[]) {
    if(record.contract)record.rows.forEach((row,i)=>{
      // The certain host's pipe decides; without one, the pipes here must all run the same way.
      const problem=record.problems?.[i]??null;
      const held=linked&&!problem?contractDirections(row,common(owned.get(record.hostId)??dirs),verticalAxis):[];
      out.push({id:record.componentId+':'+i,tag:record.name,kind:String(row?.kind??'Unknown').toUpperCase().replace(/[ _-]/g,''),
        dir:held.length===1?held[0]:null,...(held.length>1?{dirs:held}:{}),oneWay:row?.unilateral===true,row,...(problem?{problem}:{})});
    });
    else record.rows.forEach((row,i)=>{
      const axis=String(row.direction??'').toUpperCase();
      const kind=String(row.kind??'Unknown').toUpperCase().replace(/[ _-]/g,'');
      const ref=unit(row.reference);
      let dir=null;
      if(linked&&row.frame==='PIPE'&&(!row.reference||ref)){
        if(axis==='AXIAL')dir=tangent;
        if(axis==='LATERAL')dir=lateral(ref);
        if(axis==='LATERAL_2'&&ref&&tangent){const r=lateral(ref);if(r)dir=unit(cross(tangent,r));}
      }else if(linked&&(row.frame==='GLOBAL'||row.frame==null))dir=axis==='CUSTOM'?unit(row.vector):axes[axis]??null;
      const sense=row.sense??row.sign;
      const oneWay=row.unilateral===true;
      if(oneWay&&(row.frame==='PIPE'||(sense==null&&kind!=='REST')))dir=null;
      else if(oneWay&&sense!=null&&![1,-1,'1','-1'].includes(sense))dir=null;
      else if(oneWay&&Number(sense)<0)dir=flip(dir,-1);
      out.push({id:record.componentId+':'+i,tag:record.name,kind,dir,oneWay,row});
    });
    if(!record.rows.length)out.push({id:record.componentId,tag:record.name,kind:'UNKNOWN',dir:null});
  }
  for(const record of meta.sourceSupportEvidence??[]){
    const kind=record.classification?.kind??'UNKNOWN';
    let dir=null;
    // SJSON directions need a live host and source orientation. AXIAL is
    // established by the actual straight pipe, not a dominant global axis.
    if(linked&&record.frame){
      if(kind==='LINESTOP'&&tangent&&Object.values(record.frame).some(d=>Math.abs(dot(d,tangent))>1-1e-7))dir=tangent;
      if(kind==='REST'&&dot(record.frame.z,up)>1-1e-7)dir=up;
      if(kind==='GUIDE'&&tangent){
        const d=lateral(null);
        if(d&&Object.values(record.frame).some(v=>Math.abs(dot(v,d))>1-1e-7))dir=d;
      }
    }
    out.push({id:record.recordId,tag:record.tag||record.recordId,kind,dir,oneWay:kind==='REST',row:{gap:record.gap,stiffness:record.stiffness,friction:record.friction}});
  }
  return {items:out,diameter:od};
}
