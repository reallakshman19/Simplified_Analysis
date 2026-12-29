// First separately qualified source-bound projection: exact original PTS UXML,
// explicit source straight cantilever gravity inputs. NOT an Auto/plant solve.
import {prepareSourceImport} from '../../core/geometry/adapters/prepareSourceImport.js';
import {authoredMechanicsHolds} from '../store/authoredMechanicsHold.js';
import {captureAnalysisInput} from '../store/analysisInputSnapshot.js';
import {build3DSimplifiedModelContract,validate3DSimplifiedModelContract} from '../model/3dSimplifiedModelContract.js';
import {GRAVITY_M_S2} from '../solvers/segmentMass.js';
import {runInWorker,isCancelled} from './runInWorker.js';
import {PTS_ISO_INPUT_SCHEMA,PTS_ISO_UPSTREAM,ptsIsoDiagnosticInputSha} from '../../core/ptsIso3d/ptsIso3dApi.js';
const finite=Number.isFinite,sorted=x=>Array.isArray(x)?x.map(sorted):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,sorted(x[k])])):x,same=(a,b)=>JSON.stringify(sorted(a))===JSON.stringify(sorted(b));
const vec=p=>Array.isArray(p)&&p.length===3&&p.every(finite),norm=p=>Math.hypot(...p),sub=(a,b)=>a.map((x,i)=>x-b[i]),dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);
const requireIt=(ok,m)=>{if(!ok)throw Error(m);};
const hold=(status,message)=>({status,message,engineeringQualified:false,authority:'DIAGNOSTIC_ONLY_NO_ENGINEERING_RELEASE',result:null});
const hash=async t=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(t))),v=>v.toString(16).padStart(2,'0')).join('');
const pipeAttrs=new Set(['SIZE','MATERIAL','PIPETOOLS-MATERIAL-NAME','TEMPERATURE-1','INSTALLATION-TEMPERATURE','PRESSURE-1','EXTERNAL-PRESSURE','PRESSURE-AXIAL-BASIS','INSULATION-THICKNESS','INSULATION-DENSITY-KG-M3','FLUID-DENSITY-KG-M3','MATERIAL-DENSITY-KG-M3','PIPETOOLS-MATERIAL-BASIS','PIPELINE-REFERENCE','SOURCE','SCHEDULE','RATING','PIPING-CODE','MATERIAL-NUMBER','PIPETOOLS-LINE-NO']);
function prepareExactSourceProjection(s,options,settings=null,history=false){
 const archive=s.archivedSourceSketch,doc=archive?.document,source=doc?.sourceModel,up=s.verticalAxis,binding=s.sketcherInput??s.savedSketcherInput;
 try{
  requireIt((history?options?.confirmSourceHistory===true:options?.confirmGravityOnly===true)&&finite(options.modulusMPa)&&options.modulusMPa>0&&finite(options.poisson)&&options.poisson>-1&&options.poisson<.5,history?'Explicit source-history scope, E and Poisson ratio required.':'Explicit gravity-only scope, E and Poisson ratio required.');
  requireIt(!s.importPreview&&!s.sketcherOutOfDate&&!authoredMechanicsHolds(s).length,'Current reviewed source custody is required; native HOLD cannot be bypassed.');
  requireIt(archive?.scope==='FULL_MODEL'&&binding?.scope==='FULL_MODEL'&&doc?.savedModelRevision===binding.revision&&doc?.projectFrame?.upAxis===up&&['X','Y','Z'].includes(up)&&source?.format==='uxml'&&typeof source.rawText==='string'&&source.rawText.length<=2e6,'Exact full retained UXML and source revision/orientation required.');
  requireIt(!doc.sourceDiagnostics?.length&&!doc.sourceLossContract?.length&&!s.equipmentConfig?.connections?.length,'Unresolved source diagnostics or equipment effects.');
  const raw=prepareSourceImport('uxml',source.rawText,{verticalAxis:up,orientation:source.appliedOrientation??null}),records=raw.sourceModel.records;
  requireIt(!raw.diagnostics.length&&same(records,source.records)&&same(raw.sourceModel.sourceSupports,source.sourceSupports)&&records.every(r=>['PIPE','SUPPORT'].includes(r.type)),'Original source record custody or unsupported fitting/component.');
  requireIt(raw.segments.length>0&&raw.segments.length<=1000&&same(raw.segments,doc.segments)&&same(raw.nodes,doc.nodes)&&same(Object.keys(raw.nodes).sort(),Object.keys(s.nodes).sort())&&s.segments.length===raw.segments.length,'Original pipe/anchor geometry or working values differ from retained raw UXML.');
  const snapshot=captureAnalysisInput(s,settings,s.analysisRevision??0),model=build3DSimplifiedModelContract(snapshot.input);
  requireIt(validate3DSimplifiedModelContract(model).status==='READY','Native model physical section/material inputs not ready.');
  const anchorSupport=model.supports.find(x=>x.type==='anchor');
  requireIt(model.supports.length===(history?2:1)&&anchorSupport&&Object.values(anchorSupport.restraint).every(Boolean)&&!Object.keys(anchorSupport.anchorSpringRates??{}).length&&anchorSupport.spring_N_per_mm==null&&anchorSupport.spring_preload_N==null,'One exact rigid anchor only; history additionally requires one exact terminal REST.');
  const anchor=anchorSupport.nodeId,anchors=records.filter(r=>r.type==='SUPPORT'),anchorRecord=anchors.find(r=>r.restraintEvidence?.nodeId===anchor),law=anchorRecord?.restraintEvidence?.rows;
  requireIt(anchors.length===(history?2:1)&&anchorRecord&&law?.length===1&&law[0].kind==='ANCHOR'&&law[0].frame==='GLOBAL'&&law[0].direction==null&&law[0].unilateral===false&&law[0].gap==null&&law[0].stiffness==null&&law[0].friction==null&&Object.keys(law[0]).every(k=>['kind','frame','direction','unilateral','gap','stiffness','friction','sourceType'].includes(k)),'Original source fixed six-DOF anchor law not exact.');
  let contact=null;
  if(history){
    requireIt(anchorSupport.id===anchorRecord.id&&anchorRecord.restraintEvidence.contract===true&&!anchorRecord.restraintEvidence.invalid&&!anchorRecord.restraintEvidence.review?.length&&Object.keys(anchorRecord.raw?.rawAttributes??{}).every(k=>['SUPPORT-KIND','PIPELINE-REFERENCE'].includes(k)), 'Exact original shared source anchor with no other law fields required.');
    const support=model.supports.find(x=>x.nodeId!==anchor),r=anchors.find(x=>x!==anchorRecord),e=r?.restraintEvidence,row=e?.rows?.[0],attrs=r?.raw?.rawAttributes??{};
    let clearance;try{clearance=JSON.parse(attrs['PIPETOOLS-SUPPORT-CLEARANCES']);}catch{}
    const c=clearance?.clearances?.[0];
    requireIt(['Y','Z'].includes(up)&&support?.type==='support'&&support.id===r?.id&&support.nodeId===e?.nodeId&&e?.contract===true&&!e.invalid&&!e.review?.length&&e.rows.length===1&&e.hostId&&row.kind==='REST'&&row.frame==='GLOBAL'&&row.direction==='Z'&&same(raw.nodes[support.nodeId]?.meta?.uxmlSupportRecords?.[0]?.rows,[{...row,direction:up}])&&row.unilateral===true&&finite(row.gap)&&row.gap>=0&&finite(row.frictionCoefficient)&&row.frictionCoefficient>0&&row.frictionCoefficient<=1&&row.stiffness==null&&Object.keys(row).every(k=>['kind','frame','direction','unilateral','gap','stiffness','frictionCoefficient'].includes(k))&&Object.keys(attrs).every(k=>['SUPPORT-KIND','PIPELINE-REFERENCE','PIPETOOLS-SUPPORT-PRESET','PIPETOOLS-SUPPORT-CLEARANCES'].includes(k))&&attrs['SUPPORT-KIND']==='REST'&&attrs['PIPETOOLS-SUPPORT-PRESET']==='REST'&&clearance?.mappedRest===true&&Object.keys(clearance).every(k=>['clearances','mappedRest'].includes(k))&&Array.isArray(clearance.clearances)&&clearance.clearances.length===1&&c?.role==='rest'&&c.axis==='Z'&&c.neg===row.gap&&c.pos==='free'&&Object.keys(c).every(k=>['role','axis','neg','pos'].includes(k))&&support.gap_mm===row.gap&&support.frictionFactor===row.frictionCoefficient&&Object.entries(support.restraint).every(([k,v])=>v===(k===up.toLowerCase()))&&support.spring_N_per_mm==null&&support.spring_preload_N==null,'Exact original reviewed terminal positive ideal REST, matching host, gap, coefficient and sole live up-axis restraint required.');
    contact={id:r.id,nodeId:support.nodeId,axis:up.toLowerCase(),sign:1,gapMm:row.gap,frictionCoefficient:row.frictionCoefficient};
  }
  const incident=new Map(),nodes=[],segments=[],memberRows=[];
  for(const [id,n] of Object.entries(raw.nodes)){const live=s.nodes[id];requireIt(same(n.pos,live.pos)&&live.type===n.type&&same(n.meta,live.rawProperties?.sketcherSourceMeta)&&!live.nozzle&&!live.massKg&&!live.support&&(live.supportType||live.type)===n.type&&!live.spring_N_per_mm&&!live.spring_preload_N&&(id===contact?.nodeId?live.gap_mm===contact.gapMm&&live.frictionFactor===contact.frictionCoefficient:!live.gap_mm&&!live.frictionFactor)&&!Object.values(live.anchorMovement??{}).some(v=>v!==0)&&!Object.values(live.anchorMovements??{}).some(v=>v!==0)&&!Object.keys(live.anchorSpringRates??{}).length&&(!Object.values(live.restraint??{}).some(Boolean)||id===anchor||id===contact?.nodeId)&&!live.loads&&!live.pointLoad,id+': changed station or added load, point mass, nozzle or restraint.');nodes.push({id,x:n.pos[0],y:n.pos[1],z:n.pos[2],restraint:id===anchor?'ANCHOR':'FREE'});}
  for(const m of raw.segments){
   const p=m.properties,record=records.find(r=>r.id===p.sourceComponentUid),a=record?.raw?.rawAttributes??{},w=p.sourceProcess,actual=model.segments.find(x=>x.id===m.id),d=actual?.pipe,i=actual?.insulation,q=actual?.contents;
   requireIt(record?.type==='PIPE'&&record.entityIds?.length===1&&record.entityIds[0]===m.id&&Object.keys(a).every(k=>pipeAttrs.has(k))&&a.SOURCE==='pipetools-iso3d'&&a['INSTALLATION-TEMPERATURE']===a['TEMPERATURE-1']&&finite(a['TEMPERATURE-1'])&&a['PRESSURE-1']===0&&a['EXTERNAL-PRESSURE']===0&&a['PRESSURE-AXIAL-BASIS']==='CLOSED_END_EXTENSION',m.id+': unsupported source pressure, thermal, load or component authority.');
   requireIt(w&&finite(w.metalDensity_kg_m3)&&w.metalDensity_kg_m3>0&&finite(w.fluidDensity_kg_m3)&&w.fluidDensity_kg_m3>=0&&finite(w.insulation_mm)&&w.insulation_mm>=0&&(w.insulation_mm===0||finite(w.insulationDensity_kg_m3)&&w.insulationDensity_kg_m3>0)&&d&&actual.type==='PIPE'&&!actual.rigid&&!actual.reducerOutlet&&!actual.componentStiffness&&actual.materialLengthBasis==='LIVE_PORT_CHORD'&&same(actual.raw.rawProperties,p)&&actual.startNode===m.startNode&&actual.endNode===m.endNode&&d.od_mm===p.od_mm&&d.wall_mm===p.wall_mm&&d.material===p.material&&d.materialDensity_kg_m3===w.metalDensity_kg_m3&&q.fluidDensity_kg_m3===w.fluidDensity_kg_m3&&i.thickness_mm===w.insulation_mm&&(i.thickness_mm===0||i.density_kg_m3===w.insulationDensity_kg_m3),m.id+': missing or altered exact source dimensions/mass terms.');
   const start=raw.nodes[m.startNode].pos,end=raw.nodes[m.endNode].pos,length=norm(sub(end,start));requireIt(length>0,m.id+': zero length.');
   for(const id of [m.startNode,m.endNode])incident.set(id,[...(incident.get(id)??[]),m]);
   segments.push({id:m.id,startNodeId:m.startNode,endNodeId:m.endNode,type:'PIPE',diameter:d.od_mm,thickness:d.wall_mm,material:d.material,meta:{densityKgM3:d.materialDensity_kg_m3,fluidDensityKgM3:q.fluidDensity_kg_m3,insulationMm:i.thickness_mm,...(i.thickness_mm>0?{insulationDensityKgM3:i.density_kg_m3}:{}),sourceComponentId:record.id}});
   memberRows.push({id:m.id,sourceId:record.id,lengthMm:length,sourceProcess:w});
  }
  requireIt(incident.get(anchor)?.length===1&&[...incident.values()].every(a=>a.length<=2)&&segments.length===nodes.length-1,'Bounded straight cantilever route only (no branches or loops).');
  const axis=sub(raw.nodes[raw.segments[0].endNode].pos,raw.nodes[raw.segments[0].startNode].pos),base=raw.nodes[anchor].pos,seen=new Set([anchor]),queue=[anchor];
  for(let j=0;j<queue.length;j++)for(const m of incident.get(queue[j])??[])for(const id of [m.startNode,m.endNode])if(!seen.has(id)){seen.add(id);queue.push(id);}
  requireIt(seen.size===nodes.length&&Object.values(raw.nodes).every(n=>{const d=sub(n.pos,base),f=dot(d,axis)/dot(axis,axis);return norm(d.map((v,i)=>v-f*axis[i]))<1e-6;}),'Disconnected or non-collinear source route.');
  if(history){
    requireIt(incident.get(contact.nodeId)?.length===1&&incident.get(contact.nodeId)[0].properties.sourceComponentUid===anchors.find(x=>x!==anchorRecord).restraintEvidence.hostId&&incident.get(anchor)[0].properties.sourceComponentUid===anchorRecord.restraintEvidence.hostId,'Exact original terminal support host required.');
    const end=raw.nodes[contact.nodeId].pos,delta=sub(end,base),L=norm(delta);
    requireIt(L>0&&Math.abs(delta[['X','Y','Z'].indexOf(up)])<1e-6&&Math.abs(segments.reduce((v,m)=>v+norm(sub(raw.nodes[m.endNodeId].pos,raw.nodes[m.startNodeId].pos)),0)-L)<1e-6&&segments.every(m=>m.diameter===segments[0].diameter&&m.thickness===segments[0].thickness&&m.material===segments[0].material&&same(Object.fromEntries(Object.entries(m.meta).filter(([k])=>k!=='sourceComponentId')),Object.fromEntries(Object.entries(segments[0].meta).filter(([k])=>k!=='sourceComponentId')))),'Independent history reference requires uniform horizontal source chain without backtracking.');
  }
  const gravity=[0,0,0];gravity[['X','Y','Z'].indexOf(up)]=-GRAVITY_M_S2*1000;
  const request={schema:PTS_ISO_INPUT_SCHEMA,methodId:'spatial-frame-3d',scope:{kind:'CALC_WEIGHT_SNAPSHOT',id:snapshot.receipt.fingerprint,fingerprint:snapshot.receipt.fingerprint,revision:s.analysisRevision??0,upAxis:up,sourceScope:'FULL_MODEL'},input:{geometry:{unit:'mm',nodes,segments},settings:{modulusMPa:options.modulusMPa,poisson:options.poisson,accelerationMmS2:gravity,thermalEnabled:false,thermalStrain:0,pressureMPa:0,includeMovements:false,linearSolver:'auto'}}};
  return {status:'READY',snapshot,rawText:source.rawText,memberRows,anchor,...(history?{contact,geometry:request.input.geometry,baseSettings:request.input.settings,scope:{...request.scope,kind:'CALC_SOURCE_CONTACT_SNAPSHOT'}}:{request})};
 }catch(e){return hold('NOT_QUALIFIED',e.message);}
}
export function prepareExactSourceWeight(s,options,settings=null){return prepareExactSourceProjection(s,options,settings,false);}
export function prepareExactSourceHistoryGeometry(s,options,settings=null){return prepareExactSourceProjection(s,options,settings,true);}
export async function runExactSourceWeight({readState,readEngineeringSettings=()=>null,options,signal,workerFactory,run=runInWorker}){
 const s=readState(),frozen=structuredClone(options),p=prepareExactSourceWeight(s,frozen,readEngineeringSettings());if(p.status!=='READY')return p;
 try{
  const sha=await ptsIsoDiagnosticInputSha(p.request),sourceSha256=await hash(p.rawText),result=await run('pts-iso-solver-diagnostic',p.request,{workerFactory,signal});
  if(signal?.aborted)return hold('CANCELLED','Cancelled.');
  const live=readState(),again=prepareExactSourceWeight(live,frozen,readEngineeringSettings());
  if(again.status!=='READY'||live.analysisRevision!==s.analysisRevision||!p.snapshot.matches(live,readEngineeringSettings())||again.rawText!==p.rawText||!same(again.memberRows,p.memberRows))return hold('STALE','Reviewed raw source or current Calc changed.');
  if(result.receipt?.inputSha256!==sha||!same(result.receipt?.engine,PTS_ISO_UPSTREAM)||!same(result.receipt?.scope,p.request.scope))return hold('NOT_QUALIFIED','Worker receipt mismatch.');
  const frame=result.result?.results,model=p.request.input.geometry,point=id=>{const n=model.nodes.find(n=>n.id===id);return [n.x,n.y,n.z];};
  const base=point(p.anchor),g=p.request.input.settings.accelerationMmS2.map(v=>v/1000),F=[0,0,0],M=[0,0,0];let mass=0;
  for(const piece of model.segments){
   const a=point(piece.startNodeId),b=point(piece.endNodeId),L=norm(sub(b,a)),D=piece.diameter,d=D-2*piece.thickness,t=piece.meta.insulationMm;
   const kg=Math.PI/4*L*1e-9*((D*D-d*d)*piece.meta.densityKgM3+d*d*piece.meta.fluidDensityKgM3+(t>0?((D+2*t)**2-D*D)*piece.meta.insulationDensityKgM3:0));
   const x=sub(a.map((v,i)=>(v+b[i])/2),base),f=g.map(v=>v*kg),m=[x[1]*f[2]-x[2]*f[1],x[2]*f[0]-x[0]*f[2],x[0]*f[1]-x[1]*f[0]];
   mass+=kg;for(let i=0;i<3;i++){F[i]-=f[i];M[i]-=m[i];}
  }
  const actual=frame?.nodeResults?.[p.anchor]?.reaction,near=(a,b)=>finite(a)&&Math.abs(a-b)<=1e-7*Math.max(1,Math.abs(b));
  if(result.status!=='CALCULATED'||!near(frame?.totalMassKg,mass)||!Array.isArray(actual)||actual.length!==6||!actual.every((v,i)=>near(v,[...F,...M][i]))||model.nodes.some(n=>!Array.isArray(frame?.nodeResults?.[n.id]?.displacement)||!frame.nodeResults[n.id].displacement.every(finite)))return hold('NOT_QUALIFIED','Independent source mass and signed wrench closure failed.');
  return {...result,receipt:{...result.receipt,scopeBinding:'HOST_CHECKED_EXACT_SOURCE_GRAVITY'},sourceReview:{sourceSha256,memberRows:p.memberRows,anchor:p.anchor,basis:'EXACT_SOURCE_GRAVITY_ONLY',independentMassKg:mass,independentAnchorWrench:[...F,...M],engineeringQualified:false}};
 }catch(e){return hold(isCancelled(e)?'CANCELLED':'NOT_QUALIFIED',e.message);}
}
