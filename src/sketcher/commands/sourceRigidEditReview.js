// Source ISO rigid edit parity within a bounded terminal legacy CII body.
// Native review only: never rewrite the raw source, infer COG/inertia or authorize a solve.
import {prepareSourceImport} from '../../core/geometry/adapters/prepareSourceImport.js';
import {connectionIndex} from './connectionIndex.js';
import {multiSpanTransaction} from './multiSpanTransaction.js';
const finite=Number.isFinite,eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b),num=v=>typeof v==='number'||typeof v==='string'&&v.trim()?Number(v):NaN;
const xyz=v=>Array.isArray(v)&&v.length===3&&v.every(finite);
const dist=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
const keys=['x','y','z','rx','ry','rz'];
function reviewed(s,id){
 const m=connectionIndex(s.segments).byId.get(id),p=m?.properties,source=s.sourceModel;
 if(s.interactionMode!=='edit'||source?.format!=='uxml'||!source.legacyCiiProjection||typeof source.rawText!=='string'||source.rawText.length>2e6||!p?.sourceRigidWitness||p.type!=='RIGID'||p.calc3dRigid!==true||p.sourceRigidReplacement||m.manualLock||p.manualLock||p.locked)return null;
 let raw;try{raw=prepareSourceImport('uxml',source.rawText,{verticalAxis:source.appliedOrientation?.projectUpAxis??source.legacyRestraintAxis??'Z',orientation:source.appliedOrientation??null});}catch{return null;}
 const original=raw.segments.find(x=>x.id===id),r=source.records.find(x=>x.id===p.sourceComponentUid),or=raw.sourceModel.records.find(x=>x.id===p.sourceComponentUid);
 if(!original||!r||!or||!eq(r.raw,or.raw)||!eq(p.sourceRigidWitness,original.properties.sourceRigidWitness)||!eq([m.startNode,m.endNode],[original.startNode,original.endNode]))return null;
 const positions=[s.nodes[m.startNode]?.pos,s.nodes[m.endNode]?.pos];if(!positions.every(xyz)||dist(...positions)<=1e-6)return null;
 const prior=p.reviewedRigidBody,sourcePositions=[raw.nodes[m.startNode]?.pos,raw.nodes[m.endNode]?.pos];
 const prevMass=prior?.massKg??original.properties.componentWeight_kg;
 if(!eq(positions,prior?.positions??sourcePositions)||!finite(prevMass)||prevMass<0||p.componentWeight_kg!==prevMass||p.weight_kg!==prevMass||p.component?.componentWeight_kg!==prevMass||p.component?.weightIncludesBody!==true)return null;
 if(prior&&(prior.memberId!==id||prior.basis!=='USER_REVIEWED_RIGID_BODY_GEOMETRY_ONLY'||!eq(prior.sourceWitness,p.sourceRigidWitness)||!eq(prior.ports,[m.startNode,m.endNode])))return null;
 return {m,p,positions,prevMass,prior};
}
function freeTerminal(s,id){
 const n=s.nodes[id];return !!n&&n.type==='free'&&(!n.supportType||n.supportType==='free')&&!n.support&&!n.manualLock&&!n.locked&&!n.meta?.manualLock&&!n.meta?.sourceSupportRecords?.length&&!n.meta?.uxmlSupportRecords?.length&&!n.meta?.authoredSupport&&!Object.values(n.restraint??{}).some(Boolean)&&connectionIndex(s.segments).byNode.get(id)?.length===1;
}
export function rigidCogReceipt(positions,massKg,fraction,offsetMm,upAxis){
 if(!Array.isArray(positions)||positions.length!==2||!positions.every(xyz)||!finite(massKg)||massKg<0||!finite(fraction)||fraction<0||fraction>1||!xyz(offsetMm)||!['X','Y','Z'].includes(upAxis))return null;
 const [a,b]=positions,centerMm=a.map((v,i)=>v+(b[i]-v)*fraction+offsetMm[i]),gravityN=[0,0,0];gravityN['XYZ'.indexOf(upAxis)]=-massKg*9.80665;
 const r=centerMm.map((v,i)=>v-a[i]),momentNmm=[r[1]*gravityN[2]-r[2]*gravityN[1],r[2]*gravityN[0]-r[0]*gravityN[2],r[0]*gravityN[1]-r[1]*gravityN[0]];
 if(![...centerMm,...gravityN,...momentNmm].every(finite))return null;
 return {centerMm,gravityN,momentNmm,about:'START_PORT',upAxis,authority:'DRY_BODY_GRAVITY_WRENCH_ONLY_NO_SOLVER_OR_INERTIA_AUTHORITY'};
}
export function previewSourceRigidEdit(s,id,input){
 const r=reviewed(s,id);if(!r||!input)return null;const {m,p,positions,prior,prevMass}=r,action=input.action;
 const patch={};let properties,receipt;
 if(action==='convert'){
  const material=typeof input.material==='string'?input.material.trim():'',density=num(input.densityKgM3);
  if(!material||material.length>100||/^(unknown|unspecified|none|n\/a)$/i.test(material)||!finite(density)||density<=0||!(p.od_mm>2*p.wall_mm&&p.wall_mm>0))return null;
  properties={...p};for(const k of ['calc3dRigid','component','componentWeight_kg','weight_kg','massBasis','massKg','massSource','massOwnerId','massCenter','massCenterFraction','massCenterOffsetMm','inertiaKgMm2','reviewedRigidBody','customRigidName','physicalLengthMm','componentLengthBasis','componentLength_mm','componentType','componentCatalogueRow','sourceStiffness','sourceProcess'])delete properties[k];
  // Explicit new working material, source process retained only as immutable evidence.
  const process=p.sourceProcess??null;
  receipt={basis:'USER_REVIEWED_RIGID_TO_PIPE_GEOMETRY_ONLY',memberId:id,sourceWitness:p.sourceRigidWitness,positions,ports:[m.startNode,m.endNode],retiredDryBodyMassKg:prevMass,retiredCOG:prior?.cog??null,retiredSourceProcess:process,material,densityKgM3:density};
  Object.assign(properties,{type:'PIPE',material,materialDensity_kg_m3:density,...(p.pipe?{pipe:{...p.pipe,material,materialDensity_kg_m3:density}}:{}),sourceRigidReplacement:receipt,componentMechanicsReview:'GEOMETRY_ONLY_UNQUALIFIED'});
 }else if(action==='edit'){
  const lengthMm=num(input.lengthMm),massKg=num(input.massKg),name=typeof input.name==='string'?input.name.trim():'',fixedEnd=input.fixedEnd;
  if(!finite(lengthMm)||lengthMm<=1e-6||!finite(massKg)||massKg<0||name.length>100||/[\x00-\x1f\x7f]/.test(name)||!['start','end'].includes(fixedEnd))return null;
  const [a,b]=positions,L=dist(a,b),fixed=fixedEnd==='start'?0:1,other=1-fixed,next=positions.map(v=>[...v]);
  if(Math.abs(lengthMm-L)>1e-7){
   const port=other===0?m.startNode:m.endNode;if(!freeTerminal(s,port))return null;
   next[other]=positions[fixed].map((v,i)=>v+(positions[other][i]-v)*lengthMm/L);
   if(!xyz(next[other])||Object.entries(s.nodes).some(([k,n])=>k!==port&&xyz(n.pos)&&dist(n.pos,next[other])<=1e-6))return null;
   patch[port]={...s.nodes[port],pos:next[other]};
  }
  let cog=null;if(input.cogEnabled===true){
   const fraction=num(input.fraction),offsetMm=Array.isArray(input.offsetMm)?input.offsetMm.map(num):null,upAxis=s.sourceModel.appliedOrientation?.projectUpAxis??s.sourceModel.legacyRestraintAxis??'Z';
   if(input.upAxis!=null&&input.upAxis!==upAxis)return null;const gravity=rigidCogReceipt(next,massKg,fraction,offsetMm,upAxis);if(!gravity)return null;
   cog={fraction,offsetMm,...gravity};
  }
  receipt={basis:'USER_REVIEWED_RIGID_BODY_GEOMETRY_ONLY',memberId:id,sourceWitness:p.sourceRigidWitness,ports:[m.startNode,m.endNode],positions:next,lengthMm,massKg,name,fixedEnd,cog};
  properties={...p,componentWeight_kg:massKg,weight_kg:massKg,component:{...p.component,weightIncludesBody:true,componentWeight_kg:massKg},customRigidName:name,reviewedRigidBody:receipt,componentMechanicsReview:'GEOMETRY_ONLY_UNQUALIFIED'};
 }else return null;
 return {id,input:structuredClone(input),receipt,patch,properties,base:s.segments,nodes:s.nodes,source:s.sourceModel,revision:s.modelRevision,epoch:s.interactionEpoch};
}
export function commitSourceRigidEdit(s,p){
 if(!p||p.base!==s.segments||p.nodes!==s.nodes||p.source!==s.sourceModel||p.revision!==s.modelRevision||p.epoch!==s.interactionEpoch)return null;
 const q=previewSourceRigidEdit(s,p.id,p.input);if(!q||!eq(p.receipt,q.receipt))return null;
 const m=s.segments.find(e=>e.id===q.id),tx=multiSpanTransaction(s,[{id:m.id,segments:[{...m,properties:q.properties}]}],q.patch);return tx?{...tx,selectedSegmentId:m.id}:null;
}
