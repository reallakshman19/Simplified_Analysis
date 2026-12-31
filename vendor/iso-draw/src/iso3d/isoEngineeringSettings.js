import {validateJunctionStiffness} from './solvers/engine/frame/junctionMechanics.js';
import {validateAuxiliaryData} from './solvers/engine/project/auxiliaryData.js';
import {validateFittingIndexRules} from './solvers/engine/project/fittingIndexRules.js';
import {DOF_KEYS} from './solvers/engine/frame/supportPresets.js';

// Only forward solver-owned public input values. Caches, generated load history,
// mesh maps, qualification flags and frozen states are produced by the runner.
export const FRAME_LISTS=['nodeLoadTerms','constraints','rigidLinks','pressureThrusts','pressureSurfaces'];
export const FRAME_OPTIONS=[...FRAME_LISTS,'wind','arcFormulation','arcMaxAngleDeg','linearSolver',
  'sparseThresholdDof','pivotTolerance','rigidMassCenterFraction','taperRecoverySamples','taperPressureModel',
  'contactMaxStepCuts','contactLoadSteps','modulusMPa','shearModulusMPa','poisson','thermalStrain',
  'componentFactors','bendingStressFactors','bendingFlexibility','comparisonModulusMPa','materialCurves',
  'auxiliaryData','fittingIndexRules','allowFamilyScreening','contactLoadPath','contactLoadStages','incrementalContact',
  'includeNodeLoads','includeMovements','pressureOverrides','pressure','rackCompatibilityMovements',
  'materialRangePolicy','defaultMaterial','memberMatrixReuse','memberRecoveryReuse','factorCacheSize',
  'thermalEnabled','trackContactTrials','profileExecution','bendFlexibilityModel','flexibilityOptions',
  'codeEdition','fluidDensityOverrideKgM3','caseMechanicalFactor','caseThermalFactor'];
export function frameOptions(config){
  return Object.fromEntries(FRAME_OPTIONS.filter(k=>config[k]!=null).map(k=>[k,structuredClone(config[k])]));
}
const vector=v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite);
export function optionIssues(doc,c){
  const errors=[],nodes=new Set(doc.nodes.map(n=>n.id)),members=new Set(doc.segments.map(s=>s.id));
  const issue=(k,msg)=>errors.push('Settings · '+k+' · '+msg);
  for(const k of ['pivotTolerance','arcMaxAngleDeg','modulusMPa','shearModulusMPa'])if(c[k]!=null&&!(Number.isFinite(c[k])&&c[k]>0))issue(k,'Enter a positive number.');
  for(const k of ['sparseThresholdDof','taperRecoverySamples','contactMaxStepCuts','contactLoadSteps','factorCacheSize'])
    if(c[k]!=null&&(!Number.isSafeInteger(c[k])||c[k]<1))issue(k,'Enter a positive integer.');
  if(c.linearSolver!=null&&!['sparse','dense'].includes(c.linearSolver))issue('linearSolver','Select sparse or dense.');
  if(c.rigidMassCenterFraction!=null&&!(Number.isFinite(c.rigidMassCenterFraction)&&c.rigidMassCenterFraction>=0&&c.rigidMassCenterFraction<=1))issue('rigidMassCenterFraction','Enter a fraction from 0 to 1.');
  if(c.poisson!=null&&!(Number.isFinite(c.poisson)&&c.poisson>-1&&c.poisson<0.5))issue('poisson','Enter a value above −1 and below 0.5.');
  if(c.wind?.enabled!==false&&c.wind!=null&&(!vector(c.wind.direction)||!Math.hypot(...c.wind.direction)||
    ![c.wind.pressurePa,c.wind.dragCoefficient].every(v=>Number.isFinite(v)&&v>=0)))issue('wind','Check pressure, drag and direction.');
  if(c.auxiliaryData!=null)for(const m of validateAuxiliaryData(c.auxiliaryData))issue('auxiliaryData',m);
  if(c.fittingIndexRules!=null)for(const m of validateFittingIndexRules(c.fittingIndexRules))issue('fittingIndexRules',m);
  for(const k of ['thermalEnabled','trackContactTrials','profileExecution','includeNodeLoads','includeMovements','allowFamilyScreening','incrementalContact','memberMatrixReuse','memberRecoveryReuse'])
    if(c[k]!=null&&typeof c[k]!=='boolean')issue(k,'Select Yes or No.');
  for(const k of ['caseMechanicalFactor','caseThermalFactor','fluidDensityOverrideKgM3'])
    if(c[k]!=null&&(!Number.isFinite(c[k])||k==='fluidDensityOverrideKgM3'&&c[k]<0))issue(k,'Check the load factor or fluid density.');
  if(c.accelerationMmS2!=null&&!vector(c.accelerationMmS2))issue('accelerationMmS2','Supply three finite components.');
  if(c.modalOptions)for(const k of ['count','maxDof','maxPhysicalDof','maxSweeps']){
    if(c.modalOptions[k]!=null&&(!Number.isSafeInteger(c.modalOptions[k])||c.modalOptions[k]<1))issue('modalOptions',k+' must be a positive integer.');
  }
  const joints=new Set(),nodeById=new Map(doc.nodes.map(n=>[n.id,n]));
  if(c.junctions!=null&&!Array.isArray(c.junctions))issue('junctions','Use a list of junctions.');
  else for(const j of c.junctions??[]){
    const a=nodeById.get(j?.startNodeId),b=nodeById.get(j?.endNodeId);
    if(!j?.id||joints.has(j.id)||!a||!b||a===b||Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)>1e-6)
      issue('junctions','Choose a unique ID and distinct nodes at the same station.');
    else {
      joints.add(j.id);
      if(!vector(j.axis)||!Math.hypot(...j.axis))issue(j.id,'Enter a nonzero local axis.');
      try{validateJunctionStiffness(j.stiffness);}catch(error){issue(j.id,error.message);}
    }
  }
  if(c.contactLoadStages!=null&&(!Array.isArray(c.contactLoadStages)||c.contactLoadStages.length<1||
    c.contactLoadStages.length>1000||c.contactLoadStages.some(s=>!Number.isFinite(s?.m)||s.m<0||
    !Number.isFinite(s.t)||!Number.isInteger(s.steps)||s.steps<1||s.steps>1000)))
    issue('contactLoadStages','Enter mechanical and thermal factors and 1–1000 steps per stage.');
  for(const [k,owners] of [['pressureOverrides',members],['rackCompatibilityMovements',nodes]]){
    for(const id of Object.keys(c[k]??{}))if(!owners.has(id))issue(k,'Unknown target '+id);
  }
  const parents=new Map(doc.segments.filter(s=>s.type==='RIGID'||s.meta?.rigid).map(s=>[s.endNodeId,s.startNodeId]));
  for(const k of FRAME_LISTS){
    if(c[k]==null)continue;
    if(!Array.isArray(c[k])){issue(k,'Expected a list.');continue;}
    const ids=new Set();
    c[k].forEach((r,i)=>{
      const name=k+'['+i+']';
      if(!r||typeof r!=='object'){issue(name,'Invalid row.');return;}
      if(r.id&&ids.has(r.id))issue(name,'Duplicate ID.');
      ids.add(r.id);
      if(k==='constraints'){
        if(!r.id||!Array.isArray(r.terms)||!r.terms.length||r.terms.some(t=>!nodes.has(t?.nodeId)||
          !DOF_KEYS.includes(t.dof)||!Number.isFinite(t.coefficient))||!Number.isFinite(r.value??0))issue(name,'Check constraint ID, value, nodes, DOFs and coefficients.');
      }else if(k==='rigidLinks'){
        if(r.enabled===false)return;
        const a=r.masterNodeId,b=r.slaveNodeId;
        if(!nodes.has(a)||!nodes.has(b)||parents.has(b))issue(name,'Check master, slave and existing dependent links.');
        else{
          const seen=new Set([b]);
          for(let n=a;n;n=parents.get(n)){
            if(seen.has(n)){issue(name,'Rigid links cannot form a cycle.');return;}
            seen.add(n);
          }
          parents.set(b,a);
        }
      }else if(k==='pressureSurfaces'){
        const ports=r.kind==='CONTROL_VOLUME_WALL'?r.ports:r.kind==='CLOSED_END'?[r]:[];
        if(!r.id||!Number.isFinite(r.pressureMPa)||r.pressureMPa<0||!['CLOSED_END','CONTROL_VOLUME_WALL','EFFECTIVE_AREA'].includes(r.kind)||
          r.kind!=='CLOSED_END'&&!nodes.has(r.nodeId)||!Array.isArray(ports)||ports.some(p=>!members.has(p?.segmentId)||!['START','END'].includes(p.end))||
          r.kind==='CONTROL_VOLUME_WALL'&&ports.length<2||r.kind==='EFFECTIVE_AREA'&&(!vector(r.normal)||!Math.hypot(...r.normal)||!(r.effectiveAreaMm2>0)))
          issue(name,'Check surface ID, pressure, kind, node and physical ports.');
      }else if(!nodes.has(r.nodeId))issue(name,'Choose an existing node.');
      else if(k==='pressureThrusts'&&(!vector(r.forceN)||!vector(r.momentNmm??[0,0,0])))issue(name,'Check force and moment vectors.');
      else if(k==='nodeLoadTerms'&&(![...DOF_KEYS,'mx','my','mz'].includes(r.dof)||!['ADD','REPLACE'].includes(r.mode)||!Number.isFinite(r.value)))issue(name,'Check load DOF, operation and value.');
    });
  }
  return errors;
}
