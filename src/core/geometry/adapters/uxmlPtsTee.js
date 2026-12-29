// Exact original PTS catalogue tee exchange: one dry body, three distinct
// port-property records, and a verified three-arm nominal centerline model.
import {uxmlProcessProperties,sourceProcessPressureIssue} from './uxmlProcess.js';
import {resolvePipeDimensions} from '../pipeSchedules.js';
const roles=['EP1','EP2','BP'],portRoles=['TEE_RUN_IN','TEE_RUN_OUT','TEE_BRANCH'],headerKeys=['SIZE','SCHEDULE','MATERIAL','TEMPERATURE-1','INSTALLATION-TEMPERATURE','PRESSURE-1','EXTERNAL-PRESSURE','PRESSURE-AXIAL-BASIS','FLUID-DENSITY-KG-M3','MATERIAL-DENSITY-KG-M3','INSULATION-THICKNESS','INSULATION-DENSITY-KG-M3','CATALOGUE-RECORD-ID','PIPELINE-REFERENCE','PIPETOOLS-LINE-NO','SOURCE'],near=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=1e-6;
const vec=p=>Array.isArray(p)&&p.length===3&&p.every(Number.isFinite),sub=(a,b)=>a.map((v,i)=>v-b[i]),norm=v=>Math.hypot(...v),dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0),close=(a,b)=>vec(a)&&vec(b)&&norm(sub(a,b))<=1e-6;
const object=x=>x&&typeof x==='object'&&!Array.isArray(x);
const needed=['temperatureInstall_C','temperature_C','pressure_MPa','externalPressure_MPa','metalDensity_kg_m3','fluidDensity_kg_m3','insulation_mm'];
export function sourcePtsTeeProcessIssue(p){
 if(p?.ptsUnrepresentedTees!=null&&(!Array.isArray(p.ptsUnrepresentedTees)||p.ptsUnrepresentedTees.some(x=>typeof x!=='string')))return 'malformed original PTS tee review evidence';
 if(p?.ptsUnrepresentedTees?.length)return 'unrepresented original PTS tee: '+p.ptsUnrepresentedTees.join('; ');
 const t=p?.ptsTee;if(!t)return null;
 if(t.status!=='REVIEWED_SOURCE_PORT')return t.reason??'original PTS tee port evidence is incomplete';
 if(!needed.every(k=>Number.isFinite(p[k]))||p.metalDensity_kg_m3<=0||p.fluidDensity_kg_m3<0||p.insulation_mm<0||p.insulation_mm>0&&!(p.insulationDensity_kg_m3>0)||p.temperature_C!==p.temperatureInstall_C||p.pressure_MPa!==0||p.externalPressure_MPa!==0||p.pressureAxialBasis!=='CLOSED_END_EXTENSION'||p.processBasisErrors?.length||sourceProcessPressureIssue(p))
  return 'original PTS tee nominal gravity assembly requires exact isothermal port process, zero pressure and explicit metal/contents/insulation';
 return null;
}
export function bindOriginalPtsTeePorts(graph,segments,points,sourceNodes,notes){
 const tees=(graph.components??[]).filter(c=>c.type==='TEE'&&c.rawAttributes?.SOURCE==='pipetools-iso3d');
 if(!tees.length)return;
 const ids=new Set(tees.map(c=>c.id)),pieces=new Map(),anchors=new Map(),ports=new Map(),incident=new Map();
 for(const s of segments){for(const id of [s.startNodeId,s.endNodeId]){if(!incident.has(id))incident.set(id,[]);incident.get(id).push(s);}if(ids.has(s.sourceComponentId)){if(!pieces.has(s.sourceComponentId))pieces.set(s.sourceComponentId,[]);pieces.get(s.sourceComponentId).push(s);}}
 for(const a of graph.anchors??[])if(ids.has(a.componentId)){if(!anchors.has(a.componentId))anchors.set(a.componentId,[]);anchors.get(a.componentId).push(a);}
 for(const p of graph.ports??[])if(ids.has(p.componentId)){if(!ports.has(p.componentId))ports.set(p.componentId,[]);ports.get(p.componentId).push(p);}
 for(const c of tees){
  const group=pieces.get(c.id)??[],a=anchors.get(c.id)??[],p=ports.get(c.id)??[],pt=points.get(c.id)??{},raw=c.rawAttributes??{},d=c.derived??{},g=d.engineeringGeometry??{},side=d.pipeToolsTeePortProperties;
  const hold=reason=>{for(const s of group)s.meta.sourceProcess={...s.meta.sourceProcess,ptsTee:{ownerId:c.id,status:'HOLD',reason}};
   // Even an unrepresented source tee must not disappear from a full native
   // source case. Bind a review-only blocker to adjacent members, without
   // creating or moving geometry, or a deterministic member if none attach.
   if(!group.length&&segments.length){const incident=segments.filter(s=>[s.startNodeId,s.endNodeId].some(id=>['CP',...roles].some(role=>close(sourceNodes.get(id),pt[role]))));for(const s of incident.length?incident:[segments[0]]){const q=s.meta.sourceProcess??{format:'UXML',sourceComponentId:s.sourceComponentId};s.meta.sourceProcess={...q,ptsUnrepresentedTees:[...(q.ptsUnrepresentedTees??[]),c.id+': '+reason]};}}
   notes.text.push(c.id+': '+reason+'; imported source member case requires review.');};
  if(group.length!==3||group.some(s=>s.type!=='PIPE')||a.length!==4||p.length!==3||new Set(a.map(x=>x.id)).size!==4||new Set(p.map(x=>x.id)).size!==3||!['CP',...roles].every(role=>a.filter(x=>x.role===role).length===1)||!roles.every(role=>vec(pt[role]))||!vec(pt.CP)){hold('original PTS tee does not have exactly one center and three owned physical arms');continue;}
  const total=raw['PIPETOOLS-COMPONENT-MASS-KG'];
  if(!Number.isFinite(total)||!(total>0)||d.dimensions?.weightKg!==total||Object.hasOwn(raw,'DRY-MASS-KG')||typeof raw['CATALOGUE-RECORD-ID']!=='string'||!raw['CATALOGUE-RECORD-ID'].trim()){hold('original PTS tee dry owner total is missing, invalid or conflicting');continue;}
  if(!object(side)||Object.keys(side).length!==3||!roles.every(r=>object(side[r])&&object(side[r].rawAttributes)&&object(side[r].normalized))){hold('original PTS tee per-port process records are missing or ambiguous');continue;}
  if(headerKeys.some(k=>raw[k]!==side.EP1.rawAttributes[k])){hold('original PTS tee owner header contradicts run-port source data');continue;}
  const arms=[],used=new Set();let failure=null;
  for(let i=0;i<roles.length;i++){
   const role=roles[i],matches=group.filter(s=>{const x=sourceNodes.get(s.startNodeId),y=sourceNodes.get(s.endNodeId);return close(x,pt.CP)&&close(y,pt[role])||close(y,pt.CP)&&close(x,pt[role]);});
   const ar=a.find(x=>x.role===role),pr=p.filter(x=>x.role===portRoles[i]&&x.anchorId===ar?.id);
   if(matches.length!==1||used.has(matches[0])||pr.length!==1||!c.anchorIds?.includes(ar.id)||!c.portIds?.includes(pr[0].id)){failure='original PTS tee arm/port identity does not uniquely match its center and source endpoint';break;}
   const s=matches[0],v=sub(pt[role],pt.CP),length=norm(v),branch=role==='BP',od=branch?g.branchOdMm:g.odMm,wall=branch?g.branchWallThicknessMm:g.wallThicknessMm,dn=branch?c.branchBore:c.bore,portRaw=side[role].rawAttributes;
   if(!(length>0)||!(od>2*wall&&wall>0)||!near(s.meta.od_mm,od)||!near(s.meta.wall_mm,wall)||String(c.boreUnit).toUpperCase()!=='MM'||!(Number.isFinite(dn)&&dn>0)||Number(portRaw.SIZE)!==dn||portRaw.SOURCE!=='pipetools-iso3d'||portRaw['CATALOGUE-RECORD-ID']!==raw['CATALOGUE-RECORD-ID']||Object.hasOwn(portRaw,'PIPETOOLS-COMPONENT-MASS-KG')||Object.hasOwn(portRaw,'DRY-MASS-KG')||typeof portRaw.MATERIAL!=='string'||!portRaw.MATERIAL.trim()||typeof portRaw.SCHEDULE!=='string'||!portRaw.SCHEDULE.trim()){failure='original PTS tee port section or dry ownership is inconsistent';break;}
   const section=resolvePipeDimensions(dn,portRaw.SCHEDULE);
   const parsed=uxmlProcessProperties({...c,rawAttributes:portRaw},false,null,null,graph.units);
   const center=close(sourceNodes.get(s.startNodeId),pt.CP)?s.startNodeId:s.endNodeId,port=center===s.startNodeId?s.endNodeId:s.startNodeId;
   const outside=(incident.get(port)??[]).filter(q=>q.sourceComponentId!==c.id);if(outside.length!==1||outside[0].type!=='PIPE'||!near(outside[0].meta.od_mm,od)||!near(outside[0].meta.wall_mm,wall)){failure='original PTS tee port section differs from uniquely connected straight pipe';break;}
   const witness={ownerId:c.id,status:'REVIEWED_SOURCE_PORT',role,centerNodeId:center,portNodeId:port,sourceAnchorId:ar.id,sourcePortId:pr[0].id,lengthMm:length,totalDryMass_kg:total,od_mm:od,wall_mm:wall,dn_mm:dn,material:portRaw.MATERIAL,schedule:portRaw.SCHEDULE,catalogueId:raw['CATALOGUE-RECORD-ID']};
   const proc={...parsed.properties.sourceProcess,ptsTee:witness};const issue=sourcePtsTeeProcessIssue(proc);
   if(parsed.bad.length||issue){failure=issue??'original PTS tee port process fields are invalid';break;}
   used.add(s);arms.push({s,witness,proc,props:parsed.properties,u:v.map(x=>x/length),nps:section?.nps??null,line:portRaw['PIPELINE-REFERENCE']??c.pipelineRef,lineNo:typeof portRaw['PIPETOOLS-LINE-NO']==='string'?portRaw['PIPETOOLS-LINE-NO'].trim():null});
  }
  if(failure){hold(failure);continue;}
  if(new Set(arms.map(x=>x.witness.centerNodeId)).size!==1||(incident.get(arms[0].witness.centerNodeId)??[]).length!==3||Math.abs(dot(arms[0].u,arms[1].u)+1)>1e-8||Math.abs(dot(arms[0].u,arms[2].u))>1e-8){hold('original PTS tee run/branch axes do not form an orthogonal three-port junction');continue;}
  for(const x of arms){const {s,witness:w,props,proc}=x;s.diameter=w.dn_mm;s.thickness=w.wall_mm;s.material=w.material;Object.assign(s.meta,props,{sourceProcess:proc,dn_mm:w.dn_mm,nps:x.nps,schedule:w.schedule,od_mm:w.od_mm,wall_mm:w.wall_mm,pipelineRef:x.line,...(x.lineNo?{lineId:x.lineNo}:{})});}
  notes.text.push(c.id+': original PTS tee dry body '+total+' kg once across three exact source ports; per-port process retained. Applied dry allocation in imported member process (nominal straight-arm screening only).');
 }
}
