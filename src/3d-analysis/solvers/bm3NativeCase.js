import {build3DSimplifiedModelContract} from '../model/3dSimplifiedModelContract.js';
import {applyBm3ReducerOverrides} from '../model/bm3ReducerReview.js';
import {loadCaseInput} from './pcdLoadCases.js';
import {preparePcdComponentMesh,runPcdSolver} from '../../core/pcd/pcdApi.js';

import {applyReviewedTee,bm3TeeForSelectedCode,isReviewedWeldingTee} from '../model/teeReviewSettings.js';
import {normalizeBm3Overrides} from '../model/bm3ReviewSettings.js';
import {bm3ElbowStiffness,bm3ExplicitBendK} from './bm3ElbowStiffness.js';
import {bm3OperatingReview,bm3SustainedReview} from './bm3SustainedReview.js';

const AXES=['x','y','z'], DOFS=[...AXES,'rx','ry','rz'];
const CASES=Object.freeze({
 '1001-P':[[6,'SUS',1,0,true],[4,'OPE',1,1,true],[5,'OPE',2,1,true]],
 'RELIEF-FLANGED':[[4,'THERMAL_SUS_LABEL',1,2,true],[3,'OPE',1,1,true],[6,'OPE',1,2,true],[7,'CONTROL',1,0,false,'OPE']],
 'INLET-SEPARATOR-SKID-C2':[[2,'SUS',1,0,false],[4,'SUS',1,0,false],[1,'OPE',1,1,false],[3,'OPE',1,1,false]],
});
const bm3CaseDefinition=(project,caseNumber)=>project?.sustainedReplay
 ?project.sustainedReplay.caseNumber===caseNumber&&project.sustainedReplay.expression==='W+P1'?[caseNumber,'SUS',1,0,false]:null
 :CASES[project?.name]?.find(row=>row[0]===caseNumber);
export const bm3CaseRole=(project,caseNumber)=>bm3CaseDefinition(project,caseNumber)?.[1]??null;
export const bm3CaseNumbers=name=>CASES[name]?.map(x=>x[0])??[];
const length=(a,b)=>Math.hypot(...a.map((x,i)=>x-b[i]));
const pos=n=>[n.x,n.y,n.z];
const cross=([x,y,z],[u,v,w])=>[y*w-z*v,z*u-x*w,x*v-y*u];
function requireValue(v,label){if(!Number.isFinite(v))throw Error('BM3 input unavailable: '+label);return v;}
function strain(p,member,slot,installationK){
 if(!slot)return 0;
 const T=requireValue(member.temperaturesK[slot-1],member.id+' T'+slot),curve=p.thermalBasis?.meanCoefficientCurveByMaterial?.[member.materialNumber];
 if(!curve?.length)throw Error('No reviewed BM3 thermal curve for '+member.id+' / '+member.materialNumber);
 const i=curve.findIndex(pair=>pair[0]>=T),right=i<1?(i===0?1:curve.length-1):i;
 let alpha=curve[0][1];
 if(curve.length>1){const [[t0,a0],[t1,a1]]=[curve[right-1],curve[right]];alpha=a0+(T-t0)*(a1-a0)/(t1-t0);}
 return alpha*(T-installationK);
}

function bindSupports(graph,geometry,basis,withHangers){
 const overrides={},contacts=[],native={},preload={};
 for(const r of graph.sourceModel.records.filter(x=>x.restraintEvidence?.declared)){
   const station=String(r.raw.rawAttributes['ACCDB-NODE']);
   const candidates=basis.boundaries.filter(x=>x.sourceNode===station);
   const expected=candidates[0]?.positionMm;
   if(expected&&candidates.some(c=>length(c.positionMm,expected)>.01))throw Error('Ambiguous native support coordinates at '+station);
   const direct=geometry.nodes.find(n=>n.id===r.restraintEvidence.nodeId);
   let target=direct;
   if(expected&&(!direct||length(pos(direct),expected)>.015)){
     const matches=geometry.nodes.filter(n=>length(pos(n),expected)<=.015);
     target=matches.length===1?matches[0]:null;
   }
   if(!target)throw Error('No unique SA mesh node for CAESAR support '+station+'; not moved to an adjacent station.');
   if(Object.values(native).includes(target.id))throw Error('Two distinct source supports map to '+target.id);
   native[station]=target.id;
   const o=overrides[target.id]={restraint:{},springs:{},loads:{}};
   for(const law of r.restraintEvidence.rows){
    if(law.kind==='ANCHOR'||law.kind==='PRESCRIBED_DISPLACEMENT'){
     if(law.kind==='PRESCRIBED_DISPLACEMENT'&&(law.vector!==1||[...law.translation_mm,...law.rotation_rad].some(v=>v!==0)))throw Error('Only all-zero D1 is represented.');
     for(const axis of DOFS)o.restraint[axis]=true;
    }else{
     const axis=String(law.direction).toLowerCase();
     if(!AXES.includes(axis))throw Error('Unknown BM3 restraint axis.');
     if(law.kind==='HANGER'){
       o.springs[axis]=requireValue(law.spring_N_per_mm,'positive hanger rate');
       if(withHangers){
        o.loads[axis]=requireValue(law.preload_N,'hanger preload');
        preload[station]={axis:AXES.indexOf(axis),force:law.preload_N};
       }
     }else if(law.unilateral===true){
       contacts.push({nodeId:target.id,axis,sign:law.unilateralSign,gapMm:law.gap??0,frictionCoefficient:law.friction??0});
     }else if(law.spring_N_per_mm>0||law.gap>0||law.friction>0){
       throw Error('Unsupported bilateral BM3 support properties at '+station);
     }else o.restraint[axis]=true;
    }
   }
 }
 return {nodeOverrides:overrides,contacts,native,preload};
}

// Apply a case multiplier only to source coefficients; contact axes, gaps, and
// the normal/lift-off behavior are independent of the tangential settings.
export function bm3ContactSettings(contacts,caseNumber,overrides={}){
 const scale=overrides.frictionMultipliers?.[caseNumber];
 const kt=overrides.tangentialStiffnessNPerMm;
 const configured=scale==null?contacts:contacts.map(c=>{
  const frictionCoefficient=c.frictionCoefficient*scale;
  if(!Number.isFinite(frictionCoefficient))throw Error('Reviewed-case friction coefficient exceeds the numeric range.');
  return {...c,frictionCoefficient};
 });
 return {contacts:configured,...(kt==null?{}:{tangentialStiffnessNPerMm:kt})};
}

/** Map one reviewed CAESAR load expression to the native SA PCD frame. No reference results are inputs. */
export function prepareBm3NativeCase(graph,project,caseNumber,expectedDigest,elbowSettings,reviewOverrides){
 const replay=project?.sustainedReplay;
 const def=bm3CaseDefinition(project,caseNumber);
 const basis=project?.mechanicalInputs;
 if(!def||basis?.schema!=='sa-bm3-mechanical-inputs/v1'||!(project.bourdon==='NONE'||replay&&project.bourdon==='TRANSLATION'))throw Error('Unknown BM3 job or case expression.');
 const [,role,pressureSlot,tempSlot,withHangers,stressRole=role]=def;
 const notes=[], overrides=normalizeBm3Overrides(reviewOverrides,notes);
 if(notes.length)throw Error(notes.join(' '));
 const bourdon=overrides.bourdon??project.bourdon;
 const axialBasis=bourdon==='NONE'?'MEMBRANE_ONLY':'CLOSED_END_EXTENSION';
 // Preserve the same raw-property adapter used by the Sketcher-to-Calc handoff,
 // while keeping this read-only benchmark independent of the live project store.
 const nodes=Object.fromEntries(Object.entries(graph.nodes).map(([id,n])=>[id,{...n,rawProperties:{...n.properties,...(n.meta?{sketcherSourceMeta:n.meta}:{})}}]));
 const segments=graph.segments.map(s=>({...s.properties,...s,length_mm:length(graph.nodes[s.startNode].pos,graph.nodes[s.endNode].pos),rawProperties:{...s.properties}}));
 const model=build3DSimplifiedModelContract({nodes,segments,supports:[],verticalAxis:'Z'});
 const members=new Map(basis.members.map(m=>[m.id,m]));
 if(members.size!==model.segments.length)throw Error('BM3 source span coverage changed.');
 for(const s of model.segments){
   const m=members.get(s.id),a=model.nodes[s.startNode]?.point,b=model.nodes[s.endNode]?.point;
   const xyz=n=>[n.x_mm,n.y_mm,n.z_mm];
   if(!m||m.from!==s.startNode||m.to!==s.endNode||s.sourceProcess?.accdbSha256!==expectedDigest
    ||length(xyz(a),m.startMm)>1e-6||length(xyz(b),m.endMm)>1e-6)
    throw Error('BM3 source witness differs: '+s.id);
 }
 const overrideAmbient=overrides.ambientC;
 const installationK=overrideAmbient==null
   ?requireValue(project.thermalBasis?.installationTemperature,'installation temperature'):overrideAmbient+273.15;
 const installF=(installationK-273.15)*9/5+32;
 const built=loadCaseInput(model,{verticalAxis:'Z',params:{installTemp_F:installF},useMemberProcess:true,
   sourceMechanics:{pressure:'MEMBRANE_ONLY'},sourceMemberElastic:members,preserveVerifiedSubMillimetreSpans:true});
 if(built.missingSection.length||built.processMissing.length)throw Error('BM3 missing source section: '+built.missingSection.map(s=>s.id).join(', ')+'; missing process: '+built.processMissing.join(', '));
 const bends=new Map(basis.bends.map(b=>[b.owner,b])),seen=new Set(),tees=new Map(basis.tees.map(t=>[t.branchId,t]));
 const manualByBend=overrides.bendFactors?.[caseNumber];
 for(const owner of Object.keys(manualByBend??{})){
  if(!bends.has(owner))throw Error('Explicit bend override has no matching source bend: '+owner);
 }
 const teeEdits=new Map((overrides.teeOverrides??[]).map(t=>[t.identity.branchId,t]));
 for(const id of teeEdits.keys())if(!tees.has(id))throw Error('Reviewed tee is not present in the source: '+id);
 const reviewedTeeReceipt=[], codeTeeReceipt=[];
 const nodeLoadTerms=[];
 const reducerReview=applyBm3ReducerOverrides(built.geometry,project.reducers??[],overrides.reducerOverrides??[],expectedDigest,project.jobProfileSha256);
 const geometry={...reducerReview.geometry,segments:reducerReview.geometry.segments.map(s=>{
   const arc=s.meta.elbow?.sourceElbowId, bend=arc?bends.get(arc):null;
   const member=members.get(arc?'E'+arc.replace(/^BEND-/u,''):s.id);
   if(!member||arc&&!bend)throw Error('BM3 member authority missing at '+s.id);
   if(arc)seen.add(arc);
   const meta={...s.meta,modulusMPa:member.E_MPa,shearModulusMPa:member.G_MPa,poisson:member.poisson,
    thermalStrain:strain(project,member,tempSlot,installationK),pressure:{internalMPa:requireValue(member.pressuresMPa[pressureSlot-1],member.id+' P'+pressureSlot),axialBasis}};
   if(bend){
    const manual=manualByBend?.[bend.owner];
    const selected=manual?.k==null?bm3ElbowStiffness({project,settings:elbowSettings,bend,member,meta}):bm3ExplicitBendK(bend,manual.k);
    if(role==='SUS'&&manual&&(manual.sustainedInPlane!=null||manual.sustainedOutOfPlane!=null))
     meta.bm3SustainedIndexOverrides={inPlane:manual.sustainedInPlane,outOfPlane:manual.sustainedOutOfPlane};
    meta.sourceArcDiscretization=selected.bend;
    if(selected.receipt)meta.bm3ElbowStiffness=selected.receipt;
    meta.bendFactors={...meta.bendFactors,flexibilityInPlane:selected.bend.k,flexibilityOutOfPlane:selected.bend.k};
   }else if(s.type==='PIPE'&&!meta.stiffnessOnly&&!meta.sourceStiffness)meta.sourceStraightPipeShear=true;
   const recordedTee=tees.get(s.id), codeTee=bm3TeeForSelectedCode(recordedTee,project.edition);
   const edit=teeEdits.get(s.id), tee=edit?applyReviewedTee(codeTee,expectedDigest,edit):codeTee;
   if(isReviewedWeldingTee(tee))codeTeeReceipt.push({nodeId:tee.nodeId,branchId:s.id,
     recordedOffsetMm:recordedTee.offsetMm,appliedOffsetMm:tee.offsetMm,
     geometryBasis:edit?.geometry?'REVIEWED_OVERRIDE':codeTee.geometryBasis??'SELECTED_CODE_GEOMETRY'});

   if(edit)reviewedTeeReceipt.push({nodeId:tee.nodeId,branchId:s.id,offsetMm:tee.offsetMm,rotationByAxis:tee.rotationalSprings_NmmPerRad,reason:edit.reason});
   if(tee&&(Math.hypot(...tee.offsetMm)>0||tee.spring_NmmPerRad!=null||Object.keys(tee.rotationalSprings_NmmPerRad??{}).length)){
     const strains=tee.runIds.map(run=>strain(project,members.get(run),tempSlot,installationK));
     if(strains.length!==2||Math.abs(strains[0]-strains[1])>1e-12)throw Error('Tee run thermal basis disagrees at '+tee.nodeId);
     meta.sourceTeeEnd={...tee,runFreeThermalStrain:strains[0]};
     if(project.includeRigidTeeLoad){
       const full=length(member.startMm,member.endMm),arm=Math.hypot(...tee.offsetMm);
       if(!(full>arm&&arm>=0&&meta.massKg>=0))throw Error('Tee branch geometry/weight mismatch at '+tee.nodeId);
       const rigidMass=meta.massKg*(arm/full);meta.massKg-=rigidMass;
       const F=built.acceleration.map(a=>a*rigidMass/1000),M=cross(tee.offsetMm.map(x=>x/2),F);
       [...F,...M].forEach((value,i)=>nodeLoadTerms.push({nodeId:tee.nodeId,dof:DOFS[i],mode:'ADD',value}));
     }
   }
   return {...s,meta};
 })};
 if(seen.size!==bends.size)throw Error('Not all declared BM3 elbows reached SA frame geometry: '+[...bends.keys()].filter(k=>!seen.has(k)).join(', ')+'; '+built.notes.filter(n=>n.includes('sharp corner')).join(' '));
 const mesh=preparePcdComponentMesh(geometry,built.baseSettings);
 const support=bindSupports(graph,mesh.geometry,basis,withHangers);
 if(reviewedTeeReceipt.length!==teeEdits.size)throw Error('Reviewed tee did not reach the solver model.');
 return {model,geometry,support,built,reducerReceipt:reducerReview.applied,role,stressRole,installF,reviewedTeeReceipt,codeTeeReceipt,appliedFrictionMultiplier:overrides.frictionMultipliers?.[caseNumber]??null,caseId:'BM3-L'+caseNumber,baseSettings:{...built.baseSettings,
    ...(bourdon!=='NONE'?{bourdonMode:bourdon}:{}),nodeOverrides:support.nodeOverrides,...bm3ContactSettings(support.contacts,caseNumber,overrides),nodeLoadTerms,thermalEnabled:tempSlot>0,elasticResidualTolerance:1e-5}};
}
export function solveBm3NativeCase(input){
 const run=runPcdSolver('piping-load-cases',{geometry:input.geometry,cases:[{id:input.caseId,kind:input.baseSettings.thermalEnabled?'OPERATING':'SUSTAINED',settings:{memberCaseOverrides:input.built.cases[0].settings?.memberCaseOverrides??{}}}],baseSettings:input.baseSettings});
 return run.results?.cases?.[input.caseId]?.frame??{status:'UNDEFINED',warnings:run.warnings};
}


export function bm3NativeEquilibriumLimit(frame){
 const kg=frame?.results?.totalMassKg;
 if(!Number.isFinite(kg)||kg<0)throw Error('Native SA frame did not disclose structural weight.');
 return Math.max(.01,1e-6*kg*9.80665);
}

// Report only factors emitted by the solved chords. Geometry-only values are
// identified separately and never used as substitutes for missing solved factors.
export function bm3CaseSif(edition,role,basis){
 if(!['B31_3_2018_APPENDIX_D','B31_3_2022_B31J_2017'].includes(edition)
   ||!['SUS','THERMAL_SUS_LABEL','OPE','CONTROL'].includes(role)||!basis)return null;
 const sustained=role==='SUS'||role==='THERMAL_SUS_LABEL';
 const indexed=edition==='B31_3_2018_APPENDIX_D'&&sustained;
 // Observed for the reviewed BM3 job profiles, not a global CAESAR default.
 const useMaximum=edition==='B31_3_2018_APPENDIX_D'&&!sustained;
 const row=useMaximum?basis.maximum:basis.p1;
 if(!row||![row.pressureMPa,row.inPlane,row.outOfPlane].every(Number.isFinite))return null;
 const multiplier=indexed?.75:1;
 return {category:sustained?'Sustained':'Operating',pressureBasis:useMaximum?'Highest declared':'P1',
  slot:useMaximum?basis.maximumSlot:1,pressureMPa:row.pressureMPa,multiplier,...(Number.isFinite(row.torsional)?{torsional:row.torsional}:{}),
  inPlane:Math.max(1,row.inPlane*multiplier),outOfPlane:Math.max(1,row.outOfPlane*multiplier)};
}

export function bm3SolvedBendFactors(geometry,frame,edition,role){
 const keys=['flexibilityInPlane','flexibilityOutOfPlane','sifInPlane','sifOutOfPlane'];
 const byParent=new Map();
 for(const result of Object.values(frame.results?.elementResults??{})){
  if(!byParent.has(result.sourceMemberId))byParent.set(result.sourceMemberId,[]);
  byParent.get(result.sourceMemberId).push(result.bendFactors);
 }
 return geometry.segments.flatMap(s=>{
  const bend=s.meta?.elbow;
  if(!bend?.sourceElbowId)return [];
  const witnesses=byParent.get(s.id)??[];
  const actual=Object.fromEntries(keys.map(key=>{
   const first=witnesses[0]?.[key];
   return [key,Number.isFinite(first)&&witnesses.every(f=>f?.[key]===first)?first:null];
  }));
  return [{owner:bend.sourceElbowId,node:String(bend.corner??'').replace(/^N:/u,''),
   pressureMPa:s.meta.pressure?.internalMPa??null,geometryK:bend.k??null,
   ...(s.meta.bm3ElbowStiffness?{elbowStiffness:s.meta.bm3ElbowStiffness}:{}),
   ...(s.meta.bm3SustainedIndexOverrides?{requestedSustainedIndices:s.meta.bm3SustainedIndexOverrides}:{}),
   flangedEnds:s.meta.sourceArcDiscretization?.flangedEnds??null,...(typeof s.meta.sourceArcDiscretization?.hasSourceInletStation==="boolean"?{hasSourceInletStation:s.meta.sourceArcDiscretization.hasSourceInletStation}:{}),caseSif:bm3CaseSif(edition,role,s.meta.sourceArcDiscretization?.caseSifBasis),chordCount:witnesses.length,...actual}];
 });
}

export async function runBm3SourceCaseReport({payload,project,caseNumber,expectedDigest,elbowSettings,reviewOverrides}){
 const {prepareSourceImport}=await import('../../core/geometry/adapters/prepareSourceImport.js');
 const graph=prepareSourceImport('uxml',payload);
 const input=prepareBm3NativeCase(graph,project,caseNumber,expectedDigest,elbowSettings,reviewOverrides),frame=solveBm3NativeCase(input);
 const residual=frame.results?.freeResidualMax;
 if(frame.status==='UNDEFINED'||frame.results?.contactConverged===false||!Number.isFinite(residual)||residual>bm3NativeEquilibriumLimit(frame)){
   throw Error('Native BM3 case is not in equilibrium. '+(frame.warnings?.at(-1)??''));
 }
 const weldoletSurfaces=Object.values(frame.results.elementResults).flatMap(r=>{
  const t=r.sourceTeeEnd;
  if(!['WELDOLET_SURFACE_ONLY','WELDOLET_DIRECTIONAL'].includes(t?.kind))return [];
  const i=t.end==='START'?0:6;
  const global=offset=>[0,1,2].map(j=>r.localAxes.reduce((v,a,k)=>v+a[j]*r.elasticEndForces[i+offset+k],0));
  return [{node:t.nodeId.replace(/^N:/u,''),member:r.sourceMemberId,sourcePointer:t.sourcePointer,
   offsetMm:Math.hypot(...t.offsetMm),elasticLengthMm:r.elasticLengthMm,flexibility:t.flexibility??null,flexibilityNote:t.flexibilityNote??null,
   springNmPerDeg:Object.fromEntries(Object.entries(t.rotationalSprings_NmmPerRad).map(([axis,v])=>[axis,v*Math.PI/180000])),force:global(0),moment:global(3).map(v=>v/1000)}];
 });
 const bendFactors=bm3SolvedBendFactors(input.geometry,frame,project.edition,input.role);
 const reviewInput={input,frame,project,bendFactors};
 const operatingStress=bm3OperatingReview(reviewInput);
 const sustainedStress={declared:bm3SustainedReview(reviewInput),comparison:project.mechanicalInputs.weldoletSifEvidence?.length?bm3SustainedReview({...reviewInput,comparison:true}):null};
 const contactStates=frame.results.contact?.records??Object.values(frame.results.contactResults??{});
 const kt=input.baseSettings.tangentialStiffnessNPerMm;
 const activeFrictionStiffnessContacts=kt==null?0:contactStates.filter(s=>
  s.active&&s.frictionLimitN>0&&s.tangentialStiffnessNPerMm===kt).length;
 const effectiveSettings={
  ...(input.reviewedTeeReceipt.length?{reviewedTees:input.reviewedTeeReceipt}:{}),
   ...(input.codeTeeReceipt.length?{codeTeeGeometry:input.codeTeeReceipt}:{}),
  ...(input.reducerReceipt.length?{reducers:input.reducerReceipt}:{}),
  ambientC:(input.installF-32)*5/9,
  bourdon:input.baseSettings.bourdonMode??'NONE',
  contacts:input.baseSettings.contacts.length,
  frictionMultiplier:input.appliedFrictionMultiplier,
  sourceFrictionalContacts:input.support.contacts.filter(c=>c.frictionCoefficient>0).length,
  tangentialStiffnessNPerMm:activeFrictionStiffnessContacts?kt:null,
  activeFrictionStiffnessContacts,
  frictionalContacts:input.baseSettings.contacts.filter(c=>c.frictionCoefficient>0).length,
 };
 const translations=Object.keys(graph.nodes).flatMap(node=>{
  if(!/^N:[1-9]\d*$/u.test(node))return [];
  const value=frame.results.nodeResults[input.support.native[node.slice(2)]??node]?.displacement?.slice(0,3);
  return value?.length===3&&value.every(Number.isFinite)?[{id:node.slice(2),value}]:[];
 });
 return {caseId:input.caseId,effectiveSettings,residual,translations,weldoletSurfaces,unmodeledWeldolets:project.mechanicalInputs.unmodeledWeldolets??[],bendFactors,sustainedStress,...(operatingStress?{operatingStress}:{}),rows:Object.entries(input.support.native).map(([station,id])=>{
  const r=frame.results.nodeResults[id]?.reaction;
  if(r?.length!==6||r.some(n=>!Number.isFinite(n)))throw Error('No valid reaction at '+station);
  const p=input.support.preload[station];
  return {station,force:r.slice(0,3).map((v,i)=>v+(p?.axis===i?p.force:0)),moment:r.slice(3).map(v=>v/1000)};
 })};
}
