// Output projection of the common force-method solution; no second solve or FEA-shaped fake results.
import {PSI_TO_MPA,N_PER_LBF,UNIT_CONTRACTS} from '../units.js';
const finite=Number.isFinite,xyz=n=>[n.x,n.y,n.z],sub=(a,b)=>a.map((v,i)=>v-b[i]);
const max=values=>{const a=values.filter(finite);return a.length?Math.max(...a):null;};
export function projectPhysicalScreening({frame,geometry,frameSettings,datumIds,restraintPolicy,allowablePsi,warnings=[],includeSIF=true}){
 const r=frame.results??{},allWarnings=[...new Set([...warnings,...frame.warnings])],byId=new Map(geometry.nodes.map(n=>[n.id,n])),nodesStress=new Map();
 const thermalComplete=r.thermalLoadBasis!=='MECHANICAL_ONLY_MISSING_THERMAL';
 const legResults=geometry.segments.flatMap(s=>{
  const m=r.memberResults?.[s.id];if(!m)return [];
  const stations=m.stations,delta=sub(xyz(byId.get(s.endNodeId)),xyz(byId.get(s.startNodeId))),L=Math.hypot(...delta),sec=m.input?.section,nominal=m.nominalMaxEquivalentStressMPa??m.sampledNominalVMMPa,intensified=m.intensifiedMaxEquivalentStressMPa;
  const chosen=includeSIF&&finite(intensified)?intensified:nominal,stress=finite(chosen)?chosen/PSI_TO_MPA:null;
  if(stress!==null)for(const id of [s.startNodeId,s.endNodeId])nodesStress.set(id,Math.max(nodesStress.get(id)??0,stress));
  const force=max(stations.map(x=>Math.hypot(...x.forceN))),moment=max(stations.map(x=>x.bendingNmm));
  return [{segmentId:s.id,axis:['X','Y','Z'][delta.map(Math.abs).indexOf(Math.max(...delta.map(Math.abs)))],direction:delta.map(v=>v/L),lengthIn:m.lengthMm/25.4,deltaIn:finite(m.input?.loads?.thermalStrain)?m.lengthMm*m.input.loads.thermalStrain/25.4:null,forceLbf:finite(force)?force/N_PER_LBF:null,momentInLbf:finite(moment)?moment/(N_PER_LBF*25.4):null,Sb_psi:max(stations.map(x=>finite(x.nominalBendingMPa)?x.nominalBendingMPa/PSI_TO_MPA:null)),SE_psi:stress,nominalStressPsi:finite(nominal)?nominal/PSI_TO_MPA:null,stressBasis:includeSIF&&finite(intensified)?'NUMERICAL_DIRECTIONAL_FACTOR_SCREEN':'NUMERICAL_NOMINAL_PHYSICAL_EXTREMA',ratio:thermalComplete&&allowablePsi>0&&stress!==null?stress/allowablePsi:null}];
 });
 const nodeResults=geometry.nodes.flatMap(n=>{const x=r.nodeResults?.[n.id];if(!x)return [];const stress=nodesStress.get(n.id)??null;return [{nodeId:n.id,combinedStressPsi:stress,allowablePsi,ratio:thermalComplete&&allowablePsi>0&&stress!==null?stress/allowablePsi:null,displacementMm:[...x.displacement,...x.rotation],reaction:datumIds.includes(n.id)?null:x.reaction}];});
 const criticalNode=nodeResults.reduce((a,b)=>b.combinedStressPsi!==null&&(!a||b.combinedStressPsi>a.combinedStressPsi)?b:a,null),maxRatio=max(legResults.map(l=>l.ratio));
 const status=!r.nodeResults?'UNDEFINED':maxRatio===null?'PARTIAL':maxRatio>1?'FAILED':frame.status!=='CALCULATED'||legResults.some(l=>l.ratio===null)?'PARTIAL':'PASSED';
 return {methodId:'GC3D_PHYSICAL_FLEXIBILITY_SCREENING',engineeringLevel:'SCREENING',unitSystem:UNIT_CONTRACTS.US_SCREENING,status,warnings:[...allWarnings,'Numerical nominal or supplied/resolved bending-factor stress screen; unavailable fitting factors are not inferred, no code compliance claim.'],formulaIds:['PHYSICAL_FORCE_FLEXIBILITY_3D','THERMAL_INITIAL_STRAIN'],results:{legResults,nodeResults,criticalNode,maxRatio,allowablePsi,overallResult:status,frame,geometry,frameSettings,datumIds,restraintPolicy,thermalComplete}};
}
