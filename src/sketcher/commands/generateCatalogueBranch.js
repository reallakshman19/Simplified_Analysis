// A physical branch is one reversible edit, not "split, draw, then hope fit succeeds".
// All provisional construction is private; commit only the original host replacement.
import {connectionIndex,rigidSpan} from './connectionIndex.js';
import {multiSpanTransaction} from './multiSpanTransaction.js';
import {splitStraightPipe} from './splitStraightPipe.js';
import {stationWitness} from './routeStation.js';
import {fitCatalogueTee} from './fitCatalogueTerminalAndTee.js';
import {fitReducingTee,fitReviewedOlet} from './fitCatalogueBranch.js';
import {numericNps} from '../masterDb/normalizedFlangeLookup.js';

const eps=1e-6, norm=v=>Math.hypot(...v),dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0),sub=(a,b)=>a.map((x,i)=>x-b[i]),add=(a,b,k=1)=>a.map((x,i)=>x+b[i]*k),scale=(a,k)=>a.map(x=>x*k),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const finite3=v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite);
const unit=v=>finite3(v)&&norm(v)>eps?scale(v,1/norm(v)):null;
const positive=v=>typeof v==='number'&&Number.isFinite(v)&&v>0;
const str=v=>String(v??'').trim().toUpperCase();
const fail=(code,message)=>({ok:false,code,message});
const same=(a,b)=>Math.abs(a-b)<=eps;
const unique=(base,used)=>{let id=base,k=1;while(used.has(id))id=base+'-'+k++;used.add(id);return id;};
export function hostPipeSection(s){
 if(!s||rigidSpan(s)||str(s.properties?.type??s.type)!=='PIPE')return null;
 const p=s.properties??{},q=p.pipe??{},nps=numericNps(q.nps??p.nps),od=q.od_mm??p.od_mm,wall=q.wall_mm??p.wall_mm,dn=Number(q.dn_mm??p.dn_mm??p.bore),schedule=str(q.schedule??p.schedule);
 return positive(nps)&&positive(od)&&positive(wall)&&od>2*wall&&positive(dn)&&schedule?{nps,od,wall,dn,schedule}:null;
}
function fromPipeRecord(result){
 const row=result?.row,q=result?.query;
 if(q?.componentType!=='PIPE'||!row||!result.source)return null;
 const nps=numericNps(q.nps),od=row.od_mm,wall=row.wall_mm,dn=Number(row.dn),schedule=str(q.schedule);
 return positive(nps)&&positive(od)&&positive(wall)&&od>2*wall&&positive(dn)&&schedule?{nps,od,wall,dn,schedule}:null;
}
export function rotatedBranchDirection(axis,reference,angleDeg){
 const u=unit(axis);
 if(!u||!/^[-+]?([XYZ])$/.test(reference??'')||!Number.isFinite(angleDeg)||Math.abs(angleDeg)>360)return null;
 const ref=['X','Y','Z'].map(x=>reference.replace(/^[-+]/,'')===x?(reference.startsWith('-')?-1:1):0);
 const perp=unit(add(ref,u,-dot(ref,u)));if(!perp)return null;
 const t=angleDeg*Math.PI/180,v=add(scale(perp,Math.cos(t)),cross(u,perp),Math.sin(t));
 return unit(v);
}
// Closest finite straight segments, clamped at both ends. We report a
// conservative circular straight-envelope screening, NOT fitting body clearance.
const clamp=v=>Math.max(0,Math.min(1,v));
export function segmentDistance(a,b,c,d){
 const u=sub(b,a),v=sub(d,c),w=sub(a,c),uu=dot(u,u),vv=dot(v,v),uv=dot(u,v),uw=dot(u,w),vw=dot(v,w);
 let s=0,t=0;
 if(uu<=eps*eps&&vv<=eps*eps)return norm(w);
 if(uu<=eps*eps)t=clamp(vw/vv);
 else if(vv<=eps*eps)s=clamp(-uw/uu);
 else{
   const den=uu*vv-uv*uv;
   s=den>1e-12*uu*vv?clamp((uv*vw-vv*uw)/den):0;
   t=(uv*s+vw)/vv;
   if(t<0){t=0;s=clamp(-uw/uu);}
   else if(t>1){t=1;s=clamp((uv-uw)/uu);}
 }
 return norm(sub(add(a,u,s),add(c,v,t)));
}
function protectedHost(state,s){
 const p=s?.properties??{};
 return Boolean(state.sourceModel||p.sourceBranchId||p.sourceComponentUid||p.sourceRecordId||p.manualLock||p.sourceElbowArc||p.editedElbowArc||s?.sourceComponentUid||s?.sourceBranchId||s?.sourceRecordId||s?.manualLock);
}
function clearance(state,host,center,end,diameter){
 let minimum=null,checked=0;const unknown=[];
 for(const s of state.segments){
   if(s.id===host.id)continue;
   const a=state.nodes[s.startNode]?.pos,b=state.nodes[s.endNode]?.pos;
   if(!finite3(a)||!finite3(b)){unknown.push(s.id);continue;}
   const dist=segmentDistance(center,end,a,b);
   if(dist<=eps)return fail('EXISTING_GEOMETRY','Branch axis intersects existing member '+s.id+'. No automatic connection.');
   const spec=hostPipeSection(s);
   if(!spec){unknown.push(s.id);continue;}
   const gap=dist-(diameter+spec.od)/2;
   if(gap<=eps)return fail('CLEARANCE','Branch straight-envelope overlaps member '+s.id+'.');
   checked++;minimum=minimum===null?gap:Math.min(minimum,gap);
 }
 for(const [id,n] of Object.entries(state.nodes)){
   if(id===host.startNode||id===host.endNode||!finite3(n.pos))continue;
   if(segmentDistance(center,end,n.pos,n.pos)<=eps)return fail('EXISTING_NODE','Branch axis meets existing node '+id+'. Select a different station/direction.');
 }
 return {ok:true,checked,minimumGapMm:minimum,unknownMemberIds:unknown,status:unknown.length?'PARTIAL_OTHER_BODIES_UNCHECKED':'STRAIGHT_ENVELOPE_ONLY'};
}
export function previewGeneratedBranch(state,hostId,input,result,pipeRecord){
 if(state.interactionMode!=='edit'||state.activeTool!=='select'||state.selectedSegmentId!==hostId)return fail('SELECTION','Select the live host pipe in Edit mode.');
 const host=connectionIndex(state.segments).byId.get(hostId),spec=hostPipeSection(host);
 if(!spec||protectedHost(state,host))return fail('HOST','Only source-free, unlocked, explicitly sized straight pipe is eligible.');
 const branch=fromPipeRecord(pipeRecord),q=result?.query,row=result?.row;
 if(!branch||!q||!row||!result.source)return fail('RECORD','Find the exact fitting and branch pipe catalogue records.');
 const type=q.componentType,olet=type==='OLET_WELDOLET',equal=type==='TEE_STRAIGHT',reducing=type==='TEE_REDUCING';
 if(!olet&&!equal&&!reducing)return fail('FAMILY','Choose an equal tee, reducing tee or reviewed weldolet.');
 if(equal||reducing){
   if(numericNps(q.nps)!==spec.nps||str(q.schedule)!==spec.schedule||!positive(row.od_mm)||Math.abs(row.od_mm-spec.od)>1||
      str(pipeRecord.query.schedule)!==spec.schedule||branch.nps!==(equal?spec.nps:numericNps(q.branchNps))||
      equal&&(!same(branch.od,spec.od)||!same(branch.wall,spec.wall)||branch.dn!==spec.dn)||
      reducing&&!(branch.nps<spec.nps&&branch.od<spec.od))return fail('COMPATIBILITY','Exact host and branch NPS, OD, wall and schedule must be compatible.');
 }else if(input.oletDatum!=='HOST_OD_SURFACE_TO_PORT'||numericNps(q.nps)!==branch.nps||str(q.schedule).replace(/^SCH/,'')!==branch.schedule||!(branch.od<spec.od)){
   return fail('OLET_DATUM','Weldolet requires smaller branch and explicit reviewed host OD surface → branch port datum.');
 }
 const w=stationWitness(state,hostId,{distanceMm:input.distanceMm,datum:input.datum});
 if(!w)return fail('STATION','Enter an exact station strictly inside the host pipe.');
 const a=state.nodes[host.startNode].pos,b=state.nodes[host.endNode].pos,axis=unit(sub(b,a));
 const dir=rotatedBranchDirection(axis,input.reference,input.angleDeg);
 if(!dir)return fail('DIRECTION','Choose a nonparallel reference axis and signed rotation within ±360°.');
 const runCut=olet?0:row.c2e_mm,branchCut=olet?spec.od/2+row.height_mm:row.branchC2e_mm;
 if(!positive(branchCut)||!olet&&!positive(runCut)||olet&&!positive(row.height_mm)||!positive(input.tailMm)||input.tailMm<=eps)return fail('DIMENSIONS','Exact positive sourced dimensions and exposed straight branch length are required.');
 const stationMargin=olet?Math.max(branch.od,row.od_mm??0)/2:runCut;
 if(w.distanceMm<=stationMargin+eps||w.fromEndMm<=stationMargin+eps)return fail('TRIM','Insufficient host length on one/both sides for physical fitting and positive remaining pipe.');
 const total=branchCut+input.tailMm,end=add(w.position,dir,total);
 if(!finite3(end)||!Number.isFinite(total))return fail('DIMENSIONS','Non-finite branch endpoint.');
 const guard=clearance(state,host,w.position,end,Math.max(branch.od,olet?row.od_mm??branch.od:spec.od));
 if(!guard.ok)return guard;

 // Build provisional split only in memory, append the exact reviewed new pipe, then reuse
 // the released dimensional fitting routines; collapse into one original-graph transaction.
 const split=splitStraightPipe(state,hostId,w.distanceMm);
 if(!split)return fail('SPLIT','Host split refused.');
 const centerId=split.selectedNodeId,nodeIds=new Set(Object.keys(split.nodes)),spanIds=new Set(split.segments.map(s=>s.id));
 const endId=unique(hostId+'-branch-end',nodeIds),branchId=unique(hostId+'-branch-pipe',spanIds);
 // No invented engineering values: branch section is exact source data; mass/material/operating
 // basis is intentionally unset until reviewed. A blank mass is not zero.
 const properties={type:'PIPE',nps:branch.nps,bore:branch.dn,dn_mm:branch.dn,od_mm:branch.od,wall_mm:branch.wall,schedule:branch.schedule,
   pipe:{nps:branch.nps,dn_mm:branch.dn,od_mm:branch.od,wall_mm:branch.wall,schedule:branch.schedule},
   propertySource:pipeRecord.source,catalogueRecord:pipeRecord.row,catalogueQuery:pipeRecord.query,branchAuthoringBasis:'EXACT_CATALOGUE_SECTION_MATERIAL_AND_MASS_UNREVIEWED'};
 const p={id:branchId,startNode:centerId,endNode:endId,type:'PIPE',length:total,properties};
 const temp={...state,...split,nodes:{...split.nodes,[endId]:{type:'free',pos:end}},segments:[...split.segments,p]};
 const fitted=olet?fitReviewedOlet(temp,centerId,result,input.oletDatum):reducing?fitReducingTee(temp,centerId,result):fitCatalogueTee(temp,centerId,result);
 if(!fitted)return fail('FITTING','Existing physical fitting transaction refused compatibility or trim.');
 const originals=new Set(state.segments.filter(s=>s.id!==hostId));
 const replacement=fitted.segments.filter(s=>!originals.has(s)).map(s=>s.properties?.catalogueEnvelopeOnly?{...s,properties:{...s.properties,componentMechanicsReview:'GEOMETRY_ONLY_UNQUALIFIED'}}:s);
 if(state.segments.some(s=>s.id!==hostId&&!fitted.segments.includes(s)))return fail('CUSTODY','Unrelated member would have changed.');
 const nodePatch=Object.fromEntries(Object.entries(fitted.nodes).filter(([id,n])=>state.nodes[id]!==n));
 if(Object.keys(state.nodes).some(id=>Object.hasOwn(nodePatch,id)))return fail('CUSTODY','Existing node would have changed.');
 nodePatch[centerId]={...nodePatch[centerId],meta:{...nodePatch[centerId].meta,internalPort:true}};
 const branchPipe=replacement.find(s=>s.id===branchId);
 if(!branchPipe||!same(branchPipe.length,input.tailMm))return fail('CUSTODY','Physical exposed branch length did not reconcile.');
 const ports=replacement.filter(s=>s.properties?.catalogueEnvelopeOnly).map(s=>{
   const other=s.startNode===centerId?s.endNode:s.startNode;
   return {id:other,role:s.properties.cataloguePortRole??'branch',xyz:fitted.nodes[other].pos,spanId:s.id,lengthMm:s.length};
 });
 // OLET keeps the host continuous in physical geometry; the split node is internal.
 const tx=multiSpanTransaction(state,[{id:hostId,segments:replacement}],nodePatch);
 if(!tx)return fail('TRANSACTION','Physical branch transaction refused.');
 const lines=replacement.map(s=>({id:s.id,type:s.properties?.type??s.type,points:[...tx.nodes[s.startNode].pos,...tx.nodes[s.endNode].pos],fitting:!!s.properties?.catalogueEnvelopeOnly}));
 return {ok:true,hostId,baseNodes:state.nodes,baseSegments:state.segments,revision:state.modelRevision,epoch:state.interactionEpoch,sourceModel:state.sourceModel,
   input:{...input},summary:{family:type,stationMm:w.distanceMm,center:w.position,direction:dir,runCutMm:runCut,runRemainingMm:[w.distanceMm-runCut,w.fromEndMm-runCut],
      branchCutMm:branchCut,tailMm:input.tailMm,branchEnd:end,ports,clearance:guard,hostSection:spec,branchSection:branch,source:result.source,pipeSource:pipeRecord.source},
   lines,tx:{...tx,selectedNodeId:endId,selectedSegmentId:null}};
}
export function branchPreviewCurrent(state,p){
 return !!(p?.ok&&state.interactionMode==='edit'&&state.activeTool==='select'&&state.selectedSegmentId===p.hostId&&state.nodes===p.baseNodes&&state.segments===p.baseSegments&&state.modelRevision===p.revision&&state.interactionEpoch===p.epoch&&state.sourceModel===p.sourceModel);
}
export function commitGeneratedBranch(state,p){return branchPreviewCurrent(state,p)?p.tx:null;}
