// Exact circular radius correction at a source-rounded shared tangent.
// Merge only the unnamed geometric port onto the existing original station;
// preserve downstream original station and both radii. No source edit/release.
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
export function previewCii14MicroSpan(s,ids,confirmed){
 const src=s.sourceModel;if(!confirmed||s.interactionMode!=='edit'||!src?.cii14GeometryReview||!Array.isArray(ids)||!ids.length||new Set(ids).size!==ids.length)return fail('Select explicit original micro-span tangent alternatives in Edit mode.');
 const nextNodes={...s.nodes},members=new Map(s.segments.map(m=>[m.id,m])),records=new Map(src.records.map(r=>[r.id,r])),receipts=[];
 for(const id of ids){const p=members.get(id),a=nextNodes[p?.startNode],b=nextNodes[p?.endNode];if(!p||p.properties.type!=='PIPE'||!a||!b)return fail('Original micro-span pipe not found.');
  const stationed=n=>/^\d+$/.test(String(n.meta?.sourceNodeId??'')),keep=stationed(a)&&!stationed(b)?{...a,id:p.startNode}:stationed(b)&&!stationed(a)?{...b,id:p.endNode}:null,remove=keep&&(keep.id===p.startNode?{...b,id:p.endNode}:{...a,id:p.startNode});
  if(!keep||!remove)return fail('Micro-span has ambiguous source station identity.');
  const adjacent=[...members.values()].filter(m=>m.id!==id&&[m.startNode,m.endNode].includes(remove.id));if(adjacent.length!==1||adjacent[0].properties.type!=='ELBOW'||adjacent[0].startNode!==remove.id||!adjacent[0].properties.sourceElbowArc)return fail('Micro-span does not lead to a unique exact circular elbow.');
  const upstream=[...members.values()].filter(m=>m.id!==id&&[m.startNode,m.endNode].includes(keep.id));if(upstream.length!==1||upstream[0].properties.type!=='ELBOW'||upstream[0].endNode!==keep.id||!upstream[0].properties.sourceElbowArc)return fail('Original shared tangent lacks unique upstream circular bend.');
  const m=adjacent[0],sourceElement=Number(records.get(p.properties.sourceRecordId)?.raw?.rawAttributes?.['CII-ELEMENT']),arcElement=Number(records.get(m.properties.sourceRecordId)?.raw?.rawAttributes?.['CII-ELEMENT']);if(!Number.isInteger(sourceElement)||sourceElement<=0||sourceElement!==arcElement)return fail('Removed rounding span and retained bend must share the same original native element.');
  const arc=m.properties.sourceElbowArc,far=nextNodes[m.endNode],r=proposeCiiMicroSpan({pipe:p,keep:{id:keep.id,station:keep.meta.sourceNodeId,point:keep.pos},remove:{id:remove.id,station:null,point:remove.pos,protected:!!remove.support||remove.type!=='free'||!!remove.meta?.uxmlSupportRecords?.length},arc:{id:m.id,radius:arc.radius,center:arc.center,sweep:arc.sweep},far:{id:m.endNode,point:far.pos}});
  if(!r.ok)return r;
  const prev=upstream[0].properties.sourceElbowArc,angle=Math.acos(Math.max(-1,Math.min(1,dot(tangent(prev.center,prev.arrival,prev.departure,true),tangent(r.newCenter,r.arrival,r.departure,false)))));if(!Number.isFinite(angle)||angle>1e-5)return fail('Shared tangent continuity outside explicit source rounding envelope.');r.tangentMismatchRad=angle;
  members.delete(id);delete nextNodes[remove.id];members.set(m.id,{...m,startNode:keep.id,properties:{...m.properties,sourceElbowArc:{...arc,arrival:r.arrival,departure:r.departure,center:r.newCenter,sweep:r.newSweepRad,start:r.start,end:r.end}}});
  receipts.push({...r,sourceElement,sourceRecordId:p.properties.sourceRecordId,arcSourceRecordId:m.properties.sourceRecordId});
 }
 return {ok:true,nodes:nextNodes,segments:[...members.values()],receipts,baseSource:src,baseNodes:s.nodes,baseSegments:s.segments,revision:s.modelRevision,epoch:s.interactionEpoch};
}
export function commitCii14MicroSpan(s,p){
 if(!p?.ok||p.baseSource!==s.sourceModel||p.baseNodes!==s.nodes||p.baseSegments!==s.segments||p.revision!==s.modelRevision||p.epoch!==s.interactionEpoch||s.interactionMode!=='edit')return null;
 const src=s.sourceModel;return {nodes:p.nodes,segments:p.segments,sourceModel:{...src,cii14GeometryReview:{...src.cii14GeometryReview,microSpanReviews:[...(src.cii14GeometryReview.microSpanReviews??[]),...p.receipts]}},history:{past:appendHistory(s.history.past,{nodes:s.nodes,segments:s.segments,sourceModel:src},s.historyLimit),future:[]},repairPreview:null,transformPreview:null};
}
import {appendHistory} from '../commands/historyRetention.js';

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
