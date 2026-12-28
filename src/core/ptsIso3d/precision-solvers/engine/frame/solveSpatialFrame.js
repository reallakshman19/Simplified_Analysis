import {memberMatrices,assembleMemberContribution} from './memberCaseReuse.js';
import {nativeArcMatrices,nativeArcDistributed} from '../../../../../vendors/pts-iso3d/src/iso3d/solvers/engine/frame/nativeArcElement.js';
import {auditGlobalWrench} from '../../../../../vendors/pts-iso3d/src/iso3d/solvers/engine/frame/wrenchAudit.js'; import {compatibleThermalLift} from '../../../../../vendors/pts-iso3d/src/iso3d/solvers/engine/frame/compatibleThermalLift.js';
import {pressureActionOwnership} from '../../../../../vendors/pts-iso3d/src/iso3d/solvers/engine/frame/pressureActionOwnership.js';
import {prepareFrameCase,prepareContactContinuation,finishFrameCase} from '../../../../../vendors/pts-iso3d/src/iso3d/solvers/engine/frame/frameCaseInputs.js';
import {recoverAchievedLoadStage} from '../../../../../vendors/pts-iso3d/src/iso3d/solvers/engine/frame/achievedLoadStage.js';
import {projectContactResults,projectRigidLinkResults} from '../../../../../vendors/pts-iso3d/src/iso3d/solvers/engine/frame/supportResultProjection.js';
import {projectFrameResults} from '../../../../../vendors/pts-iso3d/src/iso3d/solvers/engine/frame/projectFrameResults.js';
import {memberDistributedLoads} from '../../../../../vendors/pts-iso3d/src/iso3d/solvers/engine/frame/memberDistributedLoads.js';
import {normalizeMomentKeys,partitionNodeLoadTerms,applyNodeLoadTerms} from '../../../../../vendors/pts-iso3d/src/iso3d/solvers/engine/frame/nodalLoads.js';
import {evaluateResponseSpectrum} from '../../../../../vendors/pts-iso3d/src/iso3d/solvers/engine/frame/responseSpectrum.js';
import {distributedWindLoad} from '../../../../../vendors/pts-iso3d/src/iso3d/solvers/engine/frame/windLoads.js';
import {beamConsistentMass,addPointMass,solveFrameModes} from './modalAnalysis.js';
import {assembleJunctions,recoverJunctions} from '../../../../../vendors/pts-iso3d/src/iso3d/solvers/engine/frame/junctionMechanics.js';
import { prepareComponentMesh } from '../../../../../vendors/pts-iso3d/src/iso3d/solvers/engine/frame/componentMesh.js';
import { isRigid,rigidWeight,appendExplicitRigidLinks } from './rigidLinks.js';
import {solveThermalSubsteps} from './contactSubsteps.js';
import { GRAVITY_MM_S2, UNIT_CONTRACTS } from '../../../../../vendors/pts-iso3d/src/iso3d/solvers/engine/units.js';
import { addSparse, sparseMatrix } from './sparseLdl.js';
import { cross, dot, matMul, matrix, mv, resolveSegmentMechanics, transpose, zeros } from '../../../../../vendors/pts-iso3d/src/iso3d/solvers/engine/frame/stiffness3d.js';
import { recoverFrameMembers } from './frameMemberResults.js';
import { resolvePressureThrusts } from '../../../../../vendors/pts-iso3d/src/iso3d/solvers/engine/frame/pressureThrust.js';
import {DOF_KEYS,modelRestraint as restraintOf} from '../../../../../vendors/pts-iso3d/src/iso3d/solvers/engine/frame/supportPresets.js';
function solvePreparedSpatialFrame(geometry, settings = {}, factorSession) {
  if(geometry.junctions?.length||settings.modalAnalysis||settings.profileExecution===true||settings.thermalEnabled!==false)throw Error('Precision cold-reference scope requires explicit mechanical-only beam geometry without junction or modal mechanisms.');
 
  const warnings = ['Linear elastic 3D Euler-Bernoulli members; contact/friction is quasi-static (single increment or explicitly selected load path); no piping code stress checks.'];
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
  const els = [],rigids=[],rigidMass={},incompletePressureElements=[];let incompleteWind=false,incompletePressure=false;const missingThermalMembers=[];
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
    const mech = resolveSegmentMechanics(s, L, memberSettings);
    if(mech.missingThermal)missingThermalMembers.push(s.id);
    if(s.type==='REDUCER')warnings.push(s.id+': tapered stiffness and nonuniform loading integrated using force-based section flexibility; local beam section stress (not shell stress).');
    warnings.push(...mech.materialWarnings.map(message => `${s.id}: ${message}`),...mech.pressureWarnings.map(w=>s.id+': '+w));incompletePressure ||= mech.pressureIncomplete;
    if(mech.pressureIncomplete)incompletePressureElements.push(s.meta?.sourceMemberId??s.id);
    const mat=s.meta?.nativeArc?nativeArcMatrices(s,a,b,delta,L,mech):memberMatrices(delta,s.meta?.localPlaneNormal,L,mech,factorSession?.memberReuse,settings),{R,T,TT,kl}=mat;
    massKg += mech.mass.totalKg;
    const wind=distributedWindLoad(s,delta,settings);warnings.push(...wind.warnings);incompleteWind ||= wind.incomplete===true;
    const q = mv(R, g.map((v,i) => (v * mech.mass.totalKg) / (1000 * L)+mf*wind.globalNPerMm[i]));
    const localG=mv(R,g),localWindVariation=mv(R,wind.globalVariationNPerMm??[0,0,0]);
    const variation=[0,1,2].map(i=>mech.mass.massVariationKg.map((v,j)=>localG[i]*v/(1000*L)+(j===0?mf*localWindVariation[i]:0)));
    const distributed=mat.native?nativeArcDistributed(mat.native,q):memberDistributedLoads(L,q,variation,mech);
    const eigenstrainNodal=mat.native?.eigenstrainNodal??zeros(12).map((_,i)=>i===0?-mech.EA:i===6?mech.EA:0);
    const pl=distributed.map((v,i)=>v+eigenstrainNodal[i]*mech.strain);
    const pg = mv(TT, pl);
    const pmLocal=distributed.map((v,i)=>v+eigenstrainNodal[i]*mech.pressureStrain),pm=mv(TT,pmLocal);
    const ix = [...Array.from({ length: 6 }, (_, i) => 6 * ia + i), ...Array.from({ length: 6 }, (_, i) => 6 * ib + i)];
    if(M){const nom=mech.sec.nominalSection,ml=beamConsistentMass(L,mech.mass.totalKg,nom.polarInertia/nom.area),mg=matMul(matMul(TT,ml),T);for(let i=0;i<12;i++)for(let j=0;j<12;j++)addSparse(M,ix[i],ix[j],mg[i][j]);if(s.type==='REDUCER')warnings.push(s.id+': modal mass uses uniformly distributed equivalent tapered mass.');}
    assembleMemberContribution({K,rhs,mechanical,ix,pg,pm,mat,useSparse,delta});
    els.push({ s, ix, T, kl, pl, L, native:mat.native,eigenstrainNodal,effectiveEIy:mech.directional?.EIy??mech.EI,effectiveEIz:mech.directional?.EIz??mech.EI,sec: mech.sec, mass: mech.mass, E: mech.E, G: mech.G, strain: mech.strain,pressure:mech.pressure,pressureStrain:mech.pressureStrain,thermalStrain:mech.thermalStrain, flex: mech.flex, propertyTrace:mech.trace,materialBasis: mech.materialBasis,modulusBasis:mech.modulusBasis,expansionBasis:mech.expansionBasis,resolvedStrain:mech.resolvedStrain, distributed: q,variation,distributedNodal:distributed,mechanicalNodal:mech.thermalStrain!==0?pmLocal:undefined,
      appliedFlexibility:mech.appliedFlexibility });
  }
  if(missingThermalMembers.length){warnings.push('Thermal loading omitted from entire mechanical-only solution; missing strain on '+missingThermalMembers.join(', '));for(const e of els){const next=e.distributedNodal.map((v,i)=>v+e.eigenstrainNodal[i]*e.pressureStrain),diff=mv(transpose(e.T),next.map((v,i)=>v-e.pl[i]));e.ix.forEach((d,i)=>rhs[d]+=diff[i]);e.pl=next;e.strain=e.pressureStrain;e.thermalStrain=0;}}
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
      const rackValue=settings.rackCompatibilityMovements?.[n.id]?.[key];
      if(rackValue!==undefined){
        if(!((o.restraint?.[key]??r[key])===true||movement[key]!=null)||!Number.isFinite(rackValue)||spring[d])throw Error(n.id+': invalid rack compatibility boundary '+key);
        fixed.set(d,rackValue);
      }else if ((o.restraint?.[key] ?? r[key]) === true || movement[key] != null) {
        fixed.set(d,mf*(movement[key]??0));
      }
    });
  });
  const explicit=appendExplicitRigidLinks(rigids,nodes,settings.rigidLinks??geometry.rigidLinks??[]);warnings.push(...explicit.warnings); const thermalLift=compatibleThermalLift({nodes,els,rigids:explicit.links,fixed,spring,settings,hasJunctions:Boolean(geometry.junctions?.length)});
  const solveSettings={...settings,constraints:(settings.constraints??[]).map(c=>({...c,value:(c.value??0)*mf}))};
  settings.inspectFrameInput?.({nodes,els,links:explicit.links,fixed,spring,rhs,mechanical,thermalLift,constraints:solveSettings.constraints});
  const solved=solveThermalSubsteps({K,rhs:thermalLift?mechanical:rhs,fixed,spring,nodes,settings:solveSettings,useSparse,rigids:explicit.links,mechanical,factorSession},settings.thermalSpan,thermalLift);
  const {u:elasticU,free,reactions:supportReaction,residual:freeResidualMax,contact}=solved,u=thermalLift?elasticU.map((v,i)=>v+thermalLift[i]):elasticU;
  const achieved=recoverAchievedLoadStage({contact,els,rigidMass,thrust,rhs,mechanical,settings,geometry,index,mf,tf});
  fixed=solved.fixed;
  warnings.push(...contact.warnings);
  let modalK=K;
  if(M&&solved.contactTangentRows?.length){modalK=K.map(row=>useSparse?new Map(row):[...row]);for(const e of solved.contactTangentRows)for(const [a,v] of e.row)for(const [b,w] of e.row){if(useSparse)addSparse(modalK,a,b,e.stiffness*v*w);else modalK[a][b]+=e.stiffness*v*w;}}
  const modal=modalOptions?(M&&solved.modalBasis?solveFrameModes({K:modalK,M,spring,useSparse,massSparse:true,basis:solved.modalBasis,nodes,contact,options:modalOptions}):{status:'PARTIAL',modes:[],warnings:['Modal physical DOF limit exceeded or constraint basis unavailable; static solution retained.']}):null;
  const spectrum=settings.responseSpectrum?evaluateResponseSpectrum({modal,nodes,elements:els,spectrum:settings.responseSpectrum}):null;
  const junctionResults=recoverJunctions(junctions.elements,u);
  const workDone=contact.records.reduce((sum,c)=>sum+(c.normalSpringEnergyNmm??0),0)+Object.values(junctionResults).reduce((s,j)=>s+j.energyNmm,0)+els.reduce((total,e)=>{const local=mv(e.T,e.ix.map(i=>elasticU[i])),elastic=dot(local,mv(e.kl,local))/2,strain=thermalLift?e.pressureStrain:e.strain;
    const thermal=strain*dot(local,e.eigenstrainNodal),initial=e.eigenstrainNodal[6]*e.L*strain*strain/2;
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
  const elementResults=recoverFrameMembers(els,elasticU,settings,factorSession?.memberReuse,Boolean(thermalLift),u);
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
      nodeResults, elementResults,junctionResults,modal,spectrum,totalMassKg: massKg,incompletePressureElements,thermalLoadBasis:missingThermalMembers.length?'MECHANICAL_ONLY_MISSING_THERMAL':settings.thermalEnabled===false?'THERMAL_DISABLED':'THERMAL_INCLUDED',missingThermalMembers,
      freeResidualMax, globalEquilibrium: balance,equilibriumWrench,
      pressureThrusts: achieved.thrustRecords, contact,contactResults:contactProjection.results,contactSpringEnergyNmm:contactProjection.springEnergyNmm,rigidLinkResults:projectRigidLinkResults(solved.rigidResults??{},nodeResults,explicit.links),contactConverged:contact.converged,contactHistory:contact.history??null,caseMechanicalFactor:achieved.mf,caseThermalFactor:achieved.tf,constraintReactions:solved.constraintReactions??{},rigidResults:Object.fromEntries(Object.entries(solved.rigidResults??{}).map(([id,r])=>[id,{...r,mass:rigidMass[id]??null,kinematicOnly:!Object.hasOwn(rigidMass,id)}])),strainEnergyNmm:workDone,
      unappliedNodeLoadTerms:loadTerms.unapplied,
      freeDof: free.length, totalDof: nd, solverStatistics: solved.statistics, ...(thermalLift?{thermalRecoveryBasis:thermalLift.basis}:{}),
    },
  };
}
export function solveSpatialFrameKernel(geometry,settings={},factorSession){
 settings={...settings,
  factorCacheSize:settings.factorCacheSize??settings.factorizationCacheSize,
  caseMechanicalFactor:settings.caseMechanicalFactor??(settings.loadCase==='THERMAL_ONLY'?0:1),
  caseThermalFactor:settings.caseThermalFactor??(settings.loadCase==='MECHANICAL_ONLY'?0:1)};
 factorSession?.memberReuse.begin();
 const source=prepareFrameCase(geometry,settings),prepared=prepareComponentMesh(source.geometry,settings),continuation=prepareContactContinuation(prepared.geometry,settings);
 const out=solvePreparedSpatialFrame(prepared.geometry,{...continuation.settings,pressureGeometry:prepared.pressureGeometry,physicalMeshMap:prepared.map},factorSession);
 projectFrameResults(out,prepared,geometry,settings);
 const result=finishFrameCase(out,source,continuation);
 return result;
}
