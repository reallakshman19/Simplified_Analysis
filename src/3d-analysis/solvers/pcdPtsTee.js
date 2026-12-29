// Original PTS tee nominal straight-arm mass projection; no local fitting
// stress/hotspot, compliance or design qualification is implied.
import {segmentMass} from './segmentMass.js';
import {sourcePtsTeeProcessIssue} from '../../core/geometry/adapters/uxmlPtsTee.js';
const roles=['EP1','EP2','BP'],portRoles=['TEE_RUN_IN','TEE_RUN_OUT','TEE_BRANCH'],near=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=1e-6;
const pt=n=>[n.x,n.y,n.z],sub=(a,b)=>a.map((x,i)=>x-b[i]),norm=x=>Math.hypot(...x),dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
export function bindPtsTeeBodies(geometry,model,installationF){
 if(!(model.segments??[]).some(s=>s.sourceProcess?.ptsTee))return {geometry,issues:[],receipts:[]};
 const members=new Map((model.segments??[]).map(s=>[s.id,s])),nodes=new Map(geometry.nodes.map(n=>[n.id,n])),groups=new Map(),bySeg=new Map(),issues=[],receipts=[],incident=new Map();
 for(const s of geometry.segments){for(const id of [s.startNodeId,s.endNodeId]){if(!incident.has(id))incident.set(id,[]);incident.get(id).push(s);}const m=members.get(s.id),p=m?.sourceProcess,t=p?.ptsTee;if(!t)continue;const key=t.ownerId;
  if(!groups.has(key))groups.set(key,[]);groups.get(key).push({s,m,p,t});}
 for(const [owner,group] of groups){
  const bad=reason=>issues.push(owner+': '+reason);
  if(group.length!==3||!roles.every(role=>group.filter(x=>x.t.role===role).length===1)){bad('exact three owned PTS tee ports are required');continue;}
  const ordered=roles.map(role=>group.find(x=>x.t.role===role)),total=ordered[0].t.totalDryMass_kg,center=ordered[0].t.centerNodeId;
  if(!(total>0)||!Number.isFinite(total)||!nodes.has(center)||new Set(ordered.map(x=>x.t.sourceAnchorId)).size!==3||new Set(ordered.map(x=>x.t.sourcePortId)).size!==3||new Set(ordered.map(x=>x.t.portNodeId)).size!==3){bad('explicit unique source tee dry mass and port identity required');continue;}
  const arms=[];let failure=null;
  for(const {s,m,p,t} of ordered){
   const issue=sourcePtsTeeProcessIssue(p);
   if(issue){failure=issue;break;}
   if(p.sourceWriter!=='PIPETOOLS_ISO3D'||p.sourceComponentId!==owner||m.type!=='PIPE'||m.rigid||m.sourceStiffness||m.componentStiffness||m.reducerOutlet||s.meta.arc||m.component?.weightIncludesBody||m.component?.componentWeight_kg>0||
     t.totalDryMass_kg!==total||t.catalogueId!==ordered[0].t.catalogueId||typeof t.catalogueId!=='string'||!t.catalogueId||t.sourceAnchorId!==owner+':'+t.role||t.sourcePortId!==owner+':'+portRoles[roles.indexOf(t.role)]||t.centerNodeId!==center||t.portNodeId===center||!nodes.has(t.portNodeId)||!([s.startNodeId,s.endNodeId].includes(center)&&[s.startNodeId,s.endNodeId].includes(t.portNodeId))||
     !near(m.pipe.od_mm,t.od_mm)||!near(m.pipe.wall_mm,t.wall_mm)||!near(s.meta.pipe.od_mm,t.od_mm)||!near(s.meta.pipe.wall_mm,t.wall_mm)||m.pipe.material!==t.material||p.sourceMaterial!==t.material||
     !near(m.pipe.materialDensity_kg_m3,p.metalDensity_kg_m3)||!near(m.contents?.fluidDensity_kg_m3,p.fluidDensity_kg_m3)||!near(m.insulation?.thickness_mm,p.insulation_mm)||(p.insulation_mm>0&&!near(m.insulation?.density_kg_m3,p.insulationDensity_kg_m3))||
     !near(installationF,p.temperatureInstall_C*9/5+32)){failure='live tee port geometry, material, process, mass ownership or source installation differs from original';break;}
   const outside=(incident.get(t.portNodeId)??[]).filter(x=>members.get(x.id)?.sourceProcess?.ptsTee?.ownerId!==owner);if(outside.length!==1||outside[0].type!=='PIPE'||!near(outside[0].meta.pipe.od_mm,t.od_mm)||!near(outside[0].meta.pipe.wall_mm,t.wall_mm)){failure='live tee port section differs from uniquely connected straight pipe';break;}
   const v=sub(pt(nodes.get(t.portNodeId)),pt(nodes.get(center))),L=norm(v);
   if(!(L>0)||!near(L,t.lengthMm)){failure='live tee developed arm length differs from original';break;}
   arms.push({s,m,p,t,L,u:v.map(x=>x/L)});
  }
  if(failure){bad(failure);continue;}
  if((incident.get(center)??[]).length!==3||Math.abs(dot(arms[0].u,arms[1].u)+1)>1e-8||Math.abs(dot(arms[0].u,arms[2].u))>1e-8){bad('live tee axes do not form the original orthogonal three-arm junction');continue;}
  const length=arms.reduce((a,b)=>a+b.L,0),rows=[],updates=[];
  for(const {s,m,p,t,L} of arms){
   const dry=total*L/length,mass=segmentMass({type:'TEE',pipe:m.pipe,length_mm:L,contents:m.contents,insulation:m.insulation,component:{weightIncludesBody:true,componentWeight_kg:dry}});
   if(mass.incomplete){failure='source tee arm fluid/insulation or dry allocation unavailable';break;}
   const receipt={memberId:s.id,role:t.role,sourceAnchorId:t.sourceAnchorId,sourcePortId:t.sourcePortId,centerNodeId:center,portNodeId:t.portNodeId,length_mm:L,od_mm:t.od_mm,wall_mm:t.wall_mm,dryMass_kg:dry,fluidMass_kg:mass.masses.fluidMass_kg,insulationMass_kg:mass.masses.insulationMass_kg,totalMass_kg:mass.knownMass_kg};
   rows.push(receipt);updates.push([s.id,{...s,type:'TEE',meta:{...s.meta,massKg:mass.knownMass_kg,stiffnessOnly:true,sourceTeeMass:receipt}}]);
  }
  if(failure){bad(failure);continue;}
  updates.forEach(([id,s])=>bySeg.set(id,s));receipts.push({ownerId:owner,totalDryMass_kg:total,massBasis:'EXPLICIT_SOURCE_OWNER_UNIFORM_DEVELOPED_LENGTH',mechanicsBasis:'NOMINAL_STRAIGHT_ARM_LOCAL_FITTING_CODE_WITHHELD',arms:rows});
 }
 return {geometry:{...geometry,segments:geometry.segments.map(s=>bySeg.get(s.id)??s)},issues,receipts};
}
