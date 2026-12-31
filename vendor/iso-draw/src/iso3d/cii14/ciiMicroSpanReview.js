import {pushIsoHistory} from '../isoRouteModel.js';
import {stableJson} from './ciiReviewCustody.js';
const sub=(a,b)=>a.map((v,i)=>v-b[i]),add=(a,b)=>a.map((v,i)=>v+b[i]),mul=(a,k)=>a.map(x=>x*k),norm=v=>Math.hypot(...v),unit=v=>mul(v,1/norm(v)),dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],tangent=(c,a,b,end)=>{const u=unit(sub(a,c)),v=unit(sub(b,c)),n=unit(cross(u,v));return unit(cross(n,end?v:u));};
const fail=reason=>({ok:false,reason});
export function proposeCiiMicroSpan({pipe,keep,remove,arc,far,toleranceMm=.002}){
 if(!pipe||!keep||!remove||!arc||!far||keep.station==null||remove.station!=null||remove.protected||!Number.isFinite(toleranceMm)||toleranceMm<=0||toleranceMm>.002)return fail('Require a retained original station and an unnamed, unprotected adjacent tangent.');
 const gap=norm(sub(keep.point,remove.point));if(!(gap>1e-6&&gap<=toleranceMm))return fail('Source-rounded micro-span outside review bound.');
 const a=keep.point,b=far.point,R=arc.radius,chord=sub(b,a),L=norm(chord);if(!(L>0&&L<2*R))return fail('Exact radius cannot join reviewed tangent and fixed far point.');
 const mid=mul(add(a,b),.5),axis=unit(chord),d=sub(arc.center,mid),perp=sub(d,mul(axis,dot(d,axis)));if(!(norm(perp)>0))return fail('Original bend circle orientation unavailable.');
 const center=add(mid,mul(unit(perp),Math.sqrt(Math.max(0,R*R-L*L/4)))),sweep=2*Math.asin(L/(2*R)),centerMove=norm(sub(center,arc.center));
 if(centerMove>toleranceMm||Math.abs(sweep-arc.sweep)*R>toleranceMm)return fail('Exact circle correction exceeds original rounding bound.');
 const start=unit(sub(a,center)),end=unit(sub(b,center));
 return {ok:true,pipeId:pipe.id,keepId:keep.id,removeId:remove.id,farId:far.id,arcId:arc.id,station:keep.station,oldLengthMm:gap,oldCenter:arc.center,newCenter:center,radiusMm:R,oldSweepRad:arc.sweep,newSweepRad:sweep,arrival:a,departure:b,start,end,centerCorrectionMm:centerMove,farPoint:b,toleranceMm,authority:'EXPLICIT_SOURCE_ROUNDING_SHARED_TANGENT_NO_PHYSICAL_SPAN',analysisRelease:'BLOCKED'};
}

const xyz=n=>[n.x,n.y,n.z];
export function previewCii14MicroSpan(doc,ids,confirmed){
 if(!confirmed||!doc.cii14SourceReview?.exactBendGroup||!Array.isArray(ids)||!ids.length||new Set(ids).size!==ids.length)return fail('Select explicit source-rounding tangent alternatives.');
 const nodes=new Map(doc.nodes.map(n=>[n.id,n])),members=new Map(doc.segments.map(m=>[m.id,m])),records=new Map(doc.sourceMap.graph.components.map(c=>[c.id,c])),receipts=[];
 for(const id of ids){const p=members.get(id),a=nodes.get(p?.startNodeId),b=nodes.get(p?.endNodeId);if(!p||p.type!=='PIPE'||!a||!b||!doc.cii14SourceReview.exactBendGroup.shortSpans.some(x=>x.memberId===id))return fail('Original held micro-span pipe not found.');
  const stationed=n=>/^\d+$/.test(String(n.meta?.ciiStationId??'')),keep=stationed(a)&&!stationed(b)?a:stationed(b)&&!stationed(a)?b:null,remove=keep&&(keep.id===a.id?b:a);
  if(!keep||!remove)return fail('Micro-span has ambiguous source station identity.');
  const adjacent=[...members.values()].filter(m=>m.id!==id&&[m.startNodeId,m.endNodeId].includes(remove.id)),upstream=[...members.values()].filter(m=>m.id!==id&&[m.startNodeId,m.endNodeId].includes(keep.id));
  if(adjacent.length!==1||adjacent[0].type!=='ELBOW'||adjacent[0].startNodeId!==remove.id||!adjacent[0].meta?.arc||upstream.length!==1||upstream[0].type!=='ELBOW'||upstream[0].endNodeId!==keep.id)return fail('Shared tangent lacks two unique circular bend owners.');
  const m=adjacent[0],sourceElement=Number(records.get(p.meta.sourceComponentId)?.rawAttributes?.['CII-ELEMENT']),arcElement=Number(records.get(m.meta.sourceComponentId)?.rawAttributes?.['CII-ELEMENT']);if(!Number.isInteger(sourceElement)||sourceElement<=0||sourceElement!==arcElement)return fail('Removed rounding span and retained bend must share the same original native element.');
  const arc=m.meta.arc,far=nodes.get(m.endNodeId),r=proposeCiiMicroSpan({pipe:p,keep:{id:keep.id,station:keep.meta.ciiStationId,point:xyz(keep)},remove:{id:remove.id,station:null,point:xyz(remove),protected:!!(remove.restraint&&remove.restraint!=='FREE')||!!remove.meta?.isoSupport||!!remove.meta?.contacts?.length},arc:{id:m.id,radius:m.meta.bendRadiusMm,center:arc.centerMm,sweep:arc.sweepRad},far:{id:m.endNodeId,point:xyz(far)}});
  if(!r.ok)return r;
  const prev=upstream[0],pArc=prev.meta.arc,angle=Math.acos(Math.max(-1,Math.min(1,dot(tangent(pArc.centerMm,xyz(nodes.get(prev.startNodeId)),xyz(keep),true),tangent(r.newCenter,r.arrival,r.departure,false)))));
  if(!Number.isFinite(angle)||angle>1e-5)return fail('Shared tangent continuity outside explicit source rounding envelope.');r.tangentMismatchRad=angle;
  members.delete(id);nodes.delete(remove.id);members.set(m.id,{...m,startNodeId:keep.id,meta:{...m.meta,arc:{centerMm:r.newCenter,normal:unit(cross(r.start,r.end)),sweepRad:r.newSweepRad}}});
  receipts.push({...r,sourceElement,sourceRecordId:p.meta.sourceComponentId,arcSourceRecordId:m.meta.sourceComponentId});
 }
 return {ok:true,doc,nodes:[...nodes.values()],segments:[...members.values()],receipts};
}
export function applyCii14MicroSpan(doc,p){
 if(!p?.ok||p.doc!==doc)return null;const baseline=doc.sourceTopologyBaseline??doc.sourceMap;
 return {...doc,nodes:p.nodes,segments:p.segments,history:pushIsoHistory(doc).history,sourceTopologyBaseline:{...baseline,nodes:p.nodes,segments:p.segments},cii14SourceReview:{...doc.cii14SourceReview,microSpanReviews:[...(doc.cii14SourceReview.microSpanReviews??[]),...p.receipts]}};
}
export function verifyCii14MicroSpanArchive(doc){
 const rows=doc.cii14SourceReview?.microSpanReviews??[];if(!Array.isArray(rows)||(rows.length&&!doc.cii14SourceReview.exactBendGroup)||new Set(rows.map(r=>r.pipeId)).size!==rows.length)throw Error('Invalid shared tangent review custody.');
 for(const r of rows){
  const a=doc.nodes.find(n=>n.id===r.keepId),b=doc.nodes.find(n=>n.id===r.farId),arc=doc.segments.find(s=>s.id===r.arcId);
  if(!a||!b||!arc||doc.nodes.some(n=>n.id===r.removeId)||doc.segments.some(s=>s.id===r.pipeId)||stableJson(xyz(a))!==stableJson(r.arrival)||stableJson(xyz(b))!==stableJson(r.departure)||stableJson(arc.meta.arc.centerMm)!==stableJson(r.newCenter)||arc.meta.bendRadiusMm!==r.radiusMm||arc.meta.arc.sweepRad!==r.newSweepRad)throw Error('Reviewed source micro-span receipt differs from actual shared tangent.');
 }
 return true;
}

// Stable source identities and all physical geometry must reconcile. Per-app IDs
// may differ only across peer apps; float comparisons bound arithmetic roundoff.
export function matchCiiMicroSpanReceipt(a,b,local=false){
 if(!a||!b)return false;
 const ids=['pipeId','keepId','removeId','farId','arcId'];
 const exact=['ok','station','sourceRecordId','arcSourceRecordId','sourceElement','authority','analysisRelease','toleranceMm','radiusMm'];
 if(!exact.every(k=>String(a[k])===String(b[k]))||local&&!ids.every(k=>a[k]===b[k]))return false;
 const near=(x,y,t)=>Number.isFinite(x)&&Number.isFinite(y)&&Math.abs(x-y)<=t;
 const vec=(x,y,t)=>Array.isArray(x)&&Array.isArray(y)&&x.length===3&&y.length===3&&x.every((v,i)=>near(v,y[i],t));
 return ['oldCenter','newCenter','arrival','departure','farPoint'].every(k=>vec(a[k],b[k],1e-8))
 &&['start','end'].every(k=>vec(a[k],b[k],1e-10))
 &&['oldLengthMm','centerCorrectionMm'].every(k=>near(a[k],b[k],1e-8))
 &&['oldSweepRad','newSweepRad'].every(k=>near(a[k],b[k],1e-10))
 &&near(a.tangentMismatchRad,b.tangentMismatchRad,2e-8);
}
