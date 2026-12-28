// ISO01: reviewed read-only projections. All model and result publication stays owned
// by Sketcher/Calc. Source math is pinned in review/source, with bounded worker work.
import {isoReviewNodeLimits,readIsoNodeLimits,isoReviewVector} from './source/isoReviewNodeLimits.js';
import {isoReviewElbows} from './source/isoReviewElbows.js';
import {isoArcPoint} from './source/isoArcGeometry.js';
import {analysisProperties} from '../adapters/analysisProperties.js';
import {projectCaseResults} from '../adapters/sketchCaseResults.js';
import {reviewedReducerOutlet} from '../commands/sourceReducerReview.js';
import {weldNeckEnvelope} from '../masterDb/weldNeckEnvelope.js';
import {numericNps} from '../masterDb/normalizedFlangeLookup.js';
import {previewSourceShoeFaces} from '../commands/sourceShoeFaces.js';
import {currentRigidEnvelopeReview,hasRigidMovementEvidence} from './rigidEnvelopeReview.js';
import {supportEngineeringEvidence} from '../commands/nativeEngineeringEvidence.js';

const axes=['X','Y','Z'], finite=Number.isFinite, point=isoReviewVector;
const unique=(rows,match)=>{const a=rows.filter(match);return a.length===1?a[0]:null;};
const sub=(a,b)=>a.map((v,i)=>v-b[i]),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const unit=v=>{const n=Math.hypot(...v);return n>1e-9?v.map(x=>x/n):null;};
const close=(a,b)=>point(a)&&point(b)&&Math.hypot(...sub(a,b))<1e-5;
const positive=x=>finite(x)&&x>0;
const count=(rows,owned)=>({rows,missing:owned-rows.length,evaluated:rows.length,total:owned});
const refusal=reason=>({status:'NOT_ASSESSED',reason,rows:[],missing:null,evaluated:0,total:null});
const current=r=>r.status==='CURRENT_CASE_RESULTS'||r.status==='NO_MAPPED_RESULTS'&&r.method&&r.receipt?.status==='current';

export function reviewDoc(sketch,{allowBare=false,rigidEnvelopeReviews=[]}={}){
 const nodes=Object.entries(sketch.nodes).map(([id,n])=>({id,x:n.pos?.[0],y:n.pos?.[1],z:n.pos?.[2]}));
 const ids=new Set();const uncovered=[],segments=[];const reviews=new Map();for(const r of rigidEnvelopeReviews){if(reviews.has(r?.memberId))throw Error('Duplicate rigid envelope review.');reviews.set(r.memberId,r);}
 for(const s of sketch.segments){
  if(typeof s.id!=='string'||ids.has(s.id))throw Error('Duplicate or invalid member ID; review topology first.');
  ids.add(s.id);const p=s.properties??{},a=analysisProperties(p),type=String(p.type??s.type??'PIPE').toUpperCase();
  const start=sketch.nodes[s.startNode]?.pos,end=sketch.nodes[s.endNode]?.pos;
  // Required explicit section and insulation for envelope math. The bare OD option
  // is an explicit screening basis, not a material or thickness assignment.
  const od=p.pipe?.od_mm??p.od_mm??a.od_mm,ins=p.insulation?.thickness_mm??p.insulationThickness_mm??a.insulationThickness_mm;
  const hasIns=finite(ins)&&ins>=0;
  const meta={od_mm:od,sectionSource:p.sectionSource??p.propertySource??null,...(hasIns?{insulationMm:ins}:{})};
  // A source-backed flange maximum OD cylinder is a conservative screening
  // envelope, not a detailed hub/bolt solid. No nominal pipe bore substitution.
  const row=p.catalogueRecord,raw=row?.rawCatalogueRow,q=p.catalogueQuery,L=point(start)&&point(end)?Math.hypot(...sub(start,end)):NaN;
  const flangeDim=type==='FLANGE'&&raw?.id===row?.id&&q?.componentType===p.componentType&&q?.componentType==='FLANGE_'+raw?.subtype&&numericNps(q.nps)===numericNps(raw.nps)&&Number(q.rating)===Number(raw.classRating)&&q.facing===raw.facing&&raw.valueBasis?.flangeOdMm==='SOURCE_VALUE'&&positive(raw.flangeOdMm)&&typeof p.propertySource==='string'&&p.propertySource.trim()&&(raw.sourceRow!=null&&raw.source||row.sourceRow!=null&&row.upstreamSha256)?(p.componentType==='FLANGE_BLIND'&&p.componentLengthBasis==='CATALOGUE_BLIND_DISK_THICKNESS'&&raw.valueBasis.blindThicknessMm==='SOURCE_VALUE'?raw.blindThicknessMm:p.componentType==='FLANGE_WN'&&p.componentLengthBasis==='CATALOGUE_WN_LENGTH'&&['start','end'].includes(p.flangeFacePort)?weldNeckEnvelope(raw)?.length:null):null;
  const hasFlange=positive(flangeDim)&&Math.abs(L-flangeDim)<1e-5&&p.componentLength_mm===flangeDim;
  if(hasFlange){meta.envelopeOdMm=raw.flangeOdMm;meta.envelopeSource=p.propertySource;meta.rigid=true;meta.deformedReviewHold='Flange body kinematics not qualified';}
  const envelope=currentRigidEnvelopeReview(sketch,reviews.get(s.id));
  if(envelope){meta.envelopeOdMm=envelope.odMm;meta.envelopeSource=envelope.reference;meta.rigidEnvelopeReview=envelope;meta.rigid=true;meta.deformedReviewHold='Exact native source body kinematics not qualified';}
  const reducer=type==='REDUCER'?reviewedReducerOutlet(s,sketch.nodes,sketch.segments):null;
  if(reducer?.valid){meta.outletOdMm=reducer.od_mm;meta.deformedReviewHold='Reducer body kinematics not qualified';}
  let arc=null;
  if(['ELBOW','BEND'].includes(type)){
   const x=p.editedElbowArc??p.sourceElbowArc;
   if(x&&point(x.center)&&point(x.arrival)&&point(x.departure)&&close(start,x.arrival)&&close(end,x.departure)&&positive(x.radius)&&finite(x.sweep)&&Math.abs(x.sweep)>1e-8&&Math.abs(x.sweep)<Math.PI){
    const u=sub(start,x.center),v=sub(end,x.center),normal=unit(cross(u,v));
    if(normal&&Math.abs(Math.hypot(...u)-x.radius)<1e-5&&Math.abs(Math.hypot(...v)-x.radius)<1e-5){
     arc={centerMm:x.center,normal,sweepRad:Math.abs(x.sweep)};
     if(!close(isoArcPoint({meta:{arc}},start,1),end))arc=null;
    }
   }
  }
  const piece={id:s.id,type:type==='BEND'?'ELBOW':type,startNodeId:s.startNode,endNodeId:s.endNode,diameter:od,meta:{...meta,...(arc?{arc}:{})}};
  // The envelope source does not know target-specific fitting bodies or outlet authority.
  // Those are explicitly excluded rather than inventing larger/smaller diameter.
  const reason=reviews.has(s.id)&&!envelope?'Stale or invalid explicit source body envelope review':!point(start)||!point(end)||Math.hypot(...sub(start,end))<=1e-8?'Invalid endpoints':
   !['PIPE','ELBOW','BEND'].includes(type)&&!hasFlange&&!envelope&&!reducer?.valid?'Component outside reviewed pipe/bend/verified flange or reducer envelope scope':
   !positive(od)&&!hasFlange&&!envelope?'Exact OD unavailable':
   !hasIns&&ins!=null?'Invalid explicit insulation thickness':
   !hasIns&&!allowBare?'Insulation unspecified; bare OD screening not selected':
   ['ELBOW','BEND'].includes(type)&&!arc?'Exact circular bend pose unavailable':null;
  if(reason)uncovered.push({id:s.id,reason});
  segments.push(piece);
 }
 for(const id of reviews.keys())if(!ids.has(id))throw Error('Explicit rigid envelope review references a missing member: '+id);
 return {nodes,segments,uncovered};
}
function movement(sketch,calc,caseId){
 const r=projectCaseResults(sketch,calc,{mode:'movement',caseId});
 const nodes=new Set(Object.keys(calc.nodes??{}));
 const selected=calc.sketcherInput?.scope==='CONNECTED_SELECTION';
 const scoped=Object.fromEntries(Object.entries(sketch.nodes).filter(([id])=>!selected||nodes.has(id)));
 const vectors={},rotations={};
 for(const row of r.rows??[]){if(row.status==='CALCULATED'&&point(row.delta)&&Object.hasOwn(scoped,row.id)){vectors[row.id]=row.delta;if(point(row.rotation))rotations[row.id]=row.rotation;}}
 return {r,scoped,result:{caseId,reviewDisplacements:vectors,reviewRotations:rotations,reviewStations:{}}};
}
export function reviewNodeLimits(sketch,calc,caseId,limits){
 let rules;try{rules=readIsoNodeLimits(limits);}catch(e){return refusal(e.message);}
 if(!rules.length)return refusal('Enter at least one explicit directional limit.');
 const {r,scoped,result}=movement(sketch,calc,caseId);
 if(!current(r))return refusal('No current, settled mapped movement receipt for this case.');
 const doc={nodes:Object.entries(scoped).map(([id,n])=>({id,x:n.pos[0],y:n.pos[1],z:n.pos[2]})),segments:[]};
 const v=isoReviewNodeLimits(doc,result,rules);
 return {status:'REVIEW_DIAGNOSTIC',...v,total:doc.nodes.length,rows:v.rows.map(row=>({...row,kind:'node',detail:'u XYZ (mm): '+row.vector.join(' / ')+' · '+row.matches.map(m=>m.axis+' '+m.mode+' > '+m.limit+' mm').join('; ')})),basis:'Physical nodes only; interior solver stations not available in this native projection.',fingerprint:r.receipt.fingerprint,caseId};
}
// Match native recovered arc owner to an exact live explicit bend OR a native
// generated corner with two verified pipe tangents. Source corner data is
// required for a source-bound route; assumed LR corners are labeled as such.
function nativeArcReview(sketch,calc,r,scoped,result,doc,caseId){
 const c=unique(calc.supportLoads?.loadCases?.cases??[],x=>x.id===caseId);
 if(!c||c.contactConverged===false||c.status!=='CALCULATED')return {pieces:[],nodes:[],focus:new Map()};
 const recovered=c.reviewArcStations?.rows??[],pieces=[],nodes=[],focus=new Map(),matches=new Set(),ids=new Set(doc.segments.map(x=>x.id));
 for(const a of recovered){
  if(!a||matches.has(a.id)||!point(a.start)||!point(a.end)||!point(a.center)||!point(a.normal)||!positive(a.radius)||!positive(a.lengthMm)||!(a.sweep>0&&a.sweep<Math.PI)||Math.abs(a.lengthMm-a.radius*a.sweep)>1e-5||!Array.isArray(a.stations)||a.stations.length<3)continue;
  matches.add(a.id);
  const explicit=doc.segments.find(x=>x.id===a.id&&x.meta?.arc),corner=a.cornerId,cn=sketch.nodes[corner];
  let piece,id,kind,sourceBasis,sourceAnchors=null;
  if(explicit&&!corner&&Object.hasOwn(scoped,explicit.startNodeId)&&Object.hasOwn(scoped,explicit.endNodeId)&&close(sketch.nodes[explicit.startNodeId]?.pos,a.start)&&close(sketch.nodes[explicit.endNodeId]?.pos,a.end)&&close(explicit.meta.arc.centerMm,a.center)&&close(explicit.meta.arc.normal,a.normal)&&Math.abs(explicit.meta.arc.sweepRad-a.sweep)<1e-9){
   piece=explicit;id=explicit.id;kind='member';sourceBasis='Exact explicit curved member';
  }else if(corner&&cn&&Object.hasOwn(scoped,corner)&&close(cn.pos,calc.nodes[corner]?.pos)&&!ids.has(a.id)){
   const incident=sketch.segments.filter(x=>x.startNode===corner||x.endNode===corner),tangents=[a.start,a.end],raw=cn.meta?.uxmlElbows;
   if(incident.length!==2||incident.some(x=>String(x.properties?.type??'PIPE').toUpperCase()!=='PIPE'))continue;
   const directions=incident.map(s=>sketch.nodes[s.startNode===corner?s.endNode:s.startNode]?.pos).map(p=>point(p)?sub(p,cn.pos):null);
   const indices=tangents.map(t=>{const v=sub(t,cn.pos),u=unit(v);return directions.findIndex(d=>d&&u&&Math.hypot(...d)>Math.hypot(...v)&&close(unit(d),u));});
   if(indices.includes(-1)||indices[0]===indices[1])continue;
   if(sketch.sourceModel){if(raw?.length!==1||raw[0].sourceId!==a.sourceId||!raw[0].tangents?.every(t=>tangents.some(u=>close(t,u))))continue;
    if(raw[0].sourceTangentAnchors){sourceAnchors=tangents.map(t=>raw[0].sourceTangentAnchors[raw[0].tangents.findIndex(u=>close(t,u))]);if(sourceAnchors.some(x=>typeof x!=='string'||!x)||sourceAnchors[0]===sourceAnchors[1]||a.stations?.[0]?.sourceAnchorId!==sourceAnchors[0]||a.stations?.at(-1)?.sourceAnchorId!==sourceAnchors[1])continue;}
   }
   else if(a.sourceId)continue;
   id=a.id;kind='node';sourceBasis=a.sourceId?'Exact original source corner':'Native assumed LR corner idealization';
   piece={id,type:'ELBOW',startNodeId:a.startNodeId,endNodeId:a.endNodeId,meta:{arc:{centerMm:a.center,normal:a.normal,sweepRad:a.sweep}}};
  }else continue;
  const expected=t=>isoArcPoint(piece,a.start,t),stations=a.stations;
  if(stations[0].id!==a.startNodeId||stations.at(-1).id!==a.endNodeId||stations[0].t!==0||Math.abs(stations.at(-1).t-1)>1e-8||new Set(stations.map(q=>q.id)).size!==stations.length||stations.some((q,i)=>!finite(q.t)||q.t<0||q.t>1||i&&q.t<=stations[i-1].t||!finite(q.mm)||Math.abs(q.mm-q.t*a.lengthMm)>1e-5||!close(q.point,expected(q.t))||!Array.isArray(q.displacement)||q.displacement.length!==6||!q.displacement.every(finite)))continue;
  // Isolate solver mesh IDs from real sketch node IDs. No vector overwrites.
  result.reviewStations[id]=stations.map((q,i)=>{const key=JSON.stringify(['solved-arc',id,i]);result.reviewDisplacements[key]=q.displacement.slice(0,3);result.reviewRotations[key]=q.displacement.slice(3);return {id:key,t:q.t,mm:q.mm,point:q.point,solverNodeId:q.id,...(sourceAnchors&&[0,stations.length-1].includes(i)?{sourceAnchorId:sourceAnchors[i===0?0:1]}:{})};});
  pieces.push(piece);nodes.push({id:piece.startNodeId,x:a.start[0],y:a.start[1],z:a.start[2]},{id:piece.endNodeId,x:a.end[0],y:a.end[1],z:a.end[2]});
  focus.set(id,{kind,...(kind==='node'?{nodeId:corner}:{}),sourceBasis,solverOwner:a.id,stations:stations.length,...(sourceAnchors?{sourceTangentAnchors:sourceAnchors}:{})});
 }
 return {pieces,nodes,focus};
}
export function reviewElbowPeaks(sketch,calc,caseId,plane){
 if(!['elbow','XY','XZ','YZ'].includes(plane))return refusal('Choose an explicit review plane.');
 const {r,scoped,result}=movement(sketch,calc,caseId);
 if(!current(r))return refusal('No current, settled mapped movement receipt for this case.');
 const doc=reviewDoc(sketch,{allowBare:true}),recovered=nativeArcReview(sketch,calc,r,scoped,result,doc,caseId);
 const bends=doc.segments.filter(s=>s.type==='ELBOW'&&Object.hasOwn(scoped,s.startNodeId)&&Object.hasOwn(scoped,s.endNodeId)&&!recovered.focus.has(s.id));
 const all=[...bends,...recovered.pieces],v=isoReviewElbows({nodes:[...doc.nodes,...recovered.nodes],segments:all},result,plane);
 return {status:'REVIEW_DIAGNOSTIC',...v,total:all.length,evaluated:v.rows.length,rows:v.rows.map(row=>{const f=recovered.focus.get(row.id);
  const marker=peak=>{if(!f||!peak||!finite(peak.t)||!finite(peak.mm)||!point(peak.point)||!point(peak.vector))return null;
   const q=unique(result.reviewStations[row.id]??[],q=>Math.abs(q.t-peak.t)<1e-12&&Math.abs(q.mm-peak.mm)<1e-6&&close(q.point,peak.point));
   if(!q||!q.solverNodeId||!close(result.reviewDisplacements[q.id],peak.vector))return null;
   return {solverOwner:f.solverOwner,solverNodeId:q.solverNodeId,t:q.t,stationMm:q.mm,point:q.point.slice(),displacement:peak.vector.slice(),...(q.sourceAnchorId?{sourceAnchorId:q.sourceAnchorId}:{})};};
  const planar=marker(row),normal=marker(row.normalPeak);
  return {...row,...(f??{kind:'member'}),nativePeakMarkers:{planar,normal},detail:'Planar '+row.planarMm.toPrecision(5)+' mm · normal '+row.normalMm.toPrecision(5)+' mm · '+(f?f.sourceBasis+' · '+f.stations+' actual solved stations (sampled, not continuous extremum)'+(f.sourceTangentAnchors?' · source tangents '+f.sourceTangentAnchors.join(' / '):''):'Ends only; interior not assessed')};}),basis:'Actual validated mesh stations when present; otherwise endpoint envelope only. Sampled peaks, not continuous extrema; no inferred curved-geometry result.',fingerprint:r.receipt.fingerprint,caseId};
}
export function reviewGaps(sketch,up){
 const rows=[];let supports=0;
 for(const [id,n] of Object.entries(sketch.nodes)){
  const e=supportEngineeringEvidence({...sketch,verticalAxis:up},id,n);
  const has=n.meta?.reviewedShoeFaces||e.authoredRows.length||e.sourceLaws.length||e.unresolvedSource.length||n.supportType&&n.supportType!=='free'||['anchor','rest','support','guide','spring'].includes(n.type);
  if(!has)continue;supports++;
  for(const a of e.authoredRows){
   if(!axes.includes(a.axis))continue;
   for(const [side,gap] of [['negative',a.negativeGap_mm],['positive',a.positiveGap_mm]]){
    const key=finite(gap)&&gap>=0?gap+' mm':a.kind==='REST'&&a.axis===up&&side==='positive'&&a.negativeGap_mm!==null?'Declared free / lift-off':'Unset / not face-bound';
    rows.push({id:JSON.stringify([id,'authored',a.id,side]),kind:'node',nodeId:id,detail:a.kind+' '+a.axis+' '+side+' · '+key+' · '+(a.reviewStatus??'unreviewed'),key,source:'Authored',rowId:a.id,gapMm:finite(gap)?gap:null});
   }
  }
  for(const a of e.sourceLaws){
   const key=finite(a.gap)?a.gap+' mm (declared; side not inferred)':'Unset';
   rows.push({id:JSON.stringify([id,'source',a.id,a.index]),kind:'node',nodeId:id,detail:[a.kind,a.frame,a.direction,key,'raw source, not compiled'].join(' · '),key,source:'Source raw',rowId:a.id,gapMm:finite(a.gap)?a.gap:null});
  }
  const signed=n.meta?.reviewedShoeFaces;
  if(signed){
   const p=previewSourceShoeFaces({...sketch,interactionMode:'edit'},signed.recordId,up,signed.faces?.[0]?.gapMm,signed.faces?.[1]?.gapMm,signed.faces?.[0]?.frictionCoefficient);
   const valid=p&&JSON.stringify(p.receipt)===JSON.stringify(signed)&&JSON.stringify(sketch.sourceModel?.shoeFaceReviews?.[signed.recordId])===JSON.stringify(signed);
   for(const f of signed.faces??[])rows.push({id:JSON.stringify([id,'source-signed',f.side]),kind:'node',nodeId:id,detail:valid?'Reviewed source SHOE '+signed.axis+' '+f.side+' · '+f.gapMm+' mm · μ '+f.frictionCoefficient+' · input only / HOLD':'Stale signed SHOE input; review again',key:valid?'Reviewed INPUT ONLY':'Stale',source:'Source signed review',rowId:signed.recordId,gapMm:valid?f.gapMm:null});
  }
  if(!e.authoredRows.length&&!e.sourceLaws.length)rows.push({id:JSON.stringify([id,'working']),kind:'node',nodeId:id,detail:'Working scalar gap '+(finite(e.gap_mm)?e.gap_mm+' mm':'unset')+'; no independent signed face inferred',key:finite(e.gap_mm)?'Working scalar':'Unset',source:'Working',gapMm:finite(e.gap_mm)?e.gap_mm:null});
 }
 return {status:'REVIEW_DIAGNOSTIC',rows,total:rows.length,evaluated:rows.filter(r=>r.gapMm!==null).length,missing:rows.filter(r=>r.gapMm===null).length,supports,basis:'As-authored and raw-source gap inventory; never convert unsigned gap to zero or to a signed face.',caseId:'INPUTS'};
}
export function reviewLiftOff(sketch,calc,caseId,reference){
 const result=projectCaseResults(sketch,calc,{mode:'support',caseId,convention:'reaction'});
 const prior=projectCaseResults(sketch,calc,{mode:'support',caseId:reference,convention:'reaction'});
 const active=unique(calc.supportLoads?.loadCases?.cases??[],r=>r.id===caseId);
 const before=unique(calc.supportLoads?.loadCases?.cases??[],r=>r.id===reference);
 if(!current(result)||active?.contactConverged!==true)return refusal('Current explicitly converged contact case required.');
 const up=calc.verticalAxis??'Z';
 const rows=[];let missing=0;
 for(const mapped of result.rows){
  const raw=unique(active.rows??[],r=>r.supportId===mapped.supportId&&r.nodeId===mapped.id);
  const n=calc.nodes?.[mapped.id],contact=(active.contact?.states??[]).filter(x=>x.nodeId===mapped.id);
  if(!raw||!['rest','support','guide'].includes(String(raw.type).toLowerCase())||n?.bilateralVerticalAxis||contact.length!==1||contact.some(x=>x.bilateral)||String(raw.contactAxis??'').toUpperCase()!==up||!['holding','sliding','lifted off'].includes(raw.state)||!finite(raw.clearance_mm)||!finite(raw.F_N?.[up])){missing++;continue;}
  const old=current(prior)&&before?.contactConverged===true&&prior.rows.some(x=>x.id===mapped.id&&x.supportId===mapped.supportId)?unique(before.rows??[],r=>r.supportId===mapped.supportId&&r.nodeId===mapped.id):null;
  const open=raw.state==='lifted off';
  const label=open?(old?.state==='lifted off'?'Already open':old&&['holding','sliding'].includes(old.state)?'Lifted from '+reference:'Reported open'):'Seated / '+raw.state;
  rows.push({id:mapped.supportId,kind:'node',nodeId:mapped.id,detail:label+' · clearance '+raw.clearance_mm.toPrecision(5)+' mm · '+up+' reaction on pipe '+raw.F_N[up].toPrecision(5)+' N',clearanceMm:raw.clearance_mm,reactionN:raw.F_N[up],state:label});
 }
 return {status:'REVIEW_DIAGNOSTIC',rows,missing,evaluated:rows.length,total:result.rows.length,caseId,fingerprint:result.receipt.fingerprint,basis:'Native explicitly converged reported contact state, vertical one-way bearing only; native gap tolerance not exported, no reclassification from guessed tolerance.'};
}
export function clashRequest(sketch,calc,{caseId='DRAWN',allowBare=false,clearanceMm,rigidEnvelopeReviews=[]}){
 if(!finite(clearanceMm)||clearanceMm<0)throw Error('Explicit finite nonnegative clearance required.');
 const full=reviewDoc(sketch,{allowBare,rigidEnvelopeReviews});
 const bad=new Set(full.uncovered.map(x=>x.id));
 const doc={nodes:full.nodes,segments:full.segments.filter(s=>!bad.has(s.id))};
 let result=null,fingerprint=null;
 if(caseId!=='DRAWN'){
  const m=movement(sketch,calc,caseId);
  if(!current(m.r))throw Error('No current settled movement receipt for selected case.');
  result=m.result;fingerprint=m.r.receipt.fingerprint;
  nativeArcReview(sketch,calc,m.r,m.scoped,result,full,caseId);
  // A schematic pipe endpoint at an analytical cut-back corner is not the
  // actual tangent station. Withhold this deformed envelope instead of using
  // the native corner's averaged translation as a physical station.
  const c=unique(calc.supportLoads?.loadCases?.cases??[],x=>x.id===caseId);
  // Only the actual selected native load-case movement, never code-case DOFs
  // or a geometric assumption, can unlock an explicit rigid body envelope.
  const motions=m.r.method!=='CODE_PCD'?c?.reviewRigidStations?.rows??[]:[];
  for(const s of doc.segments)if(s.meta.rigid&&s.meta.envelopeOdMm&&hasRigidMovementEvidence(s,sketch,result,unique(motions,x=>x.id===s.id)))delete s.meta.deformedReviewHold;
  const corners=new Set((c?.reviewArcStations?.rows??[]).map(x=>x.cornerId).filter(Boolean));
  for(const s of doc.segments)if(corners.has(s.startNodeId)||corners.has(s.endNodeId))s.meta.deformedReviewHold='Schematic corner cut back in actual solver; physical tangent mapping required';
 }
 if(!doc.segments.length)throw Error('No reviewed pipe/circular bend envelope in scope.');
 return {doc,result,clearanceMm,uncovered:full.uncovered,total:full.segments.length,caseId,fingerprint,allowBare};
}
export function reviewCsv(result){
 const rows=[['Review basis','Case','Input fingerprint','Entity','Detail'],...(result.rows??[]).map(r=>[result.basis,result.caseId,result.fingerprint??'',r.nodeId??r.segmentId??r.id,r.detail])];
 const q=x=>{let s=String(x??'');if(/^[=+@-]/.test(s.trimStart())&&!finite(Number(s)))s="'"+s;return '"'+s.replaceAll('"','""')+'"';};
 return rows.map(r=>r.map(q).join(',')).join('\r\n');
}
