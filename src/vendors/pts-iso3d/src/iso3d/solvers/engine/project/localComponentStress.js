import {resolveEndpointIndexRule} from './fittingIndexRules.js';
// Local end stress indices are independent of member compliance. Supplied ASME
// indices are not automatically generated or claimed as verified code values.
const types=new Set(['REDUCER','WELD','FLANGE','TEE','OLET','PIPE','VALVE','ELBOW','BEND']);
const finite=Number.isFinite;
export function localEndStress(row,spec){
 if(!row||!spec||!types.has(spec.family)||!/^ASME B31(?:J|\.3)-\d{4}$/.test(spec.edition??'')||!String(spec.source??'').trim())return null;
 const {axial,inPlane,outOfPlane,torsion}=spec;
 if(![axial,inPlane,outOfPlane,torsion].every(v=>finite(v)&&v>=1))return null;
 const {sectionA:A,sectionZ:Z,axialN:N,torsionNmm:T}=row;let {bendingYNmm:My,bendingZNmm:Mz}=row;
 if(spec.planeNormal){const axes=row.localAxes,n=spec.planeNormal,dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);if(!Array.isArray(axes)||axes.length!==3||!axes.every(r=>Array.isArray(r)&&r.length===3&&r.every(finite))||!Array.isArray(n)||n.length!==3||!n.every(finite)||Math.abs(dot(n,axes[0]))>1e-7)return null;const z=My*dot(n,axes[1])+Mz*dot(n,axes[2]),y=Math.sqrt(Math.max(0,My*My+Mz*Mz-z*z));My=y;Mz=z;}
 if(![A,Z,N,My,Mz,T].every(finite)||A<=0||Z<=0)return null;
 const axialMPa=axial*N/A,bendingMPa=Math.hypot(outOfPlane*My,inPlane*Mz)/Z,torsionMPa=torsion*T/(2*Z);
 return {axialMPa,bendingMPa,torsionMPa,screenMPa:Math.hypot(Math.abs(axialMPa)+bendingMPa,Math.sqrt(3)*torsionMPa),sectionA:A,sectionZ:Z,indices:{axial,inPlane,outOfPlane,torsion},family:spec.family,edition:spec.edition,source:spec.source,ruleId:spec.ruleId??null,ruleGeometry:spec.ruleId?spec.geometry:null,basis:spec.ruleId?'EXACT_ASME_DECLARED_PORT_INDEX_SCREEN_NOT_CODE_UTILIZATION':'SUPPLIED_LOCAL_END_INDEX_NOMINAL_SECTION_SCREEN_NOT_CODE_UTILIZATION'};
}
export function recoverLocalComponentEnds(segments,results,method,settings={}){
 const records={},warnings=[];
 for(const s of segments){const definitions=s.meta?.localEndIndices??{},requests=s.meta?.localEndRuleRequests??{};if(!Object.keys(definitions).length&&!Object.keys(requests).length)continue;
  const r=results[s.id],rows=method==='PHYSICAL'?r?.stations:r?.sectionRecovery?.sections,L=r?.lengthMm;
  for(const end of ['START','END']){let spec=definitions[end];const request=requests[end];if(!spec&&!request)continue;
   if(!spec&&request){const resolved=resolveEndpointIndexRule(s,end,r,request,settings.fittingIndexRules);spec=resolved.spec;if(!spec){const key=s.id+':'+end;warnings.push(key+': '+resolved.warning);records[key]={memberId:s.id,end,nodeId:end==='START'?s.startNodeId:s.endNodeId,status:'UNAVAILABLE',positionMm:null};continue;}}
   const key=s.id+':'+end,at=end==='START'?0:L,position=x=>method==='PHYSICAL'?x.stationMm:x.positionMm;
   const candidates=finite(at)?(rows??[]).filter(x=>Math.abs(position(x)-at)<=1e-7*Math.max(1,L)):[],preferred=end==='START'?'RIGHT':'LEFT';
   const row=candidates.find(x=>x.side===preferred)??candidates[0];
   const type=String(s.type??'PIPE').toUpperCase(),matches=spec.family===type||spec.family==='WELD'&&['PIPE','REDUCER','FLANGE','ELBOW','BEND'].includes(type)||['TEE','OLET'].includes(spec.family)&&type==='PIPE';
   const value=matches?localEndStress(row,spec):null;
   if(!value)warnings.push(key+': local index source, applicability, elastic section or four indices unavailable; nominal results retained.');
   records[key]={memberId:s.id,end,nodeId:end==='START'?s.startNodeId:s.endNodeId,positionMm:finite(at)?at:null,status:value?'SCREENED':'UNAVAILABLE',...value};
  }
 }
 return {records,warnings};
}
