// Exact original PTS custom rigid / inline catalogue body exchange. The exchange does not serialize
// arbitrary off-axis COG/rotary inertia; compare only its disclosed midpoint
// assumption, with explicitly empty uninsulated body.
import {sourceProcessPressureIssue} from './uxmlProcess.js';
const near=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=1e-6;
const sub=(a,b)=>a.map((v,i)=>v-b[i]), norm=v=>Math.hypot(...v);
const close=(a,b)=>Array.isArray(a)&&Array.isArray(b)&&a.length===3&&b.length===3&&norm(sub(a,b))<=1e-6;
export function sourcePtsRigidIssue(p){
 const r=p?.ptsRigid;if(!r)return null;
 if(r.status!=='REVIEWED_SOURCE_RIGID')return r.reason??'original PTS rigid source evidence incomplete';
 if(p.sourceWriter!=='PIPETOOLS_ISO3D'||sourceProcessPressureIssue(p)||p.processBasisErrors?.length||!Number.isFinite(p.temperatureInstall_C)||p.temperatureInstall_C!==p.temperature_C||p.pressure_MPa!==0||p.externalPressure_MPa!==0||p.pressureAxialBasis!=='CLOSED_END_EXTENSION'||p.fluidDensity_kg_m3!==0||p.insulation_mm!==0||!(p.metalDensity_kg_m3>0))return 'original PTS rigid requires explicit empty, uninsulated isothermal zero-pressure gravity basis; cavity, envelope and thermal/pressure qualification withheld';
 return null;
}
export function bindOriginalPtsRigids(graph,segments,points,sourceNodes,notes){
 const list=(graph.components??[]).filter(c=>['RIGID','VALVE','FLANGE'].includes(c.type)&&c.rawAttributes?.SOURCE==='pipetools-iso3d');
 if(!list.length)return;
 const ids=new Set(list.map(c=>c.id)),pieces=new Map(),anchors=new Map(),ports=new Map();
 for(const s of segments)if(ids.has(s.sourceComponentId)){if(!pieces.has(s.sourceComponentId))pieces.set(s.sourceComponentId,[]);pieces.get(s.sourceComponentId).push(s);}
 for(const a of graph.anchors??[])if(ids.has(a.componentId)){if(!anchors.has(a.componentId))anchors.set(a.componentId,[]);anchors.get(a.componentId).push(a);}
 for(const p of graph.ports??[])if(ids.has(p.componentId)){if(!ports.has(p.componentId))ports.set(p.componentId,[]);ports.get(p.componentId).push(p);}
 for(const c of list){
  const members=pieces.get(c.id)??[],s=members[0],r=c.rawAttributes??{},pt=points.get(c.id)??{},a=anchors.get(c.id)??[],p=ports.get(c.id)??[],d=c.derived?.engineeringGeometry??{};
  const hold=reason=>{for(const m of members.length?members:segments.slice(0,1))m.meta.sourceProcess={...m.meta.sourceProcess,ptsRigid:{status:'HOLD',sourceId:c.id,reason}};notes.text.push(c.id+': '+reason+'; imported source member case requires review.');};
  const custom=c.type==='RIGID',role1=custom?'EP1':c.type+'_END_1',role2=custom?'EP2':c.type+'_END_2';
  const a1=a.find(x=>x.role==='EP1'),a2=a.find(x=>x.role==='EP2'),p1=p.find(x=>x.role===role1&&x.anchorId===a1?.id),p2=p.find(x=>x.role===role2&&x.anchorId===a2?.id);
  if(members.length!==1||s.type!==c.type||a.length!==2||p.length!==2||a1?.id!==c.id+':a1'||a2?.id!==c.id+':a2'||p1?.id!==c.id+':'+role1||p2?.id!==c.id+':'+role2||!close(sourceNodes.get(s.startNodeId),pt.EP1)||!close(sourceNodes.get(s.endNodeId),pt.EP2)){hold('exact directed original rigid body ports required; no inferred split or swapped link');continue;}
  const L=norm(sub(pt.EP2,pt.EP1)),mass=r['PIPETOOLS-COMPONENT-MASS-KG'],name=custom?r['PIPETOOLS-CUSTOM-RIGID-NAME']:c.normalized?.subtype,catalogueId=r['CATALOGUE-RECORD-ID'];
  const explicitIdentity=custom?r.RIGID===true&&typeof name==='string'&&name.trim()&&String(r['PIPETOOLS-MANUAL-MASS'])==='true'&&String(r['PIPETOOLS-MANUAL-LENGTH'])==='true':typeof catalogueId==='string'&&catalogueId.trim()&&typeof name==='string'&&name.trim()&&!/BLIND/i.test(name)&&r['PIPETOOLS-SECTION-BASIS']==='catalogue'&&mass>0;
  if(!explicitIdentity||!Number.isFinite(mass)||mass<0||Object.hasOwn(r,'DRY-MASS-KG')||!(L>0)||!near(L,r['PIPETOOLS-INSTALLED-LENGTH-MM'])||!(d.odMm>2*d.wallThicknessMm&&d.wallThicknessMm>0)||!near(d.odMm,s.meta.od_mm)||!near(d.wallThicknessMm,s.meta.wall_mm)){hold(custom?'original PTS custom rigid explicit name, manual dry mass, exact installed length and source section required':'original PTS inline catalogue valve/flange requires explicit catalogue ID, positive dry body, installed length and source section; blind/terminal body not inferred');continue;}
  const evidence={status:'REVIEWED_SOURCE_RIGID',sourceId:c.id,type:c.type,name,catalogueId:custom?null:catalogueId,dryMass_kg:mass,spanMm:L,startNodeId:s.startNodeId,endNodeId:s.endNodeId,startAnchorId:a1.id,endAnchorId:a2.id,startPortId:p1.id,endPortId:p2.id,odMm:d.odMm,wallMm:d.wallThicknessMm,material:s.material};
  const proc={...s.meta.sourceProcess,ptsRigid:evidence},issue=sourcePtsRigidIssue(proc);
  if(issue){hold(issue);continue;}
  s.meta.sourceProcess=proc;notes.text.push(c.id+': original exact rigid body '+name+', dry '+mass+' kg, exact length '+L+' mm; opt-in source-member midpoint gravity assumption, local stresses/physical COG withheld.');
 }
}
