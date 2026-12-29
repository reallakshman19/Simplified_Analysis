// Generated locally from frozen CFDEI TypeScript; do not edit.
                                                                                                                                                                      
                                   
                                                                      
import {buildPriorChordReference} from "./pipeStressChordReference.js";
                                
const row=(v        )    =>v&&typeof v==="object"&&!Array.isArray(v)?v       :{};
const rows=(v        )      =>Array.isArray(v)?v.map(row):[];
const need=(ok        ,why       )=>{if(!ok)throw Error("Prior source projection HOLD: "+why);},num=(x        ,label       )       =>{need(typeof x==="number"&&Number.isFinite(x),label);return x          ;};
const text=(x        ,label       )=>{need(typeof x==="string"&&x.length>0,label);return x          ;};
const vec=(x        ,label       )     =>{need(Array.isArray(x)&&x.length===3,label);return (x             ).map(v=>num(v,label))        ;};
const rotate=(v     )     =>[v[0],v[2],-v[1]||0],mm=(v     )     =>rotate(v).map(x=>x/1000)        ;
const only=(v    ,keys         ,label       )=>need(Object.keys(v).every(k=>keys.includes(k)),"unrepresented original "+label);
const add=(a     ,b     )     =>a.map((x,i)=>x+b[i])        ;
const lerp=(a     ,b     ,t       )     =>a.map((x,i)=>x+(b[i]-x)*t)        ;
const dist=(a     ,b     )=>Math.hypot(...a.map((x,i)=>x-b[i]));
const annulus=(od       ,thick       )=>Math.PI/4*(od*od-(od-2*thick)**2);
const insulation=(od       ,t       ,rho       )=>Math.PI/4*((od+2*t)**2-od**2)*rho;
                                               
                                                                                                                                                                                                                                                                         
                                                                                                                                                                                                                                                                   
 
/** Pure preview: source-authored reviewed canonical model only, no UXML mutation, no numerical solve. */
export function preparePriorColdProjection(evidence        ,inventory                       )                              {
 need(inventory.verifiedCustody&&inventory.caseFormula,"source byte and canonical digests must match");
 const e=row(evidence),input=row(e.input),g=row(input.geometry),s=row(input.baseSettings??input.settings);need(e.sourceSha256===inventory.sourceSha256&&e.inputSha256===inventory.inputSha256,"stale reviewed inventory");
 need(s.arcFormulation==="chord"&&s.arcMaxAngleDeg===5&&s.linearSolver==="sparse","exact source 5° sparse chord basis required");
 only(input,["geometry","settings","baseSettings","steps","adaptive","laws"],"input fields");only(g,["unit","nodes","segments"],"geometry fields");only(s,["accelerationMmS2","thermalEnabled","pressureMPa","linearSolver","contacts","nodeOverrides","rigidLinks","constraints","arcMaxAngleDeg","arcFormulation","includeMovements","contactRecovery","contactMaxIterations"],"case settings");
 const v=rows(g.nodes),members=rows(g.segments),nodeIds         =[],nodesM       =[],elements                        =[],supports                           =[],supportIds         =[],rigidBodies                          =[],kinematicLinks                              =[],mechanicalMaterial                                                    ={},warnings         =[],sourceMaterials                      ={};
 const nodes=new Map               (),elementIds=new Set        (),supportIdSet=new Set        ();
 const addNode=(id       ,p     )=>{need(!nodes.has(id),"duplicate node "+id);const i=nodesM.length;nodes.set(id,i);nodesM.push(p);nodeIds.push(id);return i;};
 const index=(id        )=>{const i=nodes.get(text(id,"node identity"));need(i!==undefined,"missing node "+id);return i ;};
 const addSupport=(id       ,q                         )=>{need(!supportIdSet.has(id),"duplicate support "+id);supportIdSet.add(id);supportIds.push(id);supports.push(q);};
 for(const n of v){only(n,["id","x","y","z","restraint"],"node fields");const id=text(n.id,"node id"),i=addNode(id,mm([num(n.x,"x"),num(n.y,"y"),num(n.z,"z")]));need(n.restraint==="FREE"||n.restraint==="ANCHOR","unsupported node restraint "+id);if(n.restraint==="ANCHOR")addSupport("anchor:"+id,{kind:"anchor",nodeIndex:i});}
 let massKg=0,rigidMassKg=0,arcChildren=0;
 const baseKeys=new Set(["densityKgM3","modulusMPa","explicitModulusOverride","poisson","fluidDensityKgM3","insulationMm","insulationDensityKgM3"]);
 for(const m of members){
  const id=text(m.id,"member id"),type=text(m.type,"member type"),md=row(m.meta),a=index(m.startNodeId),b=index(m.endNodeId),p=nodesM[a],q=nodesM[b],l=dist(p,q),od=num(m.diameter,"diameter")/1000,t=num(m.thickness,"wall")/1000;
  need(l>0&&od>2*t&&t>0,"invalid source geometry "+id);only(m,["id","startNodeId","endNodeId","type","diameter","thickness","material","meta"],"member fields");sourceMaterials[id]=text(m.material,"source material basis");need(md.explicitModulusOverride===true,"explicit source modulus required "+id);
  const rho=num(md.densityKgM3,"source density"),E=num(md.modulusMPa,"source E")*1e6,nu=num(md.poisson,"source nu"),fluid=num(md.fluidDensityKgM3,"source fluid density"),ins=num(md.insulationMm,"source insulation")/1000,insRho=num(md.insulationDensityKgM3,"source insulation density");need(rho>0&&E>0&&nu>=0&&nu<.5&&fluid>=0&&ins>=0&&insRho>=0,"source properties "+id);
  if(rho<1||E<30e9)warnings.push(id+" retains unusual prior diagnostic modulus/density; do not use as plant material qualification.");
  if(type==="RIGID"){
   only(md,[...baseKeys,"rigid","massKg","massScope","massBasis","massSource","fluidVolumeMm3","insulationOdMm","massCenterFraction","massCenterOffsetMm"],"rigid member fields");
   need(md.rigid===true&&md.massScope==="OWNER"&&md.massBasis==="USER_OVERRIDE","unrecognized original rigid mass basis "+id);
   const dry=num(md.massKg,"rigid dry mass"),volume=num(md.fluidVolumeMm3,"rigid fluid volume")*1e-9,insOd=num(md.insulationOdMm,"rigid insulation OD")/1000,f=num(md.massCenterFraction,"rigid COG fraction"),offset=mm(vec(md.massCenterOffsetMm,"rigid COG offset"));
   need(dry>=0&&volume>=0&&insOd>0&&f>=0&&f<=1,"invalid rigid mass/COG "+id);
   const mass=dry+fluid*volume+l*insulation(insOd,ins,insRho);massKg+=mass;rigidMassKg+=mass;
   rigidBodies.push({id,startNode:a,endNode:b,massKg:mass,cogM:add(lerp(p,q,f),offset),zeroThermalStrainReviewed:true,evidenceRef:inventory.inputSha256});continue;
  }
  need(type==="PIPE"||type==="ELBOW"||type==="REDUCER","unsupported member "+id);
  const allowed=new Set([...baseKeys,...(type==="ELBOW"?["arc","bendRadiusMm","bendingFlexibility","bendingStressFactor"]:type==="REDUCER"?["outletOdMm","outletWallMm"]:[])]);
  need(Object.keys(md).every(k=>allowed.has(k)),"unrepresented original flexible-member property "+id);
  const addElement=(part                      )=>{need(!elementIds.has(part.id),"duplicate generated member "+part.id);elementIds.add(part.id);elements.push(part);mechanicalMaterial[part.id]={youngsModulusPa:E,poissonsRatio:nu,metalDensityKgM3:rho};};
  const bpart                      ={id,startNode:a,endNode:b,outerDiameterMm:od*1000,wallThicknessMm:t*1000,fittingKind:"straight",pressurePa:0,deltaTempC:0,fluidDensityKgM3:fluid,insulationMassKgM:insulation(od,ins,insRho)};
  const weight=(d       ,thick       )=>rho*annulus(d,thick)+fluid*Math.PI/4*(d-2*thick)**2+insulation(d,ins,insRho);
  if(type==="ELBOW"){
   need(md.bendingFlexibility===1&&md.bendingStressFactor===1,"non-unit reviewed arc reference factors "+id);const arc=row(md.arc),mesh=buildPriorChordReference({id,startNodeId:nodeIds[a],endNodeId:nodeIds[b],startM:p,endM:q,centerM:mm(vec(arc.centerMm,"arc centre")),normal:rotate(vec(arc.normal,"arc normal")),sweepRad:num(arc.sweepRad,"arc sweep"),maxAngleDeg:5});
   for(const n of mesh.nodes.slice(1,-1))addNode(n.id,n.positionM);
   for(const c of mesh.members){addElement({...bpart,id:c.id,startNode:index(c.startNodeId),endNode:index(c.endNodeId),sourceChord:{sourceMemberId:id,startStationM:c.startStationM,endStationM:c.endStationM,physicalLengthM:c.physicalLengthM}});}
   massKg+=mesh.physicalLengthM*weight(od,t);arcChildren+=mesh.members.length;
  }else if(type==="REDUCER"){
   const d2=num(md.outletOdMm,"outlet OD")/1000,t2=num(md.outletWallMm,"outlet wall")/1000;need(d2>2*t2&&t2>0,"invalid taper outlet "+id);
   addElement({...bpart,fittingKind:"reducer",physicalTaper:{endOuterDiameterMm:d2*1000,endWallThicknessMm:t2*1000,concentric:true,sifInPlane:1,sifOutOfPlane:1,endInsulationMassKgM:insulation(d2,ins,insRho)}});
   massKg+=l*(weight(od,t)+4*weight((od+d2)/2,(t+t2)/2)+weight(d2,t2))/6;
  }else{addElement(bpart);massKg+=l*weight(od,t);}
 }
 const laws=new Map(rows(input.laws).map(v=>[text(v.id,"law id"),v]));for(const c of rows(s.contacts)){
  only(c,["id","nodeId","axis","normal","gapMm","frictionCoefficient","bilateral","settlementMm","normalStiffnessNPerMm"],"contact fields");const id=text(c.id,"contact"),law=laws.get(id),nodeIndex=index(c.nodeId),normal=rotate(vec(c.normal,"normal")),gapM=num(c.gapMm,"gap")/1000,frictionMu=num(c.frictionCoefficient,"friction"),stiffnessNm=c.normalStiffnessNPerMm==null?undefined:num(c.normalStiffnessNPerMm,"finite stiffness")*1000,bilateral=c.bilateral===true;
  if(law){const raw=vec(law.sourceCosines,"original law direction"),nrm=vec(c.normal,"contact normal"),alignment=raw.reduce((a,x,i)=>a+x*nrm[i],0)/Math.hypot(...raw);need(Math.abs(alignment-(law.direction==="NEGATIVE_FREE"?-1:1))<1e-7,"original law direction disagrees "+id);need(law.nodeId===c.nodeId&&stiffnessNm===num(law.k1NPerMm,"law k1")*1000&&frictionMu===0&&bilateral===(law.direction==="DOUBLE_ACTING"),"law and normal contact disagree "+id);laws.delete(id);}
  addSupport(id,{kind:"normal_constraint",nodeIndex,direction:normal,gapM,bilateral,frictionMu,stiffnessNm,...(law?{bilinear:{basis:"MONOTONIC_ELASTIC_BRANCH",yieldForceN:num(law.fyN,"law yield"),postYieldStiffnessNm:num(law.k2NPerMm,"law k2")*1000}}:{})});
 }
 need(laws.size===0,"unrepresented source bilinear laws");
 for(const l of rows(s.rigidLinks)){const startNode=index(l.masterNodeId),endNode=index(l.slaveNodeId);need(dist(nodesM[startNode],nodesM[endNode])<1e-9,"noncoincident CNode link");kinematicLinks.push({id:text(l.id,"link"),startNode,endNode,evidenceRef:inventory.inputSha256});}
 const dofMap                      ={x:0,y:2,z:1,rx:3,ry:5,rz:4};for(const c of rows(s.constraints)){const term=rows(c.terms)[0],dof=dofMap[text(term.dof,"zero mask")];need(dof!==undefined&&c.value===0,"unsupported nonzero mask");addSupport(text(c.id,"mask id"),{kind:"fixed_dof",nodeIndex:index(term.nodeId),dof});}
 for(const [id,v] of Object.entries(row(s.nodeOverrides))){const loads=row(row(v).loads);addSupport("H:"+id,{kind:"spring_hanger",nodeIndex:index(id),coldLoadN:num(loads.z,"source H"),springRateNm:0});}
 return{sourceSha256:inventory.sourceSha256,inputSha256:inventory.inputSha256,caseFormula:inventory.caseFormula ,nodeIds,nodesM,elements,supports,supportIds,rigidBodies,kinematicLinks,mechanicalMaterial,massKg,rigidMassKg,sourceMembers:members.length,sourceMemberIds:members.map(m=>text(m.id,"member id")),sourceMaterials,arcChildren,warnings};
}


/** Assemble a separate mechanical-only reference spec. Caller must retain the source preview/accept gate.
 * Does not solve; no fabricated code allowable or expansion coefficient is inserted.
 */
export function buildPriorColdMechanicalSpec(p                              ,s                                                             ,precisionMethod                                  )                        {
 need(p.sourceSha256===s.sourceSha256&&p.inputSha256===s.inputSha256,"stale source and prior schedule");
 const first=p.mechanicalMaterial[p.elements[0]?.id];need(first&&p.elements.length>0,"no reviewed elastic source properties");
 return {
  name:"Reviewed prior cold mechanical reference",referenceCase:{id:s.caseId,formula:p.caseFormula,authority:"OWNER_BENCHMARK_REFERENCE",evidenceRef:"Canonical source "+p.inputSha256+" · prior accepted receipt "+s.receiptSha256,verified:true,beamTheory:"EULER_BERNOULLI_SOURCE_REFERENCE",loadFractions:[...s.fractions],...(precisionMethod?{precisionMethod}:{})},
  supportStabilityProfile:"EXACT_NORMAL_REFERENCE",nodesM:p.nodesM.map(x=>[...x]        ),elements:structuredClone(p.elements),supports:structuredClone(p.supports),rigidBodies:structuredClone(p.rigidBodies),kinematicLinks:structuredClone(p.kinematicLinks),mechanicalReferenceMaterialByElement:structuredClone(p.mechanicalMaterial),
  ...first,reviewedSource:{networkId:"prior-cold:"+p.inputSha256,nodeIds:[...p.nodeIds],supportRecordIds:[...p.supportIds],priorCanonical:{sourceSha256:p.sourceSha256,inputSha256:p.inputSha256,priorResultSha256:s.priorResultSha256,scheduleReceiptSha256:s.receiptSha256,precisionManifestSha256:s.precisionManifestSha256,coordinateTransform:"X_Z_MINUS_Y_MM_TO_M",sourceMemberIds:[...p.sourceMemberIds],materialBasisByMember:{...p.sourceMaterials}}}
 };
}
