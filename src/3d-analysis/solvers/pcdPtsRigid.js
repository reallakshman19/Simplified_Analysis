import {sourcePtsRigidIssue} from '../../core/geometry/adapters/uxmlPtsRigid.js';
const near=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=1e-6,pt=n=>[n.x,n.y,n.z];
export function bindPtsRigidBodies(geometry,model,installationF){
 if(!(model.segments??[]).some(s=>s.sourceProcess?.ptsRigid))return {geometry,issues:[],receipts:[]};
 const members=new Map(model.segments.map(s=>[s.id,s])),nodes=new Map(geometry.nodes.map(n=>[n.id,n])),issues=[],receipts=[];
 const segments=geometry.segments.map(s=>{
  const m=members.get(s.id),p=m?.sourceProcess,r=p?.ptsRigid;if(!r)return s;
  const fail=msg=>{issues.push(s.id+': '+msg);return s;},issue=sourcePtsRigidIssue(p);if(issue)return fail(issue);
  if(p.sourceComponentId!==r.sourceId||r.sourceId!==m.id||!['RIGID','VALVE','FLANGE'].includes(r.type)||m.type!==r.type||m.rigid||m.sourceStiffness||m.componentStiffness||m.component?.weightIncludesBody||m.component?.componentWeight_kg>0||s.meta.arc||
   s.startNodeId!==r.startNodeId||s.endNodeId!==r.endNodeId||m.startNode!==r.startNodeId||m.endNode!==r.endNodeId||!nodes.has(s.startNodeId)||!nodes.has(s.endNodeId)||
   r.startAnchorId!==r.sourceId+':a1'||r.endAnchorId!==r.sourceId+':a2'||r.startPortId!==r.sourceId+':'+(r.type==='RIGID'?'EP1':r.type+'_END_1')||r.endPortId!==r.sourceId+':'+(r.type==='RIGID'?'EP2':r.type+'_END_2')||
   !near(m.pipe.od_mm,r.odMm)||!near(m.pipe.wall_mm,r.wallMm)||m.pipe.material!==r.material||p.sourceMaterial!==r.material||!near(m.pipe.materialDensity_kg_m3,p.metalDensity_kg_m3)||m.contents?.fluidDensity_kg_m3!==0||m.insulation?.thickness_mm!==0||!near(installationF,p.temperatureInstall_C*9/5+32)||!Number.isFinite(r.dryMass_kg)||r.dryMass_kg<0)return fail('live rigid source ports, section, ownership or process differ from original');
  const a=pt(nodes.get(s.startNodeId)),b=pt(nodes.get(s.endNodeId)),L=Math.hypot(...a.map((v,i)=>v-b[i]));
  if(!near(L,r.spanMm)||!near(m.length_mm,r.spanMm))return fail('live rigid installed length differs from source');
  const receipt={sourceId:r.sourceId,memberId:s.id,name:r.name,type:r.type,catalogueId:r.catalogueId??null,length_mm:L,startAnchorId:r.startAnchorId,endAnchorId:r.endAnchorId,startNodeId:s.startNodeId,endNodeId:s.endNodeId,dryMass_kg:r.dryMass_kg,fluidMass_kg:0,insulationMass_kg:0,totalMass_kg:r.dryMass_kg,assumedCenterMm:a.map((v,i)=>(v+b[i])/2),mechanicsBasis:'EXACT_RIGID_LINK_MIDPOINT_COG_ASSUMPTION_LOCAL_CODE_WITHHELD'};
  receipts.push(receipt);
  return {...s,type:'RIGID',meta:{...s.meta,rigid:true,massKg:r.dryMass_kg,fluidMassKg:0,fluidDensityKgM3:0,insulationMm:0,massCenterFraction:.5,stiffnessOnly:true,sourcePtsRigidMass:receipt}};
 });
 // No silently lost physical source body when a mesh transform removes it.
 for(const m of members.values())if(m.sourceProcess?.ptsRigid?.status==='REVIEWED_SOURCE_RIGID'&&!receipts.some(r=>r.memberId===m.id)&&!issues.some(i=>i.startsWith(m.id+':')))issues.push(m.id+': source rigid has no exact physical frame link');
 return {geometry:{...geometry,segments},issues,receipts};
}
