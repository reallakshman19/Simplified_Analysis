/** Cold reference member compiler. No material, mass, fitting or source repair is inferred. */
import { buildPriorChordReference } from '../../vendor/rust-pipe-stress/pipeStressChordReference.js';
import { resolveMemberConstitutive } from '../../../src/iso3d/solvers/engine/project/resolvedMemberProperties.js';
import { massForSegment } from '../../../src/iso3d/solvers/engine/props/sectionProps.js';
import { rigidWeight } from '../../../src/iso3d/solvers/engine/frame/rigidLinks.js';
import { resolveMassInputs } from '../../../src/iso3d/solvers/engine/props/massInputBasis.js';
export const rotateRust = v=>[v[0],v[2],-v[1]||0];
export const toRustM = v=>rotateRust(v).map(x=>x/1000);
export const fromRust = v=>[v[0],-v[2]||0,v[1]];
export const xyz = n=>[n.x,n.y,n.z];
export const need = (ok,where,msg)=>{if(!ok)throw Error('Rust cold reference HOLD · '+where+' · '+msg);};
const finite=Number.isFinite;
const positive=x=>finite(x)&&x>0;
const count=x=>Array.isArray(x)?x.length:x&&typeof x==='object'?Object.keys(x).length:0;
const annulus=(d,t)=>Math.PI/4*(d*d-(d-2*t)**2);
const weight=(od,t,rho,fluid,ins,ir)=>rho*annulus(od,t)+fluid*Math.PI/4*(od-2*t)**2+ir*annulus(od+2*ins,ins);

export function compileRustMembers(geometry,base,model) {
  const {nodesM,nodeIds,elements,materials,rigidBodies}=model;
  const ids=new Map(nodeIds.map((n,i)=>[n,i]));
  const sourceNodes=new Map(geometry.nodes.map(n=>[n.id,n]));
  const legacy=[];
  let massKg=0;
  for(const s of geometry.segments){
    const m=s.meta??{},id=s.id,a=ids.get(s.startNodeId),b=ids.get(s.endNodeId);
    need(a!=null&&b!=null&&a!==b,id,'missing member endpoints');
    const p=nodesM[a],q=nodesM[b],L=Math.hypot(...q.map((x,i)=>x-p[i]));
    need(L>1e-6,id,'zero, sub-millimetric or invalid member length');
    need(!m.sourceRigidReview,id,'review original rigid body in Engineering Table');
    need(!m.branchFitting&&!m.sourceTeeEnd&&!m.localSolid&&!m.nativeArc&&!m.generatedRigidArm&&!m.componentStiffness&&!m.rigidEndOffsetsMm,id,'unsupported local fitting/junction/mesh mechanics');
    need(!count(m.memberLoads)&&!count(m.distributedLoads)&&!m.wind,id,'member loads outside the named cold case');
    need(!m.stiffnessFactor||m.stiffnessFactor===1,id,'unrepresented stiffness factor');
    const isRigid=m.rigid===true||s.type==='RIGID';
    const cold={...base,thermalEnabled:false,caseThermalFactor:0,caseMechanicalFactor:1,structuralWallBasis:'NOMINAL',
      pressureMPa:0,caseOperateF:m.tInstall??base.tInstall,tOperateOverrideF:m.tInstall??base.tInstall,tInstallOverrideF:m.tInstall??base.tInstall};
    if(isRigid){
      const mi=resolveMassInputs(m,cold);
      need(positive(s.diameter)&&positive(s.thickness)&&s.diameter>2*s.thickness,id,'explicit rigid OD/wall required for legacy comparison');
      need(finite(m.massKg)&&m.massKg>=0&&m.massSource&&m.massBasis!=='UNAVAILABLE',id,'review explicitly owned rigid dry mass');
      need(m.massCenter==null,id,'local-axis rigid COG override needs explicit resolved global source review');
      need(finite(m.massCenterFraction)&&m.massCenterFraction>=0&&m.massCenterFraction<=1&&Array.isArray(m.massCenterOffsetMm)&&m.massCenterOffsetMm.length===3&&m.massCenterOffsetMm.every(finite),id,'review explicit COG centreline fraction and XYZ offset');
      need(finite(mi.fluid.value)&&mi.fluid.value>=0&&finite(mi.thickness.value)&&mi.thickness.value>=0,id,'review fluid/insulation quantities');
      const rw=rigidWeight(s,sourceNodes.get(s.startNodeId),sourceNodes.get(s.endNodeId),[0,0,-9806.65],cold);
      need(rw.inputIssues.length===0,id,'incomplete rigid mass: '+rw.inputIssues.join(', '));
      massKg+=rw.totalKg;
      rigidBodies.push({id,startNode:a,endNode:b,massKg:rw.totalKg,cogM:toRustM(rw.centerMm),zeroThermalStrainReviewed:true});
      legacy.push({id,startNodeId:s.startNodeId,endNodeId:s.endNodeId,type:'RIGID',diameter:s.diameter,thickness:s.thickness,material:s.material??'Explicit rigid cold review',meta:{
        rigid:true,massKg:m.massKg,massScope:'OWNER',massBasis:'USER_OVERRIDE',massSource:m.massSource,
        fluidDensityKgM3:mi.fluid.value,...(m.fluidVolumeMm3!=null?{fluidVolumeMm3:m.fluidVolumeMm3}:{fluidMassKg:rw.fluidKg}),
        insulationMm:mi.thickness.value,insulationDensityKgM3:mi.insulation.value??0,insulationOdMm:m.insulationOdMm??s.diameter,massCenterFraction:m.massCenterFraction,massCenterOffsetMm:m.massCenterOffsetMm}});
      continue;
    }
    const type=s.type;
    need(['PIPE','ELBOW','REDUCER'].includes(type),id,'only straight pipe, reviewed chord elbows and concentric taper supported');
    need(s.material,id,'explicit material identity required');
    need(m.massCenter==null&&m.massCenterFraction==null&&m.massCenterOffsetMm==null,id,'elastic mass COG override not represented by the distributed reference');
    need(m.arc==null||type==='ELBOW',id,'arc geometry attached to a non-elbow member');
    need((m.bendingFlexibility??base.bendingFlexibility??1)===1&&(m.bendingStressFactor??base.bendingStressFactors?.[type]??1)===1&&!m.bendFactors,id,'non-unit or directional flexibility/SIF not represented');
    need(!(m.corrosionMm>0||m.millTolerance>0||base.corrosionMm>0||base.millTolerance>0)||base.structuralWallBasis==='NOMINAL',id,'effective-wall stiffness is not the nominal cold reference; select reviewed nominal basis');
    const mech=resolveMemberConstitutive(s,cold);
    const E=mech.E,nu=mech.poisson;
    need(mech.sec.factor===1,id,'non-unit component stiffness factor not represented');
    need(['USER_OVERRIDE','DECLARED_EXACT_SOURCE'].includes(mech.modulusBasis)&&positive(E),id,'supply reviewed explicit or exact-source cold elastic modulus');
    need(['USER_OVERRIDE','DECLARED_EXACT_SOURCE'].includes(mech.trace.poissonBasis)&&finite(nu)&&nu>=0&&nu<.5,id,'supply reviewed explicit or exact-source Poisson ratio');
    need(Math.abs(mech.G-E/(2*(1+nu)))<=1e-8*E,id,'independent shear modulus law not represented');
    const mass=massForSegment(s,L*1000,cold),mi=mass.inputBasis;
    need(mass.inputIssues.length===0,id,'review mass basis: '+mass.inputIssues.join(', '));
    const rho=mi.density.value,fluid=mi.fluid.value,ins=mi.thickness.value/1000,ir=mi.insulation.value??0;
    need(positive(rho)&&finite(fluid)&&fluid>=0&&finite(ins)&&ins>=0&&finite(ir)&&ir>=0,id,'explicit metal/fluid/insulation mass properties required');
    need(m.massKg==null&&m.massKgPerM==null,id,'elastic installed/catalogue mass override not qualified for geometry-derived reference');
    const od=mech.sec.nominalOD,t=mech.sec.nominalWall;
    const bpart={id,startNode:a,endNode:b,outerDiameterMm:od,wallThicknessMm:t,fittingKind:'straight',pressurePa:0,deltaTempC:0,
      fluidDensityKgM3:fluid,insulationMassKgM:ir*annulus(od/1000+2*ins,ins)};
    const mat={youngsModulusPa:E*1e6,poissonsRatio:nu,metalDensityKgM3:rho};
    const put=el=>{need(!Object.hasOwn(materials,el.id),id,'duplicate child member');elements.push(el);materials[el.id]=mat;};
    const old={id,startNodeId:s.startNodeId,endNodeId:s.endNodeId,type,diameter:od,thickness:t,material:s.material,meta:{
      densityKgM3:rho,modulusMPa:E,explicitModulusOverride:true,poisson:nu,fluidDensityKgM3:fluid,insulationMm:ins*1000,insulationDensityKgM3:ir}};
    if(type==='ELBOW'){
      need(m.arc&&m.bendingFlexibility===1&&m.bendingStressFactor===1&&!m.bendFactors,id,'explicit unit bend flexibility/SIF and reviewed geometric arc required (no B31J assessment)');
      const arc=m.arc;
      const mesh=buildPriorChordReference({id,startNodeId:nodeIds[a],endNodeId:nodeIds[b],startM:p,endM:q,centerM:toRustM(arc.centerMm),normal:rotateRust(arc.normal),sweepRad:arc.sweepRad,maxAngleDeg:5});
      for(const n of mesh.nodes.slice(1,-1)){need(!ids.has(n.id),id,'duplicate chord node');ids.set(n.id,nodesM.length);nodeIds.push(n.id);nodesM.push(n.positionM);}
      for(const c of mesh.members)put({...bpart,id:c.id,startNode:ids.get(c.startNodeId),endNode:ids.get(c.endNodeId),sourceChord:{sourceMemberId:id,startStationM:c.startStationM,endStationM:c.endStationM,physicalLengthM:c.physicalLengthM}});
      Object.assign(old.meta,{arc:structuredClone(arc),bendRadiusMm:m.bendRadiusMm,bendingFlexibility:1,bendingStressFactor:1});
      massKg+=mesh.physicalLengthM*weight(od/1000,t/1000,rho,fluid,ins,ir);
    }else if(type==='REDUCER'){
      const od2=m.outletOdMm,t2=m.outletWallMm;
      need(positive(od2)&&positive(t2)&&od2>2*t2&&m.eccentric!==true&&!m.eccentricFlatSide&&!/ECCENTRIC/i.test(m.subtype??m.component?.subtype??'')&&!m.reducerSection,id,'review concentric taper dimensions; local section/eccentric basis held');
      put({...bpart,fittingKind:'reducer',physicalTaper:{endOuterDiameterMm:od2,endWallThicknessMm:t2,concentric:true,sifInPlane:1,sifOutOfPlane:1,endInsulationMassKgM:ir*annulus(od2/1000+2*ins,ins)}});
      Object.assign(old.meta,{outletOdMm:od2,outletWallMm:t2});
      massKg+=L*(weight(od/1000,t/1000,rho,fluid,ins,ir)+4*weight((od+od2)/2000,(t+t2)/2000,rho,fluid,ins,ir)+weight(od2/1000,t2/1000,rho,fluid,ins,ir))/6;
    }else{put(bpart);massKg+=L*weight(od/1000,t/1000,rho,fluid,ins,ir);}
    legacy.push(old);
  }
  return {legacy,massKg};
}
