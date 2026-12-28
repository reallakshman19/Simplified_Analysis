// Read-only projection of native diagnostics. No checks, defaults, repairs,
// or result qualification are invented here.
export const SOURCE_HOLD_CODES=new Set(['ANALYSIS_AUTHORED_SUPPORT_HOLD','ANALYSIS_AUTHORED_FITTING_REVIEW','ANALYSIS_NEUTRAL_EXCHANGE_HOLD','ANALYSIS_SOURCE_MECHANICS_HOLD','ANALYSIS_SOURCE_CRITICAL_HOLD','SOURCE_REVIEW','SOURCE_CUSTODY_HOLD']);
const topology=new Set(['CII14_STATION_COORDINATE_CONFLICT','EMPTY','DISCONNECTED_GROUPS','DISCONNECTED_RUNS','DISCONNECTED_NODE','ZERO_LENGTH_SEGMENT','MODEL_SEGMENT_LENGTH_INVALID','MISSING_START_NODE','MISSING_END_NODE','SELF_LOOP_SEGMENT','INVALID_ELBOW_CONNECTION_COUNT','INVALID_TEE_CONNECTION_COUNT','INVALID_OLET_CONNECTION_COUNT','SEGMENT_ID_MISSING','DUPLICATE_SEGMENT_ID','INVALID_NODE_POSITION']);
const section=new Set(['SECTION_REQUIRED','GC3D_PIPE_SECTION_MISSING','GC3D_INVALID_PIPE_SECTION','GC3D_EFFECTIVE_WALL_INVALID','GC3D_WALL_ADJUSTMENTS_INVALID','FRAME_PIPE_SECTION_INVALID','MODEL_SEGMENT_WALL_THICKNESS_MISSING']);
const rule=(owner,fields=[],table=null)=>({owner,fields,table});
function ownerFor(code,surface,evidence){
 if(code==='CII14_NATIVE_SOURCE_ISSUE')return rule('Sketcher source review');
 if(code==='CII14_SUPPORT_REVIEW_REQUIRED')return rule('Sketcher Support Mapper');
 if(code==='CII14_FITTING_REVIEW_REQUIRED')return rule('Sketcher source fitting review');
 if(SOURCE_HOLD_CODES.has(code)||code==='ANALYSIS_SOURCE_SUPPORT_CUSTODY'||code==='ANALYSIS_SOURCE_REFERENCE_UNRESOLVED'||code.startsWith('SUPPORT_MAPPING_'))return rule('Sketcher source review',[],null);
 if(topology.has(code))return rule('Sketcher TopoFix',[],null);
 if(surface==='Sketcher'){
  if(code==='FITTING_CORNER_REVIEW')return rule('Sketcher Fitting review',[],'fittings');
  if(section.has(code))return rule('Sketcher Engineering Table',['od_mm','wall_mm'],'sections');
  if(code==='MATERIAL_REVIEW')return rule('Sketcher Engineering Table',['material'],'process');
  if(code==='OPERATING_REVIEW')return rule('Sketcher Engineering Table',['temperature_C','pressure_barg'],'process');
  if(['TERMINAL_REVIEW','NO_RESTRAINT'].includes(code))return rule('Sketcher node/support inspector',['restraint']);
 }else{
  if(section.has(code)){
   if(code==='GC3D_EFFECTIVE_WALL_INVALID'||code==='GC3D_WALL_ADJUSTMENTS_INVALID')return rule('Calc Segment Properties',['wt_in','corrosionAllowance_in','millTolerance_pct']);
   if(code==='MODEL_SEGMENT_WALL_THICKNESS_MISSING')return rule('Calc Segment Properties',['wt_in']);
   return rule('Calc Segment Properties',['od_in','wt_in']);
  }
  if(code==='MODEL_SEGMENT_MATERIAL_UNSPECIFIED')return rule('Calc Segment Properties',['material']);
  if(code==='SPRING_RATE_MISSING')return rule('Calc Support Editor',['spring_N_per_mm']);
  if(code==='SPRING_PRELOAD_MISSING')return rule('Calc Support Editor',['spring_preload_N']);
  if(code==='SPRING_INPUT_INVALID')return rule('Calc Support Editor',['spring_N_per_mm','spring_preload_N']);
  if(['LOAD_CASE_PRESSURE_ZERO','CODE_ALLOWABLES_INCOMPLETE','MATERIAL_CURVE_MISSING','MATERIALS_SHARE_ONE_E'].includes(code))return rule('Calc Params',code==='LOAD_CASE_PRESSURE_ZERO'?['loadCases.pressure']:[]);
 }
 return rule('Native diagnostic evidence');
}
export function issueSeverity(native,code){
 if(SOURCE_HOLD_CODES.has(code)||['hold','error','fatal','block'].includes(String(native).toLowerCase()))return 'BLOCK';
 if(['review','warning','warn'].includes(String(native).toLowerCase()))return 'WARNING';
 return 'INFO';
}
// The occurrence key binds an exact report revision; the logical ID is for
// retaining an issue's identity during re-check, never authorization to apply.
function repairGuidance(code,routing,entity){
 const owner=routing.owner;
 if(SOURCE_HOLD_CODES.has(code))return {mode:'SOURCE_REVIEW_REQUIRED',instruction:'Review original source evidence; obtain missing authority. A warning dismissal cannot release a held model.'};
 if(owner==='Sketcher TopoFix')return {mode:'GRAPHICAL_REVIEW',instruction:'Inspect exact endpoints and source ownership. Choose a supported connection or coordinate edit, preview, then apply explicitly.'};
 if(owner==='Sketcher source review'||owner==='Sketcher Support Mapper')return {mode:'SOURCE_REVIEW_REQUIRED',instruction:'Review documented source references or restraint laws. No inferred source values.'};
 if(owner==='Sketcher Fitting review'||owner==='Sketcher source fitting review')return {mode:'GRAPHICAL_REVIEW',instruction:'Inspect fitting geometry and source dimensions; preview and apply only selected supported changes.'};
 if(owner!=='Native diagnostic evidence')return {mode:entity||owner==='Calc Params'?'FIELD_REVIEW':'REVIEW_REQUIRED',instruction:'Open the owning editor and verify the required documented input before applying the edit.'};
 return {mode:'DIAGNOSTIC_ONLY',instruction:'Inspect the native diagnostic; no automatic repair is available.'};
}
const sourceIdentity=(evidence)=>evidence&&[evidence.station??null,evidence.sourceRecordId??evidence.recordId??null,evidence.referenceNodeId??null,evidence.anchorIds??null,evidence.supportId??null,evidence.field??null];
export function typedIssue({surface,code,message,nativeSeverity,stage,scope,method=null,caseId=null,revision=null,currency='CURRENT',entity=null,evidence=null}){
 const routing=ownerFor(code,surface,evidence),guidance=repairGuidance(code,routing,entity),source=sourceIdentity(evidence);
 const hasIdentity=entity||source?.some(v=>v!=null);
 const logicalId=JSON.stringify([surface,stage,scope,method,caseId,code,entity?.kind??null,entity?.id??null,source??null,hasIdentity?null:message,routing.fields]);
 return {logicalId,repair:guidance,key:JSON.stringify([surface,stage,scope,method,caseId,revision,code,entity?.kind??null,entity?.id??null,message,evidence]),schemaVersion:'engineering-issue-v1',surface,code,message,nativeSeverity,severity:issueSeverity(nativeSeverity,code),stage,scope,method,caseId,revision,currency,entity,field:routing.fields.length===1?routing.fields[0]:null,fields:routing.fields,owner:routing.owner,table:routing.table,evidence};
}
export function issueCounts(rows){
 const out={BLOCK:0,WARNING:0,INFO:0,HISTORICAL:0,UNBOUND:0};
 for(const row of rows){if(row.currency==='CURRENT')out[row.severity]++;else if(row.currency in out)out[row.currency]++;}
 return out;
}
export function sketchIssueInventory(readiness,state,scope){
 const counts=new Map();for(const m of state.segments??[])counts.set(m.id,(counts.get(m.id)??0)+1);
 return readiness.issues.map(row=>{
  const entity=row.kind==='member'&&counts.get(row.id)===1?{kind:'member',id:row.id}:row.kind==='node'&&Object.hasOwn(state.nodes,row.id)?{kind:'node',id:row.id}:null;
  return typedIssue({surface:'Sketcher',code:row.code,message:row.message,nativeSeverity:row.severity,stage:row.stage??'Readiness',scope,revision:row.stage==='Historical import'?null:state.modelRevision??null,currency:row.stage==='Historical import'?'HISTORICAL':'CURRENT',entity,evidence:row.evidence??null});
 });
}
