import {branchEndGeometry,compileBranchEnd} from './branchEndCondition.js';
import {bourdonBendLoad} from './bourdonBendOpening.js';
import {auditGlobalWrench} from './wrenchAudit.js';
import {prepareElasticResidual} from './elasticResidual.js';
import {pressureActionOwnership} from './pressureActionOwnership.js';
import {prepareFrameCase,prepareContactContinuation,finishFrameCase} from './frameCaseInputs.js';
import {recoverAchievedLoadStage} from './achievedLoadStage.js';
import {projectContactResults,projectRigidLinkResults} from './supportResultProjection.js';
import {projectFrameResults} from './projectFrameResults.js';
import {memberDistributedLoads} from './memberDistributedLoads.js';
import {normalizeMomentKeys,partitionNodeLoadTerms,applyNodeLoadTerms} from './nodalLoads.js';
import {evaluateResponseSpectrum} from './responseSpectrum.js';
import {distributedWindLoad} from './windLoads.js';
import {beamConsistentMass,addPointMass,solveFrameModes} from './modalAnalysis.js';
import {assembleJunctions,recoverJunctions} from './junctionMechanics.js';
import { prepareComponentMesh } from './componentMesh.js';
import { isRigid,rigidWeight,solveRigidReduced,appendExplicitRigidLinks } from './rigidLinks.js';
import { GRAVITY_MM_S2, UNIT_CONTRACTS } from '../units.js';
import { addSparse, sparseMatrix } from './sparseLdl.js';
import { axesTransform3d, cross, dot, localConsistentLoads, sourceElasticStiffness, matMul, matrix, mv, resolveSegmentMechanics, transpose, zeros } from './stiffness3d.js';
import { recoverFrameMembers } from './frameMemberResults.js';
import { resolvePressureThrusts } from './pressureThrust.js';
import {DOF_KEYS,modelRestraint as restraintOf} from './supportPresets.js';
function solvePreparedSpatialFrame(geometry, settings = {}) {
  const warnings = ['Linear elastic 3D frame (Euler-Bernoulli unless source shear is selected); contact/friction is quasi-static (single increment or explicitly selected load path); no piping code stress checks.'];
  const nodes = geometry.nodes || [];
  const segments = geometry.segments || [];
  const index = new Map(nodes.map((n, i) => [n.id, i]));
  const loadTerms=partitionNodeLoadTerms(settings.nodeLoadTerms??[],index),termsByNode=new Map();for(const t of loadTerms.terms){if(!termsByNode.has(t.nodeId))termsByNode.set(t.nodeId,[]);termsByNode.get(t.nodeId).push(t);}
  warnings.push(...loadTerms.warnings);
  const mf=settings.caseMechanicalFactor??1,tf=settings.caseThermalFactor??1;
  if(!Number.isFinite(mf)||mf<0||!Number.isFinite(tf))throw Error('Invalid load factors.');
  const acceleration=settings.accelerationMmS2??[0,0,-GRAVITY_MM_S2],g=Array.isArray(acceleration)?acceleration.map(v=>v*mf):acceleration;
  if(!Array.isArray(g)||g.length!==3||!g.every(Number.isFinite))throw Error('Acceleration needs three finite signed components.');
  const nd = 6 * nodes.length;
  const useSparse = settings.linearSolver === 'sparse' || (settings.linearSolver !== 'dense' && nd >= (settings.sparseThresholdDof ?? 180));
  const K = useSparse ? sparseMatrix(nd) : matrix(nd);
  const modalOptions=settings.modalAnalysis===true?{}:settings.modalAnalysis;
  const modalPhysicalLimit=modalOptions?.maxPhysicalDof??Infinity;
  const M=modalOptions&&nd<=modalPhysicalLimit?sparseMatrix(nd):null;
  const rhs = zeros(nd);
  const mechanical = zeros(nd);
  let fixed = new Map();
  const spring = zeros(nd);
  const els = [],rigids=[],rigidMass={};let incompleteWind=false,incompletePressure=false;const missingThermalMembers=[];
  let massKg = 0;
  const thrust = resolvePressureThrusts(settings,index,3,settings.pressureGeometry??geometry);
  warnings.push(...thrust.warnings);
  const pressureOwnership=pressureActionOwnership(settings.pressureGeometry??geometry,thrust.records,settings,settings.physicalMeshMap);
  const memberSettings={...settings,pressureActionOwnership:pressureOwnership};

  for (const s of segments) {
    const ia = index.get(s.startNodeId);
    const ib = index.get(s.endNodeId);
    const a = nodes[ia];
    const b = nodes[ib];
    const delta = [b.x - a.x, b.y - a.y, b.z - a.z];
    const L = Math.hypot(...delta);
    if(isRigid(s)){
      if((s.meta?.wind??settings.wind)?.enabled!==false&&(s.meta?.wind??settings.wind)){warnings.push(s.id+': rigid component wind area and COG loads not represented.');incompleteWind=true;}
      const m=rigidWeight(s,a,b,g,settings);if(M){addPointMass(M,6*ib,m.totalKg,s.meta?.inertiaKgMm2??[0,0,0],m.centerMm.map((v,i)=>v-[b.x,b.y,b.z][i]),true);if(m.totalKg>0&&!s.meta?.inertiaKgMm2)warnings.push(s.id+': rigid COG point mass only; rotational inertia unavailable.');}rigids.push(s);rigidMass[s.id]=m;massKg+=m.totalKg;warnings.push(...m.warnings);
      [...m.force,...m.moment].forEach((v,j)=>{rhs[6*ib+j]+=v;mechanical[6*ib+j]+=v;});continue;
    }
    const branch=branchEndGeometry(s,delta),elasticLength=branch?.length??L;
    const mech = resolveSegmentMechanics(s, elasticLength, memberSettings);
    if(mech.missingThermal)missingThermalMembers.push(s.id);
    if(s.type==='REDUCER')warnings.push(s.id+': tapered stiffness and nonuniform loading integrated using force-based section flexibility; local beam section stress (not shell stress).');
    warnings.push(...mech.materialWarnings.map(message => `${s.id}: ${message}`),...mech.pressureWarnings.map(w=>s.id+': '+w));incompletePressure ||= mech.pressureIncomplete;
    const { R, T } = axesTransform3d(delta,branch?.planeNormal??s.meta?.localPlaneNormal);
    const TT = transpose(T);
    let kl = sourceElasticStiffness(s, elasticLength, mech);
    massKg += mech.mass.totalKg;

    const wind=distributedWindLoad(s,delta,settings);warnings.push(...wind.warnings);incompleteWind ||= wind.incomplete===true;
    const q = mv(R, g.map((v,i) => (v * mech.mass.totalKg) / (1000 * elasticLength)+mf*wind.globalNPerMm[i]));
    const variation=[0,1,2].map(i=>mech.mass.massVariationKg.map((v,j)=>mv(R,g)[i]*v/(1000*elasticLength)+(j===0?mf*mv(R,wind.globalVariationNPerMm??[0,0,0])[i]:0)));
    const baseDistributed=memberDistributedLoads(elasticLength,q,variation,mech);
    const opening=bourdonBendLoad(s,mech,R,kl);
    if(opening.warning){warnings.push(s.id+': '+opening.warning);incompletePressure=true;}
    const skipArcExtension=opening.applied||(settings.bourdonMode==='TRANSLATION'&&s.meta?.localPlaneNormal&&s.meta?.elbow?.sourceElbowId&&mech.pressure?.axialBasis==='CLOSED_END_EXTENSION');
    if(skipArcExtension){
      mech.pressureStrain=0;mech.strain=mech.thermalStrain;
      mech.pressure={...mech.pressure,extensionStrain:0,bendPressureResponse:opening.applied?'BOURDON_OPENING':'NO_AXIAL_STRAIN_ON_ARC'};
    }
    const distributed=opening.applied?baseDistributed.map((v,i)=>v+opening.load[i]):baseDistributed;
    let pl=distributed.map((v,i)=>v+(i===0?-mech.EA*mech.strain:i===6?mech.EA*mech.strain:0));
    let mechanicalLocal=distributed.map((v,i)=>v+(i===0?-mech.EA*mech.pressureStrain:i===6?mech.EA*mech.pressureStrain:0));
    let endCondition=null;
    if(branch){
      // The source profile binds equal run/branch interval strain. No thermal
      // motion is imposed at the tee surface in a cold case.
      const declaredRun=branch.d.runFreeThermalStrain;
      const runStrain=Number.isFinite(declaredRun)
        ? (memberSettings.thermalEnabled===false?0:declaredRun*(memberSettings.caseThermalFactor??1))
        : mech.thermalStrain;
      endCondition=compileBranchEnd(branch,kl,mechanicalLocal,pl,runStrain);
      ({kl,pl,pm:mechanicalLocal}=endCondition);
    }
    const kg=matMul(matMul(TT,kl),T);
    const pg=mv(TT,pl),pm=mv(TT,mechanicalLocal);
    const ix = [...Array.from({ length: 6 }, (_, i) => 6 * ia + i), ...Array.from({ length: 6 }, (_, i) => 6 * ib + i)];
    if(M){const nom=mech.sec.nominalSection,ml=beamConsistentMass(L,mech.mass.totalKg,nom.polarInertia/nom.area),mg=matMul(matMul(TT,ml),T);for(let i=0;i<12;i++)for(let j=0;j<12;j++)addSparse(M,ix[i],ix[j],mg[i][j]);if(s.type==='REDUCER')warnings.push(s.id+': modal mass uses uniformly distributed equivalent tapered mass.');}
    for (let i = 0; i < 12; i += 1) {
      rhs[ix[i]] += pg[i];
      mechanical[ix[i]] += pm[i];
      for (let j = 0; j < 12; j += 1) {
        if (useSparse) addSparse(K, ix[i], ix[j], kg[i][j]);
        else K[ix[i]][ix[j]] += kg[i][j];
      }
    }
    els.push({ s, ix, T, kl, pl, L, endCondition,mechanicalLocal, sec: mech.sec, mass: mech.mass, E: mech.E, G: mech.G, strain: mech.strain,bourdonApplied:opening.applied,pressure:mech.pressure,pressureStrain:mech.pressureStrain,thermalStrain:mech.thermalStrain, flex: mech.flex, propertyTrace:mech.trace,materialBasis: mech.materialBasis,modulusBasis:mech.modulusBasis,expansionBasis:mech.expansionBasis,resolvedStrain:mech.resolvedStrain, distributed: q,variation,distributedNodal:distributed });
  }

  // If any required strain is unknown, solve one explicitly mechanical-only state, not a fictitious mixed thermal state.
  if(missingThermalMembers.length){warnings.push('Thermal loading omitted from entire mechanical-only solution; missing strain on '+missingThermalMembers.join(', '));for(const e of els){const next=e.mechanicalLocal,diff=mv(transpose(e.T),next.map((v,i)=>v-e.pl[i]));e.ix.forEach((d,i)=>rhs[d]+=diff[i]);e.pl=next;e.strain=e.pressureStrain;e.thermalStrain=0;}}
  const junctions=assembleJunctions(geometry,index,K,useSparse,addSparse);warnings.push(...junctions.warnings);
  nodes.forEach((n, i) => {
    const meta = n.meta || {};
    const o = settings.nodeOverrides?.[n.id] || {};
    const r = restraintOf(n);
    const loads=applyNodeLoadTerms(normalizeMomentKeys(settings.includeNodeLoads===false?{}:meta.loads,o.loads),n.id,termsByNode.get(n.id)??[]);
    const springs = { ...(meta.springs || {}), ...(o.springs || {}) };
    const movement = settings.includeMovements===false?{}:{ ...(meta.movement || {}), ...(o.movement || {}) };
    const nodeMass = o.massKg ?? meta.massKg ?? 0;
    const pointMasses=meta.componentPointMasses??[],pointWrench=zeros(6);
    for(const p of pointMasses){const force=g.map(v=>v*p.massKg/1000),moment=cross(p.offsetMm,force);if(![p.massKg,...p.offsetMm].every(Number.isFinite)||p.massKg<0)throw Error('Invalid physical point mass '+p.id);massKg+=p.massKg;[...force,...moment].forEach((v,j)=>pointWrench[j]+=v);if(M)addPointMass(M,6*i,p.massKg,p.inertiaKgMm2,p.offsetMm,true);}
    if(!Number.isFinite(nodeMass)||nodeMass<0)throw Error('Invalid nodal mass on '+n.id);
    massKg += nodeMass;
    if(M)addPointMass(M,6*i,nodeMass,o.inertiaKgMm2??meta.inertiaKgMm2??[0,0,0],[0,0,0],true);

    DOF_KEYS.forEach((key, j) => {
      const d = 6 * i + j;
      const f = pointWrench[j] + mf*(loads[key] ?? 0) + (j < 3 ? (nodeMass * g[j]) / 1000 + (thrust.loads.get(n.id)?.[j] ?? 0) : (thrust.moments.get(n.id)?.[j-3]??0));
      rhs[d] += f;
      mechanical[d] += f;
      spring[d] = springs[key] ?? 0;
      if(!Number.isFinite(spring[d])||spring[d]<0||!Number.isFinite(f))throw Error('Invalid nodal load or spring on '+n.id);
      if(movement[key]!=null&&!Number.isFinite(movement[key]))throw Error('Invalid imposed movement on '+n.id);
      if ((o.restraint?.[key] ?? r[key]) === true || movement[key] != null) {
        fixed.set(d,mf*(movement[key]??0));
      }
    });
  });

  const explicit=appendExplicitRigidLinks(rigids,nodes,settings.rigidLinks??geometry.rigidLinks??[]);warnings.push(...explicit.warnings);
  const solveSettings={...settings,constraints:(settings.constraints??[]).map(c=>({...c,value:(c.value??0)*mf}))};
  // Refine only the verified linear beam path. Contact, kinematic links,
  // junctions and dynamics keep their original operators and solver paths.
  const refine=Number.isFinite(settings.elasticResidualTolerance)&&settings.elasticResidualTolerance>0&&
    !explicit.links.length&&!junctions.elements.length&&!modalOptions&&!settings.responseSpectrum&&els.length>0
    ?prepareElasticResidual(els):null;
  const solved=solveRigidReduced({K,rhs,fixed,spring,nodes,settings:solveSettings,useSparse,rigids:explicit.links,mechanical,refine});
  const {u,free,reactions:supportReaction,residual:freeResidualMax,contact}=solved;
  const achieved=recoverAchievedLoadStage({contact,els,rigidMass,thrust,rhs,mechanical,settings,geometry,index,mf,tf});
  fixed=solved.fixed;
  warnings.push(...contact.warnings);
  // Active compliant contacts contribute their exact tangent stiffness to modes.
  let modalK=K;
  if(M&&solved.contactTangentRows?.length){modalK=K.map(row=>useSparse?new Map(row):[...row]);for(const e of solved.contactTangentRows)for(const [a,v] of e.row)for(const [b,w] of e.row){if(useSparse)addSparse(modalK,a,b,e.stiffness*v*w);else modalK[a][b]+=e.stiffness*v*w;}}
  const modal=modalOptions?(M&&solved.modalBasis?solveFrameModes({K:modalK,M,spring,useSparse,massSparse:true,basis:solved.modalBasis,nodes,contact,options:modalOptions}):{status:'PARTIAL',modes:[],warnings:['Modal physical DOF limit exceeded or constraint basis unavailable; static solution retained.']}):null;
  const spectrum=settings.responseSpectrum?evaluateResponseSpectrum({modal,nodes,elements:els,spectrum:settings.responseSpectrum}):null;
  const junctionResults=recoverJunctions(junctions.elements,u);
  const workDone=contact.records.reduce((sum,c)=>sum+(c.normalSpringEnergyNmm??0),0)+Object.values(junctionResults).reduce((s,j)=>s+j.energyNmm,0)+els.reduce((total,e)=>{const local=mv(e.T,e.ix.map(i=>u[i])),elastic=dot(local,mv(e.kl,local))/2;
    const EA=e.kl[0][0]*e.L,thermal=EA*e.strain*(local[6]-local[0]),initial=EA*e.strain*e.strain*e.L/2;
    return total+elastic-thermal+initial;},0)+spring.reduce((s,k,i)=>s+k*u[i]*u[i]/2,0);
  const contactsByNode=new Map();for(const c of contact.records){if(!contactsByNode.has(c.nodeId))contactsByNode.set(c.nodeId,[]);contactsByNode.get(c.nodeId).push(c);}
  const nodeResults = Object.fromEntries(nodes.map((n, i) => [n.id, {
    pointMm:[n.x,n.y,n.z],displacement: u.slice(6 * i, 6 * i + 6),
    reaction: supportReaction.slice(6 * i, 6 * i + 6),
    fixed: DOF_KEYS.filter((_, j) => fixed.has(6 * i + j)),
    auxiliarySupport:n.meta?.auxiliarySupport??null,
    springs: spring.slice(6 * i, 6 * i + 6),
    contacts:contactsByNode.get(n.id)??[],
  }]));

  const elementResults=recoverFrameMembers(els,u,settings,solved.physicalEnds);
  const contactProjection=projectContactResults(contact.records);

  const balance = [0, 0, 0, 0, 0, 0];
  nodes.forEach((n, i) => {
    const f = achieved.mechanical.slice(6 * i, 6 * i + 3).map((v, j) => v + supportReaction[6 * i + j]);
    const mom = cross([n.x, n.y, n.z], f);
    for (let j = 0; j < 3; j += 1) {
      balance[j] += f[j];
      balance[j + 3] += mom[j] + achieved.mechanical[6 * i + j + 3] + supportReaction[6 * i + j + 3];
    }
  });

  const equilibriumWrench=auditGlobalWrench(nodes,achieved.mechanical,supportReaction);
  const maxLoad = achieved.rhs.reduce((m, v) => Math.max(m, Math.abs(v)), 1);
  return {
    methodId: 'SPATIAL_LINEAR_ELASTIC_FRAME',
    engineeringLevel: 'LINEAR_ELASTIC_FRAME',
    unitSystem: UNIT_CONTRACTS.METRIC_FRAME,
    status: explicit.warnings.length || loadTerms.warnings.length || missingThermalMembers.length || incompleteWind || incompletePressure || thrust.warnings.length || !contact.converged || Object.values(rigidMass).some(m=>m.steelKg==null) ? 'PARTIAL' : 'CALCULATED',
    workDone, strainEnergyNmm:workDone,
    loadScale: Math.max(maxLoad, massKg * 9.81, 1),
    residualMetrics: { freeResidualMax, globalEquilibrium: balance,contact:contactProjection.residual },
    warnings: [...new Set(warnings)],
    formulaIds: ['EULER_BERNOULLI_3D_12X12', 'SCALED_MIN_DEGREE_LDL', 'VON_MISES_SECTION_RECOVERY'],
    results: {
      nodeResults, elementResults,junctionResults,modal,spectrum,totalMassKg: massKg,thermalLoadBasis:missingThermalMembers.length?'MECHANICAL_ONLY_MISSING_THERMAL':settings.thermalEnabled===false?'THERMAL_DISABLED':'THERMAL_INCLUDED',missingThermalMembers,
      freeResidualMax, globalEquilibrium: balance,equilibriumWrench,
      ...(solved.refinement?{elasticResidualRefinement:solved.refinement}:{}),
      pressureThrusts: achieved.thrustRecords, contact,contactResults:contactProjection.results,contactSpringEnergyNmm:contactProjection.springEnergyNmm,rigidLinkResults:projectRigidLinkResults(solved.rigidResults??{},nodeResults,explicit.links),contactConverged:contact.converged,contactHistory:contact.history??null,caseMechanicalFactor:achieved.mf,caseThermalFactor:achieved.tf,constraintReactions:solved.constraintReactions??{},rigidResults:Object.fromEntries(Object.entries(solved.rigidResults??{}).map(([id,r])=>[id,{...r,mass:rigidMass[id]??null,kinematicOnly:!Object.hasOwn(rigidMass,id)}])),strainEnergyNmm:workDone,
      unappliedNodeLoadTerms:loadTerms.unapplied,
      freeDof: free.length, totalDof: nd, solverStatistics: solved.statistics,
    },
  };
}

export function solveSpatialFrameKernel(geometry,settings={}){
 // Preserve explicit factor overrides, but honour the existing direct load-case contract.
 // This is input normalization, not a new analysis method.
 settings={...settings,
  factorCacheSize:settings.factorCacheSize??settings.factorizationCacheSize,
  caseMechanicalFactor:settings.caseMechanicalFactor??(settings.loadCase==='THERMAL_ONLY'?0:1),
  caseThermalFactor:settings.caseThermalFactor??(settings.loadCase==='MECHANICAL_ONLY'?0:1)};
 const source=prepareFrameCase(geometry,settings),prepared=prepareComponentMesh(source.geometry,settings),continuation=prepareContactContinuation(prepared.geometry,settings);
 const out=solvePreparedSpatialFrame(prepared.geometry,{...continuation.settings,pressureGeometry:prepared.pressureGeometry,physicalMeshMap:prepared.map});
 projectFrameResults(out,prepared,geometry,settings);
 return finishFrameCase(out,source,continuation);
}
