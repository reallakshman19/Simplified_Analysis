import {summarizeRackResults,frameMassCoverage} from '../frame/resultMeaning.js';
import {supportExtrema} from '../frame/supportExtrema.js';
import {solveCommonCases} from '../flexibility/staticDispatch.js';
import {rackLineCaseSpec} from './caseSelection.js';
import {clearanceModel,minimumClearance} from './clearance.js';
const finite=Number.isFinite;
function cross(a,b){return [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];}
export function transferRackReactions(model,frame,lineId,groups={}){
 for(const n of model.nodes){
  const id=n.meta?.rackGroup,r=frame.results?.nodeResults?.[n.id]?.reaction;
  if(!id||!Array.isArray(r)||r.length!==6||!r.every(finite))continue;
  const g=groups[id]??={id,stationMm:n.x,elevationMm:n.z,forceN:[0,0,0],momentNmm:[0,0,0],pipeOnRackForceN:[0,0,0],pipeOnRackMomentNmm:[0,0,0],contributors:[]};
  const shift=cross([n.x-g.stationMm,n.y,n.z-g.elevationMm],r.slice(0,3));
  for(let i=0;i<3;i++){g.forceN[i]+=r[i];g.momentNmm[i]+=r[i+3]+shift[i];g.pipeOnRackForceN[i]-=r[i];g.pipeOnRackMomentNmm[i]-=r[i+3]+shift[i];}
  g.contributors.push({lineId,nodeId:n.id,x_mm:n.x,y_mm:n.y,z_mm:n.z,reaction:r});
 }
 return groups;
}
export function solveRackCaseSet(geometries,baseSettings,cases=[],opts={}){
 const results={},warnings=[],ids=Object.keys(geometries),samples=opts.clearanceSubdivisions??8,lineCalculations={};
 if(!Number.isInteger(samples)||samples<1||samples>64)throw Error('Clearance subdivisions must be 1–64.');
 const seen=new Set(['BASE']),unique=[];
 for(const c of cases){if(!c?.id||seen.has(c.id)){warnings.push('Missing, reserved or duplicate rack case ID.');continue;}seen.add(c.id);unique.push(c);}
 for(const id of ids){const spec=rackLineCaseSpec({...opts.project,globalSettings:{...opts.project?.globalSettings,frameSettings:baseSettings,rackCases:unique,rackRanges:opts.ranges??[],rackNozzlesJson:opts.nozzlesJson}},id,geometries[id],opts.assets);lineCalculations[id]=solveCommonCases(spec);warnings.push(...spec.warnings,...lineCalculations[id].warnings.map(w=>id+': '+w));}
 for(const c of unique){
  const frames={},groups={},failedLines=[],lineSummary={},envelopes={},caseWarnings=[],memberAssessments={};
  for(const id of ids){
   const model=geometries[id];
   try{
    const calculation=lineCalculations[id].results.cases[c.id],frame=calculation?.frame;
    if(!frame?.results?.nodeResults)throw Error(calculation?.warnings?.join('; ')||'Case equilibrium unavailable.');
    memberAssessments[id]=calculation.members;
    frames[id]=frame;transferRackReactions(model,frame,id,groups);
    caseWarnings.push(...frame.warnings.map(w=>id+': '+w));
    const components=Object.values(frame.results.componentResults??frame.results.memberResults??{}).map(x=>x.nominalMaxEquivalentStressMPa??x.sampledNominalVMMPa).filter(finite);
    const peak=components.length?Math.max(...components):null;
    lineSummary[id]={status:calculation.status,frameStatus:frame.status,massCoverage:frameMassCoverage(frame),massKg:frame.results.totalMassKg,peakNominalStressMPa:peak,firstFrequencyHz:frame.results.modal?.modes?.[0]?.frequencyHz??null};
    if(frame.status==='CALCULATED'||frame.methodId==='PHYSICAL_FORCE_FLEXIBILITY_3D'&&frame.results?.nodeResults){envelopes[id]=clearanceModel(model,frame,samples);caseWarnings.push(...envelopes[id].warnings.map(w=>id+': '+w));}
   }catch(e){failedLines.push(id);caseWarnings.push(id+': '+e.message);}
  }
  const pairs=[];
  for(let i=0;i<ids.length;i++)for(let j=i+1;j<ids.length;j++){
   const a=ids[i],b=ids[j],hit=envelopes[a]&&envelopes[b]?minimumClearance(envelopes[a],envelopes[b]):null;
   pairs.push({a,b,minimumClearanceMm:hit?.clearanceMm??null,criticalSegments:hit?.criticalSegments??null});
  }
  const expectedIds=opts.expectedLineIds??ids;
  for(const id of expectedIds)if(!Object.hasOwn(geometries,id)&&!failedLines.includes(id)){failedLines.push(id);caseWarnings.push(id+': requested rack line geometry unavailable.');}
  const resultMeaning=summarizeRackResults(expectedIds,geometries,frames,groups);
  const status=Object.values(lineSummary).some(l=>l.status==='FAILED')?'FAILED':!Object.keys(frames).length?'UNDEFINED':failedLines.length||Object.values(lineSummary).some(l=>l.status!=='CALCULATED')?'PARTIAL':'CALCULATED';
  results[c.id]={id:c.id,category:c.category??'OPERATING',status,frames,memberAssessments,supportGroups:groups,lineSummary,clearancePairs:pairs,failedLines,totalMassKg:resultMeaning.mass.knownMassKg,resultMeaning,warnings:[...new Set(caseWarnings)]};
 }
 const supportEnvelope={},clearanceEnvelope={};
 for(const c of Object.values(results)){
  for(const g of Object.values(c.supportGroups)){
   const r=supportEnvelope[g.id]??={id:g.id,force:Array(3).fill(null),moment:Array(3).fill(null)};
   for(const [k,v] of [['force',g.pipeOnRackForceN],['moment',g.pipeOnRackMomentNmm]])for(let i=0;i<3;i++)if(r[k][i]===null||Math.abs(v[i])>Math.abs(r[k][i].value))r[k][i]={value:v[i],caseId:c.id};
  }
  for(const p of c.clearancePairs)if(finite(p.minimumClearanceMm)){const key=JSON.stringify([p.a,p.b]),old=clearanceEnvelope[key];if(!old||p.minimumClearanceMm<old.minimumClearanceMm)clearanceEnvelope[key]={...p,caseId:c.id};}
 }
 return {cases:results,lineCalculations,supportEnvelope,signedSupportExtrema:supportExtrema(Object.values(results).flatMap(c=>Object.values(c.supportGroups).map(g=>({caseId:c.id,groupId:g.id,status:c.status,pointMm:[g.stationMm,0,g.elevationMm],forceN:g.pipeOnRackForceN,momentNmm:g.pipeOnRackMomentNmm})))),clearanceEnvelope:Object.values(clearanceEnvelope),warnings:[...warnings,'Case envelopes are component-wise extrema, not simultaneous resultant vectors. Rack lines are solved separately; structural steel flexibility and pipe-to-pipe contact are not coupled.']};
}
