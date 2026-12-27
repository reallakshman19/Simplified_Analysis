import {buildSupportReview} from './supportMapper.js';
import {analysisProperties} from '../adapters/analysisProperties.js';
import {physicalMemberLength} from '../adapters/physicalMemberLength.js';
import {resolvePipeDimensions} from '../../core/geometry/pipeSchedules.js';
import {fileProcessValues} from './fileProcessFill.js';
import {multiSpanTransaction} from './multiSpanTransaction.js';
import {connectionIndex} from './connectionIndex.js';
const blank=v=>v===undefined||v===null||v==='';
const sourceOwned=s=>!!(s.sourceComponentUid||s.properties?.sourceComponentUid||s.properties?.sourceBranchId||s.properties?.sourceParentSegmentId);
const line=s=>String(s.properties?.lineId??s.properties?.lineName??s.properties?.lineClass?.lineId??s.properties?.sourceBranchId??'UNASSIGNED');
const fields={temperature_C:['operating','designTemperature_C'],pressure_barg:['operating','designPressure_barg'],fluidDensity_kg_m3:['contents','fluidDensity_kg_m3'],insulation_mm:['insulation','thickness_mm'],insulationDensity_kg_m3:['insulation','density_kg_m3'],material:['pipe','material'],materialDensity_kg_m3:['pipe','materialDensity_kg_m3'],schedule:['pipe','schedule']};
export const ENGINEERING_FIELDS=Object.keys(fields);
const sectionKey=m=>JSON.stringify([m.properties?.pipe?.dn_mm??m.properties?.dn_mm??m.properties?.bore??null,m.properties?.pipe?.od_mm??m.properties?.od_mm??null,m.properties?.pipe?.wall_mm??m.properties?.wall_mm??null,read(m.properties??{},'schedule'),read(m.properties??{},'material')]);
function exactSectionMatch(a,b){const key=sectionKey(a),v=JSON.parse(key);return v.slice(0,3).every(x=>typeof x==='number'&&Number.isFinite(x)&&x>0)&&v[1]>2*v[2]&&v.slice(3).every(x=>typeof x==='string'&&x.trim()&&x.toUpperCase()!=='UNKNOWN')&&key===sectionKey(b);}
function read(p,k){const [group,key]=fields[k],a=analysisProperties(p);const aliases={temperature_C:'designTemperature_C',pressure_barg:'designPressure_barg',insulation_mm:'insulationThickness_mm',schedule:'schedule'};return p[group]?.[key]??a[aliases[k]??k]??p[key]??null;}
export function effectiveProcess(m,profile){
 const source=m.properties?.sourceProcess;
 if(!profile)return {temperature_C:null,pressure_barg:null,basis:'Unbound · Calc settings not authored'};
 if(!profile.useMemberProcess)return {temperature_C:profile.operating_C,pressure_barg:profile.pressure_barg,basis:'Global OPE · working member T/P not used'};
 if(source?.format!=='UXML'||!Number.isFinite(source.temperature_C)||source.temperature_C<=-273.15||!Number.isFinite(source.pressure_MPa)||source.pressure_MPa<0)return {temperature_C:null,pressure_barg:null,basis:'HOLD · missing qualified UXML T/P'};
 return {temperature_C:source.temperature_C,pressure_barg:source.pressure_MPa*10,basis:'PCD source member · other methods global'};
}
export function engineeringRows(s,kind='members'){
 if(kind==='cases/settings')return [];
 if(kind==='members')return s.segments.map(m=>({id:m.id,kind:'member',line:line(m),type:m.properties?.type??m.type,ports:[m.startNode,m.endNode],length:physicalMemberLength(m,s.nodes),sourceOwned:sourceOwned(m),fields:Object.fromEntries(ENGINEERING_FIELDS.map(k=>[k,read(m.properties??{},k)])),sourceProcess:fileProcessValues(m),effective:effectiveProcess(m,s.sketchCaseProfile),section:[m.properties?.pipe?.dn_mm??m.properties?.dn_mm??m.properties?.bore??null,m.properties?.pipe?.od_mm??m.properties?.od_mm??null,m.properties?.pipe?.wall_mm??m.properties?.wall_mm??null,read(m.properties??{},'schedule'),read(m.properties??{},'material')]}));
 if(kind==='nodes'||kind==='supports')return Object.entries(s.nodes).filter(([,n])=>kind==='nodes'||n.meta?.authoredSupport||n.supportType&&n.supportType!=='free'||['anchor','rest','support','guide','spring'].includes(n.type)||n.meta?.sourceSupportRecords?.length||n.meta?.uxmlSupportRecords?.length).map(([id,n])=>({id,kind:'node',type:n.supportType??n.type,position:n.pos,tag:n.supportTag,sourceRecords:n.meta?.sourceSupportRecords??n.meta?.uxmlSupportRecords?.map(r=>r.componentId),law:n.meta?.authoredSupport?.status}));
 if(kind==='support review')return buildSupportReview(s,s.verticalAxis??'Z').map(r=>({id:r.key,kind:'support review',type:r.kind??'Unknown',tag:r.label,line:r.recordId,ports:r.nodeId?[r.nodeId]:[],position:r.nodeId?s.nodes[r.nodeId]?.pos:null,status:r.stale?'STALE':r.decision?.action??(r.live?'PENDING · '+r.location:r.location),sourceOwned:true,review:r}));
 if(kind==='source')return (s.sourceModel?.records??[]).map(r=>({id:r.id,kind:'source',type:r.type,line:r.branchId,sourceUid:r.sourceUid,ports:r.entityIds??[],status:r.attachmentStatus??r.status}));
 const groups=new Map();for(const m of s.segments){const id=kind==='sections'?sectionKey(m):line(m);if(!groups.has(id))groups.set(id,[]);groups.get(id).push(m.id);}
 return [...groups].map(([id,members])=>({id,kind:kind==='sections'?'section':'line',members,count:members.length}));
}
function clean(k,v){
 if(blank(v)||typeof v==='string'&&!v.trim())return null;
 if(['material','schedule'].includes(k))return typeof v==='string'&&v.trim().length<=100?v.trim().toUpperCase():null;
 const n=Number(v);if(!Number.isFinite(n))return null;
 if(k==='temperature_C')return n>=-273.15?n:null;
 if(k==='pressure_barg')return n>=-1.01325?n:null;
 if(k==='materialDensity_kg_m3')return n>0?n:null;
 return n>=0?n:null;
}
function write(p,k,v,provenance){
 const [group,key]=fields[k];return {...p,[group]:{...p[group],[key]:v},engineeringTableProvenance:{...p.engineeringTableProvenance,[k]:provenance}};
}
export function previewEngineeringBatch(s,request){
 if(s.interactionMode==='view'||!request||!Array.isArray(request.ids)||!request.ids.length||new Set(request.ids).size!==request.ids.length||!['fill','overwrite'].includes(request.mode)||!['manual','file','row'].includes(request.source))return {ok:false,errors:['Choose unique members, Edit mode, and fill or overwrite.']};
 const idx=connectionIndex(s.segments),changes=[],replacements=[],errors=[],skipped=[];
 const from=request.source==='row'?idx.byId.get(request.sourceId):null;
 let rowValues=null;
 if(request.source==='row'){
  if(!from||!request.values||!Object.keys(request.values).length||Object.keys(request.values).some(k=>!fields[k]))return {ok:false,errors:['Select an existing working source member and at least one field.']};
  rowValues=Object.fromEntries(Object.keys(request.values).map(k=>[k,read(from.properties??{},k)]));
  if(Object.entries(rowValues).some(([k,v])=>clean(k,v)===null))return {ok:false,errors:['A selected source row field is unknown or invalid. No inferred default.']};
 }
 for(const id of request.ids){const m=idx.byId.get(id);if(!m){errors.push(id+': member missing');continue;}let props=m.properties??{};const original=props;
  if(from&&from.id!==id&&(line(from)==='UNASSIGNED'||line(from)!==line(m))&&!exactSectionMatch(from,m)){errors.push(id+': source row must share an exact section or declared line');continue;}
  const values=request.source==='file'?fileProcessValues(m):rowValues??request.values;
  if(!values||!Object.keys(values).length){errors.push(id+': no declared values');continue;}
  if(Object.keys(values).some(k=>!fields[k])){errors.push(id+': unsupported field');continue;}
  if(props.manualLock===true||props.locked===true||m.manualLock===true){errors.push(id+': manual lock');continue;}
  const local=[];
  for(const [k,raw] of Object.entries(values)){
   if(request.source==='file'&&raw==null)continue;
   if(props.manualLocks?.[k]||props.lockedFields?.includes?.(k)){errors.push(id+': '+k+' locked');continue;}
   const old=read(original,k);if(request.mode==='fill'&&!blank(old)){skipped.push({id,field:k,value:old});continue;}
   const v=clean(k,raw);if(v===null){errors.push(id+': invalid '+k);continue;}
   if(['schedule','material','materialDensity_kg_m3'].includes(k)&&sourceOwned(m)){errors.push(id+': source-owned section/material requires separate source review');continue;}
   if(k==='material'&&v!==old&&(clean('materialDensity_kg_m3',values.materialDensity_kg_m3)===null||request.mode==='fill'&&!blank(read(original,'materialDensity_kg_m3'))&&Number(read(original,'materialDensity_kg_m3'))!==Number(values.materialDensity_kg_m3))){errors.push(id+': new material needs explicit verified density');continue;}
   if(k==='schedule'){
    if(!['PIPE','TUBE'].includes(String(props.type??m.type).toUpperCase())||props.massKg!=null||props.componentWeight_kg!=null){errors.push(id+': schedule needs unweighted authored straight pipe');continue;}
    const dn=Number(props.pipe?.dn_mm??props.dn_mm??props.bore),r=resolvePipeDimensions(dn,v),od=props.pipe?.od_mm??props.od_mm;
    if(!r.isQualified||!(r.wt>0&&r.od>2*r.wt)||!Number.isFinite(od)||Math.abs(od-r.od)>1e-6){errors.push(id+': nonmatching/unqualified exact catalogue section');continue;}
    props={...props,schedule:v,wall_mm:r.wt,od_mm:r.od,pipe:{...props.pipe,schedule:v,wall_mm:r.wt,od_mm:r.od},sectionSource:r.source};
   }
   if(old===v&&props===original)continue;
   const provenance=request.source==='file'?{basis:'EXPLICIT_SOURCE_PROCESS',pressureBasis:'gauge',sourceBranchId:m.properties?.sourceBranchId??null}:{basis:from?'REVIEWED_WORKING_ROW':'USER_REVIEWED',...(from?{sourceMemberId:from.id}:{}),...(k==='pressure_barg'?{pressureBasis:'gauge'}:{})};
   props=write(props,k,v,provenance);
   if(k==='material')props={...props,material:v};if(k==='materialDensity_kg_m3')props={...props,materialDensity_kg_m3:v};
   local.push({id,field:k,before:old,after:v});
  }
  if(local.length){changes.push(...local);replacements.push({id,segments:[{...m,properties:props}]});}
 }
 if(errors.length||!changes.length)return {ok:false,errors:errors.length?errors:['No eligible changes. Existing zero is not blank.'],skipped};
 return {ok:true,nodes:s.nodes,segments:s.segments,sourceModel:s.sourceModel,revision:s.modelRevision,epoch:s.interactionEpoch,request:structuredClone(request),changes,replacements,skipped};
}
export function commitEngineeringBatch(s,p){
 if(!p?.ok||s.interactionMode==='view'||s.nodes!==p.nodes||s.segments!==p.segments||s.sourceModel!==p.sourceModel||s.modelRevision!==p.revision||s.interactionEpoch!==p.epoch)return null;
 const q=previewEngineeringBatch(s,p.request);if(!q.ok||JSON.stringify(q.changes)!==JSON.stringify(p.changes))return null;
 return multiSpanTransaction(s,q.replacements,{});
}
