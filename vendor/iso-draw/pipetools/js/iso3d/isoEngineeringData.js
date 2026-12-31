import {applyNodeSupport,SUPPORT_PRESET_TYPES} from '../../../src/iso3d/isoSupportModel.js';
import {readIsoCaseProfile} from '../../../src/iso3d/isoCaseInputs.js';
import {validateEngineeringData} from '../../../src/iso3d/solvers/engine/props/engineeringData.js';
import {resolveEngineeringIssue} from '../../../src/iso3d/isoEngineeringIssues.js';
import {DOF_KEYS,supportPreset} from '../../../src/iso3d/solvers/engine/frame/supportPresets.js';
import {applySegmentProcessProperties} from '../../../src/iso3d/isoProcessAndSupportModel.js';
import {ISO_TABLE_PROCESS_FIELDS,ISO_TABLE_WALL_FIELDS} from '../../../src/iso3d/isoModelTableEdit.js';

const object=v=>v && typeof v==='object' && !Array.isArray(v);
const fail=m=>{throw Error(m);};
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const finite=Number.isFinite;
const processKeys=[...ISO_TABLE_PROCESS_FIELDS,...ISO_TABLE_WALL_FIELDS].map(([key])=>key);
const forbidden=['__proto__','constructor','prototype'];
// Compilation prioritizes scalar pressure fields. Keep imported nested
// pressure records editable without leaving a higher priority stale copy.
function reconcilePressure(old,value){
  const keys=['internalMPa','externalMPa','axialBasis'];
  for(const k of keys){
    const scalar=value.meta?.[k],nested=value.meta?.pressure?.[k];
    const scalarChanged=scalar!==old?.meta?.[k],nestedChanged=nested!==old?.meta?.pressure?.[k];
    if(!scalarChanged&&!nestedChanged)continue;
    if(scalarChanged&&nestedChanged&&scalar!=null&&nested!=null&&scalar!==nested)
      fail('Reconcile both copies of '+k+'.');
    const next=scalarChanged?scalar:nested;
    if(!value.meta)continue;
    value=structuredClone(value);
    const m=value.meta;
    if(next==null){
      delete m[k];
      if(m.pressure)delete m.pressure[k];
    }else{
      m[k]=next;
      if(m.pressure&&Object.hasOwn(m.pressure,k))m.pressure[k]=next;
    }
  }
  return value;
}
function inspect(v) {
  if(typeof v==='number'&&!finite(v)) fail('Use finite values.');
  if(v && typeof v==='object') for(const [k,x] of Object.entries(v)){
    if(forbidden.includes(k)) fail('Invalid field name.');
    inspect(x);
  }
}
export function checkEngineering(doc,config) {
  const nodes=new Set(),members=new Set(),contacts=new Set();
  if(!doc.nodes.length) fail('Keep at least one node.');
  for(const [list,set] of [[doc.nodes,nodes],[doc.segments,members]]) for(const r of list){
    if(typeof r.id!=='string'||!r.id.trim()||forbidden.includes(r.id)||set.has(r.id)) fail('Invalid or duplicate ID '+r.id);
    set.add(r.id);
    if(!object(r.meta??{})) fail('Invalid metadata on '+r.id);
  }
  for(const n of doc.nodes){
    if(![n.x,n.y,n.z].every(finite)) fail(n.id+' needs X, Y and Z in mm.');
    const m=n.meta??{};
    const fixed=m.sketcherSupport?.restraint;
    if(fixed && (!object(fixed)||Object.entries(fixed).some(([k,v])=>!DOF_KEYS.includes(k)||typeof v!=='boolean')))
      fail('Use boolean boundary conditions on '+n.id);
    if(m.contacts!=null&&!Array.isArray(m.contacts)) fail('Use a contact array on '+n.id);
    for(const c of [...(m.contacts??[]),...(m.contact?[m.contact]:[])]){
      if(!object(c)||c.nodeId&&c.nodeId!==n.id||c.id&&contacts.has(c.id)) fail('Invalid or duplicate contact on '+n.id);
      if(c.id)contacts.add(c.id);
      for(const k of ['gapMm','frictionCoefficient']) if(c[k]!=null&&(!finite(c[k])||c[k]<0))fail('Invalid '+k+' on '+n.id);
    }
    for(const k of ['springs','movement','loads']) if(m[k]!=null&&(!object(m[k])||
      Object.entries(m[k]).some(([axis,v])=>!(DOF_KEYS.includes(axis)||k==='loads'&&['mx','my','mz'].includes(axis))||
        !finite(v)||k==='springs'&&v<0)))fail('Invalid '+k+' on '+n.id);
  }
  for(const s of doc.segments){
    if(!nodes.has(s.startNodeId)||!nodes.has(s.endNodeId)||s.startNodeId===s.endNodeId)fail('Fix endpoints of '+s.id+' first.');
    if(typeof s.type!=='string'||!s.type.trim())fail('Choose a type on '+s.id);
  }
  const cases=doc.caseInputs??{};
  if(cases.OPE2) readIsoCaseProfile(cases.OPE2,doc.nodes,doc.segments);
  if(cases.registry){
    const errors=validateEngineeringData(cases.registry);
    if(errors.length) fail(errors.join(' · '));
  }
  if(cases.hydrotest){
    if(!object(cases.hydrotest)||!object(cases.hydrotest.memberPressuresMPa??{})||Object.keys(cases.hydrotest).some(k=>!['memberPressuresMPa','internalMPa','fluidDensityKgM3'].includes(k))) fail('Use HYD internalMPa, memberPressuresMPa and fluidDensityKgM3.');
    for(const id of Object.keys(cases.hydrotest.memberPressuresMPa??{}))if(!members.has(id))fail('Remove HYD reference to '+id+' first.');
  }
  if(!object(config)||config.accelerationMmS2!=null&&(!Array.isArray(config.accelerationMmS2)||config.accelerationMmS2.length!==3||!config.accelerationMmS2.every(finite)))fail('Use three acceleration components in mm/s².');
}

export function stageEngineering(draft,kind,id,value,remove=false) {
  inspect(value);
  let {doc,config}=draft;
  if(!['Issues','Supports','Settings','Cases','Nodes','Members'].includes(kind))fail('Choose the owning input sheet.');
  if(kind==='Issues'){
    if(!remove && typeof value.nodeId!=='string')fail('Select a node or explicitly exclude the source.');
    doc=resolveEngineeringIssue(doc,id,value.nodeId,remove?null:value.reason);
  }else if(kind==='Supports'){
    if(!remove&&!SUPPORT_PRESET_TYPES.includes(value.preset))fail('Choose a support preset.');
    const r=applyNodeSupport(doc,id,remove?{preset:'FREE'}:value);
    if(!r.ok)fail(r.error);
    doc={...r.doc,history:doc.history};
    if(doc.nodes.find(n=>n.id===id)?.meta?.isoSupport?.preset!=='FREE'&&!remove){
      const n=doc.nodes.find(n=>n.id===id);
      if(n.meta.isoSupport.unconfirmedGaps)fail('Supply confirmed clearances.');
    }
  }else if(kind==='Settings'){
    if(!object(value))fail('Enter a settings object.');
    config=value;
  }else if(kind==='Cases'){
    const cases={...doc.caseInputs};
    if(remove)delete cases[id];
    else {
      if(!['OPE2','hydrotest','registry','operatingRange'].includes(id))fail('Unknown profile.');
      if(id==='operatingRange'?typeof value!=='boolean':!object(value))fail('Invalid case input.');
      cases[id]=value;
    }
    doc={...doc,caseInputs:cases};
  }else{
    const key=kind==='Nodes'?'nodes':'segments',rows=doc[key].slice(),i=rows.findIndex(r=>r.id===id);
    if(id!=null&&i<0)fail('Record no longer exists.');
    if(remove)rows.splice(i,1);
    else{
      if(!object(value)||id!=null&&value.id!==id)fail('Keep the existing ID. Add a new row to create another ID.');
      const old=rows[i];
      if(key==='nodes'&&value.meta?.sketcherSupport?.restraint&&!old?.meta?.sketcherSupport?.restraint){
        value=structuredClone(value);
        value.meta.sketcherSupport.restraint={...supportPreset(value.restraint),...value.meta.sketcherSupport.restraint};
      }
      if(key==='segments'){
        value=reconcilePressure(old,value);
        const patch={};
        for(const k of processKeys)if(value.meta?.[k]!==old?.meta?.[k]){
          const v=value.meta?.[k];
          if(!['source','service','caseAllowableSource','axialBasis'].includes(k)&&v!=null&&!finite(v))fail('Enter a number for '+k);
          patch[k]=v??null;
        }
        if(Object.keys(patch).length){
          const checked=applySegmentProcessProperties({...doc,segments:[value]},value.id,patch,{cascade:false});
          if(!checked.ok)fail(checked.error);
        }
      }
      if(old?.meta?.sourceComponentId&&old.meta.sourceComponentId!==value.meta?.sourceComponentId)fail('Preserve the imported source identity.');
      if(key==='segments') for(const [field,alias] of [['diameter','od_mm'],['thickness','wall_mm']]){
        const v=[value[field],value.meta?.[alias],value.meta?.pipe?.[alias]];
        const prev=[old?.[field],old?.meta?.[alias],old?.meta?.pipe?.[alias]];
        if(!same(v,prev)){
          const changes=[...new Set(v.filter((x,j)=>x!==prev[j]))];
          if(changes.length>1)fail('Reconcile '+field+' and '+alias+' copies.');
          const [newSize]=changes;
          if(newSize!=null&&(!finite(newSize)||newSize<=0))fail('Use a positive size in mm.');
          value=structuredClone(value);value[field]=newSize;
          if(value.meta && alias in value.meta)value.meta[alias]=newSize;
          if(value.meta?.pipe && alias in value.meta.pipe)value.meta.pipe[alias]=newSize;
        }
      }
      if(i<0)rows.push(value);else rows[i]=value;
    }
    doc={...doc,[key]:rows};
    const seq=key==='nodes'?'nextNodeSeq':'nextSegSeq',prefix=key==='nodes'?'N':'S';
    for(const r of rows)if(new RegExp('^'+prefix+'[0-9]{1,12}$').test(r.id))doc[seq]=Math.max(doc[seq],Number(r.id.slice(1))+1);
    if(remove){
      if(doc.activeNodeId===id)doc.activeNodeId=doc.nodes[0]?.id;
      if(doc.selectedNodeId===id)doc.selectedNodeId=null;
      if(doc.selectedSegmentId===id)doc.selectedSegmentId=null;
    }
  }
  // A damaged import can require repairs in several different rows. Keep
  // intermediate edits in the draft only, with a strict check at Apply.
  try{checkEngineering(doc,config);}
  catch(error){
    try{checkEngineering(draft.doc,draft.config);}
    catch{return {doc,config,validationError:error.message};}
    throw error;
  }
  return {doc,config};
}
