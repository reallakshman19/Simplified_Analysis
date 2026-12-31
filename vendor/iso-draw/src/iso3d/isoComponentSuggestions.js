import {computeElbowArcMeta} from './isoUxmlAttrHelper.js';
import {suggestedSolid} from './solvers/engine/frame/localSolid.js';
import {waterDensity} from './isoWaterDensity.js';
import {B31J_BEND,BEND_SCREEN,B31J_ELBOW_METHOD} from './solvers/engine/props/bendFactors.js';

const xyz=n=>[n.x,n.y,n.z];
const distance=(a,b)=>Math.hypot(...a.map((x,i)=>x-b[i]));
function importedArc(s,graph,nodes){
 const refs=graph?.anchors?.filter(a=>a.componentId===s.meta?.sourceComponentId);
 if(!refs||refs.length!==3||refs.some(a=>!a.point))return null;
 const [p,c,q]=['EP1','CP','EP2'].map(role=>refs.find(a=>a.role===role)?.point);
 if(!p||!c||!q)return null;
 const a=xyz(nodes.get(s.startNodeId)),b=xyz(nodes.get(s.endNodeId));
 const shift=(a,p)=>xyz(p).map((x,i)=>a[i]-x);
 const match=(p,q)=>distance(shift(a,p),shift(b,q))<1e-5;
 const translation=match(p,q)?shift(a,p):match(q,p)?shift(a,q):null;
 if(!translation)return null;
 const cp=xyz(c).map((x,i)=>x+translation[i]);
 const length=distance(a,cp);
 if(!(length>0&&Math.abs(length-distance(b,cp))<1e-5))return null;
 const {arc}=computeElbowArcMeta(a,cp,b,length);
 return arc;
}

// Proposals are materialized in the editable project before the worker loses
// the original source graph. Never infer a bend from a chord alone.
export function componentSuggestions(doc,config={}){
 const fluids=new Map(),insulation=new Map();
 for(const c of doc.sourceMap?.graph?.components??[]){
  if(!c.pipelineRef)continue;
  const set=fluids.get(c.pipelineRef)??new Set();
  const fluid=c.rawAttributes?.FLUID;
  if(fluid)set.add(String(fluid).trim().toUpperCase());
  fluids.set(c.pipelineRef,set);
  const specs=insulation.get(c.pipelineRef)??new Set();
  if(c.rawAttributes?.['INSULATION-SPEC'])specs.add(String(c.rawAttributes['INSULATION-SPEC']).toUpperCase());
  insulation.set(c.pipelineRef,specs);
 }
 const nodes=new Map(doc.nodes.map(n=>[n.id,n])),changes=[];
 const rigid=new Set(doc.segments.filter(s=>s.meta?.rigid||['RIGID','FLANGE'].includes(s.type))
  .flatMap(s=>[s.startNodeId,s.endNodeId]));
 for(const s of doc.segments){
  const m=s.meta??{},patch={};
  if(m.massBasis==='Kinematic offset only'){
   if(m.fluidMassKg===0&&m.fluidVolumeMm3==null)changes.push({id:s.id,patch:{fluidVolumeMm3:0}});
   continue;
  }
  const specs=insulation.get(m.sourceLineRef);
  if(m.insulationMm>0&&m.insulationDensityKgM3==null&&config.insulationDensityKgM3==null
    &&!m.auxiliaryRefs?.insulation&&specs?.size===1&&specs.has('MINERAL-WOOL')){
   patch.insulationDensityKgM3=100;
   patch.insulationSource='Suggested ProRox PS 960 minimum density. Verify actual product and jacket.';
   if((s.type==='RIGID'||m.rigid)&&m.insulationOdMm==null&&s.diameter>0)
    patch.insulationOdMm=m.flangeOdMm??s.diameter;
  }
  const line=fluids.get(m.sourceLineRef);
  const water=m.service?String(m.service).trim().toUpperCase()==='WATER':line?.size===1&&line.has('WATER');
  if(water&&m.fluidDensityKgM3==null&&config.fluidDensityKgM3==null&&config.fluidDensityOverrideKgM3==null
    &&m.fluidMassKg==null&&!m.auxiliaryRefs?.fluid&&Number.isFinite(m.internalMPa)&&m.internalMPa>=0){
   const rho=waterDensity(m.tOperate,m.internalMPa+.101325);
   if(rho!=null){
    patch.fluidDensityKgM3=rho;
    patch.fluidDensitySource='Suggested IF97 water at '+m.tOperate+' °F, '+m.internalMPa+' MPa gauge + 1 atm. Verify phase.';
   }
  }
  if((m.rigid||s.type==='RIGID')&&m.fluidVolumeMm3==null&&m.fluidMassKg==null&&!m.generatedRigidArm
    &&m.massOwnerSpec?.fluidVolumeMm3==null&&m.massOwnerSpec?.fluidMassKg==null&&s.thickness>0&&s.diameter>2*s.thickness){
   const a=nodes.get(s.startNodeId),b=nodes.get(s.endNodeId);
   const length=a&&b?distance(xyz(a),xyz(b)):null;
   if(length>0&&Number.isFinite(length)){
    patch.fluidVolumeMm3=Math.PI/4*(s.diameter-2*s.thickness)**2*length;
    patch.fluidVolumeSource='Suggested full nominal bore × span. Verify cavity, branch overlap and fill.';
   }
  }
  if((m.rigid||s.type==='RIGID')&&!m.rigidSection&&m.massBasis!=='Kinematic offset only'&&s.diameter>0&&s.thickness>0){
   patch.rigidSection={enabled:true,coverageVerified:false,coverageSource:'',odMm:s.diameter,effectiveWallMm:s.thickness*(1-(m.millTolerance??0)/100)-(m.corrosionMm??0),
    normalFactor:1,torsionFactor:1,allowableMPa:null,source:'Reference pipe section · verify component dimensions'};
  }
  if(!m.localSolid&&(!m.rigidSection||m.rigidSection.enabled!==false)){
   const local=suggestedSolid(s);
   if(local)patch.localSolid=local;
  }
  if(s.type==='REDUCER'&&!m.reducerSection){
   patch.reducerSection={concentric:m.subtype==='CONCENTRIC',coneLengthMm:null,normalWallMm:null};
   if(!m.taperPressureModel)patch.taperPressureModel='LOCAL_CYLINDER_SCREEN';
  }
  if(['ELBOW','BEND'].includes(s.type)&&!m.bendFactors&&!m.bendingFlexibility&&!m.bendingStressFactor){
   const arc=m.arc??importedArc(s,doc.sourceMap?.graph,nodes);
   if(!arc)continue;
   if(!m.arc)patch.arc=arc;
   const theta=Math.abs(arc.sweepRad);
   const end=rigid.has(s.startNodeId)||rigid.has(s.endNodeId);
   if((!m.bendFactorMethod||m.bendFactorMethod===B31J_ELBOW_METHOD||m.bendFactorMethod===BEND_SCREEN)&&!m.bendRigidCorrection&&
      (end||Math.abs(theta-Math.PI/2)>1e-6)&&theta>=Math.PI/4-1e-4&&theta<=Math.PI/2+1e-4)
    patch.bendFactorMethod=B31J_BEND;
  }
  if(Object.keys(patch).length)changes.push({id:s.id,patch});
 }
 return changes;
}
export function applyComponentSuggestions(doc,changes){
 const edits=new Map(changes.map(c=>[c.id,c.patch]));
 return {...doc,segments:doc.segments.map(s=>edits.has(s.id)?{...s,meta:{...s.meta,...edits.get(s.id)}}:s)};
}
