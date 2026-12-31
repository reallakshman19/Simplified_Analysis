import {splitSegmentAtFraction} from './isoRouteEdits.js';
import {applyNodeSupport} from './isoSupportModel.js';
import {resolveEngineeringIssue,engineeringIssues} from './isoEngineeringIssues.js';
import {defaultSupportClearances} from './isoSupportClearances.js';
import {pushIsoHistory} from './isoRouteModel.js';

const xyz=n=>[n.x,n.y,n.z];
const sub=(a,b)=>a.map((v,i)=>v-b[i]);
const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);
const norm=v=>Math.hypot(...v);
const cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a];
const eps=1e-5;
const requireValue=(ok,msg)=>{if(!ok)throw Error(msg);};
const free=n=>!n.meta?.isoSupport?.preset||n.meta.isoSupport.preset==='FREE';
const owner=(s,id)=>[s.startNodeId,s.endNodeId].includes(id);
function locate(doc,row){
 const p=xyz(row.point),nodes=new Map(doc.nodes.map(n=>[n.id,n]));
 const exact=doc.nodes.filter(n=>norm(sub(xyz(n),p))<eps);
 const matches=[];
 for(const n of exact){
  const legs=doc.segments.filter(s=>owner(s,n.id));
  if(!legs.length)continue;
  const reuse=n.meta?.isoSupport?.preset===row.kind;
  if(!reuse&&(!free(n)||n.restraint&&n.restraint!=='FREE'||n.meta?.contacts?.length||n.meta?.springs||n.meta?.sketcherSupport?.restraint))
   throw Error(n.id+' already has a different boundary. Review in Nodes.');
  const dirs=legs.map(s=>sub(xyz(nodes.get(s.startNodeId)),xyz(nodes.get(s.endNodeId))));
  const axis=['X','Y','Z'].find((_,i)=>dirs.every(v=>Math.abs(v[i])>eps&&norm(v)-Math.abs(v[i])<eps));
  matches.push({id:n.id,action:reuse?'Reuse':'Assign',axis,line:[...new Set(legs.map(s=>s.meta?.sourceLineRef).filter(Boolean))].join(', ')});
 }
 for(const s of doc.segments){
  if(!['PIPE','ELBOW','BEND'].includes(s.type)||s.meta?.rigid)continue;
  const a=xyz(nodes.get(s.startNodeId)),b=xyz(nodes.get(s.endNodeId)),v=sub(b,a),u=sub(p,a),w=sub(b,p);
  const base={id:s.id,line:s.meta?.sourceLineRef};
  if(s.type==='PIPE'&&!s.meta?.arc){
   const t=dot(u,v)/dot(v,v);
   if(t>0&&t<1&&norm(u)>eps&&norm(w)>eps&&norm(sub(u,v.map(x=>t*x)))<eps){
    const axis=['X','Y','Z'].find((_,i)=>Math.abs(v[i])>eps&&norm(v)-Math.abs(v[i])<eps);
    matches.push({...base,action:'Split',axis,t});
   }
  }else if(row.kind==='ANCHOR'&&s.type!=='PIPE'){
   const radius=norm(u);
   if(radius<=eps||Math.abs(radius-norm(w))>eps||Math.abs(dot(u,w))>eps*radius)continue;
   const tangent=(id,dir)=>doc.segments.some(l=>{
    if(l===s||!owner(l,id))return false;
    const other=nodes.get(l.startNodeId===id?l.endNodeId:l.startNodeId);
    const delta=sub(xyz(other),xyz(nodes.get(id)));
    return dot(delta,dir)<0&&norm(cross(delta,dir))<eps*radius;
   });
   if(!tangent(s.startNodeId,u)||!tangent(s.endNodeId,w.map(x=>-x)))continue;
   const centerMm=a.map((x,i)=>x+w[i]),normal=cross(u,w).map(x=>x/(radius*radius));
   if(s.meta?.arc&&norm(sub(s.meta.arc.centerMm,centerMm))>eps)continue;
   matches.push({...base,action:'Offset',radius,centerMm,normal,
    midpoint:centerMm.map((x,i)=>x+(u[i]-w[i])/Math.SQRT2)});
  }
 }
 requireValue(matches.length===1,matches.length?'Multiple possible hosts. Choose manually.':'No exact pipe station or verified 90° tangent intersection.');
 const host=matches[0];
 if(row.kind==='GUIDE'&&host.action!=='Reuse')requireValue(['X','Y'].includes(host.axis),'Guide direction needs review.');
 return host;
}

export function shoeProposals(doc){
 const graph=doc.sourceMap?.graph,rows=[];
 for(const issue of engineeringIssues(doc).pending){
  const support=graph?.supports?.find(s=>issue.startsWith(s.id+': '));
  if(support?.supportKind!=='SHOE')continue;
  const c=graph.components?.find(c=>c.id===support.componentId),r=c?.rawAttributes??{};
  const kinds=new Set([r.TYPE,r.KIND,r.supportType].filter(Boolean).map(v=>String(v).toUpperCase()));
  const point=graph.anchors?.find(a=>a.id===support.supportAnchorId)?.point;
  const row={issue,point,tag:c?.name||support.id,sourceLine:c?.pipelineRef,kind:[...kinds][0]};
  try{
   requireValue(kinds.size===1&&['REST','ANCHOR','GUIDE'].includes(row.kind),'Missing or inconsistent restraint type.');
   requireValue(!Object.keys(support.restraint??{}).length,'Existing source restraint law needs individual review.');
   requireValue(point&&xyz(point).every(Number.isFinite),'Missing source coordinates.');
   row.host=locate(doc,row);
  }catch(e){row.error=e.message;}
  rows.push(row);
 }
 return rows;
}

function attachCorner(doc,h,p,attachment){
 const s=doc.segments.find(s=>s.id===h.id);
 let target=attachment==='inlet'?s.startNodeId:s.endNodeId;
 if(attachment==='midpoint'){
  const m=s.meta??={};
  requireValue(!m.massOwnerId&&!m.massCenter&&!m.rigidEndOffsetsMm&&!m.massCenterOffsetMm&&!m.inertiaKgMm2,
   'Elbow has explicit ownership or offsets. Review manually.');
  const [x,y,z]=h.midpoint;
  target='N'+doc.nextNodeSeq++;
  doc.nodes.push({id:target,x,y,z,meta:{}});
  m.arc={centerMm:h.centerMm,normal:h.normal,sweepRad:Math.PI/4};
  if(!m.bendFactors&&!m.bendingFlexibility&&!m.bendingStressFactor&&(!m.bendFactorMethod||m.bendFactorMethod==='B31J2017_UNFLANGED_90'))
   m.bendFactorMethod='B31J2017_WELDING_BEND';
  m.massOwnerId=m.sourceComponentId??('elbow:'+s.id);
  if(m.massKg!=null||m.weightKg!=null){
   m.massOwnerSpec={massKg:m.massKg??m.weightKg,massSource:m.massSource??'Imported weightKg',
    massBasis:m.massBasis??'IMPORTED_UNVERIFIED',catalogRowId:m.catalogRowId};
   delete m.massKg;
  }
  const end=s.endNodeId;s.endNodeId=target;
  doc.segments.push({...structuredClone(s),id:'S'+doc.nextSegSeq++,startNodeId:target,endNodeId:end});
 }
 const anchor='N'+doc.nextNodeSeq++;
 doc.nodes.push({id:anchor,x:p.x,y:p.y,z:p.z,meta:{}});
 doc.segments.push({id:'S'+doc.nextSegSeq++,type:'RIGID',startNodeId:anchor,endNodeId:target,
  diameter:s.diameter,thickness:s.thickness,material:s.material,
  meta:{rigid:true,massKg:0,fluidMassKg:0,fluidVolumeMm3:0,massBasis:'Kinematic offset only',massSource:'manual'}});
 return anchor;
}

export function planShoes(input,choices){
 let doc=structuredClone(input);
 const proposed=shoeProposals(input);
 requireValue(choices.length,'Select at least one source restraint.');
 const applied=[];
 for(const {issue,gap,friction,attachment} of choices){
  const row=proposed.find(r=>r.issue===issue);
  requireValue(row?.host&&!applied.some(a=>a.issue===issue),'Proposal missing or repeated.');
  const h=locate(doc,row);
  let id=h.id;
  const {kind,tag}=row;
  let basis=h.action+' '+id;
  if(h.action==='Split'){
   const m=doc.segments.find(s=>s.id===id).meta??{};
   requireValue(m.massKg==null&&!m.massOwnerId&&!m.sourceInterval&&!m.rigidEndOffsetsMm&&!m.massCenter,
    'Explicit owner mass or offsets on '+id+'. Review manually.');
   const split=splitSegmentAtFraction(doc,id,h.t);
   doc={...split.doc,history:doc.history};id=split.splitNodeId;
  }
  if(h.action==='Offset'){
   requireValue(['midpoint','inlet','outlet'].includes(attachment),'Choose the anchor attachment.');
   id=attachCorner(doc,h,row.point,attachment);
   basis+=' · rigid arm to '+attachment+' · R'+h.radius+' mm';
  }
  if(h.action!=='Reuse'){
   const options={preset:kind,supportLabel:tag,tangentAxis:h.axis??'X'};
   if(kind!=='ANCHOR'){
    requireValue([gap,friction].every(v=>Number.isFinite(v)&&v>=0),'Enter finite nonnegative gap and friction.');
    basis+=' · gap '+gap+' mm · μ '+friction;
    if(kind==='GUIDE'){
     options.clearances=defaultSupportClearances(kind,h.axis).map(r=>({...r,neg:gap,pos:gap}));
     options.sideFriction={guide:friction};
    }else options.gapMm=gap;
   }
   const result=applyNodeSupport(doc,id,options);
   requireValue(result.ok,result.error);
   doc={...result.doc,history:doc.history};
   if(kind==='REST')doc.nodes.find(n=>n.id===id).meta.contacts[0].frictionCoefficient=friction;
  }
  const node=doc.nodes.find(n=>n.id===id);
  requireValue(norm(sub(xyz(node),xyz(row.point)))<eps,'Station rounding exceeds tolerance.');
  const reason=tag+' '+kind+' at source XYZ, '+basis+'. Source line '+(row.sourceLine||'unknown')+', host '+(h.line||'unknown')+'.';
  applied.push({issue,id,reason});
 }
 // Later cuts on the same span can change an earlier station's neighbours.
 for(const {issue,id,reason} of applied)doc=resolveEngineeringIssue(doc,issue,id,reason);
 requireValue(new Set(doc.nodes.map(n=>n.id)).size===doc.nodes.length&&new Set(doc.segments.map(s=>s.id)).size===doc.segments.length,'Duplicate model IDs.');
 return {doc:{...doc,history:pushIsoHistory(input).history},applied};
}
