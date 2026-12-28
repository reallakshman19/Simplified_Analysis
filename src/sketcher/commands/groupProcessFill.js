// Original ISO bulk process grouping: declared line first, otherwise exact OD
// and normalized schedule. Fill blanks only; never manufacture a line or
// overwrite source evidence. Native OPE2 inputs remain a separate authority.
import {normalizeSchedule} from '../../vendors/pts-iso3d/src/iso3d/solvers/engine/props/catalogBridge.js';
import {PROCESS_PAINT_FIELDS} from './processPainter.js';
import {multiSpanTransaction} from './multiSpanTransaction.js';
const finite=Number.isFinite,blank=v=>v==null||v==='',same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const keys=Object.keys(PROCESS_PAINT_FIELDS);
const props=s=>s.properties??{};
const raw=p=>p.ptsNativeMember?.meta??{};
const owner=s=>JSON.stringify(['owner',raw(props(s)).sourceComponentId??props(s).sourceComponentUid??s.sourceComponentUid??props(s).sourceParentSegmentId??s.id]);
const locked=s=>s.manualLock||props(s).manualLock||props(s).locked||raw(props(s)).manualLock;
export function groupProcessKey(s){
 const p=props(s),m=raw(p),line=[p.lineId,p.lineName,p.lineClass?.lineId,m.lineNo,m.sourceLineRef,m.sourceRackLineId,p.pipelineRef].map(v=>String(v??'').trim()).find(v=>v&&v.toUpperCase()!=='UNASSIGNED')??'';
 if(line)return {key:JSON.stringify(['line',line]),label:'Line No '+line,type:'line'};
 const od=p.pipe?.od_mm??p.od_mm,schedule=normalizeSchedule(p.pipe?.schedule??p.schedule);
 if(finite(od)&&od>0&&schedule&&!['UNSPECIFIED','UNKNOWN','N/A','-'].includes(schedule))return {key:JSON.stringify(['section',od,schedule]),label:od+' mm OD / Sch '+schedule,type:'section'};
 return null;
}
export function groupProcessInventory(segments){
 const map=new Map(),ungrouped=[];
 for(const s of segments){const g=groupProcessKey(s);if(!g){ungrouped.push(s.id);continue;}if(!map.has(g.key))map.set(g.key,{...g,ids:[]});map.get(g.key).ids.push(s.id);}
 return {groups:[...map.values()].sort((a,b)=>a.type===b.type?a.label.localeCompare(b.label,undefined,{numeric:true}):a.type==='line'?-1:1),ungrouped};
}
function existing(p,k){
 const [g,f]=PROCESS_PAINT_FIELDS[k],working=p[g]?.[f]??p[f]??(k==='insulation_mm'?p.insulationThickness_mm:null);
 if(!blank(working))return {value:working,basis:'working'};
 const m=raw(p),u=p.sourceProcess??{};
 const source={temperature_C:!blank(m.tOperate)?finite(m.tOperate)?(m.tOperate-32)*5/9:m.tOperate:u.temperature_C,
 pressure_barg:!blank(m.internalMPa)?finite(m.internalMPa)?m.internalMPa*10:m.internalMPa:!blank(u.pressure_MPa)?u.pressureBasis==='ABSOLUTE'?'Declared absolute pressure':finite(u.pressure_MPa)?u.pressure_MPa*10:u.pressure_MPa:null,
 fluidDensity_kg_m3:m.fluidDensityKgM3??u.fluidDensity_kg_m3,insulation_mm:m.insulationMm??u.insulation_mm,insulationDensity_kg_m3:m.insulationDensityKgM3??u.insulationDensity_kg_m3}[k];
 return blank(source)?null:{value:source,basis:'source'};
}
function normalized(values){
 if(!values||Object.keys(values).some(k=>!keys.includes(k)))throw Error('Choose supported OPE1 working process fields.');
 const out={};
 for(const [k,v] of Object.entries(values)){
  if(blank(v)||typeof v==='string'&&!v.trim())continue;
  if(typeof v!=='number'&&typeof v!=='string'||!finite(Number(v)))throw Error('Enter a finite '+k+'.');
  const n=Number(v);if(k==='temperature_C'?n<=-273.15:n<0)throw Error('Invalid '+k+'.');out[k]=n;
 }
 if(!Object.keys(out).length)throw Error('Enter at least one blank-fill value.');return out;
}
export function previewGroupProcessFill(s,request){
 const changes=[],skipped=[],edits=[],fail=error=>({ok:false,error,changes:[],skipped});
 if(s.interactionMode!=='edit'||!request||request.caseId!=='OPE1'||new Set(s.segments.map(x=>x.id)).size!==s.segments.length)return fail('Edit mode, unique member IDs and OPE1 working scope required.');
 const inv=groupProcessInventory(s.segments),group=inv.groups.find(g=>g.key===request.key);
 if(!group)return fail('Choose an exact line or OD / schedule group.');
 let values;try{values=normalized(request.values);}catch(e){return fail(e.message);}
 const selected=new Set(group.ids),owners=new Map();
 for(const m of s.segments){const k=owner(m);if(!owners.has(k))owners.set(k,[]);owners.get(k).push(m);}
 for(const pieces of owners.values()){
  const chosen=pieces.filter(m=>selected.has(m.id));if(!chosen.length)continue;
  const refuse=reason=>skipped.push(...chosen.map(m=>({id:m.id,field:null,reason})));
  if(chosen.length!==pieces.length||pieces.some(locked)){refuse('Shared source owner crosses group boundary or is locked.');continue;}
  const rows=[],replacements=[],preserved=[];
  let bad=false;
  for(const m of pieces){const p=props(m);let next=p;for(const [k,v] of Object.entries(values)){
   if(p.manualLocks?.[k]||p.lockedFields?.includes?.(k)){bad=true;break;}
   const old=existing(p,k);if(old){preserved.push({id:m.id,field:k,value:old.value,reason:'Existing '+old.basis+' value retained.'});continue;}
   const [g,f]=PROCESS_PAINT_FIELDS[k];next={...next,[g]:{...next[g],[f]:v},engineeringTableProvenance:{...next.engineeringTableProvenance,[k]:{basis:'REVIEWED_GROUP_BLANK_FILL',group:group.key,caseId:'OPE1',...(k==='pressure_barg'?{pressureBasis:'gauge'}:{})}}};rows.push({id:m.id,field:k,before:null,after:v});
  }replacements.push({...m,properties:next});}
  if(bad){refuse('A member field is locked.');continue;}
  const changed=new Set(rows.map(r=>r.field));
  if([...changed].some(k=>replacements.some(m=>!same(existing(props(m),k)?.value,existing(props(replacements[0]),k)?.value)))){refuse('Fill would conflict within one source owner.');continue;}
  skipped.push(...preserved);changes.push(...rows);
  for(let i=0;i<pieces.length;i++)if(replacements[i].properties!==pieces[i].properties)edits.push({id:pieces[i].id,segments:[replacements[i]]});
 }
 if(!changes.length)return fail('No eligible blank fields in this group.');
 return {ok:true,request:structuredClone(request),nodes:s.nodes,segments:s.segments,sourceModel:s.sourceModel,revision:s.modelRevision,epoch:s.interactionEpoch,changes,skipped,edits};
}
export function groupProcessCurrent(s,p){return !!p?.ok&&s.interactionMode==='edit'&&s.nodes===p.nodes&&s.segments===p.segments&&s.sourceModel===p.sourceModel&&s.modelRevision===p.revision&&s.interactionEpoch===p.epoch;}
export function commitGroupProcessFill(s,p){
 if(!groupProcessCurrent(s,p))return null;const q=previewGroupProcessFill(s,p.request);
 return q.ok&&same(q.changes,p.changes)&&same(q.skipped,p.skipped)?multiSpanTransaction(s,q.edits,{}):null;
}
