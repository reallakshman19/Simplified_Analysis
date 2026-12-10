// ASME-declared, exact-geometry endpoint index records. No coefficients
// inferred from a similar component or downloaded manufacturer database.
const finite=Number.isFinite,nonblank=v=>typeof v==='string'&&v.trim().length>0;
const families=new Set(['TEE','OLET','REDUCER','WELD','FLANGE']);
const editions=new Set(['ASME B31J-2017','ASME B31J-2023']);
const factors=['axial','inPlane','outOfPlane','torsion'];
const near=(a,b)=>finite(a)&&finite(b)&&Math.abs(a-b)<=1e-8*Math.max(1,Math.abs(a),Math.abs(b));
const pipeDims=(s,end)=>{const m=s.meta??{},out=end==='END'&&s.type==='REDUCER';return {odMm:out?m.outletOdMm:m.pipe?.od_mm??m.od_mm??s.diameter,wallMm:out?m.outletWallMm:m.pipe?.wall_mm??m.wall_mm??s.thickness};};
const validSection=p=>finite(p.odMm)&&finite(p.wallMm)&&p.wallMm>0&&p.odMm>2*p.wallMm;
export function validateFittingIndexRules(data){
 if(!Array.isArray(data))return ['Expected an array of exact geometry ASME fitting records'];
 const seen=new Set(),issues=[];
 for(const r of data){const id=r?.id;
  if(!r||typeof r!=='object'||Array.isArray(r)||!nonblank(id)||seen.has(id)||!families.has(r.family)||!editions.has(r.edition)||!nonblank(r.configuration)||!nonblank(r.source)||r.location!=='PHYSICAL_PORT'||!nonblank(r.role)||!r.geometry||typeof r.geometry!=='object'||Array.isArray(r.geometry)||!Object.values(r.geometry).every(v=>finite(v)&&v>=0)||!factors.every(k=>finite(r[k])&&r[k]>=1))issues.push('Incomplete, duplicate or invalid fitting rule '+String(id??''));
  seen.add(id);
 }
 return issues;
}
export function endpointRuleGeometry(s,end,result,request){
 const family=request.family,p=pipeDims(s,end);if(!validSection(p))return null;
 const node=end==='START'?s.startNodeId:s.endNodeId,geometry={odMm:p.odMm,wallMm:p.wallMm},type=String(s.type??'PIPE').toUpperCase();
 if(['TEE','OLET'].includes(family)){
  const j=(result?.input?.fitting?.branchPorts??result?.fittingResolution?.branchPorts??[]).find(j=>j.nodeId===node&&j.status==='THREE_PORT');
  if(!j||!j.role||!['PIPE','TEE','OLET'].includes(type))return null;
  const {run,branch,branchAngleDeg,planeNormal}=j.geometry;
  if(!run?.length||run.length!==2||!branch||!run.every(validSection)||!validSection(branch)||!near(run[0].odMm,run[1].odMm)||!near(run[0].wallMm,run[1].wallMm)||!planeNormal)return null;
  const runPort=j.role==='RUN'?run.find(x=>x.memberId===s.id):branch;
  if(!runPort||!near(runPort.odMm,p.odMm)||!near(runPort.wallMm,p.wallMm))return null;
  return {role:j.role,geometry:{...geometry,runOdMm:run[0].odMm,runWallMm:run[0].wallMm,branchOdMm:branch.odMm,branchWallMm:branch.wallMm,branchAngleDeg},planeNormal};
 }
 if(family==='REDUCER'){
  if(type!=='REDUCER')return null;const other=pipeDims(s,end==='START'?'END':'START');
  if(!validSection(other)||near(p.odMm,other.odMm)||!finite(result?.lengthMm)||result.lengthMm<=0)return null;
  return {role:p.odMm>other.odMm?'LARGE':'SMALL',geometry:{...geometry,otherOdMm:other.odMm,otherWallMm:other.wallMm,lengthMm:result.lengthMm}};
 }
 if(family==='FLANGE'&&type!=='FLANGE'||family==='WELD'&&!['PIPE','REDUCER','FLANGE','ELBOW','BEND'].includes(type))return null;
 // A joint construction/dimensional witness must be explicitly identified for
 // welds/flanges: OD and wall alone cannot establish a code sketch.
 if(!request.geometry||typeof request.geometry!=='object'||Array.isArray(request.geometry)||!Object.keys(request.geometry).length||!Object.values(request.geometry).every(v=>finite(v)&&v>=0)||Object.keys(request.geometry).some(k=>Object.hasOwn(geometry,k)))return null;
 return {role:end,geometry:{...geometry,...request.geometry}};
}
export function resolveEndpointIndexRule(s,end,result,request,rules){
 const missing=warning=>({spec:null,warning});
 if(!request||typeof request!=='object'||Array.isArray(request)||!families.has(request.family)||!nonblank(request.configuration)||!editions.has(request.edition))return missing('Select exact ASME edition, fitting family and configuration.');
 if(!Array.isArray(rules)||validateFittingIndexRules(rules).length)return missing('No valid ASME fitting index registry supplied.');
 const actual=endpointRuleGeometry(s,end,result,request);
 if(!actual)return missing('Actual port geometry or connection construction is unavailable.');
 const sameGeometry=(a,b)=>Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(k=>near(a[k],b[k]));
 const matches=rules.filter(r=>r.family===request.family&&r.edition===request.edition&&r.configuration===request.configuration&&r.role===actual.role&&sameGeometry(r.geometry,actual.geometry));
 if(matches.length!==1)return missing(matches.length?'Ambiguous exact ASME fitting records; no automatic selection.':'No exact ASME fitting record matches the actual port; no interpolation or substitution.');
 const r=matches[0];
 if(!actual.planeNormal&&r.inPlane!==r.outOfPlane)return missing('Directional indices require a physical component plane; no arbitrary axis selected.');
 return {spec:{...r,ruleId:r.id,planeNormal:actual.planeNormal??null,geometry:actual.geometry},warning:null};
}
