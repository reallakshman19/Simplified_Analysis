// ISO01: reviewed read-only projections. All model and result publication stays owned
// by Sketcher/Calc. Source math is pinned in review/source, with bounded worker work.
import {isoReviewNodeLimits,readIsoNodeLimits,isoReviewVector} from './source/isoReviewNodeLimits.js';
import {isoReviewElbows} from './source/isoReviewElbows.js';
import {isoArcPoint} from './source/isoArcGeometry.js';
import {analysisProperties} from '../adapters/analysisProperties.js';
import {projectCaseResults} from '../adapters/sketchCaseResults.js';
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

export function reviewDoc(sketch,{allowBare=false}={}){
 const nodes=Object.entries(sketch.nodes).map(([id,n])=>({id,x:n.pos?.[0],y:n.pos?.[1],z:n.pos?.[2]}));
 const ids=new Set();const uncovered=[],segments=[];
 for(const s of sketch.segments){
  if(typeof s.id!=='string'||ids.has(s.id))throw Error('Duplicate or invalid member ID; review topology first.');
  ids.add(s.id);const p=s.properties??{},a=analysisProperties(p),type=String(p.type??s.type??'PIPE').toUpperCase();
  const start=sketch.nodes[s.startNode]?.pos,end=sketch.nodes[s.endNode]?.pos;
  // Required explicit section and insulation for envelope math. The bare OD option
  // is an explicit screening basis, not a material or thickness assignment.
  const od=p.pipe?.od_mm??p.od_mm??a.od_mm,ins=p.insulation?.thickness_mm??p.insulationThickness_mm??a.insulationThickness_mm;
  const hasIns=finite(ins)&&ins>=0;
  const meta={od_mm:od,sectionSource:p.sectionSource??p.propertySource??null,...(hasIns?{insulationMm:ins}:{})};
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
  const reason=!point(start)||!point(end)||Math.hypot(...sub(start,end))<=1e-8?'Invalid endpoints':
   !['PIPE','ELBOW','BEND'].includes(type)?'Component outside reviewed pipe/circular bend scope':
   !positive(od)?'Exact OD unavailable':
   !hasIns&&ins!=null?'Invalid explicit insulation thickness':
   !hasIns&&!allowBare?'Insulation unspecified; bare OD screening not selected':
   type!=='PIPE'&&!arc?'Exact circular bend pose unavailable':null;
  if(reason)uncovered.push({id:s.id,reason});
  segments.push(piece);
 }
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
export function reviewElbowPeaks(sketch,calc,caseId,plane){
 if(!['elbow','XY','XZ','YZ'].includes(plane))return refusal('Choose an explicit review plane.');
 const {r,scoped,result}=movement(sketch,calc,caseId);
 if(!current(r))return refusal('No current, settled mapped movement receipt for this case.');
 const doc=reviewDoc(sketch,{allowBare:true});
 const bends=doc.segments.filter(s=>s.type==='ELBOW'&&Object.hasOwn(scoped,s.startNodeId)&&Object.hasOwn(scoped,s.endNodeId));
 const v=isoReviewElbows({nodes:doc.nodes,segments:bends},result,plane);
 return {status:'REVIEW_DIAGNOSTIC',...v,total:bends.length,evaluated:v.rows.length,rows:v.rows.map(row=>({...row,kind:'member',detail:'Planar '+row.planarMm.toPrecision(5)+' mm · normal '+row.normalMm.toPrecision(5)+' mm · '+row.basis+'; interior not assessed'})),basis:'Endpoint envelope only, not a recovered interior peak. Unknown centerline/plane or movement withheld.',fingerprint:r.receipt.fingerprint,caseId};
}
export function reviewGaps(sketch,up){
 const rows=[];let supports=0;
 for(const [id,n] of Object.entries(sketch.nodes)){
  const e=supportEngineeringEvidence({...sketch,verticalAxis:up},id,n);
  const has=e.authoredRows.length||e.sourceLaws.length||e.unresolvedSource.length||n.supportType&&n.supportType!=='free'||['anchor','rest','support','guide','spring'].includes(n.type);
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
export function clashRequest(sketch,calc,{caseId='DRAWN',allowBare=false,clearanceMm}){
 if(!finite(clearanceMm)||clearanceMm<0)throw Error('Explicit finite nonnegative clearance required.');
 const full=reviewDoc(sketch,{allowBare});
 const bad=new Set(full.uncovered.map(x=>x.id));
 const doc={nodes:full.nodes,segments:full.segments.filter(s=>!bad.has(s.id))};
 let result=null,fingerprint=null;
 if(caseId!=='DRAWN'){
  const m=movement(sketch,calc,caseId);
  if(!current(m.r))throw Error('No current settled movement receipt for selected case.');
  result=m.result;fingerprint=m.r.receipt.fingerprint;
 }
 if(!doc.segments.length)throw Error('No reviewed pipe/circular bend envelope in scope.');
 return {doc,result,clearanceMm,uncovered:full.uncovered,total:full.segments.length,caseId,fingerprint,allowBare};
}
export function reviewCsv(result){
 const rows=[['Review basis','Case','Input fingerprint','Entity','Detail'],...(result.rows??[]).map(r=>[result.basis,result.caseId,result.fingerprint??'',r.nodeId??r.segmentId??r.id,r.detail])];
 const q=x=>{let s=String(x??'');if(/^[=+@-]/.test(s.trimStart())&&!finite(Number(s)))s="'"+s;return '"'+s.replaceAll('"','""')+'"';};
 return rows.map(r=>r.map(q).join(',')).join('\r\n');
}
