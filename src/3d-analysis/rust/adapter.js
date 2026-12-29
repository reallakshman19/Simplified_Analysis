/** Read-only bridge from the current 3D Calc input contract to the cold-only Rust candidate.
 * Never mutate the store, UXML, material DB, reviewed restraints or legacy solver.
 */
import {build3DSimplifiedModelContract} from '../model/3dSimplifiedModelContract.js';
import {segmentMass} from '../solvers/segmentMass.js';
import {supportKind,DOF_KEYS} from '../model/supportPresets.js';
import {authoredMechanicsHolds,AUTHORED_MECHANICS_HOLD_MESSAGE} from '../store/authoredMechanicsHold.js';
import {buildPriorChordReference} from '../../vendors/cfdei-rust-v13/pipeStressChordReference.js';
import {canonicalPriorEvidenceJson} from '../../vendors/cfdei-rust-v13/pipeStressPriorEvidence.js';
import {validatePipeStressSpec} from '../../vendors/cfdei-rust-v13/pipeStressValidation.js';

export const ENGINE_SHA = '46feb9e3b564079a07b7225fc2e1b5e36e393c38541b4401518b9911ce239a4f';
export const ENGINE_COMMIT = '43b294b6f68701d4a57ef3a4f8a3b1e90f971440';
export const formulae=['W','W+H'];
export const POSITIVE_CLEARANCE_FRICTION_WARNING='Positive clearance + friction: stick reaction can depend on the accepted load-increment closure history. Report the actual schedule and compare like-for-like.';
export const digestBytes=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),x=>x.toString(16).padStart(2,'0')).join('');
export const digestText=s=>digestBytes(new TextEncoder().encode(s));
const finite=Number.isFinite, pos=x=>finite(x)&&x>0, nonneg=x=>finite(x)&&x>=0;
const vec=x=>Array.isArray(x)&&x.length===3&&x.every(finite);
const dist=(a,b)=>Math.hypot(...a.map((x,i)=>x-b[i]));
const close=(a,b)=>Math.abs(a-b)<=1e-7*Math.max(1,Math.abs(a),Math.abs(b));
const upper=x=>String(x??'').toUpperCase();
const xyz=['x','y','z'];
export const rotate=(v,axis)=>axis==='Y'?[...v]:[v[0],v[2],-v[1]||0];
export const unrotate=(v,axis)=>axis==='Y'?[...v]:[v[0],-v[2]||0,v[1]];
const asM=(v,axis)=>rotate(v,axis).map(x=>x/1000);
const dofIndex=(k,axis)=>axis==='Y'?DOF_KEYS.indexOf(k):({x:0,y:2,z:1,rx:3,ry:5,rz:4})[k];
const direction=(axis,vertical)=>rotate(xyz.map(k=>k===axis.toLowerCase()?1:0),vertical);
const insMass=(d,t,rho)=>Math.PI/4*((d+2*t)**2-d**2)*rho/1e6;
const blocked=(issues)=>({status:'HOLD',issues,spec:null});
const fingerprintFields=['nodes','segments','fittingData','params','verticalAxis','loadCases','weightDefaults','supportReviewReceipt','sketcherInput','savedSketcherInput','sourceOrientationReceipt','sourceImportSnapshot','sourceDiagnostics','archivedSourceSketch','sourceCustodyWitness','sourceCriticalHolds','sourceArchiveRequired','calcMethod','importDiagnostics','inputInvalidation','sketcherOutOfDate','compatibility','importPreview'];
export const changedColdInput=(a,b)=>a.analysisRevision!==b.analysisRevision||fingerprintFields.some(k=>a[k]!==b[k]);
export function selectColdInput(s){
  // Exact engineering bytes; omit view/UI state and legacy results.
  return JSON.parse(JSON.stringify(Object.fromEntries(fingerprintFields.filter(k=>s[k]!==undefined).map(k=>[k,s[k]]))));
}
export const coldInputText=s=>canonicalPriorEvidenceJson(selectColdInput(s));

/** The UI deliberately requests only W/W+H. No full operating load case is accepted. */
export function compileLiveColdReference(snapshot,{formula,poisson,evidenceRef},inputSha){
  const issues=[],issue=(kind,id,field,message)=>issues.push({kind,id,field,message});
  if(!formulae.includes(formula))issue('case',null,'formula','Only named cold W and W+H are supported. Thermal, pressure, occasional, modal and code checks are not evaluated.');
  if(!finite(poisson)||poisson<0||poisson>=0.5)issue('case',null,'poisson','Enter an explicit reviewed Poisson ratio between 0 and 0.5.');
  if(!evidenceRef?.trim())issue('case',null,'evidence','Enter a review reference for the cold material and support basis.');
  const axis=upper(snapshot.verticalAxis);
  if(!['Y','Z'].includes(axis))issue('case',null,'axis','Only explicit Y-up or Z-up geometry is supported.');
  // A native Calc project can be preview-only because its legacy installed
  // spring route requires k>0. This exact W+H route has a different physical
  // contract: k=0 with explicit reviewed H is load-only. Re-evaluate the same
  // authored mechanics checks with only that law exception; never clear the
  // legacy preview or allow an unrelated/source/stale hold through.
  const hOnlyLegacyPreview=formula==='W+H'&&snapshot.importPreview===true&&
    snapshot.inputInvalidation===AUTHORED_MECHANICS_HOLD_MESSAGE&&
    !snapshot.sourceImportSnapshot&&!snapshot.archivedSourceSketch?.document?.sourceModel&&
    !snapshot.sourceOrientationReceipt&&!snapshot.sourceCustodyWitness&&!snapshot.sourceArchiveRequired&&
    authoredMechanicsHolds(snapshot).length>0&&
    authoredMechanicsHolds(snapshot,{coldReferenceZeroRateH:true}).length===0;
  if(snapshot.sketcherOutOfDate||snapshot.compatibility?.mode==='preview'||
     ((snapshot.inputInvalidation||snapshot.importPreview)&&!hOnlyLegacyPreview))issue('case',null,'review','Source or review is stale/preview-only. Resolve with the existing Error Check and send the current Sketcher model to Calc.');
  // Imported engineering files retain source-owned mechanics. This first live adapter is deliberately
  // not the reviewed source-law translator; an archived prior receipt cannot clear this live HOLD.
  if(snapshot.sourceImportSnapshot||snapshot.archivedSourceSketch?.document?.sourceModel?.format||snapshot.sourceOrientationReceipt)
    issue('case',null,'importedSource','Active imported source mechanics are not fully projected by this bounded live adapter. Review source ownership in Engineering Error Check; full live-source projection remains unqualified. Exact prior benchmark replay is separate and does not clear this HOLD.');
  if(snapshot.supportReviewReceipt?.mappedStations>0&&snapshot.supportReviewReceipt.verticalAxis!==axis)issue('case',null,'review','Reviewed support up-axis differs from the current model.');
  if(snapshot.weightDefaults?.enabled)issue('case',null,'weightDefaults','Weight placeholders are enabled. Use the actual segment density, fluid and insulation fields before this reference run.');
  const diagnostics=snapshot.importDiagnostics??[];
  if(diagnostics.some(d=>upper(d.severity)==='ERROR'))issue('case',null,'sourceImport', 'Active import errors must be resolved with Error Check.');
  if(!pos(snapshot.params?.E_psi))issue('case',null,'E','Enter an explicit reviewed cold modulus in 3D Calc material settings.');
  if(snapshot.loadCases?.tangentialStiffnessNPerMm!=null||Object.keys(snapshot.loadCases?.frictionMultipliers??{}).length)issue('case',null,'contact','Per-case friction multipliers/tangential stiffness are not qualified by the exact-reference kernel.');
  if(Object.keys(snapshot.loadCases?.sourceMechanics??{}).length||Object.keys(snapshot.loadCases?.componentStiffnessChoices??{}).length)issue('case',null,'sourceMechanics','Source fitting/law overrides require the separate verified prior reference or a later mechanics qualification.');
  const rawNodes=snapshot.nodes??{},rawSegs=snapshot.segments??[];
  if(!Object.keys(rawNodes).length||!rawSegs.length)issue('case',null,'geometry','Load the active model first.');
  for(const [id,n] of Object.entries(rawNodes)){
    if(!vec(n.pos??[n.x,n.y,n.z]))issue('node',id,'coordinates','Coordinates must be explicit finite millimetres.');
    if(upper(n.type)==='ELBOW'&&!rawSegs.some(s=>upper(s.type??s.compType)==='ELBOW'&&(s.startNode===id||s.endNode===id)))issue('node',id,'elbow','Visual corner has no explicit physical elbow member/arc in the active Calc model. Use source review or separate archived reference.');
    if(n.imposedMovement_in&&Object.values(n.imposedMovement_in).some(v=>v!==0))issue('node',id,'movement','This reference does not represent active anchor movement. Review cold zero movement separately.');
  }
  const model=build3DSimplifiedModelContract({...snapshot,source:'sa-rust-live-reviewed-reference'});
  const nodeIds=Object.keys(model.nodes),nodesM=nodeIds.map(id=>asM(Object.values(model.nodes[id].point),axis));
  const lookup=new Map(nodeIds.map((id,i)=>[id,i])),memberIds=new Set();
  const elements=[],supports=[],supportIds=[],rigidBodies=[],mechanicalReferenceMaterialByElement={},memberMasses=[],mapping={nodeIds,supportIds,parentByElement:{},sourceMemberIds:[],axis,origin:'LIVE_MODEL'};
  const E=(snapshot.params?.E_psi??0)*6894.757293168;
  const materialNames=[...new Set(model.segments.filter(s=>!s.rigid).map(s=>s.pipe.material))];
  if(materialNames.length!==1)for(const seg of model.segments.filter(s=>!s.rigid))issue('member',seg.id,'material','Mixed material identifiers require explicit member-specific material authority; the live reference cannot apply global E/nu to a mixed model.');

  for(const s of model.segments){
    const id=s.id,a=lookup.get(s.startNode),b=lookup.get(s.endNode),t=s.type,raw=s.raw??{},L=a!=null&&b!=null?dist(nodesM[a],nodesM[b]):0;
    if(memberIds.has(id)||!raw.id||a==null||b==null||a===b||!(L>=1e-6)){issue('member',id,'topology','Duplicate/missing member identity, missing port or zero-length member. Use TopoFix / Error Check.');continue;}
    memberIds.add(id);mapping.sourceMemberIds.push(id);
    const od=s.pipe.od_mm,wall=s.pipe.wall_mm,rho=s.pipe.materialDensity_kg_m3,fluid=s.contents.fluidDensity_kg_m3,ins=s.insulation.thickness_mm,insRho=s.insulation.density_kg_m3;
    const reviewedInsDensity=ins===0?0:insRho;
    if(!pos(od)||!pos(wall)||wall*2>=od||!pos(rho)||!nonneg(fluid)||!nonneg(ins)||!nonneg(reviewedInsDensity)){issue('member',id,'section/mass','Explicit OD, wall, metal density, fluid density (zero allowed) and insulation thickness/density required. No weight defaults substituted.');continue;}
    if(s.pipe.material==='UNSPECIFIED'){issue('member',id,'material','Identify the member material.');continue;}
    const props=raw.rawProperties??raw.properties??{};
    const directElastic=['modulusMPa','E_MPa','E_psi','youngsModulusPa','shearModulusMPa','G_MPa','poisson','poissonsRatio','sourceMaterial','materialOverride','explicitModulusOverride'];
    if(directElastic.some(k=>raw[k]!=null||raw.pipe?.[k]!=null||props[k]!=null||props.pipe?.[k]!=null||props.material?.[k]!=null)){
      issue('member',id,'elasticMaterial','Member-specific elastic/material authority is present and cannot be replaced by global E/nu; review through the exact archived source path or await live per-member mapping.');continue;
    }
    if(raw.sectionWallFactor!=null&&raw.sectionWallFactor!==1||raw.sectionWallBasis||s.componentStiffness||s.sourceStiffness||s.sourceReducer||
      raw.rawProperties?.sourceTeeEnd||raw.sourceTeeEnd||raw.componentRefs?.length||raw.rawProperties?.sourceReducer||raw.rawProperties?.sourceStiffness){issue('member',id,'sourceMechanics','Unqualified source fitting, stiffness, wall transformation or attached component. Do not replace with a plain pipe.');continue;}
    const component=s.component?.componentWeight_kg;
    if(s.rigid){
      const f=raw.massCenterFraction,offset=raw.massCenterOffsetMm;
      if(!s.component?.weightIncludesBody||!nonneg(component)||!nonneg(f)||f>1||!vec(offset)||!close(s.materialLength_mm/1000,L)){
        issue('member',id,'rigid','Rigid body requires explicit full-body mass, source COG fraction/offset and exact length; no midpoint or elastic replacement inferred.');continue;
      }
      const m=segmentMass(s);
      if(m.incomplete){issue('member',id,'mass','Rigid body mass basis incomplete.');continue;}
      rigidBodies.push({id,startNode:a,endNode:b,massKg:m.knownMass_kg,cogM:nodesM[a].map((x,i)=>x+(nodesM[b][i]-x)*f+asM(offset,axis)[i]),zeroThermalStrainReviewed:true,evidenceRef:inputSha});memberMasses.push({id,massKg:m.knownMass_kg});continue;
    }
    if(s.component?.weightIncludesBody||component>0){issue('member',id,'componentMass','Separate component mass is unsupported on flexible member. Review rigid ownership.');continue;}
    const addElement=(e,parent=id)=>{elements.push(e);mapping.parentByElement[e.id]=parent;mechanicalReferenceMaterialByElement[e.id]={youngsModulusPa:E,poissonsRatio:poisson,metalDensityKgM3:rho};};
    const core={id,startNode:a,endNode:b,outerDiameterMm:od,wallThicknessMm:wall,fittingKind:'straight',pressurePa:0,deltaTempC:0,fluidDensityKgM3:fluid,insulationMassKgM:insMass(od,ins,reviewedInsDensity)};
    if(t==='PIPE'&&!raw.arc&&!s.reducerOutlet){
      if(!close(s.materialLength_mm/1000,L)){issue('member',id,'length','Physical length disagrees with exact port chord.');continue;}
      addElement(core);
    }else if(t==='REDUCER'&&s.reducerOutlet&&raw.concentric===true){
      const d2=s.reducerOutlet.od_mm,t2=s.reducerOutlet.wall_mm;
      if(!pos(d2)||!pos(t2)||2*t2>=d2||!close(s.materialLength_mm/1000,L)){issue('member',id,'taper','Explicit concentric taper port sections and length required.');continue;}
      addElement({...core,fittingKind:'reducer',physicalTaper:{endOuterDiameterMm:d2,endWallThicknessMm:t2,concentric:true,sifInPlane:1,sifOutOfPlane:1,endInsulationMassKgM:insMass(d2,ins,reviewedInsDensity)}});
    }else if(t==='ELBOW'&&raw.arc&&raw.bendingFlexibility===1&&raw.bendingStressFactor===1){
      try{
        const mesh=buildPriorChordReference({id,startNodeId:s.startNode,endNodeId:s.endNode,startM:nodesM[a],endM:nodesM[b],centerM:asM(raw.arc.centerMm,axis),normal:rotate(raw.arc.normal,axis),sweepRad:raw.arc.sweepRad,maxAngleDeg:5});
        if(!close(s.materialLength_mm/1000,mesh.physicalLengthM))throw Error('Physical elbow length disagrees with source sweep/radius.');
        for(const n of mesh.nodes.slice(1,-1)){if(lookup.has(n.id))throw Error('Duplicate generated node.');lookup.set(n.id,nodesM.length);nodeIds.push(n.id);nodesM.push(n.positionM);}
        for(const c of mesh.members)addElement({...core,id:c.id,startNode:lookup.get(c.startNodeId),endNode:lookup.get(c.endNodeId),sourceChord:{sourceMemberId:id,startStationM:c.startStationM,endStationM:c.endStationM,physicalLengthM:c.physicalLengthM}});
      }catch(e){issue('member',id,'arc',e.message);continue;}
    }else{issue('member',id,'fitting','Only straight, explicitly reviewed unit-factor chord arcs, explicit concentric tapers and explicit rigid bodies are in scope. Other fittings are HOLD.');continue;}
    const m=segmentMass(s);
    if(m.incomplete)issue('member',id,'mass','Mass terms unresolved: '+m.missingMassTerms.join(', '));
    else memberMasses.push({id,massKg:m.knownMass_kg});
  }
  const supportKeys=new Set();
  const append=(id,s)=>{if(supportKeys.has(id))throw Error('Duplicate support identity '+id);supportKeys.add(id);supportIds.push(id);supports.push(s);};
  for(const s of model.supports){
    const id=s.id,n=lookup.get(s.nodeId),kind=supportKind(s.type),sraw=s.raw?.raw??s.raw??{},v=axis.toLowerCase();
    if(n==null||!kind){issue('node',s.nodeId,'support','Unknown support node or type.');continue;}
    if(sraw.rawProperties?.sourceSupportEvidence||sraw.rawProperties?.sketcherSourceMeta?.sourceSupportEvidence||sraw.sourceSupportEvidence||sraw.sourceLaws||sraw.rawProperties?.sourceLaws||sraw.normalStiffnessNPerMm!=null||sraw.gapPositive_mm!=null||sraw.gapNegative_mm!=null){issue('node',s.nodeId,'supportLaw','Source support evidence requires separate exact reviewed prior or signed law projection; no simplified assignment inferred.');continue;}
    const held=new Set(DOF_KEYS.filter(k=>s.restraint[k]===true));
    try{
      if(kind==='anchor'){
        if(Object.keys(s.anchorSpringRates??{}).length||held.size!==6)throw Error('Flexible or partially held anchor: unsupported exact law.');
        append(id,{kind:'anchor',nodeIndex:n});continue;
      }
      if(kind==='spring'){
        if(!nonneg(s.spring_N_per_mm)||!nonneg(s.spring_preload_N))throw Error('Enter nonnegative installed load and spring rate explicitly.');
        append(id,{kind:'spring_hanger',nodeIndex:n,coldLoadN:formula==='W+H'?s.spring_preload_N:0,springRateNm:s.spring_N_per_mm*1000});held.delete(v);
      }else if(held.has(v)||s.bilateralVerticalAxis){
        const normalAxis=(s.bilateralVerticalAxis??axis).toLowerCase(),mu=snapshot.loadCases?.includeFriction===false?0:s.frictionFactor;
        if(!nonneg(s.gap_mm)||!nonneg(mu)||s.bilateralVerticalAxis&&s.gap_mm!==0)throw Error('Review explicit nonnegative gap/friction and zero gap for bilateral normal.');
        if(!held.has(normalAxis))throw Error('Normal restraint direction does not match reviewed fixed flags.');
        append(id,{kind:'normal_constraint',nodeIndex:n,direction:direction(normalAxis,axis),gapM:s.gap_mm/1000,bilateral:Boolean(s.bilateralVerticalAxis),frictionMu:mu});held.delete(normalAxis);
      }
      for(const k of held)append(id+':'+k,{kind:'fixed_dof',nodeIndex:n,dof:dofIndex(k,axis)});
    }catch(e){issue('node',s.nodeId,'support',e.message);}
  }
  if(issues.length)return blocked(issues);
  const first=mechanicalReferenceMaterialByElement[elements[0]?.id];
  if(!first)return blocked([{kind:'case',id:null,field:'material',message:'At least one flexible segment is required.'}]);
  const spec={name:'SA reviewed active cold reference',referenceCase:{id:'SA-'+formula,formula,authority:'OWNER_BENCHMARK_REFERENCE',evidenceRef:'Live input SHA-256 '+inputSha+'; '+evidenceRef.trim(),verified:true,beamTheory:'EULER_BERNOULLI_SOURCE_REFERENCE',precisionMethod:'DOUBLE_DOUBLE_SPARSE_REFERENCE'},supportStabilityProfile:'EXACT_NORMAL_REFERENCE',nodesM,elements,supports,rigidBodies,mechanicalReferenceMaterialByElement,...first,reviewedSource:{networkId:'sa-live:'+inputSha,nodeIds,supportRecordIds:supportIds}};
  try{validatePipeStressSpec(spec);}catch(e){return blocked([{kind:'case',id:null,field:'topology/law',message:e.message}]);}
  return {status:'READY',issues:[],spec,mapping,massKg:memberMasses.reduce((a,m)=>a+m.massKg,0),memberMasses,warnings:[...(supports.some(s=>s.kind==='normal_constraint'&&s.gapM>0&&s.frictionMu>0)?[POSITIVE_CLEARANCE_FRICTION_WARNING]:[]),...(hOnlyLegacyPreview?['Legacy installed-spring preview is retained. Explicit zero-rate H is an applied load in this separate W+H reference only; no legacy result or source release is authorized.']:[]),'Cold mechanical nominal-wall, Euler–Bernoulli reference only; no B31.3 code assessment, thermal, pressure, occasional, modal or allowance claim.','Single identified flexible-member material only; the explicitly reviewed global cold modulus and Poisson ratio apply. Mixed or member-specific material authority is held.']};
}
