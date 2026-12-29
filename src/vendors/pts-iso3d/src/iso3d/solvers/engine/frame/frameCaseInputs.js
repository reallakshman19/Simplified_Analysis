import {nextFrictionReference} from './finiteFriction.js';
import {resolveAuxiliaryGeometry} from '../project/auxiliaryData.js';
import {resolveContactSpecs} from './contactSpecs.js';
import {modelRestraint,DOF_KEYS} from './supportPresets.js';
const finite=Number.isFinite,xyz=n=>[n.x,n.y,n.z],dot=(a,b)=>a.reduce((v,x,i)=>v+x*b[i],0);
const sorted=items=>[...items].sort((a,b)=>String(a[0]).localeCompare(String(b[0])));
const allowed=new Set(['modulusMPa','shearModulusMPa','thermalStrain','material','materialCurves','tOperate','tInstall','densityKgM3','fluidDensityKgM3','insulationMm','insulationDensityKgM3','auxiliaryRefs','poisson','pressure','componentStiffness']);
export function prepareFrameCase(geometry,settings){
 const warnings=[],invalidNodes=(geometry.nodes??[]).filter(n=>!xyz(n).every(finite)),bad=new Set(invalidNodes.map(n=>n.id));
 const omitted=(geometry.segments??[]).filter(s=>bad.has(s.startNodeId)||bad.has(s.endNodeId));
 for(const n of invalidNodes)warnings.push(n.id+': finite coordinates unavailable; node omitted from calculation only, source retained.');
 for(const s of omitted)warnings.push(s.id+': member omitted from calculation because an endpoint has no finite coordinates.');
 const nodeIds=new Set((geometry.nodes??[]).filter(n=>!bad.has(n.id)).map(n=>n.id));for(const id of Object.keys(settings.nodeOverrides??{}))if(!nodeIds.has(id))warnings.push(id+': case node override target unavailable; source input retained.');
 const used=new Set(),segments=(geometry.segments??[]).filter(s=>!bad.has(s.startNodeId)&&!bad.has(s.endNodeId)).map(s=>{
  const sourceId=s.meta?.sourceMemberId??s.id,over={...settings.memberCaseOverrides?.[sourceId],...settings.memberCaseOverrides?.[s.id]},meta={...s.meta};
  for(const key of [sourceId,s.id])if(settings.memberCaseOverrides?.[key])used.add(key);
  for(const [k,v] of Object.entries(over)){if(v==null||v==='')continue;if(!allowed.has(k)){warnings.push(s.id+': unsupported case member override '+k+' retained in input, not applied.');continue;}meta[k]=v;if(k==='modulusMPa')meta.explicitModulusOverride=true;if(k==='thermalStrain')meta.explicitStrainOverride=true;}
  return {...s,...(typeof over.material==='string'&&over.material.trim()?{material:over.material}:{}),meta};
 });
 for(const id of Object.keys(settings.memberCaseOverrides??{}))if(!used.has(id))warnings.push(id+': case member override target unavailable.');
 const resolved=resolveAuxiliaryGeometry({...geometry,nodes:(geometry.nodes??[]).filter(n=>!bad.has(n.id)),segments},settings);warnings.push(...resolved.warnings);
 return {geometry:resolved.geometry,warnings,omittedNodeIds:[...bad],omittedMemberIds:omitted.map(s=>s.id)};
}
function contactKey(c){return [c.id,c.nodeId,c.normal,c.gapMm,c.settlementMm,c.normalStiffnessNPerMm,c.frictionCoefficient,...(c.tangentialStiffnessNPerMm==null?[]:[c.tangentialStiffnessNPerMm]),...(c.bilateral?['BILATERAL']:[])];}
function contactSignature(geometry,settings,specs){
 const nodes=sorted((geometry.nodes??[]).map(n=>{const o=settings.nodeOverrides?.[n.id]??{},fixed={...modelRestraint(n),...o.restraint},springs={...n.meta?.springs,...o.springs},movement={...n.meta?.movement,...o.movement};return [n.id,xyz(n),DOF_KEYS.map(k=>[Boolean(fixed[k]||(settings.includeMovements!==false&&movement[k]!=null)),springs[k]??0])];}));
 const members=sorted((geometry.segments??[]).map(s=>[s.id,s.startNodeId,s.endNodeId,s.type,s.diameter,s.thickness,s.meta?.arc??null,s.meta?.outletOdMm??null,s.meta?.outletWallMm??null,s.meta?.rigid===true]));
 const definitions=settings.rigidLinks??geometry.rigidLinks??[],links=Array.isArray(definitions)?sorted(definitions.filter(x=>x?.enabled!==false&&x!=null).map(x=>[x.id??'',x.masterNodeId,x.slaveNodeId])):definitions;
 return JSON.stringify([nodes,members,links,sorted(specs.map(contactKey)),settings.constraints??[]]);
}
export function prepareContactContinuation(geometry,settings){
 const specs=resolveContactSpecs(geometry.nodes??[],settings),signature=specs.length||settings.contactRestart?contactSignature(geometry,settings,specs):null,checkpoint=settings.contactRestart,warnings=[];
 if(settings.frozenContactStates&&specs.some(c=>{const mode=settings.frozenContactStates[c.id];return !['OPEN','NORMAL','STICK','SLIP'].includes(mode)||c.bilateral&&mode==='OPEN';})){warnings.push('Frozen contact state does not match the current supports; independent calculation retained.');return {settings:{...settings,frozenContactStates:undefined},specs,signature,warnings};}
 if(!checkpoint)return {settings,specs,signature,warnings};
 const rows=Array.isArray(checkpoint.records)?checkpoint.records:[],byId=new Map(rows.map(x=>[x.id,x]));
 const valid=checkpoint.version===1&&checkpoint.signature===signature&&rows.length===specs.length&&byId.size===rows.length&&specs.every(c=>{const x=byId.get(c.id);return x?.nodeId===c.nodeId&&['NORMAL','STICK','SLIP','OPEN'].includes(x.mode)&&Array.isArray(x.displacementMm)&&x.displacementMm.length===3&&x.displacementMm.every(finite)&&(c.tangentialStiffnessNPerMm==null||Array.isArray(x.frictionReferenceMm)&&x.frictionReferenceMm.length===3&&x.frictionReferenceMm.every(finite));});
 if(!valid){warnings.push('Contact checkpoint does not match current geometry/support basis; independent calculation retained, requested restart not applied.');return {settings:{...settings,contactRestart:undefined},specs,signature,warnings};}
 return {settings:{...settings,contacts:specs.map(c=>({...c,referenceDisplacementMm:[...(c.tangentialStiffnessNPerMm!=null?byId.get(c.id).frictionReferenceMm:byId.get(c.id).displacementMm)]})),incrementalContact:true,contactLoadPath:'SINGLE_INCREMENT',contactLoadStages:undefined},specs,signature,warnings,checkpoint};
}
export function finishFrameCase(out,source,continuation){
 const r=out.results,c=r.contact,warnings=[...source.warnings,...continuation.warnings];
 if(warnings.length)out.status='PARTIAL';
 if(out.status==='CALCULATED'&&c?.converged&&c.records.length&&!continuation.settings.frozenContactStates){
  const old=continuation.checkpoint,rows=c.records.map(x=>({id:x.id,nodeId:x.nodeId,mode:x.mode,displacementMm:r.nodeResults[x.nodeId].displacement.slice(0,3),...(x.tangentialStiffnessNPerMm!=null?{frictionReferenceMm:nextFrictionReference(x,r.nodeResults[x.nodeId].displacement.slice(0,3))}:{})}));
  const increment=c.records.reduce((sum,x)=>sum+(x.mode==='SLIP'?Math.max(0,-dot(x.frictionGlobalN,x.slipGlobalMm)):0),0),previous=old?.frictionWorkEstimateNmm;
  const work=old?(finite(previous)?previous+increment:null):c.history?.frictionWorkEstimateNmm??null;
  r.restartCheckpoint={version:1,signature:continuation.signature,records:rows,frictionWorkEstimateNmm:work};
  if(old){r.contactHistory={path:'DISCRETE_CONTINUATION',complete:true,mechanicalFactor:r.caseMechanicalFactor,thermalFactor:r.caseThermalFactor,acceptedSteps:1,iterations:c.iterations,frictionWorkEstimateNmm:work,incrementalFrictionWorkEstimateNmm:increment};warnings.push('Discrete restart uses previous tangential displacement reference and current stiffness/load vector; intermediate path not interpolated.');}
 }
 if(continuation.settings.frozenContactStates&&Object.values(continuation.settings.frozenContactStates).includes('SLIP'))out.status='PARTIAL';
 r.omittedGeometry={nodeIds:source.omittedNodeIds,memberIds:source.omittedMemberIds};out.warnings=[...new Set([...out.warnings,...warnings])];return out;
}
export function frozenSupportSettings(geometry,settings,reference){
 const specs=resolveContactSpecs(geometry.nodes??[],settings),old=new Map((reference.results.contact?.records??[]).map(c=>[c.id,c])),warnings=[];
 if(old.size!==specs.length||specs.some(c=>{const x=old.get(c.id);return !x||x.nodeId!==c.nodeId||Math.abs(dot(c.normal,x.normal)-1)>1e-9||Boolean(c.bilateral)!==Boolean(x.bilateral)||c.normalStiffnessNPerMm!==(x.normalStiffnessNPerMm??null)||c.tangentialStiffnessNPerMm!==(x.tangentialStiffnessNPerMm??null);})){
  return {settings,warnings:['Operating support identities/directions/stiffness differ; independent sustained equilibrium retained.'],usable:false};
 }
 const states=Object.fromEntries(specs.map(c=>[c.id,old.get(c.id).mode])),partial=Object.values(states).includes('SLIP');
 if(partial)warnings.push('Operating sliding support: normal tangent only; coupled friction tangent not established.');
 return {settings:{...settings,frozenContactStates:states,contactLoadPath:'SINGLE_INCREMENT',contactLoadStages:undefined,contactRestart:undefined},warnings,usable:true,partial};
}
