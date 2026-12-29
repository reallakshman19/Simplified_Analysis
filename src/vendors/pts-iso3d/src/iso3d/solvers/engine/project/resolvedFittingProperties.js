// One source-member fitting decision, before physical or meshed assembly.
import {BEND_SCREEN,weldingElbowFactors,B31J_ELBOW_METHOD,isB31JElbowMethod} from '../props/bendFactors.js';
import {resolveMemberConstitutive} from './resolvedMemberProperties.js';
import {sub,dot,norm,finite,cross,scale,add} from '../flexibility/vector.js';
import {classifyIsoBranchPorts} from '../flexibility/branchPorts.js';
const positive=v=>Number.isFinite(v)&&v>0,xyz=n=>[n.x,n.y,n.z];
const fittingTypes=new Set(['ELBOW','BEND','ARC','TEE','OLET','REDUCER','FLANGE','VALVE']);
function portDirection(s,a,b,end){
 const arc=s.meta?.arc,d=sub(xyz(b),xyz(a));
 if(!arc){const L=norm(d);return L>0?{direction:scale(d,1/L),lengthMm:L}:null;}
 if(!finite(arc.centerMm,3)||!finite(arc.normal,3)||!positive(norm(arc.normal))||!Number.isFinite(arc.sweepRad)||!positive(Math.abs(arc.sweepRad)))return null;
 const n=scale(arc.normal,1/norm(arc.normal)),u=sub(xyz(a),arc.centerMm),R=norm(u),t=cross(n,u);
 if(!positive(R)||!positive(norm(t))||Math.abs(dot(n,u))>R*1e-7)return null;
 return {direction:scale(t,Math.sign(arc.sweepRad)*(end==='START'?1:-1)/norm(t)),lengthMm:R*Math.abs(arc.sweepRad)};
}
export function fittingContext(geometry,settings={}){
 const rigidNodes=new Set();
 const byNode=new Map((geometry.nodes??[]).map(n=>[n.id,n])),ports=new Map();
 for(const s of geometry.segments??[]){for(const [node,other,end] of [[s.startNodeId,s.endNodeId,'START'],[s.endNodeId,s.startNodeId,'END']]){const a=byNode.get(node),b=byNode.get(other);if(!a||!b)continue;const p=portDirection(s,a,b,end),arr=ports.get(node)??[],outlet=end==='END'&&String(s.type).toUpperCase()==='REDUCER';arr.push({memberId:s.id,end,type:String(s.type??'PIPE').toUpperCase(),direction:p?.direction??null,odMm:outlet?s.meta?.outletOdMm??null:s.meta?.pipe?.od_mm??s.meta?.od_mm??s.diameter??null,wallMm:outlet?s.meta?.outletWallMm??null:s.meta?.pipe?.wall_mm??s.meta?.wall_mm??s.thickness??null,lengthMm:p?.lengthMm??null});ports.set(node,arr);}}
 for(const s of geometry.segments??[])if(['FLANGE','RIGID'].includes(String(s.type).toUpperCase())||s.meta?.rigid===true){if(s.meta?.massBasis==='Kinematic offset only')continue;rigidNodes.add(s.startNodeId);rigidNodes.add(s.endNodeId);}
 for(const l of settings.rigidLinks??geometry.rigidLinks??[])if(l.enabled!==false){rigidNodes.add(l.masterNodeId);rigidNodes.add(l.slaveNodeId);}
 const branches=new Map();
 for(const [node,raw] of ports){if(raw.length<3)continue;const legs=[...raw].sort((a,b)=>String(a.memberId).localeCompare(String(b.memberId)));if(legs.some(p=>!p.direction)){branches.set(node,{nodeId:node,status:'UNRESOLVED_PORTS',ports:legs});continue;}
  const classification=classifyIsoBranchPorts(legs.map(port=>port.direction));
  if(!classification){branches.set(node,{nodeId:node,status:'UNRESOLVED_PORTS',ports:legs});continue;}
  const branch=legs[classification.branch],[a,b]=classification.run.map(i=>legs[i]),n=cross(a.direction,branch.direction),length=norm(n);
  branches.set(node,{nodeId:node,status:length>1e-8?'THREE_PORT':'UNRESOLVED_PORTS',run:[a,b],branch,planeNormal:length>1e-8?scale(n,1/length):null,branchAngleDeg:Math.acos(Math.min(1,Math.abs(dot(a.direction,branch.direction))))*180/Math.PI});
 }
 return {rigidNodes,branches};
}
function pressureForFactors(s,settings){
 const m=s.meta??{},p={...settings.pressure,...m.pressure,...settings.pressureOverrides?.[m.sourceMemberId??s.id],...settings.pressureOverrides?.[s.id],...settings.casePressure};
 return p.internalMPa??settings.pressureMPa??m.pressureMPa??null;
}
export function resolveFittingProperties(s,a,b,settings={},context={rigidNodes:new Set()}){
 const m=s.meta??{},type=String(s.type??'PIPE').toUpperCase(),arc=m.arc,warnings=[];
 const k=m.bendingFlexibility??settings.bendingFlexibility??1,i=m.bendingStressFactor??settings.bendingStressFactors?.[type]??1;
 const explicitScalar=m.bendingStressFactor!=null||settings.bendingStressFactors?.[type]!=null;
 if(!positive(k)||!positive(i))throw Error(s.id+': invalid scalar fitting factor');
 const normal=arc?.normal??m.localPlaneNormal,axis=a&&b?sub(xyz(b),xyz(a)):null;
 const plane=finite(normal,3)&&norm(normal)>0&&(arc||axis&&norm(axis)>0&&Math.abs(dot(normal,axis))/(norm(normal)*norm(axis))<1-1e-10);
 const R=arc&&a&&finite(arc.centerMm,3)?norm(sub(xyz(a),arc.centerMm)):null;
 const od=m.pipe?.od_mm??m.od_mm??s.diameter,wall=m.pipe?.wall_mm??m.wall_mm??s.thickness;
 let df=m.bendFactors??null,automaticUnavailable=false,stressFactors=null,directionalSource=df?'SUPPLIED':null;
 if(isB31JElbowMethod(m.bendFactorMethod)||m.bendFactorMethod===BEND_SCREEN){
  if(m.bendFactorMethod===BEND_SCREEN)warnings.push('Approximate circular bend screen. Verify factors and end conditions before code use.');
  let result;
  const rigidEnds=[s.startNodeId,s.endNodeId].filter(id=>context.rigidNodes.has(id)).length;
  if(m.bendFactorMethod===B31J_ELBOW_METHOD&&rigidEnds)result={factors:null,warnings:['Unflanged bend method is not applicable to a directly attached flange or rigid link.']};
  else if(!arc||!plane||!['PIPE','ELBOW','BEND','ARC'].includes(type))result={factors:null,warnings:['Selected B31J bend method requires actual circular elbow geometry and bend plane.']};
  else if(!a||!b||!positive(R)||!Number.isFinite(arc.sweepRad)||Math.abs(dot(scale(normal,1/norm(normal)),sub(xyz(a),arc.centerMm)))>R*1e-7||norm(sub(add(arc.centerMm,add(scale(sub(xyz(a),arc.centerMm),Math.cos(arc.sweepRad)),scale(cross(scale(normal,1/norm(normal)),sub(xyz(a),arc.centerMm)),Math.sin(arc.sweepRad)))),xyz(b)))>Math.max(1e-5,R*1e-7))result={factors:null,warnings:['Actual arc endpoints, normal and sweep disagree; automatic elbow factors unavailable.']};
  else{
   const pressureMPa=pressureForFactors(s,settings);
   const defaultWithoutPressure=m.bendPressureCorrection==='YES'&&pressureMPa==null
    &&['PROJECT_DEFAULT','SOLVER_INPUT'].includes(m.bendPressureCorrectionSource);
   const pressureCorrection=defaultWithoutPressure?'NO':m.bendPressureCorrection;
   let E=null;
   if(pressureCorrection==='YES')try{E=resolveMemberConstitutive(s,settings).E;}catch(error){warnings.push(error.message);}
   result=weldingElbowFactors({odMm:od,wallMm:wall,bendRadiusMm:R,sweepRad:arc.sweepRad,pressureCorrection,pressureMPa,modulusMPa:E,method:m.bendFactorMethod,flexibilityOption:m.bendFlexibilityOption,rigidEnds,rigidCorrection:m.bendRigidCorrection});
   if(defaultWithoutPressure&&result.factors)warnings.push('Case pressure is unset. Calculated B31J factors without pressure correction.');
  }
  warnings.push(...result.warnings);
  if(result.factors){df=result.factors;directionalSource=m.bendFactorMethod===BEND_SCREEN?'BEND_SCREEN':'B31J_ELBOW';}
  else {automaticUnavailable=true;warnings.push('Automatic bend factors unavailable; explicit factors or nominal section mechanics retained.');}
 }else if(!df&&m.bendFactorMethod==null&&settings.bendFlexibilityModel==='CLASSICAL_SCREENING'&&arc){
  const h=wall*R/((od-wall)/2)**2;
  if(positive(h)&&od>2*wall&&wall>0&&R>od/2&&plane){const flex=Math.max(1,1.65/h);df={method:'LEGACY_UNPRESSURIZED_BEND_SCREENING',source:'Explicit classical unpressurized bend screening; no code compliance claim',h,flexibilityInPlane:flex,flexibilityOutOfPlane:flex,sifInPlane:Math.max(1,.9/h**(2/3)),sifOutOfPlane:Math.max(1,.75/h**(2/3))};directionalSource='CLASSICAL';}
  else {automaticUnavailable=true;warnings.push('Classical bend screening unavailable for supplied section/radius; nominal factors retained.');}
 }else if(m.bendFactorMethod&&!isB31JElbowMethod(m.bendFactorMethod)){automaticUnavailable=true;warnings.push('Selected fitting rule unavailable: '+m.bendFactorMethod);}
 if(df&&(!plane||type==='REDUCER')){warnings.push('Directional fitting factors not applied without a defined bend plane or supported section; nominal section mechanics retained.');df=null;automaticUnavailable=true;}
 if(df){
  const vals=[df.flexibilityInPlane??k,df.flexibilityOutOfPlane??k,df.sifInPlane??i,df.sifOutOfPlane??i];
  if(!vals.every(positive)){warnings.push('Invalid directional fitting factors; nominal section mechanics retained.');df=null;automaticUnavailable=true;}
  else {if((positive(df.sifInPlane)||explicitScalar)&&(positive(df.sifOutOfPlane)||explicitScalar))stressFactors={inPlane:vals[2],outOfPlane:vals[3]};
   df={...df,flexibilityInPlane:vals[0],flexibilityOutOfPlane:vals[1],sifInPlane:stressFactors?.inPlane??null,sifOutOfPlane:stressFactors?.outOfPlane??null};if(!String(df.source??'').trim())warnings.push('Directional bend factors are user inputs without recorded source/edition.');}
 }
 const isFitting=fittingTypes.has(type)||!!arc;
 if(!df&&explicitScalar)stressFactors={inPlane:i,outOfPlane:i};
 const status=df?(automaticUnavailable?'EXPLICIT_FALLBACK':df.method??'USER_DIRECTIONAL_FACTORS'):explicitScalar?'USER_SCALAR_SCREEN':isFitting||automaticUnavailable?'UNAVAILABLE':'NOMINAL_SECTION';
 if((isFitting||df)&&!stressFactors)warnings.push('Local fitting stress factors unavailable; nominal section stress only, not a code fitting assessment.');
 if(arc&&!df&&m.bendingFlexibility==null)warnings.push('Curved member uses nominal/global flexibility; unity is not a code elbow factor.');
 const branchPorts=[s.startNodeId,s.endNodeId].map(id=>context.branches?.get(id)).filter(Boolean).map(j=>({nodeId:j.nodeId,status:j.status,role:j.status==='THREE_PORT'?(j.branch.memberId===s.id?'BRANCH':j.run.some(p=>p.memberId===s.id)?'RUN':null):null,geometry:j}));
 return {factors:df,directionalSource:df?directionalSource:null,branchPorts,scalarFlexibility:k,scalarSif:i,planeNormal:plane?normal:null,stressFactors,status,automaticUnavailable,warnings};
}
export function applyFittingResolution(s,resolution){
 return {...s,meta:{...s.meta,bendFactors:resolution.factors??undefined,bendingFlexibility:resolution.scalarFlexibility,bendingStressFactor:resolution.scalarSif,localPlaneNormal:resolution.planeNormal??undefined,fittingResolution:resolution}};
}
