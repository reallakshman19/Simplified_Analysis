// SK17: read-only projection of the current Calc receipt. No calculations or
// category fallback; EXP is a stress range, not a displacement/load case.
import {projectSketchResults} from './sketchResultReceipt.js';
import {supportKind} from '../../3d-analysis/model/supportPresets.js';
const axes=['X','Y','Z'];
const finite3=v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite);
const solved=c=>c?.status==='CALCULATED'&&c.contactConverged!==false&&c.contact?.converged!==false;
const only=(list,id)=>{const matches=(list??[]).filter(r=>r.id===id);return matches.length===1?matches[0]:null;};
const fmt=n=>Number.isFinite(n)?Number(n.toPrecision(5)).toString():'unknown';
const tuple=v=>v.map(fmt).join(', ');
export const resultModes=[['screen','Screening diagnostic'],['stress','Code stress category'],['support','Support forces / moments'],['movement','Nodal movement']];
export const caseIds=mode=>mode==='stress'?['SUS','EXP','OCC']:mode==='support'||mode==='movement'?['SUS','OPE','OCC']:[];
export function ratioColor(r){return !Number.isFinite(r)?'#64748b':r>1?'#ef4444':r>=.95?'#fb923c':r>=.8?'#facc15':r>=.5?'#14b8a6':'#60a5fa';}
export function projectCaseResults(sketch,calc,{mode='screen',caseId='SUS',convention='action'}={}){
 const base=projectSketchResults(sketch,calc);
 if(mode==='screen')return base;
 const unavailable=(status,caseBasis)=>({...base,status,rows:[],caseId,caseBasis});
 if(!['CURRENT_METHOD_RESULTS','NO_MAPPED_RESULTS'].includes(base.status))return unavailable(base.status,'No current bound Calc result.');
 if(!caseIds(mode).includes(caseId))return unavailable('CASE_UNAVAILABLE','No substitution for requested case/category.');
 const loads=calc.supportLoads;
 const loadCases=loads&&!loads.pending&&!loads.failed?loads.loadCases:null;
 const code=calc.calcMethod==='CODE_PCD'?(calc.codeStress?.status==='done'?calc.codeStress:null):loadCases;
 const codeSource=calc.calcMethod==='CODE_PCD'?'CODE_PCD':loads?.methodId;
 const skSpans=new Map(sketch.segments.map(s=>[s.id,s])),calcSpans=new Map(calc.segments.map(s=>[s.id,s]));
 const sameNode=id=>{const n=sketch.nodes[id],c=calc.nodes[id];return n&&c&&finite3(n.pos)&&finite3(c.pos)&&n.pos.every((v,i)=>v===c.pos[i]);};
 const sameMember=id=>{const s=skSpans.get(id),c=calcSpans.get(id);return s&&c&&s.startNode===c.startNode&&s.endNode===c.endNode&&sameNode(s.startNode)&&sameNode(s.endNode);};
 let rows=[],basis='',method='';
 if(mode==='stress'){
  const category=only(code?.code,caseId),boundCases=code?.cases;
  const required=caseId==='EXP'?['SUS','OPE']:[caseId];
  if(!category||!required.every(id=>solved(only(boundCases,id))))return unavailable('CASE_UNAVAILABLE','Requested code category has no completed matching case(s).');
  method=codeSource;basis=category.label+' · '+(category.codeEdition??'Edition not reported')+' · governing piece; diagnostic, not design release.';
  for(const r of category.rows??[]){
   // Never map an elbow/corner aggregate onto unrelated connecting members.
   if(!sameMember(r.segmentId))continue;
   const valid=Number.isFinite(r.ratio)&&r.ratio>=0&&Number.isFinite(r.stress_MPa)&&r.stress_MPa>=0&&Number.isFinite(r.allowable_MPa)&&r.allowable_MPa>0;
   const s=skSpans.get(r.segmentId),a=sketch.nodes[s.startNode].pos,b=sketch.nodes[s.endNode].pos,len=Math.hypot(...b.map((v,i)=>v-a[i]));
   const station=Number.isFinite(r.position_mm)&&r.position_mm>=0&&r.position_mm<=len?r.position_mm:null;
   const straight=(s.properties?.type??'PIPE')==='PIPE'&&len>0;
   const anchor=straight&&station!==null?a.map((v,i)=>v+(b[i]-v)*station/len):null;
   rows.push({id:r.segmentId,kind:'member',caseId,ratio:valid?r.ratio:null,stress_MPa:r.stress_MPa??null,allowable_MPa:r.allowable_MPa??null,station_mm:station,anchor,meshMemberId:r.meshMemberId??null,zone:r.zone??null,status:valid?'CALCULATED':'NOT_ASSESSED',label:valid?'Ratio '+fmt(r.ratio):'Ratio unavailable',detail:'Stress '+fmt(r.stress_MPa)+' / allowable '+fmt(r.allowable_MPa)+' MPa · station '+fmt(station)+' mm · '+(r.meshMemberId??'piece unknown'),color:ratioColor(valid?r.ratio:null)});
  }
 }else if(mode==='support'){
  const c=only(loadCases?.cases,caseId);
  if(!solved(c))return unavailable('CASE_UNAVAILABLE','No settled support-load result for this case.');
  method=loads.methodId;basis=convention==='action'?'Load on support (negative of reaction on pipe)':'Reaction on pipe';basis+=' · global XYZ; N and N·m. Arrow length normalized to largest visible force.';
  const tags=new Map();for(const r of c.rows??[])tags.set(r.supportId,(tags.get(r.supportId)??0)+1);
  for(const r of c.rows??[]){
   if(tags.get(r.supportId)!==1)continue;
   const n=calc.nodes[r.nodeId],kind=supportKind(n?.supportType)||supportKind(n?.type);
   if(!sameNode(r.nodeId)||!kind||r.supportId!==(n.supportTag||(n.springMount==='hanger'&&kind==='spring'?'SH-':'SUP-')+r.nodeId))continue;
   // No invented zero or missing sign; retain partial values as unknown.
   const sign=convention==='action'?-1:1,read=v=>axes.map(a=>Number.isFinite(v?.[a])?(v[a]===0?0:sign*v[a]):null),force=read(r.F_N),moment=read(r.M_Nm);
   const valid=finite3(force)&&finite3(moment);
   rows.push({id:r.nodeId,kind:'node',caseId,supportId:r.supportId,anchor:sketch.nodes[r.nodeId].pos,force,moment,status:valid?'CALCULATED':'NOT_ASSESSED',state:r.state??null,label:r.supportId+' F '+tuple(force)+' N',detail:'F XYZ ('+tuple(force)+') N · M XYZ ('+tuple(moment)+') N·m · '+(r.state??'contact not reported'),color:valid?'#38bdf8':'#64748b'});
  }
 }else{
  // Distinguish load-case and code-stress solves; never mix their vectors.
  const c=only(loadCases?.cases,caseId),cc=only(calc.codeStress?.cases,caseId);
  const fromLoads=solved(c)&&Object.keys(c.nodeDisplacements??{}).length>0;
  const fromCode=calc.codeStress?.status==='done'&&solved(cc);
  const chosen=fromLoads?c:fromCode?cc:null;
  if(!chosen)return unavailable('CASE_UNAVAILABLE','No completed movement result for this case.');
  method=fromLoads?loads.methodId:'CODE_PCD';basis='Global signed node translations (mm); scaled displaced node chords, not recovered beam curvature.';
  for(const [id,d] of Object.entries(chosen.nodeDisplacements??{})){
   if(!sameNode(id))continue;
   const delta=['dx_mm','dy_mm','dz_mm'].map(k=>d?.[k]),rotation=['rx_rad','ry_rad','rz_rad'].map(k=>d?.[k]),valid=finite3(delta),magnitude=valid?Math.hypot(...delta):null;
   rows.push({id,kind:'node',caseId,delta:valid?delta:null,rotation,magnitude,anchor:sketch.nodes[id].pos,status:valid?'CALCULATED':'NOT_ASSESSED',label:'|u| '+fmt(magnitude)+' mm',detail:'XYZ ('+tuple(delta)+') mm · R XYZ ('+tuple(rotation)+') rad',color:valid?'#22d3ee':'#64748b'});
  }
 }
 // Duplicate identity is ambiguous, not a first/last-wins result.
 const counts=new Map();for(const r of rows){const k=r.kind+':'+r.id;counts.set(k,(counts.get(k)??0)+1);}
 rows=rows.filter(r=>counts.get(r.kind+':'+r.id)===1);
 return {...base,status:rows.length?'CURRENT_CASE_RESULTS':'NO_MAPPED_RESULTS',rows,caseId,caseBasis:basis,method};
}
// Only mapped exact endpoints contribute a displaced chord. Missing is never zero.
export function displacedChords(segments,rows,scale=1){
 const byId=new Map(rows.filter(r=>r.delta&&r.status==='CALCULATED').map(r=>[r.id,r]));
 return segments.flatMap(s=>{const a=byId.get(s.startNode),b=byId.get(s.endNode);
  return a&&b?[{id:s.id,points:[a,b].map(r=>r.anchor.map((v,i)=>v+scale*r.delta[i]))}]:[];
 });
}
