import {modelRestraint,DOF_KEYS} from '../frame/supportPresets.js';
import {solveCommonStatic,isPhysicalMethod} from '../flexibility/staticDispatch.js';
import {projectPhysicalScreening} from './physicalScreening.js';
import { PSI_TO_MPA, N_PER_LBF } from '../units.js';
import { UNIT_CONTRACTS } from '../units.js';
import { circularSection } from '../props/sectionProps.js';
import { resolveMaterialThermalProps,resolveMaterialProperties } from '../props/materialProps.js';
import { getSifData } from './sif.js';
import { readFinite } from '../../validation/preSolveChecks.js';

export function solveLegacyGc3dKernel(payload = {}) {
  const nodes = Array.isArray(payload.nodes)
    ? Object.fromEntries(payload.nodes.map((n) => [n.id, { pos: [n.x, n.y, n.z], type: (n.restraint || 'free').toLowerCase() }]))
    : (payload.nodes || {});
  const segs = payload.segments || [];
  const p = payload.params || {};
  const toIn = payload.unit === 'mm' ? 1 / 25.4 : payload.unit === 'ft' ? 12 : 1;

  const tOp = p.tOperate ?? (p.deltaT_F ? p.deltaT_F + 70 : 300);
  const tInst = p.tInstall ?? 70;
  const mat = resolveMaterialThermalProps(p.material || 'Carbon Steel', tOp, tInst, {
    rangePolicy: p.materialRangePolicy, materialCurves: p.materialCurves, modulusPsi: p.E_psi,
    expansionInPer100ft: p.alpha_in_in_F != null ? p.alpha_in_in_F * (tOp - tInst) * 1200 : p.expansionInPer100ft,
  });
  if (!mat) return { methodId: 'GC3D_GUIDED_CANTILEVER', status: 'MISSING_DATA', warnings: ['Material properties unavailable; provide modulus and expansion data.'], results: { legResults: [], nodeResults: [], criticalNode: null, maxRatio: null } };
  const E_psi = mat.E_psi;
  const expInPerFt = mat.thermalStrain;
  const sc = p.Sc_psi ?? 20000;
  const sh = p.Sh_psi ?? 20000;
  const f = p.f ?? 1;
  const enteredAllowable = Object.hasOwn(p, 'Sa_psi') ? readFinite(p.Sa_psi) : f * (1.25 * sc + 0.25 * sh);
  const sa = enteredAllowable > 0 ? enteredAllowable : null;
  const frictionMult = payload.methodology === '2D_BUNDLE' ? 1 + (p.frictionFactor ?? 0.3) : 1;

  const axisSpans = { X: 0, Y: 0, Z: 0 };
  const segGeom = segs.map((s) => {
    const a = nodes[s.startNode ?? s.startNodeId]?.pos || [0, 0, 0];
    const b = nodes[s.endNode ?? s.endNodeId]?.pos || [0, 0, 0];
    const d = [Math.abs(b[0] - a[0]) * toIn, Math.abs(b[1] - a[1]) * toIn, Math.abs(b[2] - a[2]) * toIn];
    const lengthIn = s.length_in ?? Math.hypot(...d);
    const axis = s.axis || (d[0] >= d[1] && d[0] >= d[2] ? 'X' : d[1] >= d[2] ? 'Y' : 'Z');
    axisSpans[axis] += lengthIn;
    return { seg: s, lengthIn, axis, odIn: s.od_in ?? (s.diameter ? s.diameter / 25.4 : p.od_in ?? 8.625), wtIn: s.wt_in ?? (s.thickness ? s.thickness / 25.4 : p.wt_in ?? 0.322) };
  });

  const deltaPerAxis = {
    X: Math.abs(expInPerFt * axisSpans.X),
    Y: Math.abs(expInPerFt * axisSpans.Y),
    Z: Math.abs(expInPerFt * axisSpans.Z),
  };

  const nodeStress = new Map(Object.keys(nodes).map((id) => [id, []]));
  const legResults = segGeom.map(({ seg, lengthIn, axis, odIn, wtIn }) => {
    const sec = circularSection({ od: odIn, wall: wtIn, corrosion: p.corrosionAllowance_in ?? 0, millTolerance: p.millTolerance_pct ?? 0 });
    if (!sec) throw new Error(`Invalid section on segment ${seg.id}`);
    const perpAxes = ['X', 'Y', 'Z'].filter((ax) => ax !== axis);
    const delta = Math.hypot(...perpAxes.map((ax) => deltaPerAxis[ax]));
    const sif = payload.includeSIF === false
      ? { k: 1, i_i: 1, R_e: 0 }
      : (payload.fittingData?.[seg.id] || getSifData(seg.compType || seg.type, { wallIn: wtIn, meanRadiusIn: sec.meanRadius }));
    const denom = (lengthIn ** 3) + 3 * (sif.k ?? 1) * (sif.R_e ?? 0) * (lengthIn ** 2);
    const forceLbf = denom > 0 ? ((12 * E_psi * sec.inertia * delta) / denom) * frictionMult : 0;
    const momentInLbf = (forceLbf * lengthIn) / 2;
    const sbPsi = momentInLbf / sec.sectionModulus;
    const sePsi = sbPsi * (sif.i_i ?? 1);
    const ratio = sa === null ? null : sePsi / sa;
    const aId = seg.startNode ?? seg.startNodeId;
    const bId = seg.endNode ?? seg.endNodeId;
    if (nodeStress.has(aId)) nodeStress.get(aId).push(sePsi);
    if (nodeStress.has(bId)) nodeStress.get(bId).push(sePsi);
    return { segmentId: seg.id, axis, lengthIn, deltaIn: delta, forceLbf, momentInLbf, Sb_psi: sbPsi, SE_psi: sePsi, ratio, sif };
  });

  const nodeResults = [...nodeStress.entries()].map(([id, vals]) => {
    const combinedPsi = Math.hypot(...vals);
    return { nodeId: id, combinedStressPsi: combinedPsi, allowablePsi: sa, ratio: sa === null ? null : combinedPsi / sa };
  });
  const criticalNode = nodeResults.reduce((best, cur) => (!best || cur.combinedStressPsi > best.combinedStressPsi ? cur : best), null);
  const maxRatio = criticalNode?.ratio ?? null;
  const status = maxRatio === null ? 'SCREENING_ONLY' : maxRatio <= 1 ? 'PASSED' : 'FAILED';

  return {
    methodId: 'GC3D_GUIDED_CANTILEVER',
    engineeringLevel: 'SCREENING',
    unitSystem: UNIT_CONTRACTS.US_SCREENING,
    status,
    warnings: [...mat.warnings, ...(sa === null ? ['Screening allowable unavailable. Stress utilization is unassessed.'] : [])],
    formulaIds: ['GUIDED_CANTILEVER_F_12EID_OVER_L3', 'B31_3_SIF_FLEXIBILITY', 'NODE_VECTOR_STRESS_COMBINATION'],
    results: { legResults, nodeResults, criticalNode, maxRatio, allowablePsi: sa, overallResult: status },
  };
}

// Default physical solution; empirical formula is retained only as an explicit legacy method.
export function solveGc3dKernel(payload = {}) {
  if (payload.method === 'LEGACY_GUIDED_CANTILEVER') {
    const r=solveLegacyGc3dKernel(payload);
    return {...r,warnings:[...(r.warnings||[]),'Legacy approximation: not restraint or discretization invariant.']};
  }
  if(payload.geometry)payload={...payload.geometry,...payload,geometry:undefined};
  const p=payload.params||{},staticSettings=payload.settings??{},warnings=[];
  const empty=(message,status='MISSING_DATA')=>({methodId:'GC3D_FRAME_SCREENING',engineeringLevel:'SCREENING',status,warnings:[...warnings,message],results:{legResults:[],nodeResults:[],maxRatio:null}});
  const scale=payload.unit==='ft'?304.8:payload.unit==='mm'?1:25.4;
  const source=Array.isArray(payload.nodes)?payload.nodes:Object.entries(payload.nodes||{}).map(([id,n])=>({...n,id}));
  const nodes=source.map(n=>{const q=n.pos??[n.x,n.y,n.z];return {id:n.id,x:q[0]*scale,y:q[1]*scale,z:q[2]*scale,restraint:String(n.restraint??n.type??'FREE').toUpperCase(),meta:{...n.meta}}});
  const lookup=new Map(nodes.map(n=>[n.id,n])), edges=payload.segments||[];
  if(!nodes.length||!edges.length||lookup.size!==nodes.length||nodes.some(n=>![n.x,n.y,n.z].every(Number.isFinite)))return empty('Invalid or empty route.');
  const adj=new Map(nodes.map(n=>[n.id,[]])),segments=[];
  const op=staticSettings.caseOperateF??staticSettings.tOperateOverrideF??p.tOperate??(p.deltaT_F!=null?p.deltaT_F+70:300),inst=staticSettings.caseInstallF??staticSettings.tInstallOverrideF??p.tInstall??70;
  const materialOptions=(s={})=>({rangePolicy:s.meta?.materialRangePolicy??s.meta?.materialOptions?.rangePolicy??p.materialRangePolicy,allowFamilyScreening:s.meta?.allowFamilyScreening??s.meta?.materialOptions?.allowFamilyScreening??p.allowFamilyScreening,materialCurves:s.meta?.materialCurves??s.meta?.materialOptions?.materialCurves??p.materialCurves,modulusPsi:s.meta?.materialOptions?.modulusPsi??p.E_psi,expansionInPer100ft:s.meta?.materialOptions?.expansionInPer100ft??(p.alpha_in_in_F!=null?p.alpha_in_in_F*((staticSettings.caseOperateF??staticSettings.tOperateOverrideF??s.meta?.tOperate??op)-(staticSettings.caseInstallF??staticSettings.tInstallOverrideF??s.meta?.tInstall??inst))*1200:p.expansionInPer100ft)});
  const mat=resolveMaterialProperties(p.material||'Carbon Steel',op,inst,materialOptions());
  for(const s of edges){
    const a=s.startNodeId??s.startNode,b=s.endNodeId??s.endNode,na=lookup.get(a),nb=lookup.get(b);
    if(!na||!nb||a===b||Math.hypot(nb.x-na.x,nb.y-na.y,nb.z-na.z)<=1e-8)return empty('Invalid segment: '+s.id);
    const od=s.od_in!=null?s.od_in*25.4:s.meta?.od_mm??s.diameter??(p.od_in!=null?p.od_in*25.4:null);
    const wall=s.wt_in!=null?s.wt_in*25.4:s.meta?.wall_mm??s.thickness??(p.wt_in!=null?p.wt_in*25.4:null);
    const rigid=s.meta?.rigid===true||s.type==='RIGID';
    if(!rigid&&!circularSection({od,wall}))return empty('Missing or invalid pipe section: '+s.id);
    const fit=payload.includeSIF===false?{}:payload.fittingData?.[s.id]??{};
    if(payload.includeSIF!==false&&/ELBOW|BEND|TEE|OLET/i.test(s.compType??s.type??'')&&!payload.fittingData?.[s.id]&&!s.meta?.arc&&!s.meta?.bendFactors&&!s.meta?.bendFactorMethod)warnings.push('Fitting '+s.id+' modeled as straight member; fitting mechanics unavailable.');
    if(p.canonicalMaterial===true){
      adj.get(a).push(b);adj.get(b).push(a);
      segments.push({...s,startNodeId:a,endNodeId:b,diameter:od,thickness:wall,
        meta:{...s.meta,...(payload.includeSIF===false?{bendingStressFactor:1,bendFactors:null,bendFactorMethod:null}:{})}});
      continue;
    }
    const m=s.material||s.meta?.tOperate!=null||s.meta?.tInstall!=null||s.meta?.materialCurves||s.meta?.materialOptions?resolveMaterialProperties(s.material??p.material??'Carbon Steel',staticSettings.caseOperateF??staticSettings.tOperateOverrideF??s.meta?.tOperate??op,staticSettings.caseInstallF??staticSettings.tInstallOverrideF??s.meta?.tInstall??inst,materialOptions(s)):mat;
    const E=s.meta?.thermalDerived&&!s.meta?.explicitModulusOverride?m.E_MPa:s.meta?.modulusMPa??m.E_MPa,strain=s.meta?.thermalDerived&&!s.meta?.explicitStrainOverride?m.thermalStrain:s.meta?.thermalStrain??m.thermalStrain;
    if(!rigid&&!(E>0))return empty('Unavailable elastic modulus on '+s.id);
    warnings.push(...m.warnings.filter(w=>!w.startsWith('Elastic modulus unavailable')&&!(Number.isFinite(strain)&&w.startsWith('Differential thermal expansion unavailable'))));
    adj.get(a).push(b);adj.get(b).push(a);
    segments.push({id:s.id,startNodeId:a,endNodeId:b,type:s.type??s.compType??'PIPE',diameter:od,thickness:wall,material:s.material??p.material??'Carbon Steel',meta:{...s.meta,thermalDerived:false,materialOptions:materialOptions(s),tOperate:staticSettings.caseOperateF??staticSettings.tOperateOverrideF??s.meta?.tOperate??op,tInstall:staticSettings.caseInstallF??staticSettings.tInstallOverrideF??s.meta?.tInstall??inst,modulusMPa:E,thermalStrain:strain,corrosionMm:s.meta?.corrosionMm??(p.corrosionAllowance_in??0)*25.4,millTolerance:s.meta?.millTolerance??p.millTolerance_pct??0,bendingFlexibility:fit.k??s.meta?.bendingFlexibility,bendingStressFactor:payload.includeSIF===false?1:fit.i_i!=null||fit.i_o!=null?Math.max(fit.i_i??s.meta?.bendingStressFactor??1,fit.i_o??s.meta?.bendingStressFactor??1):s.meta?.bendingStressFactor,...(payload.includeSIF===false?{bendFactors:null,bendFactorMethod:null}:{})}});
  }
  if(new Set(segments.map(s=>s.id)).size!==segments.length)return empty('Duplicate segment IDs.');
  // Include the same explicit kinematic/junction connectivity used by the frame.
  // Invalid optional link declarations remain for the kernel's diagnostic handling.
  for(const link of staticSettings.rigidLinks??payload.rigidLinks??[]){if(link?.enabled===false)continue;const a=link?.masterNodeId,b=link?.slaveNodeId;if(adj.has(a)&&adj.has(b)&&a!==b){adj.get(a).push(b);adj.get(b).push(a);}}
  for(const j of payload.junctions??[]){const a=j.startNodeId,b=j.endNodeId;if(adj.has(a)&&adj.has(b)&&a!==b){adj.get(a).push(b);adj.get(b).push(a);}}
  const restraintPolicy=p.restraintPolicy??'ASSUME_ENDPOINT_ANCHORS';
  const explicit=source.some(n=>n.restraint!=null||n.type!=null||n.meta?.sketcherSupport?.restraint);
  const datumIds=[],assumedAnchorIds=[],seen=new Set();
  for(const root of nodes){
    if(seen.has(root.id))continue;
    const component=[],queue=[root.id];seen.add(root.id);
    while(queue.length){const id=queue.pop();component.push(lookup.get(id));for(const next of adj.get(id))if(!seen.has(next)){seen.add(next);queue.push(next);}}
    if(!explicit&&restraintPolicy==='ASSUME_ENDPOINT_ANCHORS'){
      const ends=component.filter(n=>adj.get(n.id).length===1);
      for(const n of ends){n.restraint='ANCHOR';assumedAnchorIds.push(n.id);}
    }
    if(!component.some(n=>DOF_KEYS.some(k=>(staticSettings.nodeOverrides?.[n.id]?.restraint?.[k]??modelRestraint(n)[k])===true||staticSettings.nodeOverrides?.[n.id]?.movement?.[k]!=null||n.meta?.movement?.[k]!=null||(staticSettings.nodeOverrides?.[n.id]?.springs?.[k]??n.meta?.springs?.[k]??0)>0))){
      if(component.some(n=>!['FREE','NODE','ELBOW','BEND','TEE'].includes(n.restraint)))return empty('Explicit support restraint directions required.','UNDEFINED');
      component[0].restraint='ANCHOR';datumIds.push(component[0].id);if(isPhysicalMethod(staticSettings))component[0].meta={...component[0].meta,analysisDatum:true};
    }
  }
  if(assumedAnchorIds.length)warnings.push('Assumed endpoint anchors for screening: '+assumedAnchorIds.join(', ')+'.');
  if(datumIds.length){
    const hasMechanical=(staticSettings.accelerationMmS2??[]).some(v=>v!==0)||(staticSettings.pressureSurfaces??[]).length||staticSettings.wind||nodes.some(n=>Object.values({...n.meta?.loads,...staticSettings.nodeOverrides?.[n.id]?.loads}).some(v=>Number.isFinite(v)&&v!==0));
    if(hasMechanical)return empty('Free-expansion datum is thermal-only; supply physical restraints for the requested mechanical loads.','UNDEFINED');
    warnings.push('Rigid-body datum only, not a physical support: '+datumIds.join(', '));
  }
  if(payload.methodology==='2D_BUNDLE')warnings.push('Empirical friction multiplier excluded from this physical frame calculation.');
  const geometry={unit:'mm',nodes,segments,rigidLinks:payload.rigidLinks,junctions:payload.junctions,adapterMapping:payload.adapterMapping,warnings:payload.warnings,errors:payload.errors},frameSettings={...staticSettings,accelerationMmS2:staticSettings.accelerationMmS2??[0,0,0],linearSolver:staticSettings.linearSolver??p.linearSolver,componentRows:staticSettings.componentRows??[],modalAnalysis:false,responseSpectrum:undefined};
  let frame;try{frame=solveCommonStatic(geometry,frameSettings);}catch(e){return empty(e.message,'UNDEFINED');}
  const sa=Object.hasOwn(p,'Sa_psi')?(Number.isFinite(p.Sa_psi)&&p.Sa_psi>0?p.Sa_psi:null):(p.f??1)*(1.25*(p.Sc_psi??20000)+0.25*(p.Sh_psi??20000));
  const local=sa==null&&!isPhysicalMethod(frameSettings)&&Object.keys(p.memberAllowablesPsi??{}).length>0;
  if(local)warnings.push('Screening uses each member’s supplied allowable. Missing member limits remain unassessed.');
  else if(sa===null)warnings.push('Screening allowable unavailable; physical results retained, utilization not assessed.');
  if(isPhysicalMethod(frameSettings))return projectPhysicalScreening({frame,geometry,frameSettings,datumIds,restraintPolicy,allowablePsi:sa,warnings,includeSIF:payload.includeSIF!==false});
  const thermalComplete=frame.results.thermalLoadBasis!=='MECHANICAL_ONLY_MISSING_THERMAL';
  const governing=new Map(),ns=new Map(nodes.map(n=>[n.id,null]));
  const legResults=segments.map(s=>{
    const comp=frame.results.componentResults[s.id],a=lookup.get(s.startNodeId),b=lookup.get(s.endNodeId),d=[b.x-a.x,b.y-a.y,b.z-a.z],L=Math.hypot(...d);
    const children=(comp?.children??[s.id]).map(id=>frame.results.elementResults[id]).filter(Boolean);
    const nominal=comp?.nominalMaxEquivalentStressMPa,intensified=comp?.intensifiedMaxEquivalentStressMPa;
    const root=frame.results.rigidResults?.[s.id]?.sectionAssessment;
    const reducer=children.find(e=>e.reducerRecovery?.peak)?.reducerRecovery;
    const chosen=root?.stressMPa??(reducer?Math.max(intensified??0,reducer.peak.result.governing.vonMisesMPa,reducer.membrane?.vonMisesMPa??0):
      payload.includeSIF===false?nominal:intensified);
    const stress=Number.isFinite(chosen)?chosen/PSI_TO_MPA:null;
    const limit=root?.basis==='SUPPLIED_GLOBAL_ROOT_INFLUENCE'?root.allowableMPa/PSI_TO_MPA:
      root&&s.meta.rigidSection?.allowableMPa>0?s.meta.rigidSection.allowableMPa/PSI_TO_MPA:local?p.memberAllowablesPsi[s.id]:sa;
    const allowablePsi=Number.isFinite(limit)&&limit>0?limit:null;
    const ratio=thermalComplete&&allowablePsi&&stress!==null?stress/allowablePsi:null;
    if(stress!==null)for(const id of [s.startNodeId,s.endNodeId]){
      ns.set(id,Math.max(ns.get(id)??0,stress));
      if(local&&ratio!==null&&ratio>(governing.get(id)?.ratio??-1))
        governing.set(id,{segmentId:s.id,combinedStressPsi:stress,allowablePsi,ratio});
    }
    const moment=children.length?Math.max(...children.flatMap(e=>e.sectionRecovery.sections.map(r=>r.bendingResultantNmm)))/(N_PER_LBF*25.4):null;
    const force=children.length?Math.max(...children.map(e=>{const q=e.localEndForces;return Math.max(Math.hypot(...q.slice(0,3)),Math.hypot(...q.slice(6,9)));}))/N_PER_LBF:null;
    const sec=s.diameter&&s.thickness?circularSection({od:s.diameter/25.4,wall:s.thickness/25.4,corrosion:s.meta.corrosionMm/25.4,millTolerance:s.meta.millTolerance}):null;
    return {segmentId:s.id,axis:['X','Y','Z'][d.map(Math.abs).indexOf(Math.max(...d.map(Math.abs)))],direction:d.map(v=>v/L),lengthIn:(comp?.lengthMm??L)/25.4,deltaIn:children.length&&children.every(e=>Number.isFinite(e.thermalStrain))?children.reduce((sum,e)=>sum+e.physicalLengthMm*e.thermalStrain/25.4,0):null,forceLbf:force,momentInLbf:moment,Sb_psi:sec&&moment!==null?moment/sec.sectionModulus:null,SE_psi:stress,nominalStressPsi:Number.isFinite(nominal)?nominal/PSI_TO_MPA:null,stressBasis:root?.basis??reducer?.basis??(payload.includeSIF===false?'NOMINAL':'FACTOR_INTENSIFIED_SCREEN'),allowablePsi,ratio};
  });
  const nodeResults=nodes.map(n=>({nodeId:n.id,combinedStressPsi:ns.get(n.id),allowablePsi:sa,ratio:thermalComplete&&sa>0&&ns.get(n.id)!==null?ns.get(n.id)/sa:null,...governing.get(n.id),displacementMm:frame.results.nodeResults[n.id].displacement,reaction:datumIds.includes(n.id)?null:frame.results.nodeResults[n.id].reaction}));
  const metric=local?'ratio':'combinedStressPsi';
  const criticalNode=nodeResults.reduce((a,b)=>b[metric]!=null&&(!a||b[metric]>a[metric])?b:a,null),ratios=legResults.map(l=>l.ratio).filter(Number.isFinite),maxRatio=ratios.length?Math.max(...ratios):null,status=assumedAnchorIds.length?'SCREENING_ONLY':maxRatio===null?'PARTIAL':maxRatio>1?'FAILED':legResults.some(l=>l.ratio===null)||frame.status==='PARTIAL'?'PARTIAL':'PASSED';
  return {methodId:'GC3D_FRAME_SCREENING',engineeringLevel:'SCREENING',unitSystem:UNIT_CONTRACTS.US_SCREENING,status,warnings:[...new Set([...warnings,...frame.warnings])],formulaIds:['EULER_BERNOULLI_3D_12X12','THERMAL_INITIAL_STRAIN'],results:{legResults,nodeResults,criticalNode,maxRatio,allowablePsi:sa,overallResult:status,frame,geometry,frameSettings,datumIds,assumedAnchorIds,restraintPolicy,thermalComplete}};
}
