// ISO05D1: reviewed actual source concentric outlet annulus. Source raw file
// stays unchanged; source/station review is opt-in and mechanics remain held.
import {prepareSourceImport} from '../../core/geometry/adapters/prepareSourceImport.js';
import {multiSpanTransaction} from './multiSpanTransaction.js';
import {mapPoint} from '../../core/geometry/projectFrame.js';
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b),finite=Number.isFinite;
const section=p=>[p.pipe?.od_mm??p.od_mm,p.pipe?.wall_mm??p.wall_mm];
const valid=([d,t])=>finite(d)&&finite(t)&&t>0&&d>2*t;
const distance=(a,b)=>a&&b?Math.hypot(...a.map((x,i)=>x-b[i])):Infinity;
const port=(r,role,orientation)=>{const p=r.ports.filter(x=>x.role===role);if(p.length!==1)return null;const a=[p[0].point?.x,p[0].point?.y,p[0].point?.z];return a.every(finite)?orientation?mapPoint(a,orientation):a:null;};
export function reviewedReducerOutlet(member,nodes,segments=[]){
 const p=member?.properties??{},r=p.reviewedReducerOutlet;if(!r)return null;
 const a=nodes[member.startNode]?.pos,b=nodes[member.endNode]?.pos;const down=segments.find(x=>x.id===r.downstreamId);
 if(r.basis!=='SOURCE_CONCENTRIC_EXACT_PORTS_GEOMETRY_ONLY'||r.memberId!==member.id||p.type!=='REDUCER'||p.sourceComponentUid!==r.sourceId||!equal(r.inletSection,section(p))||!equal(r.ports,[member.startNode,member.endNode])||!equal(r.positions,[a,b])||!valid(r.outletSection)||!down||down.properties?.type!=='PIPE'||!equal(section(down.properties),r.outletSection)||![down.startNode,down.endNode].includes(member.endNode))return {valid:false};
 return {valid:true,od_mm:r.outletSection[0],wall_mm:r.outletSection[1]};
}
export function previewSourceReducer(s,id){
 if(s.interactionMode!=='edit'||s.sourceModel?.format!=='uxml')return null;
 const m=s.segments.find(x=>x.id===id),p=m?.properties;if(!m||p?.type!=='REDUCER'||m.manualLock||p.manualLock||p.locked||p.reviewedReducerOutlet)return null;
 const source=s.sourceModel,r=source.records.find(x=>x.id===p.sourceComponentUid);
 if(!r||r.type!=='REDUCER'||r.entityIds.length!==1||r.entityIds[0]!==id||source.rawText.length>2e6)return null;
 let raw;
 try{raw=prepareSourceImport('uxml',source.rawText,{verticalAxis:source.appliedOrientation?.projectUpAxis??source.legacyRestraintAxis??'Z',orientation:source.appliedOrientation??null});}catch{return null;}
 const orig=raw.sourceModel.records.find(x=>x.id===r.id),originalMember=raw.segments.find(x=>x.id===id);
 if(!orig||!originalMember||!equal(orig.raw,r.raw)||!equal(orig.ports,r.ports)||!equal(section(p),section(originalMember.properties)))return null;
 const g=orig.raw.derived?.engineeringGeometry??{},a=orig.raw.rawAttributes??{},subtype=String(orig.raw.normalized?.subtype??a.SUBTYPE??'').toUpperCase();
 if(subtype!=='CONCENTRIC'||[a.SUBTYPE,a.TYPE,a.subtype].filter(Boolean).some(x=>String(x).toUpperCase()!=='CONCENTRIC'))return null;
 const out=[g.reducerSmallOdMm,g.reducerSmallWallThicknessMm],inlet=section(p);
 if(!valid(out)||!valid(inlet)||out[0]>=inlet[0]||a.reducerSmallOdMm!=null&&a.reducerSmallOdMm!==out[0]||a.reducerSmallWallThicknessMm!=null&&a.reducerSmallWallThicknessMm!==out[1])return null;
 const positions=[s.nodes[m.startNode]?.pos,s.nodes[m.endNode]?.pos],points=['EP1','EP2'].map(k=>port(orig,k,source.appliedOrientation));
 if(positions.some((v,i)=>distance(v,points[i])>0.002)||!finite(Number(a.LENGTH))||Math.abs(distance(...positions)-Number(a.LENGTH))>0.002)return null;
 // Verify actual outlet neighbour section, not a nominal catalogue guess.
 const downstream=s.segments.filter(e=>e.id!==id&&[e.startNode,e.endNode].includes(m.endNode));
 if(downstream.length!==1||downstream[0].properties?.type!=='PIPE'||!equal(section(downstream[0].properties),out))return null;
 const review={basis:'SOURCE_CONCENTRIC_EXACT_PORTS_GEOMETRY_ONLY',memberId:id,sourceId:r.id,inletSection:inlet,outletSection:out,ports:[m.startNode,m.endNode],positions,rawSourceSegmentId:orig.raw.segmentIds?.[0]??null,downstreamId:downstream[0].id};
 return {id,review,base:s.segments,nodes:s.nodes,source,revision:s.modelRevision,epoch:s.interactionEpoch};
}
export function commitSourceReducer(s,p){
 if(!p||p.base!==s.segments||p.nodes!==s.nodes||p.source!==s.sourceModel||p.revision!==s.modelRevision||p.epoch!==s.interactionEpoch)return null;
 const q=previewSourceReducer(s,p.id);if(!q||!equal(q.review,p.review))return null;const m=s.segments.find(e=>e.id===q.id),tx=multiSpanTransaction(s,[{id:m.id,segments:[{...m,properties:{...m.properties,reviewedReducerOutlet:q.review,componentMechanicsReview:'GEOMETRY_ONLY_UNQUALIFIED'}}]}]);return tx?{...tx,selectedSegmentId:m.id}:null;
}

// Lossless PTS native editor project already carries the precise outlet
// annulus and direct port IDs. Project dimensions for geometry/inspection
// only when the exact upstream and downstream pipe sections agree. The
// existing source mechanics HOLD is deliberately not removed.
export function nativePtsReducerOutlet(member,segments=[]){
 const p=member?.properties??{},a=p.ptsNativeMember,meta=a?.meta;
 if(!a||!meta||p.type!=='REDUCER'||a.type!=='REDUCER'||p.componentMechanicsReview!=='GEOMETRY_ONLY_UNQUALIFIED'||a.id!==member.id||p.sourceComponentUid!==a.id||a.startAnchorId!==member.startNode||a.endAnchorId!==member.endNode||!equal(section(p),[a.diameter,a.thickness]))return null;
 const inlet=[a.diameter,a.thickness],out=[meta.outletOdMm,meta.outletWallMm];
 if(!valid(inlet)||!valid(out)||meta.subtype!=='CONCENTRIC'||out[0]>=inlet[0]||!equal([p.reducerOutlet?.od_mm,p.reducerOutlet?.wall_mm],out)||!equal([p.outletOdMm,p.outletWallMm],out))return {valid:false};
 const adjacent=(node,expected)=>{const q=segments.filter(s=>s.id!==member.id&&(s.startNode===node||s.endNode===node));return q.length===1&&q[0].properties?.type==='PIPE'&&equal(section(q[0].properties),expected);};
 return adjacent(member.startNode,inlet)&&adjacent(member.endNode,out)?{valid:true,od_mm:out[0],wall_mm:out[1]}:{valid:false};
}
