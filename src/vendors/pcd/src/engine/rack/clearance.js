import {recoverPhysicalStation} from '../flexibility/recovery.js';
import {circularCenterline} from '../frame/circularCenterline.js';
import {indexedClearance} from './clearanceIndex.js';
import { axesTransform3d,cross,dot,mv,transpose } from '../frame/stiffness3d.js';
const sub=(a,b)=>a.map((v,i)=>v-b[i]),add=(a,b)=>a.map((v,i)=>v+b[i]),mul=(a,s)=>a.map(v=>v*s),clamp=t=>Math.max(0,Math.min(1,t)),xyz=n=>[n.x,n.y,n.z];
const finite=Number.isFinite;
export function closestSegments(a,b,c,d){
 const u=sub(b,a),v=sub(d,c),w=sub(a,c),A=dot(u,u),B=dot(u,v),C=dot(v,v),D=dot(u,w),E=dot(v,w);
 const candidates=[[0,C>0?clamp(E/C):0],[1,C>0?clamp((E+B)/C):0],[A>0?clamp(-D/A):0,0],[A>0?clamp((B-D)/A):0,1]];
 const det=A*C-B*B;
 if(det>1e-14*A*C){const s=(B*E-C*D)/det,t=(A*E-B*D)/det;if(s>=0&&s<=1&&t>=0&&t<=1)candidates.push([s,t]);}
 let best=null;
 for(const [s,t] of candidates){const p=add(a,mul(u,s)),q=add(c,mul(v,t)),distanceMm=Math.hypot(...sub(p,q));if(!best||distanceMm<best.distanceMm)best={distanceMm,s,t,pointA:p,pointB:q};}
 return best;
}
export function displacedMemberPoint(a,b,ua,ub,t,member){
 const pa=xyz(a),pb=xyz(b),d=sub(pb,pa),L=Math.hypot(...d),e=mul(d,1/L);
 if(!ua||!ub||![...ua,...ub].every(finite)||!(L>0))return null;
 const u0=ua.slice(0,3),u1=ub.slice(0,3),x0=dot(u0,e),x1=dot(u1,e),v0=sub(u0,mul(e,x0)),v1=sub(u1,mul(e,x1)),r0=cross(ua.slice(3),e),r1=cross(ub.slice(3),e);
 const h00=2*t**3-3*t*t+1,h10=t**3-2*t*t+t,h01=-2*t**3+3*t*t,h11=t**3-t*t;
 let du=add(mul(e,x0+(x1-x0)*t),add(add(mul(v0,h00),mul(v1,h01)),add(mul(r0,L*h10),mul(r1,L*h11))));
 if(member?.EI>0&&Array.isArray(member.distributedLoad)&&!member.section?.taper&&!member.distributedVariation?.some(v=>v.some(x=>x!==0))){
  const R=member.localAxes??axesTransform3d(d).R,q=mv(transpose(R),[0,member.distributedLoad[1]/(member.EIz??member.EI),member.distributedLoad[2]/(member.EIy??member.EI)]);
  du=add(du,mul(q,L**4*t*t*(1-t)**2/24));
 }
 return add(add(pa,mul(d,t)),du);
}
export function clearanceModel(geometry,frame=null,subdivisions=8,sourceBasis=null){
 const nodes=new Map((geometry.nodes??[]).map(n=>[n.id,n])),pieces=[],warnings=[],r=frame?.results??{},basis=sourceBasis??r.clearanceBasis??{};
 const samples=Number.isInteger(subdivisions)&&subdivisions>0?subdivisions:8;
 const addPiece=(id,at,t0,t1,radius,error=0)=>{const a=at(t0),b=at(t1);if(a?.every(finite)&&b?.every(finite))pieces.push({a,b,radius:radius(t0,t1)+error,id,t0,t1,geometryErrorMm:error});else warnings.push(id+': displacement envelope unavailable.');};
 for(const s of geometry.segments??[]){const a=nodes.get(s.startNodeId),b=nodes.get(s.endNodeId),m=s.meta??{},p=basis[s.id]??{},od=p.odMm??m.pipe?.od_mm??m.od_mm??s.diameter,outlet=p.outletOdMm??(s.type==='REDUCER'?m.outletOdMm:null)??od,ins=p.insulationMm??m.insulationMm??0,body=p.envelopeOdMm??m.envelopeOdMm??m.flangeOdMm??null;
  if(!a||!b||![...xyz(a),...xyz(b),od,outlet,ins].every(finite)||od<=0||outlet<=0||ins<0){warnings.push(s.id+': envelope unavailable.');continue;}
  if(['VALVE','FLANGE','TEE','OLET'].includes(s.type)&&!(finite(body)&&body>0))warnings.push(s.id+': component body envelope unavailable; pipe section only.');
  const radius=(lo,hi)=>Math.max((od+(outlet-od)*lo)/2+ins,(od+(outlet-od)*hi)/2+ins,finite(body)&&body>0?body/2+ins:0);
  const requestedArc=p.arc??m.arc,arc=circularCenterline(xyz(a),xyz(b),requestedArc);
  if(requestedArc&&!arc)warnings.push(s.id+': invalid arc envelope; endpoint chord retained with warning.');
  if(!frame){
   const count=arc?Math.max(2,Math.ceil(Math.abs(arc.sweepRad)/(Math.PI/2)*samples)):od!==outlet?samples:1,at=arc?arc.at:t=>add(xyz(a),mul(sub(xyz(b),xyz(a)),t));
   for(let i=0;i<count;i++){const lo=i/count,hi=(i+1)/count;addPiece(s.id,at,lo,hi,radius,arc?.sagitta(lo,hi)??0);}continue;
  }
  const physical=r.memberResults?.[s.id];
  if(physical?.recovery){const positions=[...new Set([...Array.from({length:samples+1},(_,i)=>i/samples),...physical.stations.map(x=>x.stationMm/physical.lengthMm)])].sort((a,b)=>a-b),at=t=>{const p=recoverPhysicalStation(physical,physical.lengthMm*t);return p?add(p.pointMm,p.displacement):null;};
   for(let i=1;i<positions.length;i++)addPiece(s.id,at,positions[i-1],positions[i],radius);
   warnings.push(s.id+': displaced clearance uses sampled integrated physical centerline; not a conservative continuous minimum.');continue;}
  const map=r.componentMesh?.[s.id],stations=map?.stations??[{childId:s.id,startMm:0,endMm:1,reversed:false}],L=map?.lengthMm??1;
  let drawn=0;for(const st of stations){
   const elastic=r.elementResults?.[st.childId],rigid=r.rigidResults?.[st.childId],record=elastic??rigid;
   if(!record)continue;
   const na=r.nodeResults?.[record.startNodeId],nb=r.nodeResults?.[record.endNodeId],pa=na?.pointMm??(nodes.has(record.startNodeId)?xyz(nodes.get(record.startNodeId)):null),pb=nb?.pointMm??(nodes.has(record.endNodeId)?xyz(nodes.get(record.endNodeId)):null);
   if(!pa||!pb||!na?.displacement||!nb?.displacement)continue;
   const start=st.startMm/L,end=st.endMm/L;if(!(end>start))continue;
   const point=t=>{const local=st.reversed?1-(t-start)/(end-start):(t-start)/(end-start);if(rigid)return add(add(pa,mul(sub(pb,pa),local)),add(mul(na.displacement.slice(0,3),1-local),mul(nb.displacement.slice(0,3),local)));
    return displacedMemberPoint({x:pa[0],y:pa[1],z:pa[2]},{x:pb[0],y:pb[1],z:pb[2]},na.displacement,nb.displacement,local,elastic);};
   const count=rigid?1:Math.max(2,Math.ceil(samples*(end-start)));
   for(let i=0;i<count;i++){const lo=start+(end-start)*i/count,hi=start+(end-start)*(i+1)/count;addPiece(s.id,point,lo,hi,radius,arc?.sagitta(start,end)??0);drawn++;}
   if(elastic?.section?.taper||elastic?.distributedVariation?.some(v=>v.some(x=>x!==0)))warnings.push(s.id+': displaced clearance uses sampled beam interpolation for variable section/load.');
  }
  if(!drawn)warnings.push(s.id+': solved physical envelope unavailable; not replaced by cold geometry.');
 }
 return {pieces,warnings:[...new Set(warnings)],basis:frame?(frame.methodId==='PHYSICAL_FORCE_FLEXIBILITY_3D'?'SAMPLED_INTEGRATED_PHYSICAL_CENTERLINE':'SAMPLED_SOLVED_PHYSICAL_MESH_ENVELOPES'):'CONSERVATIVE_COLD_CAPSULE_ENVELOPES'};
}
export function minimumClearance(a,b){return indexedClearance(a.pieces,b.pieces,closestSegments);}
export function rackEnvelopeWidth(layout,settings={}){
 const tiers=new Map(),gusset=settings.gussetGap_mm??100;
 for(const line of layout??[]){
  if(!tiers.has(line.tier))tiers.set(line.tier,[]);
  const pipeRadius=line.isFutureSlot?line.gapWidth_mm/2:(line.odMm??line.OD_in*25.4)/2+(line.insulationThk??0);
  const radius=line.isFutureSlot?pipeRadius:Math.max(pipeRadius,(line.flangeOdMmResolved??0)/2);
  if(finite(radius)&&finite(line.x_mm))tiers.get(line.tier).push({id:line.id,left:line.x_mm-radius,right:line.x_mm+radius});
 }
 const records=[...tiers].map(([tier,items])=>{const left=Math.min(...items.map(x=>x.left)),right=Math.max(...items.map(x=>x.right));return {tier,left,right,occupiedWidthMm:right-left,centeredWidthMm:2*Math.max(Math.abs(left),Math.abs(right))+2*gusset};}).filter(x=>finite(x.centeredWidthMm));
 return {requiredCenteredWidthMm:Math.max(1000+2*gusset,...records.map(t=>t.centeredWidthMm)),tiers:records,basis:'CONSERVATIVE_CROSS_SECTION_MAX_PIPE_INSULATION_FLANGE'};
}
