// Exact original PTS concentric reducer exchange: directed physical section,
// source dry body and two genuine adjacent pipe ports. No inferred taper.
import {sourceProcessPressureIssue} from './uxmlProcess.js';
const vec=p=>Array.isArray(p)&&p.length===3&&p.every(Number.isFinite),sub=(a,b)=>a.map((x,i)=>x-b[i]),norm=v=>Math.hypot(...v),dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0),near=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=1e-6,close=(a,b)=>vec(a)&&vec(b)&&norm(sub(a,b))<=1e-6;
export function sourcePtsReducerIssue(p){
 const r=p?.ptsReducer;if(!r)return null;
 if(r.status!=='REVIEWED_SOURCE_REDUCER')return r.reason??'original PTS reducer source evidence is incomplete';
 if(p.sourceWriter!=='PIPETOOLS_ISO3D'||sourceProcessPressureIssue(p)||p.processBasisErrors?.length||!Number.isFinite(p.temperatureInstall_C)||p.temperature_C!==p.temperatureInstall_C||p.pressure_MPa!==0||p.externalPressure_MPa!==0||p.pressureAxialBasis!=='CLOSED_END_EXTENSION'||!(p.metalDensity_kg_m3>0)||!Number.isFinite(p.fluidDensity_kg_m3)||p.fluidDensity_kg_m3<0||!Number.isFinite(p.insulation_mm)||p.insulation_mm<0||p.insulation_mm>0&&!(p.insulationDensity_kg_m3>0))return 'original PTS reducer requires exact isothermal zero-pressure gravity basis and explicit densities; taper pressure/thermal qualification withheld';
 return null;
}
export function bindOriginalPtsReducers(graph,segments,points,sourceNodes,notes){
 const reducers=(graph.components??[]).filter(c=>c.type==='REDUCER'&&c.rawAttributes?.SOURCE==='pipetools-iso3d');
 if(!reducers.length)return;
 const ids=new Set(reducers.map(c=>c.id)),pieces=new Map(),adjacent=new Map(),anchors=new Map(),ports=new Map();
 for(const s of segments){for(const id of [s.startNodeId,s.endNodeId]){if(!adjacent.has(id))adjacent.set(id,[]);adjacent.get(id).push(s);}if(ids.has(s.sourceComponentId)){if(!pieces.has(s.sourceComponentId))pieces.set(s.sourceComponentId,[]);pieces.get(s.sourceComponentId).push(s);}}
 for(const a of graph.anchors??[])if(ids.has(a.componentId)){if(!anchors.has(a.componentId))anchors.set(a.componentId,[]);anchors.get(a.componentId).push(a);}
 for(const p of graph.ports??[])if(ids.has(p.componentId)){if(!ports.has(p.componentId))ports.set(p.componentId,[]);ports.get(p.componentId).push(p);}
 for(const c of reducers){
  const list=pieces.get(c.id)??[],raw=c.rawAttributes??{},d=c.derived??{},g=d.engineeringGeometry??{},pt=points.get(c.id)??{},a=anchors.get(c.id)??[],p=ports.get(c.id)??[];
  const hold=reason=>{for(const s of list.length?list:segments.slice(0,1))s.meta.sourceProcess={...s.meta.sourceProcess,ptsReducer:{sourceId:c.id,status:'HOLD',reason}};notes.text.push(c.id+': '+reason+'; imported member case requires review.');};
  const s=list[0],a1=a.find(x=>x.role==='EP1'),a2=a.find(x=>x.role==='EP2'),p1=p.find(x=>x.role==='REDUCER_END_1'&&x.anchorId===a1?.id),p2=p.find(x=>x.role==='REDUCER_END_2'&&x.anchorId===a2?.id);
  if(list.length!==1||s.type!=='REDUCER'||c.normalized?.subtype!=='CONCENTRIC'||raw['PIPETOOLS-ECCENTRIC-FLAT']!=null||a.length!==2||p.length!==2||!a1||!a2||a1.id===a2.id||!p1||!p2||p1.id===p2.id||!close(sourceNodes.get(s.startNodeId),pt.EP1)||!close(sourceNodes.get(s.endNodeId),pt.EP2)){hold('exact directed original concentric reducer ports required; no eccentric or split chord substitution');continue;}
  const length=norm(sub(pt.EP2,pt.EP1)),D=g.odMm,t=g.wallThicknessMm,B=g.reducerSmallOdMm,T=g.reducerSmallWallThicknessMm,mass=raw['PIPETOOLS-COMPONENT-MASS-KG'];
  if(!(length>0)||!near(length,raw['PIPETOOLS-INSTALLED-LENGTH-MM'])||!(D>2*t&&t>0&&B>2*T&&T>0&&B<D)||!near(D,s.meta.od_mm)||!near(t,s.meta.wall_mm)||!(Number.isFinite(mass)&&mass>0)||Object.hasOwn(raw,'DRY-MASS-KG')||typeof raw['CATALOGUE-RECORD-ID']!=='string'||!raw['CATALOGUE-RECORD-ID'].trim()){hold('original PTS reducer exact installed length, inlet/outlet wall and explicit dry body required');continue;}
  const axis=sub(pt.EP2,pt.EP1).map(x=>x/length);let valid=true;
  for(const [id,od,wt,sign] of [[s.startNodeId,D,t,-1],[s.endNodeId,B,T,1]]){
   const outside=(adjacent.get(id)??[]).filter(x=>x!==s);
   if(outside.length!==1||outside[0].type!=='PIPE'||!near(outside[0].meta.od_mm,od)||!near(outside[0].meta.wall_mm,wt)){valid=false;break;}
   const other=outside[0].startNodeId===id?outside[0].endNodeId:outside[0].startNodeId,v=sub(sourceNodes.get(other),sourceNodes.get(id)),L=norm(v);
   if(!(L>0)||Math.abs(dot(v,axis)/L-sign)>1e-8){valid=false;break;}
  }
  if(!valid){hold('original PTS reducer adjacent sections or coaxial geometry conflict with directed source ports');continue;}
  const evidence={sourceId:c.id,status:'REVIEWED_SOURCE_REDUCER',inletAnchorId:a1.id,outletAnchorId:a2.id,inletPortId:p1.id,outletPortId:p2.id,startNodeId:s.startNodeId,endNodeId:s.endNodeId,spanMm:length,inletOdMm:D,inletWallMm:t,outletOdMm:B,outletWallMm:T,dryMass_kg:mass,material:s.material,catalogueId:raw['CATALOGUE-RECORD-ID']};
  const process={...s.meta.sourceProcess,ptsReducer:evidence},issue=sourcePtsReducerIssue(process);
  if(issue){hold(issue);continue;}
  s.meta.sourceProcess=process;notes.text.push(c.id+': exact original PTS concentric taper '+D+'×'+t+' to '+B+'×'+T+' mm, body dry '+mass+' kg; imported member case gravity mechanics only, taper pressure and local fitting assessment withheld.');
 }
}
