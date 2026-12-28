// Scoped source-native case-profile translation. Match the original ISO
// Draw case IDs, sustained/operating/range relationship and hydro pressure
// precedence without porting source code assessment or relaxing source HOLD.
// Caller must independently verify geometry, live source custody, material,
// mass and support law. No contact history / case-dependent insulation
// precomputation or changed support authority is granted here.
const need=(ok,m)=>{if(!ok)throw Error(m);},finite=Number.isFinite,record=x=>x&&typeof x==='object'&&!Array.isArray(x);
const fields=['tOperate','tInstall','internalMPa','externalMPa','fluidDensityKgM3','insulationMm','insulationDensityKgM3','axialBasis'];
const modes=['MEMBRANE_ONLY','OPEN_END','CLOSED_END_EXTENSION','AXIAL_INCLUDED_IN_FRAME','UNSPECIFIED'];
const dofs=['x','y','z','rx','ry','rz'],momentKeys=['mx','my','mz'];
const allowed=(x,keys)=>record(x)&&Object.keys(x).every(k=>keys.includes(k));
const pressureFields=['internalMPa','externalMPa','axialBasis'];
function memberPatch(raw,context){
 need(allowed(raw,fields),'Unsupported source mechanical member profile '+context);
 const out={};
 for(const [k,v] of Object.entries(raw)){
  if(k==='axialBasis'){need(modes.includes(v),'Invalid pressure axial basis '+context);out[k]=v;}
  else{need(finite(v)&&(['tOperate','tInstall'].includes(k)?v>=-459.67:v>=0),'Invalid source physical input '+context+' '+k);out[k]=v;}
 }
 return out;
}
export function compilePtsNativeNamedCases(geometry,sourceCaseInputs,{reviewedFrictionlessSupport=false,reviewedStandaloneRigidMass=false,referenceHot2=false}={}){
 const g=geometry,raw=sourceCaseInputs;
 need(allowed(raw,['OPE2','hydrotest','operatingRange']),'Unsupported source case registry or profile (code authority withheld)');
 need(Array.isArray(g.nodes)&&Array.isArray(g.segments)&&g.nodes.length>1&&g.segments.length>0,'Current source geometry required');
 const members=new Map(g.segments.map(s=>[s.id,s])),nodes=new Set(g.nodes.map(n=>n.id));
 need(members.size===g.segments.length&&nodes.size===g.nodes.length,'Duplicate source ID');
 // Independently solved flexible members, with explicitly reviewed frictionless
 // support equilibrium only; no path-dependent contact history or rigid mass override.
 need(g.segments.every(s=>!s.meta?.generatedRigidArm&&!s.meta?.computedArmMass&&(['PIPE','ELBOW','BEND','REDUCER'].includes(s.type)&&(s.type!=='REDUCER'||s.meta?.taperPressureModel==='LOCAL_CYLINDER_SCREEN')&&!s.meta?.rigid||reviewedStandaloneRigidMass&&['VALVE','FLANGE','RIGID','TEE'].includes(s.type)&&s.meta?.rigid===true))&&g.nodes.every(n=>reviewedFrictionlessSupport?(n.meta?.contacts??[]).every(c=>c.frictionCoefficient===0):!n.meta?.contacts?.length&&!n.meta?.springs),'Named-case profile requires reviewed flexible frame without source contact history or rigid mass override');
 const op=raw.OPE2;
 need(op==null||allowed(op,['enabled','nodeOverrides','memberOverrides',...fields])&&typeof op.enabled==='boolean','Invalid OPE2 source profile');
 need(raw.operatingRange==null||typeof raw.operatingRange==='boolean','Invalid source operating range switch');
 const cases=[{id:'SUS',category:'SUSTAINED',settings:{caseThermalFactor:0}},{id:'OPE1',category:'OPERATING'}],ranges=[{id:'EXP',category:'DISPLACEMENT_RANGE',from:'SUS',to:'OPE1'}];
 const definitions={SUS:'READY',OPE1:'READY'};
 if(op?.enabled){
  const {enabled,nodeOverrides={},memberOverrides={},...common}=op;
  const p=memberPatch(common,'common');
  need(record(memberOverrides)&&record(nodeOverrides),'Invalid OPE2 source override map');
  const per=Object.fromEntries(Object.entries(memberOverrides).map(([id,v])=>{need(members.has(id),'Unknown source member '+id);return [id,memberPatch(v,id)];}));
  const node=Object.fromEntries(Object.entries(nodeOverrides).map(([id,v])=>{
   need(nodes.has(id)&&allowed(v,['loads','movement']),'Source node changes require further review '+id);
   for(const [group,values] of Object.entries(v)){need(record(values)&&Object.entries(values).every(([k,x])=>(dofs.includes(k)||group==='loads'&&momentKeys.includes(k))&&finite(x)),'Invalid signed source node '+id+' '+group);}
   return [id,structuredClone(v)];
  }));
  const memberCaseOverrides=Object.fromEntries(g.segments.map(s=>{
   const patch={...p,...per[s.id]},pressure=Object.fromEntries(Object.entries(patch).filter(([k])=>pressureFields.includes(k)));
   for(const k of pressureFields)delete patch[k];
   if(Object.keys(pressure).length)patch.pressure={...s.meta?.pressure,...pressure,...(pressure.axialBasis!=null?{axialBasisSource:'CASE_OVERRIDE'}:{})};
   need(finite(patch.tOperate??s.meta?.tOperate)&&finite(patch.tInstall??s.meta?.tInstall),'Incomplete OPE2 temperature '+s.id);
   return [s.id,patch];
  }));
  const settings={nodeOverrides:node,memberCaseOverrides};
  // Original source uses distinct sustained state if mechanical inputs differ,
  // any per-member override is present, or a signed load changes.
  const separate=!!p.axialBasis||Object.values(per).some(x=>Object.keys(x).length)||Object.values(node).some(x=>x.loads)||Object.keys(p).filter(k=>k!=='axialBasis').some(k=>g.segments.some(s=>s.meta?.[k]!==p[k]))||g.segments.some(s=>s.meta?.hot2AllowableMPa>0)||referenceHot2;
  cases.push({id:'OPE2',category:'OPERATING',settings});
  if(separate)cases.push({id:'SUS2',category:'SUSTAINED',settings:{...settings,caseThermalFactor:0}});
  ranges.push({id:'EXP2',category:'DISPLACEMENT_RANGE',from:separate?'SUS2':'SUS',to:'OPE2'});
  if(raw.operatingRange===true)ranges.push({id:'EXP12',category:'DISPLACEMENT_RANGE',from:'OPE1',to:'OPE2'});
  definitions.OPE2='READY';if(separate)definitions.SUS2='READY';
 }else{need(!raw.operatingRange,'Operating range requested without OPE2');definitions.OPE2='HELD_DISABLED';}
 const hydro=raw.hydrotest??{};need(allowed(hydro,['fluidDensityKgM3','internalMPa','memberPressuresMPa']),'Unsupported hydrotest source profile');
 const rho=hydro.fluidDensityKgM3??1000;need(finite(rho)&&rho>=0,'Invalid hydrotest fluid density');
 need(hydro.internalMPa==null||finite(hydro.internalMPa)&&hydro.internalMPa>=0,'Invalid hydrotest pressure');
 const per=hydro.memberPressuresMPa??{};need(record(per)&&Object.entries(per).every(([id,v])=>members.has(id)&&finite(v)&&v>=0),'Invalid hydrotest member pressure');
 const memberCaseOverrides={};
 for(const s of g.segments){const P=per[s.id]??hydro.internalMPa;if(P!=null)memberCaseOverrides[s.id]={pressure:{...s.meta.pressure,internalMPa:P}};}
 cases.push({id:'HYD',category:'SUSTAINED',settings:{caseThermalFactor:0,fluidDensityOverrideKgM3:rho,...(Object.keys(memberCaseOverrides).length?{memberCaseOverrides}:{})}});
 return {cases,ranges,definitions,engineeringQualified:false};
}
