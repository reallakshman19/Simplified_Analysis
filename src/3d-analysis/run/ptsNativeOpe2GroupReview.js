// Explicit diagnostic variant of an immutable native source OPE2 profile.
// Values are filled only when both the per-member and common case fields
// are blank, exactly as ISO Draw's OPE2 group fill. Base OPE1 is untouched.
import {groupProcessInventory} from '../../sketcher/commands/groupProcessFill.js';
const record=x=>x&&typeof x==='object'&&!Array.isArray(x),blank=v=>v==null||v==='',finite=Number.isFinite;
const fields={temperature_C:'tOperate',pressure_barg:'internalMPa',fluidDensity_kg_m3:'fluidDensityKgM3',insulation_mm:'insulationMm',insulationDensity_kg_m3:'insulationDensityKgM3'};
const need=(ok,msg)=>{if(!ok)throw Error(msg);};
export function planNativeOpe2Group(sketchSegments,raw,request){
 need(record(raw)&&record(request)&&Object.keys(request).every(k=>['key','values'].includes(k))&&record(request.values)&&Object.keys(request.values).every(k=>Object.hasOwn(fields,k)),'Invalid OPE2 group request');
 const groups=groupProcessInventory(sketchSegments),group=groups.groups.find(g=>g.key===request.key);
 need(group,'Choose existing exact line or OD/schedule group.');
 const values={};for(const [k,v] of Object.entries(request.values)){
  if(blank(v)||typeof v==='string'&&!v.trim())continue;
  need((typeof v==='number'||typeof v==='string')&&finite(Number(v))&&(k==='temperature_C'?Number(v)>-273.15:Number(v)>=0),'Invalid OPE2 '+k);
  const n=Number(v);values[fields[k]]=k==='temperature_C'?n*9/5+32:k==='pressure_barg'?n/10:n;
 }
 need(Object.keys(values).length>0,'Enter at least one OPE2 blank-fill field.');
 const op=raw.OPE2??{enabled:false};need(record(op)&&typeof op.enabled==='boolean'&&(!op.memberOverrides||record(op.memberOverrides)),'Invalid retained OPE2 profile');
 const owners=new Map(),selected=new Set(group.ids),rows=[],skipped=[],overrides=structuredClone(op.memberOverrides??{});
 for(const s of sketchSegments){const p=s.properties??{},m=p.ptsNativeMember?.meta??{},id=m.sourceComponentId??p.sourceComponentUid??s.id;if(!owners.has(id))owners.set(id,[]);owners.get(id).push(s);}
 for(const pieces of owners.values()){
  const chosen=pieces.filter(s=>selected.has(s.id));if(!chosen.length)continue;
  if(chosen.length!==pieces.length||pieces.some(s=>s.manualLock||s.properties?.manualLock||s.properties?.locked||s.properties?.ptsNativeMember?.meta?.manualLock)){
   skipped.push(...chosen.map(s=>({id:s.id,reason:'Shared owner crosses group boundary or is locked.'})));continue;
  }
  for(const s of pieces){
   const patch=overrides[s.id]??{},changed={};need(record(patch),'Invalid retained OPE2 member override '+s.id);
   for(const [k,v] of Object.entries(values)){
    if(!blank(patch[k])||!blank(op[k])){skipped.push({id:s.id,field:k,value:patch[k]??op[k],reason:'Existing OPE2 member/common value retained.'});continue;}
    changed[k]=v;
   }
   if(Object.keys(changed).length){overrides[s.id]={...patch,...changed};rows.push({id:s.id,fields:changed});}
  }
 }
 need(rows.length>0,'No eligible OPE2 blank fields in this group.');
 return {profile:{...structuredClone(raw),OPE2:{...structuredClone(op),enabled:true,memberOverrides:overrides}},group:{key:group.key,label:group.label},rows,skipped};
}
