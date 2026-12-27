// Physical dimensional witnesses for a reviewed, source-free authored graph.
// Unqualified mechanical behaviour is retained explicitly for 3D Calc preview.
import {connectionIndex,rigidSpan} from './connectionIndex.js';
import {multiSpanTransaction} from './multiSpanTransaction.js';
import {retainedPipeProperties} from './pipeMassCustody.js';
import {numericNps} from '../masterDb/normalizedFlangeLookup.js';
const mag=v=>Math.hypot(...v),dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0),sub=(a,b)=>a.map((x,i)=>x-b[i]),add=(p,v,l)=>p.map((x,i)=>x+v[i]*l),unit=v=>mag(v)>1e-6?v.map(x=>x/mag(v)):null;
const positive=v=>typeof v==='number'&&Number.isFinite(v)&&v>0;
const spec=s=>{const p=s.properties??{},q=p.pipe??{};return {nps:numericNps(q.nps??p.nps??s.nps),dn:q.dn_mm??p.dn_mm??p.bore,od:q.od_mm??p.od_mm,wall:q.wall_mm??p.wall_mm,schedule:String(q.schedule??p.schedule??''),material:q.material??p.material};};
const physical=s=>{const a=spec(s);return !rigidSpan(s)&&positive(a.nps)&&positive(a.od)&&positive(a.wall)&&a.od>2*a.wall&&a.schedule!=='';};
const locked=n=>!n||!['free','elbow','tee'].includes(n.type)||n.support||n.supportType||Object.keys(n.restraint??{}).length||Object.keys(n.meta??{}).some(k=>/source|support|catalogue|internalPort|manualLock/i.test(k))||n.sourceComponentUid;
const allowed=s=>physical(s)&&!s.properties?.sourceComponentUid&&!s.properties?.manualLock&&!s.properties?.sourceBranchId;
const straight=(a,b)=>dot(a,b)<-1+1e-8;
const sameNps=(s,N,sch)=>spec(s).nps===numericNps(N)&&spec(s).schedule===String(sch);
const uid=(base,set)=>{let id=base,k=1;while(set.has(id))id=base+'-'+k++;set.add(id);return id;};
function rays(state,id,count){
 const n=state.nodes[id],spans=connectionIndex(state.segments).byNode.get(id)??[];
 if(state.sourceModel||locked(n)||spans.length!==count||spans.some(s=>!allowed(s)))return null;
 const v=spans.map(s=>{const farId=s.startNode===id?s.endNode:s.startNode,far=state.nodes[farId]?.pos;const d=far?sub(far,n.pos):null;return {s,u:d&&unit(d),L:d&&mag(d),farId};});
 return v.every(r=>r.u)?{n,v}:null;
}
function runBranch(v){const pairs=[[0,1],[0,2],[1,2]].filter(([i,j])=>straight(v[i].u,v[j].u));if(pairs.length!==1)return null;const run=pairs[0],branch=[0,1,2].find(i=>!run.includes(i));return run.every(i=>Math.abs(dot(v[i].u,v[branch].u))<1e-8)?{run,branch}:null;}
function trim(s,node,port,L,oldL){return {...s,[s.startNode===node?'startNode':'endNode']:port,length:L,properties:retainedPipeProperties(s.properties,L/oldL)};}
function componentProps(s,result,type,length,basis,extra={}){
 const v=spec(s);
 return {type,componentType:result.query.componentType,componentLength_mm:length,componentLengthBasis:basis,nps:v.nps,bore:v.dn,dn_mm:v.dn,od_mm:v.od,wall_mm:v.wall,schedule:v.schedule,material:v.material,
   pipe:{nps:v.nps,dn_mm:v.dn,od_mm:v.od,wall_mm:v.wall,schedule:v.schedule,material:v.material},propertySource:result.source,catalogueRecord:result.row,catalogueQuery:result.query,catalogueEnvelopeOnly:true,componentMechanicsReview:'GEOMETRY_ONLY_UNQUALIFIED',...extra};
}
function ports(state){return {nodes:new Set(Object.keys(state.nodes)),spans:new Set(state.segments.map(s=>s.id))};}
export function fitReducingTee(state,id,result){
 if(result?.query?.componentType!=='TEE_REDUCING')return null;
 const data=rays(state,id,3);if(!data)return null;const {n,v}=data,q=result.query,row=result.row,roles=runBranch(v);
 if(!roles||!roles.run.every(i=>sameNps(v[i].s,q.nps,q.schedule))||!sameNps(v[roles.branch].s,q.branchNps,q.schedule)||!(numericNps(q.nps)>numericNps(q.branchNps)))return null;
 const dims=v.map((_,i)=>i===roles.branch?row.branchC2e_mm:row.c2e_mm);
 if(dims.some((l,i)=>!positive(l)||v[i].L<=l+1e-6))return null;
 // Source row has a nominal run OD only, not a branch OD. Actual section must
 // already be explicit on all pipes; use it, never copy large OD onto branch.
 if(!positive(row.od_mm)||roles.run.some(i=>Math.abs(spec(v[i].s).od-row.od_mm)>1))return null;
 const used=ports(state),group=uid(id+'-reducing-tee',used.spans),nodePatch={},edits=[],witness=[];
 for(let i=0;i<3;i++){
  const ray=v[i],L=dims[i],port=uid(group+'-port-'+i,used.nodes),leg=uid(group+'-leg-'+i,used.spans),role=i===roles.branch?'branch':'run';
  nodePatch[port]={pos:add(n.pos,ray.u,L),type:'free',meta:{derivedFromNodeId:id}};
  const piece={id:leg,startNode:id,endNode:port,type:'TEE',length:L,properties:componentProps(ray.s,result,'TEE',L,'CATALOGUE_REDUCING_TEE_C2E',{catalogueGroupId:group,cataloguePortRole:role,componentWeight_kg:null,cataloguePorts:[{nodeId:port,role:'end',placementDirection:ray.u}]})};
  edits.push({id:ray.s.id,segments:[trim(ray.s,id,port,ray.L-L,ray.L),piece]});witness.push({nodeId:port,legId:leg,role,direction:ray.u,centerToEndMm:L});
 }
 nodePatch[id]={...n,type:'tee',meta:{...n.meta,internalPort:true,catalogueTeeGroup:{id:group,ports:witness,catalogueRecord:row,catalogueQuery:q,source:result.source,componentWeight_kg:row.componentWeight_kg??null,massAssignment:'GROUP_TOTAL_NOT_DISTRIBUTED'}}};
 const tx=multiSpanTransaction(state,edits,nodePatch);return tx?{...tx,selectedNodeId:id}:null;
}
export function fitConcentricReducer(state,id,result){
 if(result?.query?.componentType!=='REDUCER_CONCENTRIC')return null;
 const data=rays(state,id,2);if(!data)return null;const {n,v}=data,q=result.query,row=result.row,L=row.overallLength_mm;
 if(!straight(v[0].u,v[1].u)||!positive(L))return null;
 const large=v.find(r=>sameNps(r.s,q.nps,q.schedule)),small=v.find(r=>sameNps(r.s,q.branchNps,q.branchSchedule??q.schedule));
 if(!large||!small||large===small||small.L<=L+1e-6||spec(large.s).od<=spec(small.s).od||!positive(row.largeEndOd_mm)||Math.abs(spec(large.s).od-row.largeEndOd_mm)>1)return null;
 const used=ports(state),port=uid(id+'-reducer-small',used.nodes),rid=uid(id+'-reducer',used.spans);
 const big=spec(large.s),little=spec(small.s);
 const reducer={id:rid,type:'REDUCER',startNode:id,endNode:port,length:L,properties:componentProps(large.s,result,'REDUCER',L,'CATALOGUE_REDUCER_LENGTH',{reducerLargeOdMm:big.od,reducerSmallOdMm:little.od,reducerSmallWallMm:little.wall,reducerSmallNps:little.nps,reducerLargeNps:big.nps,reducerType:'CONCENTRIC',componentWeight_kg:row.componentWeight_kg??null,cataloguePorts:[{nodeId:id,role:'start',placementDirection:large.u},{nodeId:port,role:'end',placementDirection:small.u}]})};
 const tx=multiSpanTransaction(state,[{id:small.s.id,segments:[trim(small.s,id,port,small.L-L,small.L),reducer]}],{[port]:{pos:add(n.pos,small.u,L),type:'free',meta:{derivedFromNodeId:id}}});return tx?{...tx,selectedSegmentId:rid}:null;
}
// Explicit eccentric reducer BETWEEN two previously authored free ports:
// end axes must be parallel/opposing; offset lies along a reviewed perpendicular
// flat-side axis and the axial face-to-face equals the sourced overall length.
export function fitEccentricReducer(state,largeId,smallId,result,flatDirection){
 if(result?.query?.componentType!=='REDUCER_ECCENTRIC'||largeId===smallId)return null;
 const a=rays(state,largeId,1),b=rays(state,smallId,1);if(!a||!b)return null;
 const q=result.query,row=result.row,L=row.overallLength_mm,large=a.v[0],small=b.v[0];
 if(large.s.id===small.s.id||!sameNps(large.s,q.nps,q.schedule)||!sameNps(small.s,q.branchNps,q.branchSchedule??q.schedule)||!positive(L)||!straight(large.u,small.u))return null;
 // Reject if already connected (no hidden loop or source topology modification).
 const {byNode}=connectionIndex(state.segments),seen=new Set([largeId]),queue=[largeId];
 for(let i=0;i<queue.length;i++)for(const s of byNode.get(queue[i])??[]){const far=s.startNode===queue[i]?s.endNode:s.startNode;if(!seen.has(far)){seen.add(far);queue.push(far);}}
 if(seen.has(smallId))return null;
 const big=spec(large.s),little=spec(small.s),offset=(big.od-little.od)/2,F=Array.isArray(flatDirection)?unit(flatDirection):null;
 if(!positive(offset)||!F||Math.abs(dot(F,small.u))>1e-8||!positive(row.largeEndOd_mm)||Math.abs(big.od-row.largeEndOd_mm)>1)return null;
 const expected=add(add(a.n.pos,small.u,L),F,offset);
 if(mag(sub(expected,b.n.pos))>1e-6)return null;
 const used=ports(state),rid=uid(largeId+'-eccentric-reducer',used.spans);
 const piece={id:rid,type:'REDUCER',startNode:largeId,endNode:smallId,length:mag(sub(b.n.pos,a.n.pos)),properties:componentProps(large.s,result,'REDUCER',L,'CATALOGUE_ECCENTRIC_AXIAL_LENGTH',{reducerLargeOdMm:big.od,reducerSmallOdMm:little.od,reducerSmallWallMm:little.wall,reducerType:'ECCENTRIC',eccentricOffsetMm:offset,flatDirection:F,physicalAxis:small.u,componentWeight_kg:row.componentWeight_kg??null})};
 const tx=multiSpanTransaction(state,[{id:large.s.id,segments:[large.s,piece]}]);return tx?{...tx,selectedSegmentId:rid}:null;
}
// Geometry-only OLET envelope at an explicitly reviewed run-pipe/branch
// station. The catalogue's height-A datum is NOT guessed. Reviewer must choose
// exterior-surface-to-port, and the solver may not silently qualify this body.
export function fitReviewedOlet(state,id,result,datum){
 if(result?.query?.componentType!=='OLET_WELDOLET'||datum!=='HOST_OD_SURFACE_TO_PORT')return null;
 const data=rays(state,id,3);if(!data)return null;const {n,v}=data,roles=runBranch(v),q=result.query,row=result.row;
 if(!roles||!positive(row.height_mm)||!sameNps(v[roles.branch].s,q.nps,String(q.schedule).replace(/^SCH/i,'')))return null;
 const a=spec(v[roles.run[0]].s),b=spec(v[roles.run[1]].s),branch=v[roles.branch];
 if(a.od!==b.od||a.wall!==b.wall||a.nps!==b.nps||!(a.od>spec(branch.s).od))return null;
 const L=a.od/2+row.height_mm;if(branch.L<=L+1e-6)return null;
 const used=ports(state),port=uid(id+'-olet-port',used.nodes),oid=uid(id+'-olet',used.spans);
 const piece={id:oid,type:'OLET',startNode:id,endNode:port,length:L,properties:componentProps(branch.s,result,'OLET',L,'REVIEWED_HOST_SURFACE_PLUS_OLET_HEIGHT',{physicalBodyHeight_mm:row.height_mm,hostCentreToSurface_mm:a.od/2,heightDatum:datum,componentWeight_kg:row.componentWeight_kg??null,hostRunIds:roles.run.map(i=>v[i].s.id),cataloguePorts:[{nodeId:port,role:'end',placementDirection:branch.u}]})};
 const tx=multiSpanTransaction(state,[{id:branch.s.id,segments:[trim(branch.s,id,port,branch.L-L,branch.L),piece]}],{[port]:{type:'free',pos:add(n.pos,branch.u,L),meta:{derivedFromNodeId:id}},[id]:{...n,type:'olet',meta:{...n.meta,internalPort:true}}});return tx?{...tx,selectedSegmentId:oid}:null;
}
