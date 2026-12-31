import {optionIssues} from './isoEngineeringSettings.js';
import {validateIsoFrameSettings} from './isoFrameSettings.js';
import {validateIsoContactControls} from './isoContactControls.js';
import {engineeringIssues} from './isoEngineeringIssues.js';
import {isoSupportIssues} from './isoSupportIssues.js';
import {isoSupportStability} from './isoSupportStability.js';
import {resolveContactSpecs} from './solvers/engine/frame/contactSpecs.js';
import {solidIssue} from './solvers/engine/frame/localSolid.js';
import {hotspotIssue} from './solvers/engine/frame/rigidHotspots.js';

// Assign repair destinations at the point the blocker is created. Do not parse
// translated messages or assume imported IDs have the form N1 or S1.
export function engineeringReadiness(doc,geometry,baseSettings,solverConfig,requestedMode,resolvedSolverId,
  {missingSpecs,badReducers,geomDiags,unrestrainedOnly,hasMass}){
  const blockers=[],repairs=[];
  function block(message,sheet,targets=[],field){
    blockers.push(message);
    repairs.push({message,sheet,targets,field});
  }
  for(const msg of [...optionIssues(doc,solverConfig),...validateIsoContactControls(solverConfig),...validateIsoFrameSettings(solverConfig)])
    block(msg,'Settings',['Solver']);
  if(requestedMode==='spatial-frame-3d'&&solverConfig.spatialPath==='CYCLE'){
    if(!baseSettings.contacts?.length)block('A contact cycle needs at least one enabled contact.','Supports');
    if(baseSettings.thermalEnabled===false)block('Enable thermal loading for the cycle.','Settings',['Solver'],'thermalEnabled');
    const missing=geometry.segments.filter(s=>!s.meta.rigid && !['VALVE','FLANGE','RIGID','OLET'].includes(s.type) &&
      !Number.isFinite(s.meta.thermalStrain??baseSettings.thermalStrain) &&
      (!Number.isFinite(s.meta.tOperate??baseSettings.tOperate)||!Number.isFinite(s.meta.tInstall??baseSettings.tInstall)));
    if(missing.length)block('Set installation and operating temperatures for the thermal cycle.','Members',missing.map(s=>s.id),'meta.tOperate');
  }
  for(const s of geometry.segments){
    const spec=s.meta?.rigidSection,taper=s.meta?.reducerSection;
    const problem=(msg,key)=>block(s.id+' · '+msg,'Members',[s.id],'meta.'+key);
    for(const k of ['fluidVolumeMm3','fluidMassKg','insulationOdMm']){
      const v=s.meta?.[k];
      if(v!=null&&(!Number.isFinite(v)||v<0||k==='insulationOdMm'&&v===0))
        problem('Check '+k+' and its units.',k);
    }
    if(s.meta?.localSolid?.enabled!==false&&s.meta?.localSolid){
      const issue=solidIssue(s.meta.localSolid);
      if(issue)problem(issue,'localSolid');
      if(s.type!=='REDUCER'&&(!(s.meta.rigid||s.type==='RIGID')||!spec||spec.enabled===false))
        problem('Use a reducer or enable a rigid reference section for local solids.','localSolid');
    }
    if(spec&&spec.enabled!==false){
      const od=spec.odMm??s.diameter,wall=spec.effectiveWallMm??s.thickness;
      if(![od,wall].every(Number.isFinite)||!(od>2*wall&&wall>0))problem('Invalid rigid root dimensions.','rigidSection.effectiveWallMm');
      for(const key of ['normalFactor','torsionFactor'])if(spec[key]!=null&&!(Number.isFinite(spec[key])&&spec[key]>=1))
        problem('Enter '+key+' ≥ 1.','rigidSection.'+key);
      if(spec.allowableMPa!=null&&!(Number.isFinite(spec.allowableMPa)&&spec.allowableMPa>0))problem('Enter a positive limit.','rigidSection.allowableMPa');
      if(spec.coverageVerified===true&&(!String(spec.coverageSource??'').trim()||!spec.rigidHotspots?.length))
          problem('Provide a coverage source and body hotspots before verification.','rigidSection.coverageSource');
        if(!Array.isArray(spec.rigidHotspots??[]))problem('Expected hotspot list.','rigidSection');
      else for(const [i,h] of (spec.rigidHotspots??[]).entries()){
        const issue=hotspotIssue(h);
        if(issue)problem('Hotspot '+(i+1)+' · '+issue,'rigidSection.rigidHotspots.'+i+'.name');
      }
    }
    for(const k of ['coneLengthMm','normalWallMm'])if(taper?.[k]!=null&&!(Number.isFinite(taper[k])&&taper[k]>0))
      problem('Check '+k+'.','reducerSection.'+k);
  }
  const hyd=doc.caseInputs?.hydrotest;
  if(hyd && (['AUTO','ISO_CASES'].includes(requestedMode)||resolvedSolverId==='piping-load-cases')){
    const valid=v=>Number.isFinite(v)&&v>=0;
    if([hyd.internalMPa,hyd.fluidDensityKgM3].some(v=>v!=null&&!valid(v)))
      block('HYD pressure and density must be finite and nonnegative.','Cases',['hydrotest']);
    for(const [id,v] of Object.entries(hyd.memberPressuresMPa??{}))if(!valid(v)||!geometry.segments.some(s=>s.id===id))
      block('Check HYD pressure override for '+id,'Cases',['hydrotest'],'memberPressuresMPa.'+id);
  }
  if(!geometry.segments.length)block('Draw at least one pipe segment.','Members');
  if(missingSpecs.length)block(`Missing OD/Wall on: ${missingSpecs.join(', ')} (tap element -> PipeSpec DB).`,'Members',missingSpecs,'diameter');
  if(badReducers.length)block(`Reducer outlet size missing on: ${badReducers.join(', ')} (tap element -> Spec to pick Reducer).`,'Members',badReducers,'meta.outletOdMm');
  const needsSupport=!['gc3d-cantilever','branch-screening','straight-pipe-pressure-design'].includes(resolvedSolverId);
  const checkSourceSupports=needsSupport||requestedMode==='AUTO';
  const issues=isoSupportIssues(geometry.nodes,doc.importWarnings??[],checkSourceSupports);
  for(const msg of issues.blockers){
    const link=issues.links[msg];
    block(msg,'Supports',link?[link.nodeId]:[],link?.role==='spring'?'stiffnessNPerMm':'clearances');
  }
  const review=engineeringIssues(doc);
  if(checkSourceSupports)for(const issue of review.pending)block(issue,'Issues',[issue]);
  for(const d of geomDiags){
    if(d.code==='EMPTY_FRAME_MODEL'||(!needsSupport&&d.code==='UNRESTRAINED_MECHANISM'))continue;
    const sheet=d.code==='UNRESTRAINED_MECHANISM'?'Supports':
      ['NON_FINITE_COORDINATE','DUPLICATE_NODE_ID'].includes(d.code)?'Nodes':'Members';
    block(d.message,sheet,d.entityId?[d.entityId]:[]);
  }
  const supportProblems=[];
  function supportError(msg,nodeId,sheet='Supports'){
    supportProblems.push(msg);block(msg,sheet,nodeId?[nodeId]:[]);
  }
  if(needsSupport){
    const seen=new Set();
    for(const face of baseSettings.contacts??[]){
      try{
        const [c]=resolveContactSpecs([],{...baseSettings,contacts:[face]});
        if(face.id&&seen.has(c.id))throw Error('Duplicate contact ID '+c.id);
        if(face.id)seen.add(c.id);
      }catch(error){supportError(error.message,face.nodeId,'Nodes');}
    }
  }
  if(!supportProblems.length&&(requestedMode==='AUTO'||['piping-load-cases','contact-history'].includes(resolvedSolverId))&&needsSupport&&!unrestrainedOnly){
    isoSupportStability(geometry,baseSettings,supportError);
  }
  if(resolvedSolverId==='modal-frame-3d'&&!hasMass)block('Modal analysis requires non-zero pipe/fluid mass.','Members');
  if(resolvedSolverId==='response-spectrum-3d'&&!(solverConfig.responseSpectrum?.points?.length>=2))
    block('Response spectrum requires at least 2 [T, Sa] spectrum points.','Settings',['Solver'],'responseSpectrum');
  return {blockers,repairs,issues,review,supportProblems};
}
