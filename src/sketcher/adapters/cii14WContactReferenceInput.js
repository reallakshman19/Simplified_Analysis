// Full-source gravity/contact diagnostic only. No operating thermal/pressure,
// code stress, plant acceptance or other declared load vector is implied.
import {normalizeRigidForestReference} from './cii14RigidForestReference.js';
const sub=(a,b)=>a.map((v,i)=>v-b[i]),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],unit=v=>v.map(x=>x/Math.hypot(...v));
const need=(ok,msg)=>{if(!ok)throw Error(msg);};
export function buildCii14WContactInput({nodes,members,native,materialReview,contactReview,rigidReview,reducerReview,options,origin}){
 need(native.status==='VERIFIED_ORIGINAL_BYTES'&&native.geometry.status==='NATIVE_FIELDS_REVIEWED'&&materialReview.sourceSha256===native.sourceSha256&&contactReview.sourceSha256===native.sourceSha256,'Verified source review evidence required.');
 need(options?.confirmed===true&&[1,1.75].includes(options.rigidInsulationFactor)&&options.idealNativeRigidSentinel===true,'Explicit W-only and rigid marker/insulation bases required.');
 need(contactReview.unresolved.length===0&&contactReview.totals.positiveFriction>0&&native.misc.hangers.length===0&&native.displacements.rows.length===0,'Full native friction reference requires all contact laws represented and no unreviewed prescribed motion or hanger.');
 need(materialReview.totals.unresolved===0&&materialReview.totals.tiny===0&&rigidReview.rows.length===native.rigids.rows.length&&reducerReview.rows.length===native.reducers.rows.length,'Cold material, rigid and reducer evidence incomplete.');
 need(nodes.length>0&&nodes.length<=1000&&members.length<=2000,'Reference exceeds bounded source scope.');
 const byE=new Map(native.memberInputs.rows.map(x=>[x.element,x])),byMat=new Map(materialReview.rows.map(x=>[x.element,x.properties])),byRigid=new Map(native.rigids.rows.map(x=>[x.element,x])),byReducer=new Map(native.reducers.rows.map(x=>[x.element,x])),byNode=new Map(nodes.map(n=>[n.id,n])),seen=new Set(),ledger=[],seenBends=new Set();
 const geomNodes=nodes.map(n=>{need(Array.isArray(n.point)&&n.point.length===3&&n.point.every(Number.isFinite),'Invalid physical node');const [x,y,z]=sub(n.point,origin);return {id:n.id,x,y,z,restraint:'FREE'};});
 const segments=members.map(m=>{
  const r=byE.get(m.element),P=byMat.get(m.element),rigid=byRigid.get(m.element),reducer=byReducer.get(m.element),arc=m.arc,a=byNode.get(m.startNodeId),b=byNode.get(m.endNodeId);
  need(r&&P&&a&&b&&['PIPE','ELBOW','OLET','REDUCER','RIGID','FLANGE','VALVE'].includes(m.type),'Unsupported native physical owner '+m.id);
  seen.add(m.element);const D=r.odMm,t=r.wallMm,ins=r.insulationMm,L=arc?arc.radius*arc.sweep:Math.hypot(...sub(b.point,a.point));
  need(D>2*t&&t>0&&L>.002&&[P.pipeDensityKgM3.value,P.coldModulusMPa.value,P.poisson.value,ins,r.fluidDensityRawKgM3,r.insulationDensityRawKgM3].every(Number.isFinite)&&P.pipeDensityKgM3.value>=1&&P.coldModulusMPa.value>0&&P.poisson.value>0&&P.poisson.value<.5,'Invalid reviewed native cold section/material or unresolved micro-span '+m.id);
  const meta={densityKgM3:P.pipeDensityKgM3.value,modulusMPa:P.coldModulusMPa.value,explicitModulusOverride:true,poisson:P.poisson.value,fluidDensityKgM3:r.fluidDensityRawKgM3,insulationMm:ins,insulationDensityKgM3:r.insulationDensityRawKgM3};
  let type=m.type;if(type==='OLET')type='PIPE'; // explicit annulus diagnostic, not a code OLET assessment.
  if(rigid){need(['RIGID','FLANGE','VALVE'].includes(m.type)&&Math.abs(L-rigid.lengthMm)<=.02,'Native rigid span/type mismatch '+m.id);type='RIGID';Object.assign(meta,{rigid:true,massKg:rigid.dryBodyMassKg,massScope:'OWNER',massBasis:'USER_OVERRIDE',massSource:'NATIVE_CII_DRY_WEIGHT_REFERENCE',fluidVolumeMm3:rigid.zeroWeight?0:Math.PI/4*(D-2*t)**2*L,insulationOdMm:D,insulationMm:rigid.zeroWeight?0:ins,insulationDensityKgM3:r.insulationDensityRawKgM3*options.rigidInsulationFactor,massCenterFraction:.5,massCenterOffsetMm:[0,0,0]});}
  else need(!['RIGID','FLANGE','VALVE'].includes(m.type),'Native rigid weight unavailable '+m.id);
  if(reducer){need(m.type==='REDUCER'&&Number(a.station)===reducer.from&&Number(b.station)===reducer.to&&reducer.authority==='NATIVE_DIRECTED_OUTLET_ANNULUS_ONLY','Directed native reducer mismatch '+m.id);Object.assign(meta,{outletOdMm:reducer.outletOdMm,outletWallMm:reducer.outletWallMm});}
  else need(m.type!=='REDUCER','Native reducer outlet missing '+m.id);
  if(arc){const row=native.bends.rows.find(x=>x.element===m.element);need(m.type==='ELBOW'&&row&&Math.abs(arc.radius-row.radiusMm)<=1e-6&&arc.sweep>0&&arc.sweep<Math.PI,'Native circular arc mismatch '+m.id);seenBends.add(m.element);Object.assign(meta,{arc:{centerMm:sub(arc.center,origin),normal:unit(cross(sub(a.point,arc.center),sub(b.point,arc.center))),sweepRad:arc.sweep},bendRadiusMm:arc.radius,bendingFlexibility:1,bendingStressFactor:1});}
  else need(m.type!=='ELBOW','Native physical elbow arc missing '+m.id);
  ledger.push({id:m.id,element:m.element,sourceRecordId:m.sourceRecordId,sourceType:m.type,referenceType:type,startNodeId:m.startNodeId,endNodeId:m.endNodeId,L});
  return {id:m.id,startNodeId:m.startNodeId,endNodeId:m.endNodeId,type,diameter:D,thickness:t,material:'NATIVE_COLD_MATERIAL_DIAGNOSTIC',meta};
 });
 need(seen.size===native.memberInputs.rows.length,'Not every native source element has physical coverage in this reference.');
 need(seenBends.size===native.bends.rows.length,'Not every native bend is reconstructed.');
 const stations=new Map();for(const n of nodes){if(n.station==null||!/^\d+$/.test(String(n.station)))continue;const key=Number(n.station);need(!stations.has(key),'Original station identity ambiguous '+key);stations.set(key,n.id);}
 const contacts=contactReview.rows.flatMap(r=>{const nodeId=stations.get(r.station);need(nodeId,'Missing original contact station '+r.station);need(['EXPLICIT_NATIVE_RIGID_SENTINEL_COMPARE'].includes(r.stiffnessBasis),'Non-rigid-marker contact stiffness requires separate reviewed method.');const id='native:'+r.line,base={id,nodeId,axis:'CUSTOM',normal:r.axis,gapMm:r.gapMm,frictionCoefficient:r.frictionCoefficient};if(r.oneWay)return [base];if(r.gapMm===0)return [{...base,bilateral:true}];return [{...base,id:id+':+'},{...base,id:id+':-',normal:r.axis.map(v=>-v||0)}];});
 const forest=normalizeRigidForestReference({unit:'mm',nodes:geomNodes,segments});
 return {input:{geometry:forest.geometry,baseSettings:{accelerationMmS2:[0,0,-9806.65],thermalEnabled:false,linearSolver:'sparse',contacts,arcMaxAngleDeg:5,arcFormulation:'chord',includeMovements:true},steps:[{id:'SUS_W_ONLY',category:'SUSTAINED',settings:{caseMechanicalFactor:1,caseThermalFactor:0}}],adaptive:{sustained:true,thermal:false}},ledger,forest:{components:forest.components,changes:forest.changes},sourceSha256:native.sourceSha256,origin,sourceElements:native.memberInputs.rows.length,representedElements:seen.size,scope:'ACTUAL_SOURCE_GRAVITY_ONLY_CONTACT_REFERENCE',options};
}
