import {DEFAULT_RULES,DEFAULT_KIND_MAP} from '../adapters/loadcalcSupportKindResolver.js';
import {mapPoint} from '../../core/geometry/projectFrame.js';
import {connectionIndex} from './connectionIndex.js';
import {cii14ContactGapEvidence,converterGapOverride,validateCii14ContactGapReview,cii14CompoundSideReview} from './cii14ContactGapReview.js';
import {sourceRestraintGlyphs} from '../../core/geometry/adapters/sourceRestraintGlyphs.js';

export const SUPPORT_PROFILE_VERSION='loadcalc-source-rules/v1';
export const MATCHERS=['equals','startsWith','contains'];
export const MAPPING_KINDS=['REST','GUIDE','LINESTOP','ANCHOR','SPRING'];
const builtin=DEFAULT_RULES.map(r=>({...r,source:'staged'}));
const upper=s=>String(s??'').trim().toUpperCase();
const fieldKey=s=>upper(s).replace(/[^A-Z0-9]/g,'');
const kindOf=s=>{
  const k=fieldKey(s);
  return k==='LIMIT'||k==='LIMITSTOP'?'LINESTOP':MAPPING_KINDS.includes(k)?k:null;
};
const axisNames=['X','Y','Z'];
const flags=['x','y','z','rx','ry','rz'];
const dot=(a,b)=>a.reduce((sum,x,i)=>sum+x*b[i],0);
const axisVector=a=>axisNames.map(x=>+(x===a));
const manuallyAssigned=n=>!!(n?.support||['anchor','guide','support','rest','spring'].includes(n?.supportType)||
  ['anchor','guide','support','rest','spring'].includes(n?.type)||Object.values(n?.restraint??{}).some(Boolean));

export function rulesFor(mapping){
  const custom=(Array.isArray(mapping?.rules)?mapping.rules:[]).flatMap(rule=>{
    try{return [normalizeSupportRule(rule)];}catch{return [];}
  });
  return [...builtin,...custom];
}
export function withSupportProfile(source,rules){
  if(!source?.sourceModel?.records)return source;
  return {...source,sourceModel:{...source.sourceModel,supportMapping:{
    profile:SUPPORT_PROFILE_VERSION,rules,decisions:source.sourceModel.supportMapping?.decisions??{},
  }}};
}
export function normalizeSupportRule(value){
  const rule={...value,id:String(value?.id??''),field:String(value?.field??'').trim(),pattern:String(value?.pattern??'').trim(),kind:kindOf(value?.kind)};
  if(!/^user-[\w-]+$/.test(rule.id)||!['staged','pcf','uxml','all'].includes(rule.source)||
    !MATCHERS.includes(rule.match)||!rule.field||!rule.pattern||!rule.kind)throw Error('Choose a source, field, match and support kind.');
  return rule;
}

function matchesFor(record,format,mapping){
  const attrs=record.raw?.attributes??record.raw?.rawAttributes??{};
  const values=Object.entries(attrs).filter(([,v])=>typeof v==='string'&&v.trim());
  const matches=[];
  for(const rule of rulesFor(mapping)){
    if(rule.enabled===false||rule.source!==format&&rule.source!=='all')continue;
    const fields=rule.field.split(',').map(fieldKey),terms=rule.pattern.split(',').map(upper).filter(Boolean);
    for(const [field,raw] of values){
      if(!fields.includes(fieldKey(field)))continue;
      const v=upper(raw);
      if(terms.some(term=>rule.match==='equals'?v===term:rule.match==='startsWith'?v.startsWith(term):v.includes(term)))
        matches.push({ruleId:rule.id,kind:kindOf(rule.kind),field,value:raw});
    }
  }
  if(format==='staged')for(const [field,v] of values){
    if(!['SKEY','SUPPORTSKEY'].includes(fieldKey(field)))continue;
    const kind=Object.hasOwn(DEFAULT_KIND_MAP,upper(v))?DEFAULT_KIND_MAP[upper(v)]:null;
    if(kind)matches.push({ruleId:'LOADCALC_CATALOGUE',kind,field,value:v});
  }
  return matches;
}

function sourceRows(record,owner,nodes,format){
  const ev=record.restraintEvidence;
  if(format==='uxml'&&ev?.rows?.length){
    const projected=nodes[owner]?.meta?.uxmlSupportRecords?.find(r=>r.componentId===record.id)?.rows;
    return ev.rows.map((raw,i)=>({raw,working:projected?.[i]??raw,index:i}));
  }
  return [{raw:null,working:null,index:0}];
}

const isStation=r=>r.type==='SUPPORT'||!!r.classification||!!r.restraintEvidence;
function supportOwners(nodes){
  const index=new Map(),add=(key,id)=>{
    if(!index.has(key))index.set(key,new Set());
    index.get(key).add(id);
  };
  for(const [id,node] of Object.entries(nodes)){
    for(const key of node.meta?.sourceSupportRecords??[])add(key,id);
    for(const r of node.meta?.sourceSupportEvidence??[])add(r.recordId,id);
    for(const r of node.meta?.uxmlSupportRecords??[])add(r.componentId,id);
  }
  return index;
}
function pipeHosts(id,nodes,incident){
  if(!id)return [];
  return incident.flatMap(s=>{
    if(!['PIPE','TUBE'].includes(upper(s.properties?.type??s.type)))return [];
    const p=nodes[s.startNode===id?s.endNode:s.startNode]?.pos;
    if(!p)return [];
    const d=p.map((x,i)=>x-nodes[id].pos[i]),len=Math.hypot(...d);
    if(!len)return [];
    // Unoriented pipe axis: same on the two opposing sides of a straight run.
    const sign=d.find(x=>Math.abs(x)>1e-8)<0?-1:1;
    return [{id:s.id,axis:d.map(x=>x*sign/len||0),point:p}];
  });
}
function chosenHost(hosts,id){
  if(id)return hosts.find(h=>h.id===id)?.axis??null;
  const first=hosts[0]?.axis;
  return first&&hosts.every(h=>dot(h.axis,first)>1-1e-8)?first:null;
}
function cardinal(v){return axisNames.find(a=>Array.isArray(v)&&Math.abs(dot(v,axisVector(a)))>1-1e-8)??null;}

// ISO05B: a SHOE hardware designation is not a mechanical law. A source
// like PTS supplies its intended kind separately; only exact live station
// evidence can be reviewed using the existing supported mapping contract.
function shoeEvidence(source,record,node,hosts,incident,supports){
 if(!supports.length)return null;
 const support=supports[0],attrs=record.raw?.rawAttributes??{};
 const kinds=[...new Set([attrs.TYPE,attrs.KIND,attrs.supportType].filter(Boolean).map(upper))];
 const anchor=record.ports?.filter(p=>p.id===support.supportAnchorId)??[];
 let position=anchor.length===1?[anchor[0].point?.x,anchor[0].point?.y,anchor[0].point?.z]:null;
 if(position?.every(Number.isFinite)&&source.appliedOrientation)position=mapPoint(position,source.appliedOrientation);
 const kind=kinds.length===1&&['ANCHOR','REST','GUIDE'].includes(kinds[0])?kinds[0]:null;
 const exact=position?.every(Number.isFinite)&&node?.pos&&Math.hypot(...position.map((v,i)=>v-node.pos[i]))<0.002;
 const unique=hosts.length>0&&hosts.length===incident.length&&chosenHost(hosts,null)!==null;
 const error=supports.length!==1?'Duplicate source SHOE records.':!kind?'Missing or inconsistent restraint type.':Object.keys(support.restraint??{}).length||record.restraintEvidence?.rows?.length||record.restraintEvidence?.invalid?'Existing source restraint law needs individual review.':!exact?'No exact source station; attach or review geometry first.':!unique?'Multiple possible hosts or non-straight station; review individually.':null;
 return {kind,position,sourceId:support.id,error};
}

export function buildSupportReview({sourceModel,nodes,segments},upAxis='Z'){
  if(!sourceModel?.records)return [];
  const format=sourceModel.format??(sourceModel.schema==='inputxml-managed-stage/v1'?'staged':null);
  if(!format)return [];
  const mapping=sourceModel.supportMapping;
  const byNode=connectionIndex(segments).byNode,owners=supportOwners(nodes),out=[],shoes=new Map();
  const sourceSegments=new Map((sourceModel.cii14GeometryReview?sourceModel.sourceSegments??[]:[]).map(s=>[s.id,s]));
  const sourceAttachments=new Map();
  for(const item of sourceModel.sourceSupports??[]){
    if(upper(item.supportKind)==='SHOE'){const list=shoes.get(item.componentId)??[];list.push(item);shoes.set(item.componentId,list);}
    if(sourceModel.cii14GeometryReview){const list=sourceAttachments.get(item.componentId)??[];list.push(item);sourceAttachments.set(item.componentId,list);}
  }
  for(const record of sourceModel.records.filter(isStation)){
    const all=[...(owners.get(record.id)??[])],id=all.length===1?all[0]:null;
    const incident=byNode.get(id)??[],hosts=pipeHosts(id,nodes,incident);
    const live=id&&incident.length>0;
    const matches=matchesFor(record,format,mapping);
    const shoe=format==='uxml'?shoeEvidence(sourceModel,record,nodes[id],hosts,incident,shoes.get(record.id)??[]):null;
    const inferred=record.classification,explicit=inferred?.basis==='EXPLICIT'||inferred?.basis==='CONFLICT';
    const possible=[...new Set(matches.map(m=>m.kind).concat(inferred?.kind??[]).filter(Boolean))];
    const items=sourceRows(record,id,nodes,format);
    for(const item of items){
      const key=JSON.stringify([record.id,item.index]),declared=item.working;
      const kind=shoe?shoe.kind:declared?kindOf(declared.kind):explicit?kindOf(inferred.kind):possible.length===1?possible[0]:null;
      const conflict=!declared&&(inferred?.basis==='CONFLICT'||!explicit&&possible.length>1);
      const hit=declared?{field:'ENGINEERING-RESTRAINTS',value:declared.kind,ruleId:'Declared source row'}:
        !conflict&&(matches.find(m=>m.kind===kind)??(inferred?.evidence?.[0]?{...inferred.evidence[0],ruleId:inferred.basis}:null));
      const glyph=declared&&live?sourceRestraintGlyphs(id,nodes[id],nodes,incident,upAxis).items.find(v=>v.id===record.id+':'+item.index):null;
      const basis=declared?(declared.frame==='PIPE'?'pipe':'global'):kind==='REST'?'vertical':['GUIDE','LINESTOP'].includes(kind)?'pipe':null;
      const sourceAttrs=record.raw?.attributes??record.raw?.rawAttributes??{};
      const label=sourceAttrs.SUPPORT_TAG??sourceAttrs['SUPPORT-TAG']??sourceAttrs['SUPPORT-NAME']??record.name??record.id;
      const frictionConflict=declared?.friction!=null&&declared?.frictionCoefficient!=null&&declared.friction!==declared.frictionCoefficient;
      const row={key,format,recordId:record.id,index:item.index,nodeId:id,live,hosts,label,
        manual:manuallyAssigned(nodes[id]),conflict,kind,hit,matches,upAxis,declared:item.raw,...(shoe?{shoe}:{}),
        basis,direction:glyph?.dir??null,sense:declared?.unilateral===true?'one-way':declared?.unilateral===false?'two-way':null,
        values:declared?{gap:declared.gap??null,friction:declared.frictionCoefficient??declared.friction??null,stiffness:declared.stiffness??null}:{},frictionConflict,
        rawFields:declared?{}:Object.fromEntries(Object.entries(sourceAttrs).filter(([k])=>['NODEGAP','NODEFRICTION','NODESTIFF','SUPPORTDIRECTION','ORI'].includes(fieldKey(k)))),
        location:all.length>1?'Multiple owners':!id?'No live attachment':!live?'Off pipe':id};
      if(sourceModel.cii14GeometryReview){
        row.cii14CompoundSideReview=cii14CompoundSideReview({record,declared:item.raw,compoundRows:items.map(x=>x.raw),upAxis,hosts,attachments:sourceAttachments.get(record.id)??[],sourceSegments,station:nodes[id]?.pos});
                const evidence=cii14ContactGapEvidence(record,item.raw,upAxis);
        if(evidence){
          row.cii14ContactGap={...evidence,workingGap:nodeGap(nodes[id],item.working)};
          if(!hosts.length){
            const candidates=(sourceAttachments.get(record.id)??[]).flatMap(s=>(s.hostCandidates??[]).map(h=>({
              segmentId:h.segmentId??null,componentId:h.componentId??null,stationMm:h.stationMm??null,
              confidence:h.confidence??null,sourceType:sourceSegments.get(h.segmentId)?.type??null
            })));
            const liveIncident=incident.map(s=>({id:s.id,memberType:s.properties?.type??s.type??null,
              sourceType:sourceSegments.get(s.id)?.type??null,otherNode:s.startNode===id?s.endNode:s.startNode}));
            row.blockedHostReview={nodeId:id??null,liveIncident,candidates,
              classification:!id?'NO_UNIQUE_STATION':!incident.length?'NO_LIVE_INCIDENT':liveIncident.length>=2&&liveIncident.every(s=>s.sourceType==='RIGID_AXIS')?'RIGID_JUNCTION':'NO_ELIGIBLE_PIPE_HOST'};
          }
        }
      }
      row.binding=JSON.stringify([format,key,id,nodes[id]?.pos,upAxis,hosts,kind,conflict,hit,matches,item.working,row.manual,row.rawFields,...(shoe?[shoe]:[]),...(declared?.frictionCoefficient!=null?[['SOURCE_FRICTION_ALIAS_V2',declared.frictionCoefficient,frictionConflict]]:[]),...(row.cii14ContactGap?[['CII14_CONTACT_GAP_V1',row.cii14ContactGap]]:[]),...(row.cii14CompoundSideReview?[['CII14_COMPOUND_SIDE_V1',row.cii14CompoundSideReview]]:[])]);
      const saved=mapping?.decisions?.[key];
      row.decision=saved?.binding===row.binding?saved:null;
      row.stale=!!saved&&!row.decision;
      out.push(row);
    }
  }
  return out;
}

const nodeGap=(node,working)=>node?.gap_mm??working?.gap??null;
function checkedNumber(v,name){
  if(v==null||v==='')return null;
  if(typeof v!=='number'||!Number.isFinite(v)||v<0)throw Error(name+' must be a finite non-negative number or blank.');
  return v;
}
const anchorFields=new Set(['kind','frame','direction','unilateral','gap','friction','stiffness','sourceType']);
function explicitlyFixedAnchor(row){
  const source=row.declared;
  // Authoritative six-DOF UXML record only. A vendor label or unknown
  // companion property (for example a coupled reference node) is not this law.
  return row.format==='uxml'&&source?.kind==='ANCHOR'&&source.frame==='GLOBAL'&&
    source.direction==null&&(source.unilateral==null||source.unilateral===false)&&
    (source.sourceType==null||source.sourceType==='ANC')&&Object.keys(source).every(k=>anchorFields.has(k));
}
function proposal(row,override){
  if(row.shoe){
    if(row.shoe.error)throw Error(row.shoe.error);
    if(!override||override.kind!==row.shoe.kind)throw Error('Review the declared SHOE intent explicitly; no automatic law.');
    if(row.shoe.kind!=='ANCHOR'&&(!Number.isFinite(override.gap)||override.gap<0||!Number.isFinite(override.friction)||override.friction<0||override.friction>1))throw Error('Enter explicit nonnegative SHOE gap and friction (0 ≤ μ ≤ 1).');
    if(row.shoe.kind==='REST'&&override.sense!=='one-way')throw Error('SHOE rest requires explicit one-way bearing review.');
    if(row.shoe.kind==='GUIDE'&&override.sense!=='two-way')throw Error('SHOE guide requires explicit two-way review.');
  }
  if(!row.live)throw Error('Attach this source support to a live pipe before assigning it.');
  if(row.manual)throw Error('This station already has an assigned restraint. Review it in the node properties first.');
  if(row.frictionConflict)throw Error('Conflicting declared source friction aliases; review original input.');
  if(!override&&row.conflict)throw Error('There are conflicting rules. Select an explicit override or leave this row unmapped.');
  const k=override?.kind??row.kind,sense=override?.sense??row.sense;
  const values=override??row.values;
  const gap_mm=checkedNumber(values.gap,'Gap'),frictionFactor=checkedNumber(values.friction,'Friction'),stiffness=checkedNumber(values.stiffness,'Stiffness');
  if(row.declared?.frictionCoefficient!=null&&frictionFactor!=null&&frictionFactor>1)throw Error('Declared source friction must be between 0 and 1.');
  validateCii14ContactGapReview(row,override,gap_mm);
  if(row.cii14CompoundSideReview?.status==='HOLD')throw Error(row.cii14CompoundSideReview.reason);
  if(row.cii14CompoundSideReview&&override&&(override.kind!==row.kind||override.sense!=='two-way'||gap_mm!==0||frictionFactor!==0||stiffness!==null||override.host&&override.host!==row.cii14CompoundSideReview.sourceSegmentId))throw Error('Do not replace the original compound side law or carrier with an unrelated override.');
  const tangent=chosenHost(row.hosts,override?.host);
  let direction=override?null:row.direction;
  const vertical=axisVector(row.upAxis);
  if(override?.axis)direction=axisVector(override.axis);
  else if(override||!row.declared){
    if(k==='REST')direction=vertical;
    if(k==='LINESTOP')direction=tangent;
    if(k==='GUIDE'&&tangent)direction=[vertical[1]*tangent[2]-vertical[2]*tangent[1],vertical[2]*tangent[0]-vertical[0]*tangent[2],vertical[0]*tangent[1]-vertical[1]*tangent[0]];
  }
  if(k!=='ANCHOR'&&k!=='SPRING'&&!sense)throw Error('Source does not declare contact sense. Override it explicitly; the mapper will not assume one- or two-way.');
  const magnitude=Array.isArray(direction)?Math.hypot(...direction):0;
  if(magnitude>0)direction=direction.map(x=>x/magnitude);
  const axis=cardinal(direction),restraint=Object.fromEntries(flags.map(f=>[f,false]));
  let supportType,bilateralVerticalAxis;
  if(k==='REST'){
    if(!direction||dot(direction,vertical)<1-1e-8||stiffness!==null||!['one-way','two-way'].includes(sense))
      throw Error('A rest must be aligned with +project up and have a declared sense without an explicit stiffness.');
    if(sense==='two-way'){
      if(gap_mm>0)throw Error('A two-way hold with clearance needs explicit opposed contact faces; this mapping only supports a zero gap.');
      bilateralVerticalAxis=row.upAxis;
    }
    supportType='support';restraint[row.upAxis.toLowerCase()]=true;
  }else if(['GUIDE','LINESTOP'].includes(k)){
    const alignment=direction&&tangent?Math.abs(dot(direction,tangent)):null;
    if(!tangent||alignment===null)throw Error('Choose a unique straight host pipe; the direction cannot be inferred at a junction.');
    if(!axis||axis===row.upAxis||sense!=='two-way'||gap_mm>0||frictionFactor>0||stiffness!==null||
      (k==='LINESTOP'?alignment<1-1e-8:alignment>1e-8))
      throw Error('A guide/line stop must be a horizontal, cardinal two-way hold aligned with its proper pipe direction, without an unmodelled gap, friction, or stiffness.');
    supportType=k==='GUIDE'?'guide':'support';restraint[axis.toLowerCase()]=true;
  }else if(k==='ANCHOR'){
    if(gap_mm>0||frictionFactor>0||stiffness!==null)
      throw Error('This anchor has separate contact properties that the fixed-anchor law cannot represent.');
    if(!override&&!explicitlyFixedAnchor(row))
      throw Error('Only an explicit fixed global anchor can be accepted directly. Review other anchor evidence and use an override if six fixed axes are intended.');
    supportType='anchor';for(const f of flags)restraint[f]=true;
  }else if(k==='SPRING'){
    if(!override||!(stiffness>0)||gap_mm!==null||frictionFactor!==null)throw Error('Specify an explicit positive vertical spring rate without a gap or friction.');
    supportType='spring';restraint[row.upAxis.toLowerCase()]=true;
  }else throw Error('No supported restraint was selected.');
  return {kind:k,supportType,restraint,frictionFactor,gap_mm,spring_N_per_mm:k==='SPRING'?stiffness:null,
    ...(bilateralVerticalAxis?{bilateralVerticalAxis}:{})};
}

export function createSupportDecision(row,action,override=null){
  if(action==='leave')return {action,binding:row.binding};
  if(action!=='accept'&&action!=='override')throw Error('Choose an action.');
  proposal(row,action==='override'?override:null);
  return {action,binding:row.binding,...(action==='override'?{override}:{})};
}

export function applyReviewedSupports(state,upAxis){
  const mapping=state.sourceModel?.supportMapping;
  if(!mapping?.decisions||!Object.keys(mapping.decisions).length)return {nodes:state.nodes,diagnostics:[],projected:[]};
  const groups=new Map(),diagnostics=[],projected=[];
  const warn=(code,r,message)=>diagnostics.push({severity:'warn',code,message:r.label+': '+message,data:{nodeId:r.nodeId,recordId:r.recordId,row:r.index+1}});
  for(const row of buildSupportReview(state,upAxis)){
    if(row.stale)warn('SUPPORT_MAPPING_STALE',row,'The source, rules or host geometry changed, so this decision was not transferred.');
    if(!row.nodeId)continue;
    if(!groups.has(row.nodeId))groups.set(row.nodeId,[]);
    groups.get(row.nodeId).push(row);
  }
  let next=state.nodes;
  for(const [nodeId,rows] of groups){
    const accepted=rows.filter(r=>['accept','override'].includes(r.decision?.action));
    if(!accepted.length)continue;
    const row=accepted[0];
    if(rows.some(r=>!r.decision)){
      warn('SUPPORT_MAPPING_COMPOUND_REVIEW',row,'Review every row at this station before its restraints can transfer; no partial mapping was sent.');
      continue;
    }
    try{
      const assignments=accepted.map(r=>proposal(r,r.decision.action==='override'?r.decision.override:null));
      const combined=combine(assignments);
      const {kind:_kind,...result}=combined;
      const receipts=accepted.map((r,i)=>({recordId:r.recordId,row:r.index+1,action:r.decision.action,kind:assignments[i].kind,
        held:flags.filter(f=>assignments[i].restraint[f]),sense:r.sense,sourceValues:r.values,evidence:r.hit??null,override:r.decision.override??null}));
      if(next===state.nodes)next={...state.nodes};
      next[nodeId]={...state.nodes[nodeId],...result,supportTag:row.label,
        meta:{...state.nodes[nodeId].meta,supportMappingReceipts:receipts}};
      projected.push({nodeId,rows:receipts});
    }catch(error){warn('SUPPORT_MAPPING_NOT_REPRESENTED',row,error.message);}
  }
  return {nodes:next,projected,diagnostics};
}

// The existing contract can express one vertical contact plus independent
// horizontal hard holds. A duplicate DOF, second contact or spring would need
// a separate physical law and must not silently flatten into that contract.
function combine(assignments){
  if(assignments.length===1)return assignments[0];
  if(assignments.some(a=>['ANCHOR','SPRING'].includes(a.kind)))
    throw Error('This compound station needs separate anchor or spring laws; no mapped restraints were transferred.');
  const restraints=Object.fromEntries(flags.map(f=>[f,false]));
  for(const a of assignments)for(const f of flags){
    if(a.restraint[f]&&restraints[f])throw Error('Two rows hold the same direction. The solver cannot distinguish their separate laws; no mapped restraints were transferred.');
    restraints[f] ||= a.restraint[f];
  }
  const rest=assignments.find(a=>a.kind==='REST');
  return {kind:'COMPOUND',supportType:'support',restraint:restraints,
    frictionFactor:rest?.frictionFactor??null,gap_mm:rest?.gap_mm??null,spring_N_per_mm:null,
    ...(rest?.bilateralVerticalAxis?{bilateralVerticalAxis:rest.bilateralVerticalAxis}:{})};
}

// Show the constraint which would be transferred, never mutate the model here.
export function previewSupportDecision(row,override=null){return proposal(row,override);}

export function previewConverterGapBatch(rows,keys){
 const unique=[...new Set(keys??[])];if(!unique.length||unique.length!==keys.length)throw Error('Select distinct source rest rows.');
 return unique.map(key=>{const r=rows.find(x=>x.key===key),o=r&&converterGapOverride(r);if(!o||r.decision||r.stale)throw Error('One or more selected converter faces are no longer eligible. Recheck the selection.');const decision=createSupportDecision(r,'override',o);return {key,recordId:r.recordId,rowIndex:r.index,binding:r.binding,originalGap:r.cii14ContactGap.originalGap,converterGap:r.cii14ContactGap.converterGap,workingGap:r.cii14ContactGap.workingGap,mu:r.values.friction,decision};});
}
export function applyConverterGapBatch(rows,preview,mapping){
 if(!Array.isArray(preview)||!preview.length)throw Error('Prepare a converter face preview first.');
 const now=previewConverterGapBatch(rows,preview.map(x=>x.key));if(JSON.stringify(now)!==JSON.stringify(preview))throw Error('Converter face preview is stale; recheck selected rows.');
 return {...mapping,decisions:{...mapping.decisions,...Object.fromEntries(now.map(x=>[x.key,x.decision]))}};
}
