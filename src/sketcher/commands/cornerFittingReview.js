// Row-level fitting decisions are geometry/review only. Keep as drawn never
// constitutes a physical bend, local stress qualification or source release.
import {connectionIndex} from './connectionIndex.js';
import {multiSpanTransaction} from './multiSpanTransaction.js';
import {previewCatalogueElbow,commitCatalogueElbow} from './fitCatalogueElbow.js';
import {numericNps} from '../masterDb/normalizedFlangeLookup.js';
import {resolvePipeDimensions} from '../../core/geometry/pipeSchedules.js';
const finite=Number.isFinite,vec=p=>Array.isArray(p)&&p.length===3&&p.every(finite),sub=(a,b)=>a.map((v,i)=>v-b[i]),norm=v=>Math.hypot(...v),dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0),str=v=>String(v??'').trim();
const line=s=>str(s.properties?.lineId??s.properties?.lineName??s.properties?.lineClass?.lineId??s.properties?.pipelineRef??s.properties?.sourceBranchId??s.properties?.ptsNativeMember?.meta?.lineNo);
const rating=s=>str(s.properties?.lineClass?.ratingClass??s.properties?.ratingClass??s.properties?.rating);
const section=s=>{const p=s.properties??{};return [p.pipe?.od_mm??p.od_mm??null,p.pipe?.wall_mm??p.wall_mm??null,p.pipe?.material??p.material??null,str(p.pipe?.schedule??p.schedule)];};
const posOf=(s,id)=>s.nodes[id]?.pos;
const owned=m=>!!(m.sourceComponentUid||m.properties?.sourceComponentUid||m.properties?.sourceRecordId||m.properties?.sourceBranchId||m.properties?.ptsNativeMember);
const rowFrom=(s,id,idx)=>{
 const n=s.nodes[id],legs=idx.byNode.get(id)??[];if(!n||!vec(n.pos)||n.meta?.fittingKind||legs.length!==2||legs.some(m=>String(m.properties?.type??m.type).toUpperCase()!=='PIPE'||m.properties?.sourceElbowArc||m.properties?.editedElbowArc))return null;
 const ends=legs.map(m=>m.startNode===id?m.endNode:m.startNode),points=ends.map(x=>posOf(s,x));if(!points.every(vec)||ends[0]===ends[1])return null;
 const rays=points.map(p=>sub(p,n.pos)),lengths=rays.map(norm);if(lengths.some(x=>x<=1e-3))return null;
 const exactAngle=Math.acos(Math.max(-1,Math.min(1,-dot(rays[0],rays[1])/lengths[0]/lengths[1])))*180/Math.PI;if(exactAngle<=1)return null;
 const angle=Math.round(exactAngle*10)/10,lines=legs.map(line),sec=legs.map(section),source=legs.some(owned)||!!n.meta?.uxmlElbows?.length||!!n.meta?.sourceTopology||!!n.meta?.sourcePortId;
 // Exact same physical junction: relative directions, lengths, owner IDs,
 // line/section/rating/support state and source identity. Stale upon changes.
 const revision=JSON.stringify([id,n.type??null,n.supportType??null,n.restraint??null,n.meta?.authoredSupport??null,...legs.map((m,i)=>[m.id,ends[i],rays[i],lines[i],rating(m),sec[i],m.properties?.sourceComponentUid??m.sourceComponentUid??null]).sort((a,b)=>String(a[0]).localeCompare(String(b[0])))]);
 const decision=n.meta?.cornerFittingReview,kept=decision?.kind==='keep'&&decision.revision===revision;
 return {id,angle,exactAngle,lengths,legs:legs.map(m=>m.id),lines,sections:sec,source,revision,status:kept?'KEPT_AS_DRAWN':decision?'CHANGED_SINCE_REVIEW':'NEEDS_REVIEW',note:kept?decision.note:'',family:'ELBOW'};
};
export function cornerFittingRows(s){
 const idx=connectionIndex(s.segments);if(idx.byId.size!==s.segments.length)return [];
 return Object.keys(s.nodes).map(id=>rowFrom(s,id,idx)).filter(Boolean);
}
const rowAt=(s,id)=>{const i=connectionIndex(s.segments);return i.byId.size===s.segments.length?rowFrom(s,id,i):null;};
const refusal=(message,id,field=null)=>({ok:false,message,issues:[{id,field,message}]});
const bound=(s,p)=>p&&s.interactionMode==='edit'&&s.nodes===p.nodes&&s.segments===p.segments&&s.sourceModel===p.sourceModel&&s.modelRevision===p.revision&&s.interactionEpoch===p.epoch;
const basis=(s,row)=>({ok:true,row,nodes:s.nodes,segments:s.segments,sourceModel:s.sourceModel,revision:s.modelRevision,epoch:s.interactionEpoch});
export function previewCornerDecision(s,id,action,note=''){
 const row=rowAt(s,id),n=s.nodes[id];note=String(note).trim();
 if(s.interactionMode!=='edit'||!row||!['keep','reopen'].includes(action)||note.length>240||/[\u0000-\u001f]/.test(note))return refusal('Choose an exact pipe corner in Edit mode and an optional single-line note (240 characters).',id);
 if(action==='keep'&&row.status==='KEPT_AS_DRAWN'||action==='reopen'&&!n.meta?.cornerFittingReview)return refusal('No new decision to apply.',id);
 return {...basis(s,row),action,note,detail:action==='keep'?'Keep as drawn; local fitting stress unassessed. Source mechanics holds unchanged.':'Reopen existing corner fitting review.'};
}
export function commitCornerDecision(s,p){
 if(!bound(s,p))return null;const q=previewCornerDecision(s,p.row.id,p.action,p.note);if(!q.ok||q.row.revision!==p.row.revision)return null;
 const n=s.nodes[p.row.id],meta={...n.meta};if(q.action==='keep')meta.cornerFittingReview={kind:'keep',revision:q.row.revision,note:q.note};else delete meta.cornerFittingReview;
 const tx=multiSpanTransaction(s,[],{[q.row.id]:{...n,meta}});return tx?{...tx,selectedNodeId:q.row.id}:null;
}
export function cornerCatalogueQuery(s,id,ownerId){
 const row=rowAt(s,id);if(!row)return refusal('No unmodeled two-pipe corner at this exact node.',id);
 if(row.source)return refusal('Original source-owned corner: review source ports; no destructive fitting. Source mechanics HOLD.',id);
 if(row.status==='KEPT_AS_DRAWN')return refusal('Reopen the kept corner before fitting.',id);
 const [a,b]=row.sections;if(!finite(a[0])||!finite(a[1])||a[1]<=0||a[0]<=2*a[1]||!a[2]||!a[3]||JSON.stringify(a)!==JSON.stringify(b))return refusal('Both adjoining pipes must share exact OD, wall, material and schedule.',id,'section');
 if(row.lines[0]!==row.lines[1]&&(!row.legs.includes(ownerId)||!row.lines[row.legs.indexOf(ownerId)]))return refusal('Line No changes at this corner. Choose the elbow’s Line No.',id,'lineId');
 const angle=[45,90].find(a=>Math.abs(a-row.exactAngle)<1e-7);if(!angle)return refusal('Only exact catalogue 45° or 90° turns are fitted here. Keep or review other angles.',id,'angle');
 if(ownerId!=null&&!row.legs.includes(ownerId))return refusal('Choose an adjoining pipe as the elbow line owner.',id,'lineId');
 const owner=s.segments.find(m=>m.id===(ownerId??row.legs[0])),p=owner?.properties??{},dn=p.pipe?.dn_mm??p.dn_mm??p.bore,nps=p.pipe?.nps??p.nps;
 const nominal=numericNps(nps)>0?numericNps(nps):numericNps(resolvePipeDimensions(Number(dn),a[3]).nps);
 if(!finite(nominal)||nominal<=0)return refusal('No exact nominal NPS mapping for this pipe.',id,'section');
 return {ok:true,row,ownerId:owner.id,query:{componentType:'ELBOW_'+angle,nps:nominal,schedule:a[3]}};
}
export function previewRowElbow(s,id,result,ownerId){
 const v=cornerCatalogueQuery(s,id,ownerId);if(!v.ok)return v;
 if(!result||JSON.stringify(result.query)!==JSON.stringify(v.query))return refusal('No unique exact approved elbow catalogue record; geometry unchanged.',id,'catalogue');
 const plan=previewCatalogueElbow(s,id,result);if(!plan){const c=result.row?.c2e_mm;if(finite(c)&&v.row.lengths.some(L=>L<=c+1e-6))return refusal('Both legs must exceed the proposed '+c+' mm tangent takeout.',id,'cutbackMm');return refusal('No compatible physical elbow placement; source/support custody or geometry requires review.',id,'geometry');}
 return {...basis(s,v.row),ownerId:v.ownerId,ownerLine:v.row.lines[v.row.legs.indexOf(v.ownerId)],result:structuredClone(result),plan,action:'fit'};
}
export function commitRowElbow(s,p){
 if(!bound(s,p))return null;const q=previewRowElbow(s,p.row.id,p.result,p.ownerId);if(!q.ok||q.row.revision!==p.row.revision||q.ownerLine!==p.ownerLine||q.plan.cutbackMm!==p.plan.cutbackMm||q.plan.radiusMm!==p.plan.radiusMm)return null;
 const tx=commitCatalogueElbow(s,q.plan),owner=s.segments.find(m=>m.id===q.ownerId);if(!tx||!owner)return null;
 const bend=tx.segments.find(x=>x.id===tx.selectedSegmentId),l=line(owner),r=rating(owner);if(!bend)return null;
 // Owner choice changes only the new elbow's designation, never adjoining
 // lines or geometry. The existing native catalogue mechanics remain intact.
 const designation={...(l?{lineId:l,lineName:l}:{}),...(r?{ratingClass:r,rating:r}:{}),...(l||r?{lineClass:{...(l?{lineId:l}:{}),...(r?{ratingClass:r}:{})},designationBasis:'REVIEWED_ROW_ELBOW_OWNER'}:{})};
 // Rebuild the exact same one-undo transaction so redo contains designation.
 const nextSegments=tx.segments.map(m=>m.id===bend.id?{...m,properties:{...m.properties,...designation,cornerLineOwnerId:owner.id}}:m);
 const n=tx.nodes[p.row.id],meta={...n.meta};delete meta.cornerFittingReview;return {...tx,nodes:{...tx.nodes,[p.row.id]:{...n,meta}},segments:nextSegments};
}
