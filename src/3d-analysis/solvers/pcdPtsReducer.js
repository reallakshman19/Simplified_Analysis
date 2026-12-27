import {sourcePtsReducerIssue} from '../../core/geometry/adapters/uxmlPtsReducer.js';
const near=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=1e-6,pt=n=>[n.x,n.y,n.z],sub=(a,b)=>a.map((v,i)=>v-b[i]),norm=v=>Math.hypot(...v),dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
export function bindPtsReducerBodies(geometry,model,installationF){
 if(!(model.segments??[]).some(s=>s.sourceProcess?.ptsReducer))return {geometry,issues:[],receipts:[]};
 const members=new Map(model.segments.map(s=>[s.id,s])),nodes=new Map(geometry.nodes.map(n=>[n.id,n])),incident=new Map(),issues=[],receipts=[];
 for(const s of geometry.segments)for(const id of [s.startNodeId,s.endNodeId]){if(!incident.has(id))incident.set(id,[]);incident.get(id).push(s);}
 const segments=geometry.segments.map(s=>{
  const m=members.get(s.id),p=m?.sourceProcess,r=p?.ptsReducer;if(!r)return s;
  const fail=msg=>{issues.push(s.id+': '+msg);return s;},issue=sourcePtsReducerIssue(p);if(issue)return fail(issue);
  if(p.sourceComponentId!==r.sourceId||r.sourceId!==m.id||m.type!=='REDUCER'||m.rigid||m.sourceStiffness||m.componentStiffness||m.sourceReducer||m.component?.weightIncludesBody||m.component?.componentWeight_kg>0||s.meta.arc||
    s.startNodeId!==r.startNodeId||s.endNodeId!==r.endNodeId||m.startNode!==r.startNodeId||m.endNode!==r.endNodeId||!nodes.has(s.startNodeId)||!nodes.has(s.endNodeId)||
    r.inletAnchorId!==r.sourceId+':a1'||r.outletAnchorId!==r.sourceId+':a2'||r.inletPortId!==r.sourceId+':REDUCER_END_1'||r.outletPortId!==r.sourceId+':REDUCER_END_2'||
    !near(m.pipe.od_mm,r.inletOdMm)||!near(m.pipe.wall_mm,r.inletWallMm)||!near(s.meta.pipe.od_mm,r.inletOdMm)||!near(s.meta.pipe.wall_mm,r.inletWallMm)||!(r.inletOdMm>r.outletOdMm&&r.outletOdMm>2*r.outletWallMm&&r.outletWallMm>0)||m.pipe.material!==r.material||p.sourceMaterial!==r.material||
    !near(m.pipe.materialDensity_kg_m3,p.metalDensity_kg_m3)||!near(m.contents?.fluidDensity_kg_m3,p.fluidDensity_kg_m3)||!near(m.insulation?.thickness_mm,p.insulation_mm)||(p.insulation_mm>0&&!near(m.insulation?.density_kg_m3,p.insulationDensity_kg_m3))||
    !near(installationF,p.temperatureInstall_C*9/5+32)||!Number.isFinite(r.dryMass_kg)||!(r.dryMass_kg>0)||(m.reducerOutlet&&(!near(m.reducerOutlet.od_mm,r.outletOdMm)||!near(m.reducerOutlet.wall_mm,r.outletWallMm))))return fail('live reducer source ports, sections, mass ownership or process differ from original');
  const delta=sub(pt(nodes.get(s.endNodeId)),pt(nodes.get(s.startNodeId))),L=norm(delta);
  if(!(L>0)||!near(L,r.spanMm)||!near(m.length_mm,r.spanMm))return fail('live developed reducer length differs from source');
  const axis=delta.map(v=>v/L);
  for(const [id,od,wt,sign] of [[s.startNodeId,r.inletOdMm,r.inletWallMm,-1],[s.endNodeId,r.outletOdMm,r.outletWallMm,1]]){
   const outside=(incident.get(id)??[]).filter(x=>x!==s);
   if(outside.length!==1||outside[0].type!=='PIPE'||!near(outside[0].meta.pipe.od_mm,od)||!near(outside[0].meta.pipe.wall_mm,wt))return fail('live reducer adjoining sections differ from source ports');
   const other=outside[0].startNodeId===id?outside[0].endNodeId:outside[0].startNodeId,v=sub(pt(nodes.get(other)),pt(nodes.get(id))),l=norm(v);
   if(!(l>0)||Math.abs(dot(v,axis)/l-sign)>1e-8)return fail('live reducer run is not coaxial');
  }
  const a=r.inletOdMm-2*r.inletWallMm,b=r.outletOdMm-2*r.outletWallMm;
  const fluid=Math.PI/4*(a*a+a*b+b*b)/3*L*1e-9*p.fluidDensity_kg_m3,ins=Math.PI*p.insulation_mm*((r.inletOdMm+r.outletOdMm)/2+p.insulation_mm)*L*1e-9*(p.insulationDensity_kg_m3??0);
  const receipt={sourceId:r.sourceId,memberId:s.id,startNodeId:s.startNodeId,endNodeId:s.endNodeId,inletAnchorId:r.inletAnchorId,outletAnchorId:r.outletAnchorId,inletOdMm:r.inletOdMm,inletWallMm:r.inletWallMm,outletOdMm:r.outletOdMm,outletWallMm:r.outletWallMm,length_mm:L,dryMass_kg:r.dryMass_kg,fluidMass_kg:fluid,insulationMass_kg:ins,totalMass_kg:r.dryMass_kg+fluid+ins,mechanicsBasis:'GRAVITY_TAPERED_SECTION_ONLY_PRESSURE_LOCAL_CODE_WITHHELD'};
  receipts.push(receipt);
  // Taper kernel integrates fluid and insulation variation; explicit massKg
  // is the dry body only, unlike the ordinary uniform straight model deck.
  return {...s,type:'REDUCER',meta:{...s.meta,massKg:r.dryMass_kg,outletOdMm:r.outletOdMm,outletWallMm:r.outletWallMm,densityKgM3:p.metalDensity_kg_m3,fluidDensityKgM3:p.fluidDensity_kg_m3,insulationMm:p.insulation_mm,...(p.insulation_mm>0?{insulationDensityKgM3:p.insulationDensity_kg_m3}:{}),stiffnessOnly:true,sourcePtsReducerMass:receipt}};
 });
 return {geometry:{...geometry,segments},issues,receipts};
}
