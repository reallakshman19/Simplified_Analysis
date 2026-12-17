import { pcdCircularSection as circularSection } from '../../core/pcd/pcdApi.js';
import { weldoletSifReview } from '../weldoletSifReview.js';

const dot=(a,b)=>a.reduce((v,x,i)=>v+x*b[i],0);
const cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a];
const vector=v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite);
const unit=v=>{
 const n=vector(v)?Math.hypot(...v):0;
 return n>1e-9?v.map(x=>x/n):null;
};
const routeAxis=m=>m&&vector(m.startMm)&&vector(m.endMm)?unit(m.endMm.map((v,i)=>v-m.startMm[i])):null;
const finite=Number.isFinite;

// Evaluate one physical section, not the chord basis. The load vectors are
// the recovered frame-end actions (opposite senses at the two ends).
export function recoverBm3SustainedSection({pipe,corrosion,pressure,pressureBasis,indices,tangent,plane,element,end,surface=false}){
 const missing=reason=>({reason});
 if(!finite(corrosion)||corrosion<0)return missing('No valid corrosion allowance declared in the source.');
 const section=circularSection({od:pipe?.od_mm,wall:pipe?.wall_mm,corrosion});
 if(!section)return missing('The declared corrosion allowance leaves no valid pipe section.');
 if(!['MEMBRANE_ONLY','CLOSED_END_EXTENSION'].includes(pressureBasis)||!finite(pressure)||pressure<0)return missing('Applied pressure or its axial-force basis is not verified.');
 if(!Array.isArray(indices)||indices.length!==4||!indices.every(x=>finite(x)&&x>=1))return missing('Applicable sustained indices are not verified.');
 const t=unit(tangent), normal=unit(plane);
 if(!t||!normal||Math.abs(dot(t,normal))>1e-7)return missing('The physical section axes could not be established.');
 const out=unit(cross(t,normal)), [ii,io,it,ia]=indices;
 const o=end==='START'?0:end==='END'?6:null, axes=element?.localAxes;
 const loads=surface?element?.elasticEndForces:element?.localEndForces;
 if(o===null||axes?.length!==3||!axes.every(vector)||loads?.length!==12||!loads.every(finite))
  return missing('No solved end loads at this physical section.');
 const global=k=>[0,1,2].map(j=>axes.reduce((s,v,i)=>s+v[j]*loads[o+k+i],0));
 const force=global(0), moment=global(3);
 const axialN=(o===0?-1:1)*dot(force,t);
 const inPlaneNmm=dot(moment,normal),outOfPlaneNmm=dot(moment,out),torsionNmm=dot(moment,t);
 const pressureMPa=pressure*Math.PI*section.id**2/(4*section.area), axialMPa=axialN/section.area;
 const bendingMPa=Math.hypot(ii*inPlaneNmm,io*outOfPlaneNmm)/section.sectionModulus, torsionMPa=it*torsionNmm/(2*section.sectionModulus);
 return {stressMPa:Math.hypot(ia*Math.abs(pressureMPa+axialMPa)+bendingMPa,2*torsionMPa),pressureMPa,axialMPa,bendingMPa,torsionMPa,
  appliedPressureMPa:pressure,corrosion,section,indices,tangent:t,plane:normal,axialN,inPlaneNmm,outOfPlaneNmm,torsionNmm};
}

export function bm3SustainedBendBasis(edition,b,appliedPressure){
 const f=b.caseSif;
 if(f?.category!=='Sustained')return null;
 if(edition==='B31_3_2018_APPENDIX_D')return {indices:[f.inPlane,f.outOfPlane,1,1],label:'Appendix D sustained indices; P'+f.slot};
 // Scope verified against the unflanged, P1-loaded B31J-2017 job.
 // Do not reuse preview/chord SIFs or infer unknown flange/torsional data.
 const oneFlanged=b.flangedEnds?.count===1&&b.flangedEnds.correction?.rule==='B31J_SINGLE_FLANGED_H_1_6';
 if(edition!=='B31_3_2022_B31J_2017'||!(b.flangedEnds?.count===0||oneFlanged)||
    typeof b.hasSourceInletStation!=='boolean'||f.multiplier!==1||f.slot!==1||
    !finite(f.pressureMPa)||!finite(appliedPressure)||Math.abs(appliedPressure-f.pressureMPa)>1e-9||
    f.torsional!==1)return null;
 return {indices:[f.inPlane,f.outOfPlane,f.torsional,1],label:'B31J-2017 '+(oneFlanged?'one flanged end':'unflanged')+' sustained indices; P1',
  sourceStationScope:true};
}
export function bm3OperatingReview(options){
 if(options.input.stressRole!=='OPE')return null;
 const basis='CAESAR-style operating stress; not a code compliance check.';
 if(options.project.edition!=='B31_3_2018_APPENDIX_D')
  return {basis,rows:[],reason:'Operating stress recovery is not verified for this code edition.'};
 return {basis,rows:bm3SectionReview(options,true)};
}
export function bm3SustainedReview(options){
 return bm3SectionReview(options,false);
}
function bm3SectionReview({input,frame,project,bendFactors,comparison=false},operating){
 const thermalSustained=input.role==='THERMAL_SUS_LABEL'&&project.edition==='B31_3_2018_APPENDIX_D';
 if((!operating&&input.role!=='SUS'&&!thermalSustained)||frame.results.contactConverged===false)return [];
 const basis=project.mechanicalInputs, members=new Map(basis.members.map(m=>[m.id,m]));
 const segments=new Map(input.geometry.segments.map(s=>[s.id,s]));
 const byOwner=new Map();
 for(const e of Object.values(frame.results.elementResults)){
  const list=byOwner.get(e.sourceMemberId)??[];list.push(e);byOwner.set(e.sourceMemberId,list);
 }
 const add=(row,s,args)=>{
  const sourceCorrosion=s?.meta?.sourceCorrosionMm;
  const recovered=recoverBm3SustainedSection({pipe:s?.meta?.pipe,corrosion:operating?0:sourceCorrosion,
   pressure:s?.meta?.pressure?.internalMPa,pressureBasis:s?.meta?.pressure?.axialBasis,...args});
  if(operating&&!recovered.reason){
   const {pressureMPa,axialMPa,bendingMPa,torsionMPa}=recovered;
   recovered.stressMPa=Math.abs(pressureMPa+axialMPa)+Math.hypot(bendingMPa,2*torsionMPa);
   recovered.sectionBasis='Source nominal wall';
   recovered.sourceCorrosionMm=finite(sourceCorrosion)?sourceCorrosion:null;
  }
  return {...row,...recovered};
 };
 const rows=[];
 for(const b of bendFactors){
  const elbow=input.geometry.segments.find(s=>s.meta?.elbow?.sourceElbowId===b.owner);
  const id=b.owner.replace(/^BEND-/u,'E'), incoming=members.get(id);
  const outgoing=basis.members.filter(m=>m.from===incoming?.to);
  const a=routeAxis(incoming), z=outgoing.length===1?routeAxis(outgoing[0]):null;
  const normal=a&&z?unit(cross(a,z)):null;
  const mid=a&&z?unit(a.map((v,i)=>v+z[i])):null;
  const unscored=reason=>rows.push({id:b.owner,node:b.node,station:'Bend stations',reason});
  const f=b.caseSif;
  const operatingFactors=f?.category==='Operating'&&f.multiplier===1&&f.torsional===1&&b.flangedEnds?.count===0&&
   [f.inPlane,f.outOfPlane].every(x=>finite(x)&&x>=1)
   ?{indices:[f.inPlane,f.outOfPlane,f.torsional,1],label:'Appendix D operating SIFs; '+f.pressureBasis+' pressure (P'+f.slot+')'}:null;
  const factor=operating?operatingFactors:bm3SustainedBendBasis(project.edition,b,elbow?.meta?.pressure?.internalMPa);
  if(!factor){
   unscored((operating?'Operating SIFs':'Sustained indices')+' for this bend have not been verified.');continue;
  }
  const children=byOwner.get(elbow?.id)??[], chain=[];
  let next=elbow?.startNodeId;
  while(chain.length<children.length){
   const choices=children.filter(c=>c.startNodeId===next&&!chain.includes(c));
   if(choices.length!==1)break;
   const piece=choices[0];chain.push(piece);next=piece.endNodeId;
  }
  if(!normal||!chain.length||chain.length!==children.length||next!==elbow.endNodeId){
   unscored('No unique path and tangent for this source bend.');continue;
  }
  const manual=operating?null:b.requestedSustainedIndices;
  const indices=manual?[manual.inPlane??factor.indices[0],manual.outOfPlane??factor.indices[1],...factor.indices.slice(2)]:factor.indices;
  const label=factor.label+(manual?' · explicit sustained index override':'');
  const insert=(key,station,tangent,element,end)=>rows.push(add({id:b.owner+'-'+key,node:b.node,station,
   factorBasis:label},elbow,{indices,tangent,plane:normal,element,end}));
  // This reviewed thermal sustained basis is verified only at the bend outlet.
  if(operating||thermalSustained){
   insert('end',operating?'Outlet tangent':'Outlet tangent (thermal sustained case)',z,chain.at(-1),'END');
   continue;
  }
  const hasInlet=!factor.sourceStationScope||b.hasSourceInletStation;
  if(hasInlet)insert('start','Inlet tangent',a,chain[0],'START');
  else rows.push({id:b.owner+'-start',node:b.node,station:'Inlet tangent',reason:'Source does not identify the inlet tangent as a reporting station.'});
  const m=chain.length/2;
  if(mid&&Number.isInteger(m)&&chain.every(piece=>Math.abs(piece.lengthMm-chain[0].lengthMm)<0.005)){
   if(hasInlet)insert('mid-in','Arc midpoint (incoming side)',mid,chain[m-1],'END');
   insert('mid-out','Arc midpoint (outgoing side)',mid,chain[m],'START');
  }else rows.push({id:b.owner+'-mid',node:b.node,station:'Arc midpoint',reason:'No solved end at a verified arc midpoint.'});
  insert('end','Outlet tangent',z,chain.at(-1),'END');
 }
 if(operating||thermalSustained)return rows;
 for(const w of basis.weldoletSifEvidence??[]){
  const review=weldoletSifReview(w,comparison), branch=routeAxis(members.get(w.branchId)), run=routeAxis(members.get(w.runIds[0]));
  const plane=run&&branch?unit(cross(run,branch)):null;
  for(const id of [...w.runIds,w.branchId]){
   const surface=id===w.branchId, station=surface?'Branch surface':'Run centerline';
   const r={id:'weldolet-'+w.nodeId+'-'+id,node:w.nodeId.replace(/^N:/u,''),station:station+' ('+id+')'};
   const witness=members.get(id), end=witness?.from===w.nodeId?'START':witness?.to===w.nodeId?'END':null;
   const found=end?(byOwner.get(id)??[]).filter(e=>e[end==='START'?'startNodeId':'endNodeId']===w.nodeId):[];
   const element=found.length===1?found[0]:null;
   const valid=!surface||element?.sourceTeeEnd?.sourcePointer===w.sourcePointer&&element?.sourceTeeEnd?.end===end;
   const directional=(surface?review.branch:review.run)?.ssi;
   // Verified reduced-outlet scope: axial unity only where the computed
   // sustained out-of-plane index is unity. Do not infer a larger index.
   if(!directional||directional[1]!==1||!valid){rows.push({...r,reason:!valid?'No proven branch surface in the solved frame.':!directional?review.warning??'Sustained indices unavailable.':'Axial index is not verified for this outlet.'});continue;}
   rows.push(add({...r,factorBasis:surface?review.radiusSource??'B31J-2017':review.headerBasis??'B31J-2017'},segments.get(id),
    {indices:[...directional,1],tangent:routeAxis(witness),plane,element,end,surface}));
  }
 }
 for(const w of basis.unmodeledWeldolets??[])rows.push({id:'unmapped-'+w.nodeId,node:w.nodeId,station:'Weldolet',reason:w.reason});
 return rows;
}
