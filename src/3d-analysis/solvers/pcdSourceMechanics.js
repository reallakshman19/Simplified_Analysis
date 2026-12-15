import {applySourceThermalCurve,applyAccdbElastic,applySmooth90Flexibility} from './pcdSourceOptions.js';
import {BOURDON_MODES,FILE_MECHANICS_SCHEMA,SMOOTH_90_FLEX,normalizeSourceMechanics} from '../model/sourceMechanics.js';
import {bendSifPressureDivisor, resolvePcdMemberConstitutive as resolveMemberConstitutive} from '../../core/pcd/pcdApi.js';

// Coordinates are in the active model frame; source profile values are not reused after geometry or process edits.
export function mechanicsWitness(s, at) {
  const {pipe, elbow, arc, pressure, tOperate, sourceProcess} = s.meta;
  return [...(at.get(s.startNodeId) ?? []), ...(at.get(s.endNodeId) ?? []),
    pipe?.od_mm, pipe?.wall_mm, tOperate, pressure?.internalMPa, sourceProcess?.corrosion_mm ?? 0,
    elbow?.radius_mm ?? 0, arc?.sweepRad ?? 0, ...(arc?.centerMm ?? [0,0,0])];
}

export const fileMechanicsIdentity=s=>[s.type,s.startNodeId,s.endNodeId,s.meta.sourceProcess?.sourceComponentId];
export const fileMechanicsWitness=(s,at)=>[...mechanicsWitness(s,at),
  ...(s.type==='REDUCER'?[s.meta.outletOdMm,s.meta.outletWallMm]:[0,0]), ...(s.meta.arc?.normal??[0,0,0])];

const sub=(a,b)=>a.map((v,i)=>v-b[i]);
const dot=(a,b)=>a.reduce((v,x,i)=>v+x*b[i],0);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
function validateSourceTee(d,members,at,rows){
  const branch=members.get(d.branchId), atEnd=d.end==='START'?'startNodeId':'endNodeId';
  if(branch?.type!=='PIPE'||branch[atEnd]!==d.nodeId||branch.meta.arc||branch.meta.sourceStiffness)return false;
  const incident=[...members.values()].filter(s=>s.startNodeId===d.nodeId||s.endNodeId===d.nodeId);
  if(incident.length!==3||d.runIds.some(id=>!incident.some(s=>s.id===id)))return false;
  const strain=rows.get(d.branchId)?.strain;
  if(!Number.isFinite(strain)||d.runIds.some(id=>rows.get(id)?.strain!==strain))return false;
  const a=at.get(branch.startNodeId),b=at.get(branch.endNodeId);
  if(!a||!b)return false;
  const v=sub(b,a),len=Math.hypot(...v);
  if(!(len>0))return false;
  const u=v.map(x=>x/len),inward=dot(u,d.offsetMm)*(d.end==='START'?1:-1);
  return inward>0&&inward<len-1e-5&&Math.hypot(...cross(u,d.offsetMm))<1e-6&&Math.hypot(...cross(u,d.referenceY))>1e-9;
}
export function applySourceMechanics(input, raw, installationF) {
  const settings = normalizeSourceMechanics(raw);
  if (!settings || !Object.keys(settings).length) return input;
  const bourdon=BOURDON_MODES.includes(settings.pressure)?settings.pressure:null;
  const at = new Map(input.geometry.nodes.map(n => [n.id,[n.x,n.y,n.z]]));
  const ownerOf = s => s.meta.elbow?.sourceElbowId ?? input.setup?.pieceOf?.[s.id]?.segmentId ?? s.id;
  const rows = new Map(settings.profile?.rows.map(r => [r.id,r]));
  const file=settings.profile?.schema===FILE_MECHANICS_SCHEMA;
  const eligible = !!settings.useProfile && Number.isFinite(installationF) &&
    Math.abs(settings.profile.installation_F - installationF) <= 1e-7 &&
    rows.size === input.geometry.segments.length && input.geometry.segments.every(s => {
      // The v1 witness describes an inlet only, so it cannot certify a taper.
      if(!file&&s.type==='REDUCER')return false;
      const r=rows.get(s.id), actual=file?fileMechanicsWitness(s,at):mechanicsWitness(s,at);
      if(file&&(s.meta.sourceProcess?.accdbSha256!==settings.profile.sourceSha256||!r||
        !fileMechanicsIdentity(s).every((v,i)=>v===r.identity[i])))return false;
      return r?.owner===ownerOf(s) && r.material===s.material && actual.length===r.witness.length &&
        actual.every((v,j)=>Number.isFinite(v) && Math.abs(v-r.witness[j]) <= 1e-7);
    });
  const tees=new Map(),teeMisses=[];
  if(settings.useTees){
    const members=new Map(input.geometry.segments.map(s=>[s.id,s]));
    for(const d of settings.profile.tees){
      if(eligible&&validateSourceTee(d,members,at,rows))tees.set(d.branchId,d);
      else teeMisses.push(d.nodeId);
    }
    if(tees.size)input.notes.push('Applied '+tees.size+' source tee end conditions. Tee-specific code stress is not established at the relocated branch end.');
    if(teeMisses.length)input.notes.push('Source tee conditions not applied at '+teeMisses.join(', ')+': source model or thermal custody differs. Original topology retained.');
  }
  const frameRows=new Map(settings.profile?.frameBasis?.arcs.map(row=>[row.owner,row]));
  const frameApplied=!!settings.useFrameBasis&&eligible&&input.contactSupports?.size===0&&
    settings.pressure==='TRANSLATION_AND_ROTATION'&&settings.bend==='APP_D_PRESSURE'&&
    (!settings.profile.tees?.length||tees.size===settings.profile.tees.length);
  const straight=s=>s.type==='PIPE'&&!s.meta.arc&&!s.meta.sourceStiffness&&!s.meta.stiffnessOnly&&s.meta.rigid!==true;
  if(settings.useFrameBasis&&!frameApplied)input.notes.push('Source frame stiffness not applied: requires the matching source model, friction-off restraints, the source pressure settings and the listed tee conditions.');
  if(frameApplied)input.notes.push('Applied the reviewed source frame stiffness: shear in straight pipe and effective stiffness on declared elbow arcs. Reducers and source rigid bodies are unchanged.');
  const audit = {
    pressure:settings.pressure ?? 'CLOSED_END_EXTENSION',
    bend:settings.bend ?? 'LEGACY_UNPRESSURIZED',
    profileStatus:eligible?'APPLIED':settings.useProfile?'MODEL_MISMATCH':'NOT_SELECTED',
    profileSource:settings.profile?.source ?? null,
    ...(file?{profileScope:settings.profile.scope,sourceSha256:settings.profile.sourceSha256}:{}),
    appliedRows:eligible?rows.size:0, bends:[],
    ...(settings.thermalCurve?{thermalCurve:{kind:settings.thermalCurve,applied:0,notApplied:[]}}:{}),
    ...(settings.useAccdbElastic?{accdbElastic:{applied:0,notApplied:[]}}:{}),
    ...(settings.bend===SMOOTH_90_FLEX?{smooth90Skipped:[]}:{}),
    ...(settings.rangeBendSif?{rangeBendSif:{...settings.rangeBendSif,scope:'Isolated source elbow; no tee or flange-end correction',bends:[]}}:{}),
    ...(settings.profile?.frameBasis?{frameStatus:frameApplied?'APPLIED':settings.useFrameBasis?'INCOMPATIBLE':'NOT_SELECTED',
      frameSource:settings.profile.frameBasis.source,frameStraightCount:frameApplied?input.geometry.segments.filter(straight).length:0,
      frameBendCount:frameApplied?frameRows.size:0}:{}),
    ...(settings.profile?.tees?{teeStatus:settings.useTees?(teeMisses.length?(tees.size?'PARTIAL':'MODEL_MISMATCH'):'APPLIED'):'NOT_SELECTED',tees:[...tees.values()],teeMisses}:{}),
  };
  if(settings.useProfile&&!eligible)input.notes.push('Source mechanics profile not applied: its element geometry, process inputs or installation temperature no longer match. The project material curves are used.');
  if(eligible)input.notes.push('Explicit source profile supplies elastic/shear modulus, Poisson ratio and operating thermal strain. The sustained case remains unheated.');
  if(bourdon){
    const count=input.geometry.segments.filter(s=>s.meta.arc&&s.meta.elbow?.sourceElbowId).length;
    input.notes.push('Explicit '+(bourdon==='TRANSLATION'?'Bourdon translation only':'Bourdon translation + bend opening')+' selected. '+count+' declared elbow arcs; only those arcs are eligible for opening.');
    if(bourdon==='TRANSLATION_AND_ROTATION'&&!count)input.notes.push('No declared elbow arcs to open. Check the source geometry and the elbow setting.');
  }
  if(settings.pressure==='MEMBRANE_ONLY')input.notes.push('Imported pressure contributes to membrane stress, but does not drive member extension. This does not disable selected elbow pressure stiffening.');
  const segments=input.geometry.segments.map(s=>{
    const meta={...s.meta};
    if(settings.pressure && meta.pressure)meta.pressure={...meta.pressure,axialBasis:bourdon?'CLOSED_END_EXTENSION':settings.pressure};
    if(eligible){
      const r=rows.get(s.id);
      Object.assign(meta,{thermalStrain:r.strain,modulusMPa:r.E_MPa,shearModulusMPa:r.G_MPa,poisson:r.poisson});
    }
    if(audit.accdbElastic)applyAccdbElastic(meta,s,audit.accdbElastic,eligible);
    if(audit.thermalCurve)applySourceThermalCurve(meta,s,installationF,audit.thermalCurve);
    if(tees.has(s.id))meta.sourceTeeEnd=tees.get(s.id);
    if(frameApplied&&straight(s))meta.sourceStraightPipeShear=true;
    if(frameApplied&&meta.arc&&frameRows.has(meta.elbow?.sourceElbowId))meta.sourceArcDiscretization=frameRows.get(meta.elbow.sourceElbowId);
    const e=meta.elbow,p=meta.pressure?.internalMPa;
    if(settings.bend===SMOOTH_90_FLEX&&e?.sourceElbowId)applySmooth90Flexibility(meta,s,input.baseSettings,audit);
    else if(settings.bend==='APP_D_PRESSURE' && e?.sourceElbowId && Number.isFinite(p) && p>=0){
      const E=resolveMemberConstitutive({...s,meta},input.baseSettings).E;
      const t=meta.pipe.wall_mm, R=e.radius_mm, r=(meta.pipe.od_mm-t)/2;
      const factor=Math.max(1,(1.65/meta.bendFactors.h)/(1+6*(p/E)*(r/t)**(7/3)*(R/r)**(1/3)));
      meta.bendFactors={...meta.bendFactors,method:'APP_D_PRESSURE_CORRECTED_FLEXIBILITY',
        source:'Appendix D pressure correction for mechanical elbow flexibility; existing stress factors retained',
        flexibilityInPlane:factor,flexibilityOutOfPlane:factor};
      audit.bends.push({element:e.sourceElbowId,pressure_MPa:p,modulus_MPa:E,k:factor});
    }
    if(audit.rangeBendSif&&meta.arc&&e?.sourceElbowId&&meta.codeProperties){
      const {pressureMPa,modulusMPa,source}=settings.rangeBendSif;
      const spec=meta.codeProperties, wallMm=meta.pipe.wall_mm, bendRadiusMm=e.radius_mm, r=(meta.pipe.od_mm-wallMm)/2;
      const h=meta.bendFactors.h;
      const row={element:e.sourceElbowId,unadjustedInPlane:spec.rangeInPlane,unadjustedOutOfPlane:spec.rangeOutOfPlane};
      if(e.attachedSif){
        audit.rangeBendSif.bends.push({...row,status:'JUNCTION_NOT_CORRECTED',sourceJunction:e.attachedSif});
      }else if(meta.sourceProcess?.accdbSha256&&!e.sourceSifChecked){
        audit.rangeBendSif.bends.push({...row,status:'SOURCE_JUNCTIONS_NOT_REVIEWED'});
      }else if(e.explicitSif||spec.rangeInPlane!==e.i_i||spec.rangeOutOfPlane!==e.i_o||spec.rangeFactorSource){
        audit.rangeBendSif.bends.push({...row,status:'EXISTING_FACTORS_RETAINED'});
      }else if([wallMm,bendRadiusMm,r,h].every(v=>Number.isFinite(v)&&v>0)){
        const divisor=bendSifPressureDivisor({pressureMPa,modulusMPa,meanRadiusMm:r,wallMm,bendRadiusMm});
        if(Number.isFinite(divisor)){
          const inPlane=Math.max(1,0.9/h**(2/3)/divisor),outOfPlane=Math.max(1,0.75/h**(2/3)/divisor);
          meta.codeProperties={...spec,rangeInPlane:inPlane,rangeOutOfPlane:outOfPlane,
            rangeFactorSource:'Appendix D isolated elbow, range pressure '+pressureMPa+' MPa and modulus '+modulusMPa+' MPa; '+source};
          audit.rangeBendSif.bends.push({...row,status:'APPLIED',inPlane,outOfPlane,divisor});
        }
      }
    }
    return {...s,meta};
  });
  if(audit.thermalCurve)input.notes.push('ASME B31.3-2022 C-1M group 1, mean coefficient A: used for '+audit.thermalCurve.applied+' A106 Grade B members (limits 20–150 °C). '+audit.thermalCurve.notApplied.length+' outside scope kept their original strain basis. This explicit curve takes precedence over profile strain on applicable members.');
  if(audit.accdbElastic)input.notes.push('ACCDB elastic properties: applied on '+audit.accdbElastic.applied+' members with identical cold and T1 modulus. '+audit.accdbElastic.notApplied.length+' retained their previous basis (including an explicitly selected mechanics profile).');
  if(audit.smooth90Skipped)input.notes.push('1.30/h welding elbow flexibility: '+audit.bends.length+' applied; '+audit.smooth90Skipped.length+' left unchanged. Source bend-end evidence, no explicit K, and an eligible 90° arc are required. Stress factors do not change.');
  if(audit.rangeBendSif){
    const count=audit.rangeBendSif.bends.filter(b=>b.status==='APPLIED').length;
    const junctions=audit.rangeBendSif.bends.filter(b=>b.status==='JUNCTION_NOT_CORRECTED');
    if(audit.rangeBendSif.bends.some(b=>b.status==='SOURCE_JUNCTIONS_NOT_REVIEWED'))
      input.notes.push('Reimport the original ACCDB or its converted UXML to review junction declarations before applying range SIF correction to cached ACCDB geometry.');
    if(junctions.length)input.notes.push('Isolated elbow factor not used at declared junction node(s): '+junctions.map(b=>b.sourceJunction.node).join(', ')+'. Existing range factors retained, not validated.');
    input.notes.push(count
      ? 'Appendix D pressure-corrected range SIF applied to '+count+' isolated source elbow calculations. Tee and flange-end interactions are not verified; sustained stress indices and stiffness are unchanged.'
      : 'Appendix D range SIF correction did not apply: no eligible declared elbow with code stress enabled.');
  }
  const setup=tees.size&&input.setup?{...input.setup,pieceOf:Object.fromEntries(Object.entries(input.setup.pieceOf).map(([id,row])=>[id,tees.has(id)?{...row,stiffnessOnly:true}:row]))}:input.setup;
  return {...input, setup,geometry:{...input.geometry,segments}, ...(bourdon?{baseSettings:{...input.baseSettings,bourdonMode:bourdon}}:{}), sourceMechanicsAudit:audit};
}
