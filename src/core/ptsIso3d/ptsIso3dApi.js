/** Isolated PTS ISO engine. Internal, explicitly selected diagnostic path only.
 * No existing PCD engine, method selection, defaults, or result panes route here.
 * The host must check actual model authority before compiling a Calc snapshot;
 * a diagnostic receipt cannot grant that authority or publish native results.
 */
import { validatePtsHistoryExecutionInput } from '../../3d-analysis/run/ptsIsoHistoryPlan.js';
export const PTS_ISO_UPSTREAM=Object.freeze({
 repo:'reallakshman19/PipingTools_Analysis',
 commit:'622edddc88d560f0228f4f19c3757c55ec352f67',
 tree:'74b54e021315f6a65b61b3b6855358417e53706c',
 // Historical upstream identity is unchanged. Receipts bind the actual synchronized JS closure.
 baseVendorTreeSha256:'37c7f7ef00546f8d0939dec6ebabee9925fa12c2784a03d1c889b2cf95cb71ee',
 vendorTreeSha256:'151c8415f20cbf7a710931a86c7eedfa7865fa63300344edbcb5c0403b6c0822',
 vendorFileCount:138,
 synchronizedSourceTree:'3ba27291ce2654f8a9720919cc4cca331ff73549',
 adapterVersion:1,
});
export const PTS_ISO_INPUT_SCHEMA='sa-pts-iso-input/v1';
export const PTS_ISO_RESULT_SCHEMA='sa-pts-iso-diagnostic-result/v1';
export const PTS_ISO_DIAGNOSTIC_IDS=Object.freeze(['spatial-frame-3d','contact-history']);
export const PTS_ISO_UNITS=Object.freeze({length:'mm',force:'N',moment:'Nmm',stress:'MPa',rotation:'rad',mass:'kg',temperature:'degF',acceleration:'mm/s2'});
const SCOPE_KINDS=['REFERENCE_FIXTURE','INDEPENDENT_DIAGNOSTIC','CALC_WEIGHT_SNAPSHOT','CALC_CONTACT_SNAPSHOT','CALC_SOURCE_CONTACT_SNAPSHOT'];
const calcScopes=['CALC_WEIGHT_SNAPSHOT','CALC_CONTACT_SNAPSHOT','CALC_SOURCE_CONTACT_SNAPSHOT'];
const reserved=new Set([...Object.getOwnPropertyNames(Object.prototype),'prototype','forceRun']);
const finite=v=>typeof v==='number'&&Number.isFinite(v);
const vector=v=>Array.isArray(v)&&v.length===3&&v.every(finite);
const id=v=>typeof v==='string'&&v.length>0&&v.trim()===v&&!reserved.has(v);
const record=v=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&(Object.getPrototypeOf(v)===Object.prototype||Object.getPrototypeOf(v)===null);
const exactly=(obj,allowed)=>Object.keys(obj).every(k=>allowed.includes(k));
const pressureModes=['UNSPECIFIED','OPEN_END','CLOSED_END_EXTENSION','MEMBRANE_ONLY','AXIAL_INCLUDED_IN_FRAME'];
const settingsKeys=['accelerationMmS2','arcFormulation','codeEdition','componentRows','contacts','includeMovements','linearSolver','nodeOverrides','pressure','pressureMPa','pressureAxialBasis','thermalEnabled','thermalStrain','modulusMPa','shearModulusMPa','poisson'];
const adaptiveSettingsKeys=['trackContactTrials','contactWarmStart','contactMaxIterations','contactToleranceN','contactToleranceMm','contactSubsteps','contactRecovery','contactFriction','caseMechanicalFactor','caseThermalFactor','caseThermalStrain'];
const memberMetaKeys=['pipe','od_mm','wall_mm','sourceComponentId','arc','arcMaxAngleDeg','bendFactorMethod','bendFlexibilityOption','bendPressureCorrection','bendRadiusMm','densityKgM3','fluidDensityKgM3','insulationMm','insulationDensityKgM3','explicitModulusOverride','explicitStrainOverride','modulusMPa','shearModulusMPa','poisson','thermalStrain'];

let enginePromise;
const engine=()=>enginePromise??=import('../../vendors/pts-iso3d/src/iso3d/solvers/isoSolverRegistry.js').then(m=>m.createIso3dEngine());
export async function ptsIso3dSolverIds(){return (await engine()).registry.listSolvers().map(x=>x.id).sort();}

function reject(code,message,path=''){
 return Object.assign(new Error(message),{code,path});
}
function requireIt(ok,code,message,path){if(!ok)throw reject(code,message,path);}
function inspectPlain(value,path,ancestors=new Set()){
 if(value===null||typeof value==='string'||typeof value==='boolean'||finite(value))return;
 requireIt(Array.isArray(value)||record(value),'PTS_NON_PLAIN_INPUT','Input must be finite plain data; null is distinct from missing.',path);
 requireIt(!ancestors.has(value),'PTS_CYCLIC_INPUT','Cyclic input is not supported.',path);
 ancestors.add(value);
 if(Array.isArray(value)){
  requireIt(Reflect.ownKeys(value).every(k=>k==='length'||typeof k==='string'&&/^(0|[1-9][0-9]*)$/.test(k)&&Number(k)<value.length),'PTS_UNSAFE_INPUT_FIELD','Array contains a non-index property.',path);
  for(let i=0;i<value.length;i++)inspectPlain(value[i],path+'['+i+']',ancestors);
 }else{
  for(const k of Reflect.ownKeys(value)){
   const d=Object.getOwnPropertyDescriptor(value,k);
   requireIt(typeof k==='string'&&!reserved.has(k)&&d.enumerable&&Object.hasOwn(d,'value'),'PTS_UNSAFE_INPUT_FIELD','Unrecognized/unsafe field or validation override.',path+'.'+String(k));
   inspectPlain(d.value,path+'.'+k,ancestors);
  }
 }
 ancestors.delete(value);
}
function checkGeometry(geometry){
 requireIt(record(geometry)&&geometry.unit==='mm'&&Array.isArray(geometry.nodes)&&Array.isArray(geometry.segments)&&!Object.hasOwn(geometry,'components')&&!Object.hasOwn(geometry,'anchors'),'PTS_CANONICAL_MM_REQUIRED','Provide explicit canonical mm nodes and members, not a raw source graph.','input.geometry');
 requireIt(geometry.nodes.length>1&&geometry.segments.length>0&&geometry.valid!==false&&!(geometry.errors?.length),'PTS_INVALID_GEOMETRY','Canonical geometry is empty, invalid, or has unresolved errors.','input.geometry');
 requireIt(!geometry.junctions?.length,'PTS_JUNCTION_REVIEW','Junction compliance is not enabled in this diagnostic stage.','input.geometry.junctions');
 requireIt(!(geometry.diagnostics??[]).some(d=>/HOLD|ERROR|FATAL/.test(String(d?.severity??'').toUpperCase())||/HOLD/.test(String(d?.code??''))),'PTS_GEOMETRY_HOLD','Canonical geometry has unresolved authority or error diagnostics.','input.geometry.diagnostics');
 const nodes=new Map(),members=new Set();
 for(const n of geometry.nodes){
  requireIt(record(n)&&id(n.id)&&!nodes.has(n.id)&&[n.x,n.y,n.z].every(finite),'PTS_INVALID_NODE','Expected a unique node ID with finite x/y/z mm.','input.geometry.nodes');
  requireIt(!n.meta?.uxmlSupportRecords&&!n.meta?.sourceSupportEvidence&&!n.rawProperties?.sketcherSourceMeta?.uxmlSupportRecords&&!n.rawProperties?.sketcherSourceMeta?.sourceSupportEvidence,'PTS_RAW_SOURCE_REVIEW','Raw restraint source evidence needs host custody review before projection.','input.geometry.nodes.'+n.id);
  requireIt(exactly(n,['id','x','y','z','restraint'])&&['ANCHOR','FREE'].includes(n.restraint),'PTS_RESTRAINT_REVIEW','Use explicit fixed/free nodes and separately defined contacts; other native restraint projections require review.','input.geometry.nodes.'+n.id);
  nodes.set(n.id,n);
 }
 for(const s of geometry.segments){
  const label='input.geometry.segments.'+String(s?.id??'?');
  requireIt(record(s)&&id(s.id)&&!members.has(s.id)&&nodes.has(s.startNodeId)&&nodes.has(s.endNodeId)&&s.startNodeId!==s.endNodeId,'PTS_INVALID_MEMBER','Expected unique member ID and distinct known endpoint IDs.',label);
  members.add(s.id);
  requireIt(exactly(s,['id','startNodeId','endNodeId','type','diameter','thickness','material','meta'])&&record(s.meta)&&exactly(s.meta,memberMetaKeys),'PTS_MEMBER_INPUT_REVIEW','Unrecognized member effects or source overrides need their own qualified projection.',label);
  requireIt(id(s.material)&&!['UNSPECIFIED','UNKNOWN'].includes(s.material.toUpperCase()),'PTS_MATERIAL_REQUIRED','Explicit member material identity required.',label);
  const a=nodes.get(s.startNodeId),b=nodes.get(s.endNodeId);
  requireIt(Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)>0,'PTS_ZERO_LENGTH','Zero-length/coincident member must be resolved by the owning host model.',label);
  const type=String(s.type??'').toUpperCase();
  requireIt(['PIPE','TUBE','ELBOW','BEND'].includes(type)&&s.type===type&&s.meta?.rigid!==true,'PTS_COMPONENT_REVIEW','This stage is limited to explicit straight and curved flexible members.',label);
  const od=[s.diameter,s.meta?.pipe?.od_mm,s.meta?.od_mm].filter(x=>x!=null),wall=[s.thickness,s.meta?.pipe?.wall_mm,s.meta?.wall_mm].filter(x=>x!=null);
  requireIt(od.length&&wall.length&&od.every(x=>finite(x)&&x===od[0]&&x>0)&&wall.every(x=>finite(x)&&x===wall[0]&&x>0)&&od[0]>2*wall[0],'PTS_SECTION_REQUIRED','Explicit and consistent positive OD/wall are required; no catalog or nominal substitution.',label);
  const m=s.meta;
  requireIt(finite(m.densityKgM3)&&m.densityKgM3>0&&finite(m.fluidDensityKgM3)&&m.fluidDensityKgM3>=0&&finite(m.insulationMm)&&m.insulationMm>=0&&(m.insulationMm===0||finite(m.insulationDensityKgM3)&&m.insulationDensityKgM3>0),'PTS_MASS_BASIS_REQUIRED','Explicit metal density, fluid density and insulation thickness/density required.',label);
  if(['ELBOW','BEND'].includes(type)){
   const arc=m.arc;
   requireIt(record(arc)&&exactly(arc,['centerMm','normal','sweepRad'])&&vector(arc.centerMm)&&vector(arc.normal)&&Math.hypot(...arc.normal)>0&&finite(arc.sweepRad)&&arc.sweepRad!==0&&finite(m.bendRadiusMm)&&m.bendRadiusMm>0&&m.bendFactorMethod==='B31J2017_WELDING_90'&&['YES','NO'].includes(m.bendPressureCorrection)&&m.bendFlexibilityOption==='STANDARD_165','PTS_ARC_REQUIRED','Explicit curved-member geometry and the bounded reference welding-elbow factor basis required; no silent chord geometry.',label+'.arc');
   const u=[a.x,a.y,a.z].map((x,i)=>x-arc.centerMm[i]),w=[b.x,b.y,b.z].map((x,i)=>x-arc.centerMm[i]),n=arc.normal.map(x=>x/Math.hypot(...arc.normal));
   const dot=u.reduce((v,x,i)=>v+x*n[i],0),cross=[n[1]*u[2]-n[2]*u[1],n[2]*u[0]-n[0]*u[2],n[0]*u[1]-n[1]*u[0]],c=Math.cos(arc.sweepRad),sin=Math.sin(arc.sweepRad),tol=Math.max(1e-6,m.bendRadiusMm*1e-8);
   requireIt(Math.abs(Math.hypot(...u)-m.bendRadiusMm)<=tol&&Math.abs(dot)<=tol&&Math.hypot(...w.map((x,i)=>x-(u[i]*c+cross[i]*sin+n[i]*dot*(1-c))))<=tol,'PTS_ARC_CONFLICT','Center, radius, signed sweep and endpoints disagree; no inferred geometry.',label+'.arc');
  }
 }
 return nodes;
}
function checkSettings(settings,nodes,segments,label,adaptive=false){
 requireIt(record(settings)&&vector(settings.accelerationMmS2)&&typeof settings.thermalEnabled==='boolean','PTS_CASE_BASIS_REQUIRED','Explicit acceleration and thermal-enabled basis are required.',label);
 requireIt(exactly(settings,adaptive?[...settingsKeys,...adaptiveSettingsKeys]:settingsKeys)&&(settings.componentRows==null||Array.isArray(settings.componentRows)&&settings.componentRows.length===0),'PTS_SETTINGS_REVIEW','Settings outside the bounded explicit diagnostic need a later qualified projection.',label);
 const p=settings.pressure,scalar=settings.pressureMPa,scalarMode=settings.pressureAxialBasis;
 if(p!=null){
  requireIt(record(p)&&exactly(p,['internalMPa','externalMPa','axialBasis'])&&finite(p.internalMPa)&&p.internalMPa>=0&&finite(p.externalMPa)&&p.externalMPa>=0&&pressureModes.includes(p.axialBasis)&&(p.axialBasis!=='UNSPECIFIED'||p.internalMPa===0&&p.externalMPa===0),'PTS_PRESSURE_BASIS_REQUIRED','Explicit recognized pressure axial basis and internal/external pressures are required.',label);
  requireIt(scalar==null||finite(scalar)&&scalar===p.internalMPa,'PTS_PRESSURE_CONFLICT','Scalar and structured internal pressure disagree.',label);
  requireIt(scalarMode==null||scalarMode===p.axialBasis,'PTS_PRESSURE_CONFLICT','Scalar and structured axial bases disagree.',label);
 }else requireIt(scalar===0&&(scalarMode==null||pressureModes.includes(scalarMode)),'PTS_PRESSURE_BASIS_REQUIRED','Scalar pressure may represent explicit zero only; nonzero pressure requires internal/external values and recognized axial basis.',label);
 for(const m of segments){
  const props=m.meta,e=props.modulusMPa??settings.modulusMPa,nu=props.poisson??settings.poisson,g=props.shearModulusMPa??settings.shearModulusMPa,strain=props.thermalStrain??settings.thermalStrain;
  requireIt(finite(e)&&e>0&&finite(nu)&&nu>-1&&nu<0.5&&(g==null||finite(g)&&g>0),'PTS_CONSTITUTIVE_REQUIRED','Explicit elastic modulus and Poisson ratio (and positive shear modulus if given) are required.',label+'.'+m.id);
  if(settings.thermalEnabled)requireIt(finite(strain),'PTS_THERMAL_STRAIN_REQUIRED','Thermal mechanics requires explicit strain; no material family or temperature defaults.',label+'.'+m.id);
  if(['ELBOW','BEND'].includes(m.type))requireIt(['native','chord'].includes(settings.arcFormulation)&&(settings.arcFormulation!=='chord'||finite(props.arcMaxAngleDeg)&&props.arcMaxAngleDeg>0),'PTS_ARC_FORMULATION_REQUIRED','Select explicit curved element or chord discretization basis.',label+'.'+m.id);
 }
 if(settings.nodeOverrides!=null){
  requireIt(record(settings.nodeOverrides)&&Object.keys(settings.nodeOverrides).every(k=>nodes.has(k)),'PTS_UNKNOWN_NODE_OVERRIDE','Node override refers to an unknown node.',label+'.nodeOverrides');
  for(const [nodeId,o] of Object.entries(settings.nodeOverrides))
   requireIt(record(o)&&exactly(o,['loads'])&&record(o.loads)&&exactly(o.loads,['x','y','z','rx','ry','rz'])&&Object.values(o.loads).every(finite),'PTS_NODE_LOAD_REVIEW','Only signed explicit nodal forces/moments are enabled; movement, stiffness and other overrides need review.',label+'.nodeOverrides.'+nodeId);
 }
 if(settings.contacts!=null){
  requireIt(Array.isArray(settings.contacts),'PTS_INVALID_CONTACTS','Contact rows must be an explicit array.',label+'.contacts');
  const ids=new Set();
  for(const c of settings.contacts){
   requireIt(record(c)&&id(c.id)&&!ids.has(c.id)&&nodes.has(c.nodeId),'PTS_INVALID_CONTACT','Contact ID must be unique and host node must exist.',label+'.contacts');
   ids.add(c.id);
   requireIt((['x','y','z'].includes(c.axis)&&[1,-1].includes(c.sign))||(vector(c.normal)&&Math.hypot(...c.normal)>0),'PTS_CONTACT_DIRECTION','Explicit signed axis or nonzero normal required.',label+'.contacts.'+c.id);
   requireIt(finite(c.gapMm)&&c.gapMm>=0&&finite(c.frictionCoefficient)&&c.frictionCoefficient>=0,'PTS_CONTACT_LAW','Explicit finite nonnegative gap and friction are required.',label+'.contacts.'+c.id);
   for(const k of ['normalStiffnessNPerMm','tangentialStiffnessNPerMm'])if(c[k]!=null)requireIt(finite(c[k])&&c[k]>0,'PTS_CONTACT_STIFFNESS','Contact stiffness must be finite and positive.',label+'.contacts.'+c.id+'.'+k);
  }
 }
}
export function validatePtsIsoDiagnosticRequest(request){
 try{
  inspectPlain(request,'request');
  requireIt(record(request)&&request.schema===PTS_ISO_INPUT_SCHEMA&&exactly(request,['schema','methodId','scope','input']),'PTS_INPUT_SCHEMA','Invalid or unrecognized PTS ISO diagnostic schema.','request');
  requireIt(PTS_ISO_DIAGNOSTIC_IDS.includes(request.methodId),'PTS_METHOD_NOT_ENABLED','Method is not enabled for the SM02 diagnostic bridge.','methodId');
  const {scope,input,methodId}=request;
  requireIt(record(scope)&&SCOPE_KINDS.includes(scope.kind)&&id(scope.id)&&exactly(scope,scope.kind==='CALC_SOURCE_CONTACT_SNAPSHOT'?['kind','id','fingerprint','revision','upAxis','sourceScope','sourceSha256']:calcScopes.includes(scope.kind)?['kind','id','fingerprint','revision','upAxis','sourceScope']:['kind','id']),'PTS_SCOPE_REQUIRED','Provide an explicit diagnostic scope and identity.','scope');
  if(scope.kind==='CALC_WEIGHT_SNAPSHOT')requireIt(methodId==='spatial-frame-3d'&&Number.isInteger(scope.revision)&&scope.revision>=0&&/^3DC-[0-9a-f]{16}$/.test(scope.fingerprint??'')&&['X','Y','Z'].includes(scope.upAxis)&&['3D_CALC_MODEL','FULL_MODEL','CONNECTED_SELECTION'].includes(scope.sourceScope),'PTS_CALC_SCOPE_REQUIRED','Canonical Calc snapshot identity and reviewed scope are required.','scope');
  if(scope.kind==='CALC_CONTACT_SNAPSHOT')requireIt(Number.isInteger(scope.revision)&&scope.revision>=0&&/^3DC-[0-9a-f]{16}$/.test(scope.fingerprint??'')&&['Y','Z'].includes(scope.upAxis)&&scope.sourceScope==='FULL_MODEL','PTS_CALC_SCOPE_REQUIRED','Full reviewed source-independent Calc contact snapshot identity required.','scope');
  if(scope.kind==='CALC_SOURCE_CONTACT_SNAPSHOT')requireIt(methodId==='contact-history'&&Number.isInteger(scope.revision)&&scope.revision>=0&&/^3DC-[0-9a-f]{16}$/.test(scope.fingerprint??'')&&scope.id===scope.fingerprint&&['Y','Z'].includes(scope.upAxis)&&scope.sourceScope==='FULL_MODEL'&&/^[a-f0-9]{64}$/.test(scope.sourceSha256??''),'PTS_SOURCE_CONTACT_SCOPE_REQUIRED','Exact raw-source digest and full Calc snapshot identity required; host must verify custody.','scope');
  requireIt(record(input)&&exactly(input,methodId==='spatial-frame-3d'?['geometry','settings']:['geometry','baseSettings','steps','adaptive']),'PTS_INPUT_FIELDS','Unexpected method input; adaptive history requires its separate review.','input');
  const nodes=checkGeometry(input.geometry);
  if(methodId==='spatial-frame-3d')checkSettings(input.settings,nodes,input.geometry.segments,'input.settings');
  else{
   const adaptive=Object.hasOwn(input,'adaptive');
   if(adaptive){const issues=validatePtsHistoryExecutionInput(input);requireIt(!issues.length,'PTS_HISTORY_REVIEW',issues.join('; '),'input');}
   checkSettings(input.baseSettings,nodes,input.geometry.segments,'input.baseSettings',adaptive);
   requireIt(Array.isArray(input.steps)&&input.steps.length>0,'PTS_HISTORY_REQUIRED','Provide explicit history steps.','input.steps');
   const stepIds=new Set();for(const step of input.steps){
    requireIt(record(step)&&id(step.id)&&!stepIds.has(step.id)&&record(step.settings)&&!Object.hasOwn(step,'unresolvedCaseId'),'PTS_HISTORY_STEP','History steps require unique IDs and explicit resolved settings.','input.steps');
    stepIds.add(step.id);
    checkSettings(step.settings,nodes,input.geometry.segments,'input.steps.'+step.id,adaptive);
   }
  }
  return {ok:true,diagnostics:[]};
 }catch(error){return {ok:false,diagnostics:[{code:error.code??'PTS_INPUT_ERROR',severity:'ERROR',message:error.message,path:error.path??''}]};}
}
const sorted=value=>Array.isArray(value)?value.map(sorted):record(value)?Object.fromEntries(Object.keys(value).sort().map(k=>[k,sorted(value[k])])):value;
export async function ptsIsoDiagnosticInputSha(request){
 const bytes=new TextEncoder().encode(JSON.stringify(sorted(request)));
 const hash=await globalThis.crypto.subtle.digest('SHA-256',bytes);
 return [...new Uint8Array(hash)].map(x=>x.toString(16).padStart(2,'0')).join('');
}
const receipt=(request,inputSha256,status)=>({schema:'sa-pts-iso-receipt/v1',engine:PTS_ISO_UPSTREAM,methodId:typeof request?.methodId==='string'?request.methodId:null,scope:record(request?.scope)?{kind:typeof request.scope.kind==='string'?request.scope.kind:null,id:typeof request.scope.id==='string'?request.scope.id:null,...(calcScopes.includes(request.scope.kind)?{fingerprint:typeof request.scope.fingerprint==='string'?request.scope.fingerprint:null,revision:Number.isInteger(request.scope.revision)?request.scope.revision:null,upAxis:typeof request.scope.upAxis==='string'?request.scope.upAxis:null,sourceScope:typeof request.scope.sourceScope==='string'?request.scope.sourceScope:null,...(request.scope.kind==='CALC_SOURCE_CONTACT_SNAPSHOT'?{sourceSha256:request.scope.sourceSha256??null}:{})}:{})}:null,scopeBinding:calcScopes.includes(request?.scope?.kind)?'DECLARED_UNVERIFIED_CALC_SCOPE':'DECLARED_DIAGNOSTIC_SCOPE',units:PTS_ISO_UNITS,inputSha256,status,authority:'DIAGNOSTIC_ONLY_NO_ENGINEERING_RELEASE'});
const wrap=(request,hash,status,diagnostics,result=null)=>({schema:PTS_ISO_RESULT_SCHEMA,status,receipt:receipt(request,hash,status),diagnostics,result,engineeringQualified:false});

export async function runPtsIsoDiagnostic(request){
 const checked=validatePtsIsoDiagnosticRequest(request);
 if(!checked.ok)return wrap(request,null,'NOT_QUALIFIED',checked.diagnostics);
 // Clone once, before async import, so subsequent caller edits cannot affect the input.
 const frozen=structuredClone(request);
 let hash=null;
 try{
  hash=await ptsIsoDiagnosticInputSha(frozen);
  const result=(await engine()).runSolver(frozen.methodId,frozen.input);
  return wrap(frozen,hash,result.status,result.diagnostics??[],result);
 }catch(error){
  return wrap(frozen,hash,'UNDEFINED',[{severity:'ERROR',code:'PTS_ISO_RUN_ERROR',message:String(error?.message??error)}]);
 }
}
