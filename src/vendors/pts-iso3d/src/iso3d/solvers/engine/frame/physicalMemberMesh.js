import {sliceSection} from '../adapters/memberPartition.js';
import {massForSegment} from '../props/sectionProps.js';
import {axesTransform3d,transpose,mv} from './stiffness3d.js';
const finite=Number.isFinite,xyz=n=>[n.x,n.y,n.z],sub=(a,b)=>a.map((v,i)=>v-b[i]),vec=v=>Array.isArray(v)&&v.length===3&&v.every(finite);
export function hasExplicitCenter(meta={}){
 return meta.massCenter!=null||meta.massCenterFraction!=null||meta.massCenterOffsetMm!=null;
}
export function centerDefinition(s,delta,settings={}){
 const m=s.meta??{},local=m.massCenter;
 if(!hasExplicitCenter(m))return null;
 if(local!=null&&(typeof local!=='object'||Array.isArray(local)))throw Error('Invalid local COG '+s.id);
 if(local?.offsetLocalMm!=null&&!vec(local.offsetLocalMm))throw Error('Invalid local COG offset '+s.id);
 const fraction=local?.positionFraction??m.massCenterFraction??settings.rigidMassCenterFraction??.5;
 const offset=local?.offsetLocalMm!=null?mv(transpose(axesTransform3d(delta,m.localPlaneNormal??m.localZDirection).R),local.offsetLocalMm):m.massCenterOffsetMm??[0,0,0];
 if(!finite(fraction)||fraction<0||fraction>1||!vec(offset))throw Error('Invalid component COG '+s.id);
 return {fraction,offset,inertia:m.inertiaKgMm2??[0,0,0]};
}
// Each computational child owns only the portion of the original rigid arms
// that overlaps its physical station interval. No fictitious large stiffness.
export function localEndArms(s,L){
 const m=s.meta??{},offsets=m.rigidEndOffsetsMm;
 if(offsets==null)return [0,0];
 if(!Array.isArray(offsets)||offsets.length!==2||!offsets.every(v=>finite(v)&&v>=0))throw Error('Invalid rigid end offsets '+s.id);
 const interval=m.sourceInterval??[0,1],span=interval[1]-interval[0],parent=L/span;
 if(!(span>0&&offsets[0]+offsets[1]<parent))throw Error('Rigid end offsets must leave a positive flexible core on '+s.id);
 const lo=interval[0]*parent,hi=interval[1]*parent;
 return [Math.max(0,Math.min(hi,offsets[0])-lo),Math.max(0,hi-Math.max(lo,parent-offsets[1]))];
}
// Optional physical refinements are advisory. Keep the source untouched and
// calculate the remaining physical model with explicit warnings.
export function sanitizePhysicalOptions(s,a,b,settings={}){
 const meta={...s.meta},member={...s,meta},warnings=[],delta=sub(xyz(b),xyz(a)),L=Math.hypot(...delta);
 if(meta.inertiaKgMm2!=null&&(!vec(meta.inertiaKgMm2)||meta.inertiaKgMm2.some(v=>v<0))){delete meta.inertiaKgMm2;warnings.push(s.id+': invalid point inertia omitted from the remaining model.');}
 if(hasExplicitCenter(meta))try{centerDefinition(member,delta,settings);}catch(e){for(const k of ['massCenter','massCenterFraction','massCenterOffsetMm'])delete meta[k];warnings.push(e.message+'; explicit COG omitted; distributed mass or configured rigid COG basis retained.');}
 if(meta.rigidEndOffsetsMm!=null){try{if(meta.arc&&(!Array.isArray(meta.rigidEndOffsetsMm)||meta.rigidEndOffsetsMm.some(v=>v!==0)))throw Error('Curved rigid end offsets not represented on '+s.id);localEndArms(member,L);}catch(e){delete meta.rigidEndOffsetsMm;warnings.push(e.message+'; original elastic length retained for this calculation.');}}
 return {member,warnings,partial:warnings.length>0};
}
export function compileStraightPhysicalMember(s,a,b,settings,makeNode,makeMember,addMass){
 const m=s.meta??{},p=xyz(a),d=sub(xyz(b),p),L=Math.hypot(...d);
 if(!(L>0))throw Error('Invalid straight member length '+s.id);
 if(m.rigid===true||s.type==='RIGID')return null;
 const center=centerDefinition(s,d,settings),[left,right]=localEndArms(s,L);
 if(!center&&!left&&!right)return null;
 const at=t=>p.map((v,i)=>v+d[i]*t),tol=64*Number.EPSILON*Math.max(1,L);
 const points=[0,1,...(left>tol&&left<L-tol?[left/L]:[]),...(right>tol&&right<L-tol?[1-right/L]:[]),...(center&&center.fraction>tol/L&&center.fraction<1-tol/L?[center.fraction]:[])].sort((a,b)=>a-b).filter((v,i,ar)=>i===0||Math.abs(v-ar[i-1])*L>tol);
 const ids=points.map((t,i)=>i===0?a.id:i===points.length-1?b.id:makeNode(s.id+'::physical-node:'+i,at(t)));
 const physicalLength=m.physicalLengthMm??L,parentMass=massForSegment(s,physicalLength,settings),children=[],stations=[];
 if(center){const i=points.findIndex(t=>Math.abs(t-center.fraction)*L<=tol);addMass(ids[i],{id:s.id,massKg:parentMass.steelKg,offsetMm:center.offset,inertiaKgMm2:center.inertia,source:parentMass.source,basis:parentMass.basis});}
 for(let i=1;i<points.length;i++){
  const lo=points[i-1],hi=points[i],fraction=hi-lo,mid=(lo+hi)/2,cut=sliceSection(s,lo,hi),id=makeMember(s.id+'::physical:'+i);
  const meta={...cut.meta,sourcePhysicalMemberId:s.id,physicalLengthMm:physicalLength*fraction,rigidEndOffsetsMm:undefined,massCenter:undefined,massCenterFraction:undefined,massCenterOffsetMm:undefined,inertiaKgMm2:undefined};
  if(center){meta.massKg=0;meta.dryMassUnavailable=parentMass.dryMassKnown===false;delete meta.massKgPerM;}
  else if(m.massKg!=null)meta.massKg=m.massKg*fraction;
  const rigid=mid*L<left||mid*L>L-right;
  let start=ids[i-1],end=ids[i],type=cut.type;
  if(rigid){
   const mass=massForSegment({...cut,meta},meta.physicalLengthMm,settings),cog=mass.totalKg>0?.5+(mass.massVariationKg[0]+mass.massVariationKg[1])/(12*mass.totalKg):.5;
   const reverse=mid*L>L-right&&left+right<L-tol;
   if(reverse)[start,end]=[end,start];
   type='RIGID';Object.assign(meta,{rigid:true,generatedRigidArm:true,computedArmMass:mass,massKg:mass.steelKg,fluidMassKg:mass.fluidKg,fluidVolumeMm3:undefined,massCenterFraction:reverse?1-cog:cog,massCenterOffsetMm:[0,0,0]});
  }
  children.push({...cut,id,type,startNodeId:start,endNodeId:end,meta});
  stations.push({childId:id,startMm:lo*physicalLength,endMm:hi*physicalLength,reversed:start!==ids[i-1],kind:rigid?'RIGID':'ELASTIC'});
 }
 return {children,stations,pointMassKg:center?parentMass.steelKg:0,lengthMm:physicalLength,flexibleLengthMm:Math.max(0,L-left-right),rigidEndOffsetsMm:[left,right],center:center?{nodeId:ids[points.findIndex(t=>Math.abs(t-center.fraction)*L<=tol)],fraction:center.fraction,offsetMm:center.offset}:null};
}
