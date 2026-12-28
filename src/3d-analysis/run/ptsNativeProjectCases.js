// Native PCD known-load comparison of the lossless original PTS project.
// This intentionally preserves unknown dry/insulation terms as UNKNOWN.
// No normal Calc, code, modal or equipment result is published.
import {prepareSourceImport} from '../../core/geometry/adapters/prepareSourceImport.js';
import {fromUxmlXml,PCD_UPSTREAM,PCD_MATERIAL_MODULUS,PCD_MATERIAL_EXPANSION} from '../../core/pcd/pcdApi.js';
import {PTS_NATIVE_PROJECT_HOLD} from '../../core/geometry/adapters/uxmlPtsNativeProject.js';
import {authoredMechanicsHolds} from '../store/authoredMechanicsHold.js';
import {build3DSimplifiedModelContract} from '../model/3dSimplifiedModelContract.js';
import {captureAnalysisInput} from '../store/analysisInputSnapshot.js';
import {runInWorker,isCancelled} from './runInWorker.js';
import {compilePtsNativeNamedCases} from './ptsNativeNamedCaseInputs.js';
const finite=Number.isFinite,sorted=x=>Array.isArray(x)?x.map(sorted):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,sorted(x[k])])):x;
const same=(a,b)=>JSON.stringify(sorted(a))===JSON.stringify(sorted(b));
const need=(ok,message)=>{if(!ok)throw Error(message);},hold=(status,message)=>({status,message,result:null,engineeringQualified:false});
const hash=async x=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(x))),v=>v.toString(16).padStart(2,'0')).join('');
const near=(a,b)=>finite(a)&&Math.abs(a-b)<=1e-7*Math.max(1,Math.abs(b)),vec=(v,n)=>Array.isArray(v)&&v.length===n&&v.every(finite);
const modulusKey='Carbon steels, C ≤ 0.3%',expansionKey='Carbon Steel Carbon-Moly-Low-Chrome (Through 3Cr-Mo)';
const curve=(table,key,scale)=>table.temperatures.map((x,i)=>[x,table.values[key][i]]).filter(x=>finite(x[1])).map(([x,y])=>[x,y*scale]);
const sourceGradeCurves=()=>({source:'PTS 622eddd A106-B repository grade alias (edition not qualified)',modulusPsi:curve(PCD_MATERIAL_MODULUS,modulusKey,1e6),expansion:curve(PCD_MATERIAL_EXPANSION,expansionKey,1)});
const xyz=n=>[n.x,n.y,n.z],sub=(a,b)=>a.map((x,i)=>x-b[i]),dot=(a,b)=>a.reduce((q,x,i)=>q+x*b[i],0),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],unit=a=>{const L=Math.hypot(...a);need(L>0,'Invalid tangent vector');return a.map(x=>x/L);};
const nonneg=x=>finite(x)&&x>=0;
const memberFields=['od_mm','pipe','wall_mm','schedule','sectionBasis','materialBasis','catalogRowId','massKgPerM','subtype','classRating','endType','facing','nps','source','tOperate','tInstall','internalMPa','axialBasis','fluidDensityKgM3','insulationMm','externalMPa','allowableMPa','allowableBasis','arc','bendRadiusMm','ratioD','c2eMm','bendFactorMethod','fittingKind'];
// Opt-in general route compiler accepts only source-derived explicit physical
// records, not a shape or fixture hash. No inferred material or dry mass,
// no local fitting stress or code authority. Unsupported source fields hold.
const generalMemberFields=[...memberFields,'densityKgM3','insulationDensityKgM3','bendPressureCorrection','corrosionMm','millTolerance'];
function checkReviewedFlexibleSourceMember(s,a){
 const D=s.diameter,t=s.thickness;
 need(['PIPE','ELBOW'].includes(s.type)&&Object.keys(a).every(k=>generalMemberFields.includes(k))&&['Carbon Steel','A106-B'].includes(s.material),'Unreviewed source member/material '+s.id);
 need(finite(D)&&finite(t)&&D>2*t&&t>0&&a.pipe?.od_mm===D&&a.pipe?.wall_mm===t&&(a.od_mm==null||a.od_mm===D)&&(a.wall_mm==null||a.wall_mm===t),'Source source section differs '+s.id);
 need([a.tOperate,a.tInstall].every(x=>finite(x)&&x>=-459.67)&&nonneg(a.internalMPa)&&nonneg(a.externalMPa)&&a.axialBasis==='CLOSED_END_EXTENSION'&&nonneg(a.fluidDensityKgM3)&&nonneg(a.insulationMm)&&(a.insulationMm===0||nonneg(a.insulationDensityKgM3)),'Explicit temperature, closed-end pressure, fluid and insulation required '+s.id);
 need((a.massKgPerM!=null?nonneg(a.massKgPerM):finite(a.densityKgM3)&&a.densityKgM3>0&&!a.catalogRowId)&&(a.densityKgM3==null||finite(a.densityKgM3)&&a.densityKgM3>0)&&(a.insulationDensityKgM3==null||nonneg(a.insulationDensityKgM3)),'Explicit valid dry mass rate or geometry density required '+s.id);
 need((a.corrosionMm??0)===0&&(a.millTolerance??0)===0,'Nonzero structural wall adjustment requires separate review '+s.id);
 need(s.type==='ELBOW'?a.arc&&a.bendFactorMethod==='B31J2017_UNFLANGED_90'&&near(a.arc.sweepRad,Math.PI/2)&&[undefined,'YES','NO'].includes(a.bendPressureCorrection):!a.arc&&!a.bendFactorMethod,'Only straight and verified 90-degree flexible elbows '+s.id);
}
function checkReviewedRouteTangents(geometry,incident){
 const nodes=new Map(geometry.nodes.map(n=>[n.id,n]));
 for(const [id,list] of incident){
  if(list.length!==2||list.some(m=>m.properties.type!=='PIPE'))continue;
  const p=xyz(nodes.get(id)),dir=m=>unit(sub(xyz(nodes.get(m.startNode===id?m.endNode:m.startNode)),p));
  need(Math.abs(dot(dir(list[0]),dir(list[1]))+1)<1e-7,'Unrepresented source pipe corner requires explicit fitting review '+id);
 }
 for(const s of geometry.segments.filter(s=>s.meta.arc)){
  const arc=s.meta.arc;
  for(const [id,sign] of [[s.startNodeId,-1],[s.endNodeId,1]]){
   const other=(incident.get(id)??[]).filter(m=>m.id!==s.id);
   need(other.length===1&&other[0].properties.type==='PIPE','Arc requires exact adjacent flexible tangent pipe '+s.id);
   const end=other[0].startNode===id?other[0].endNode:other[0].startNode;
   const P=xyz(nodes.get(id)),q=unit(sub(xyz(nodes.get(end)),P)),t=unit(cross(arc.normal,sub(P,arc.centerMm)));
   need(Math.abs(dot(q,t)-sign)<1e-7,'Non-tangent source elbow port '+s.id+':'+id);
  }
 }
}
export function preparePtsNativeProjectCases(state,options,settings=null){
 try{
  need(options?.confirmed===true&&Object.keys(options).every(k=>['confirmed','completeMock','namedSourceCases','reviewedFlexibleSource'].includes(k))&&(options.completeMock===undefined||typeof options.completeMock==='boolean')&&(options.namedSourceCases===undefined||typeof options.namedSourceCases==='boolean')&&(options.reviewedFlexibleSource===undefined||typeof options.reviewedFlexibleSource==='boolean'),'Explicitly confirm scoped comparison.');
  const general=options.reviewedFlexibleSource===true,complete=options.completeMock===true||general,named=options.namedSourceCases===true;need(!general||!options.completeMock,'Choose original explicit flexible source or fixed mock, not both.');need(!named||complete,'Named source cases require complete reviewed flexible mass/pressure model.');
  const archive=state.archivedSourceSketch,doc=archive?.document,src=doc?.sourceModel,binding=state.sketcherInput??state.savedSketcherInput;
  need(state.verticalAxis==='Z'&&doc?.projectFrame?.upAxis==='Z'&&!state.sketcherOutOfDate&&archive?.scope==='FULL_MODEL'&&binding?.scope==='FULL_MODEL'&&binding.revision===doc.savedModelRevision&&src?.ptsNativeProject===true&&typeof src.rawText==='string'&&src.rawText.length<2e6&&!state.equipmentConfig?.connections?.length,'Current full Z-up native source archive required.');
  const raw=prepareSourceImport('uxml',src.rawText),g=fromUxmlXml(src.rawText),original=g.adapter?.isoDocState;
  need(raw.sourceModel.ptsNativeProject&&same(raw.nodes,doc.nodes)&&same(raw.segments,doc.segments)&&same(raw.sourceModel.records,src.records)&&same(raw.sourceModel.sourceSupports,src.sourceSupports)&&same(raw.diagnostics,doc.sourceDiagnostics)&&!doc.sourceLossContract?.length&&(general?true:named?original?.caseInputs?.OPE2?.enabled===true:!original?.caseInputs)&&!original?.branchReviews,'Original exact native project and default named cases required; no changed source or case profiles.');
  const permitted=new Set([PTS_NATIVE_PROJECT_HOLD,...raw.segments.flatMap(s=>[s.id+': dimensional geometry only; verify fitting mechanics and source properties before analysis.',s.id+': reviewed geometry only; mechanical coverage not qualified.']),...raw.sourceModel.records.filter(r=>r.type==='SUPPORT').map(r=>r.id+': declared legacy restraint rows have no verified directional law; review the source.')]);
  const holds=authoredMechanicsHolds(state);need(holds.includes(PTS_NATIVE_PROJECT_HOLD)&&holds.every(h=>permitted.has(h)),'Additional unresolved source review or custody failure.');
  // The initial bounded control is the native Sample Loop pattern only:
  // three straight pieces and two native 90° arcs, exact six nodes,
  // full fixed anchor and a bilateral cardinal terminal guide.
  const snap=captureAnalysisInput(state,settings,state.analysisRevision??0),model=build3DSimplifiedModelContract(snap.input);
  need((general?Object.keys(raw.nodes).length>=2&&Object.keys(raw.nodes).length<=101&&raw.segments.length===Object.keys(raw.nodes).length-1&&raw.segments.length<=100: Object.keys(raw.nodes).length===6&&raw.segments.length===5&&raw.segments.filter(s=>s.properties.type==='ELBOW').length===2&&model.supports.length===2)&&same(Object.keys(raw.nodes).sort(),Object.keys(state.nodes).sort())&&model.segments.length===raw.segments.length,'Exact bounded connected flexible source route required.');
  const expected=[],geometry={unit:'mm',nodes:[],segments:[]},incident=new Map();
  for(const [id,n] of Object.entries(raw.nodes)){
   const live=state.nodes[id],preset=n.meta.ptsNativeAnchor.restraint??'FREE',support=model.supports.find(s=>s.nodeId===id);
   need(same(n.pos,live.pos)&&live.type===n.type&&(live.supportType||live.type)===n.type&&same(n.meta,live.rawProperties?.sketcherSourceMeta)&&same(n.restraint??{},live.restraint??{})&&live.gap_mm==null&&live.frictionFactor==null&&live.spring_N_per_mm==null&&live.spring_preload_N==null&&!live.nozzle&&!live.massKg&&!live.support&&!live.loads&&!live.pointLoad&&!Object.keys(live.anchorSpringRates??{}).length&&!Object.values(live.anchorMovement??{}).some(Boolean)&&!Object.values(live.anchorMovements??{}).some(Boolean),'Changed native station, loads or support '+id);
   if(general){
    const a=n.meta.ptsNativeAnchor,meta=a.meta??{};
    need((preset==='FREE'||preset==='ANCHOR'||/^(GUIDE|STOP)_[XYZ]$/.test(preset))&&Object.keys(meta).every(k=>['isoSupport','fittingKind'].includes(k))&&(!meta.isoSupport||Object.keys(meta.isoSupport).every(k=>['preset','tag','tangentAxis','supportCatalogId','supportLabel'].includes(k))),'Unreviewed source node load, restraint or support '+id);
   }
   if(preset==='FREE')need(!support,'Added support '+id);
   else need(support?.id===n.supportTag&&same(support.restraint,n.restraint),'Changed support '+id);
   geometry.nodes.push({id,x:live.pos[0],y:live.pos[1],z:live.pos[2],restraint:preset});
  }
  const anchors=geometry.nodes.filter(n=>n.restraint==='ANCHOR'),guides=geometry.nodes.filter(n=>/^GUIDE_[XY]$/.test(n.restraint));
  need(general?anchors.length>=1:anchors.length===1&&guides.length===1,'Reviewed fixed anchor required.');
  for(const m of raw.segments){
   const p=m.properties,rawMember=p.ptsNativeMember,a=rawMember.meta??{},live=model.segments.find(s=>s.id===m.id),d=live?.pipe;
   if(general)checkReviewedFlexibleSourceMember(rawMember,a);else need(Object.keys(a).every(k=>memberFields.includes(k))&&rawMember.material==='Carbon Steel'&&a.tInstall===70&&a.tOperate===350&&a.internalMPa===1.5&&a.axialBasis===(complete?'CLOSED_END_EXTENSION':'MEMBRANE_ONLY')&&a.fluidDensityKgM3===1000&&(complete?a.massKgPerM===42.55&&a.insulationMm===0&&a.externalMPa===0:(a.massKgPerM==null||finite(a.massKgPerM)&&a.massKgPerM>0)&&a.insulationMm==null&&a.externalMPa==null)&&(!a.arc||a.bendFactorMethod==='B31J2017_UNFLANGED_90'&&near(a.arc.sweepRad,Math.PI/2)),'Unsupported source material/operating/pressure/mass/fitting basis '+m.id);
   need(live?.type===p.type&&live.startNode===m.startNode&&live.endNode===m.endNode&&same(live.raw.rawProperties,p)&&d.od_mm===p.od_mm&&d.wall_mm===p.wall_mm&&d.material===p.material&&d.materialDensity_kg_m3===(general?a.densityKgM3??null:null)&&live.contents.fluidDensity_kg_m3===a.fluidDensityKgM3&&live.insulation.thickness_mm===(general?a.insulationMm:complete?0:null)&&live.insulation.density_kg_m3===(general?a.insulationDensityKgM3??null:null)&&live.operating.designTemperature_C===(a.tOperate-32)*5/9&&live.operating.designPressure_barg===a.internalMPa*10&&!live.rigid&&!live.reducerOutlet&&!live.componentStiffness&&live.component.componentWeight_kg==null,'Changed live physical input '+m.id);
   const L=live.materialLength_mm,D=d.od_mm,di=D-2*d.wall_mm,dry=a.massKgPerM==null?(general?Math.PI/4*(D**2-di**2)*L*1e-9*a.densityKgM3:null):a.massKgPerM*L/1000,fluid=Math.PI/4*di**2*L*1e-9*a.fluidDensityKgM3,ins=general&&a.insulationMm>0?Math.PI*a.insulationMm*(D+a.insulationMm)*L*a.insulationDensityKgM3*1e-9:0;
   need(finite(L)&&L>0&&live.materialLengthBasis===(a.arc?'LIVE_SOURCE_BEND_ARC':'LIVE_PORT_CHORD'),'Wrong current material length '+m.id);
   expected.push({id:m.id,lengthMm:L,knownDryKg:dry,fluidKg:fluid,insulationKg:ins,knownMassKg:(dry??0)+fluid+ins});
   for(const id of [m.startNode,m.endNode])incident.set(id,[...(incident.get(id)??[]),m]);
   geometry.segments.push({id:m.id,type:p.type,startNodeId:live.startNode,endNodeId:live.endNode,diameter:d.od_mm,thickness:d.wall_mm,material:d.material,meta:{...structuredClone(a),...(general?{pipe:{od_mm:d.od_mm,wall_mm:d.wall_mm}}:{}),pressure:{internalMPa:a.internalMPa,...(complete?{externalMPa:general?a.externalMPa:0}:{}),axialBasis:a.axialBasis,axialBasisSource:'MEMBER'},...(a.arc?{bendPressureCorrection:general?a.bendPressureCorrection??'YES':'YES',bendPressureCorrectionSource:general&&a.bendPressureCorrection?'MEMBER':'PROJECT_DEFAULT'}:{}),...(general&&d.material==='A106-B'?{materialCurves:sourceGradeCurves()}:{})}});
  }
  const queue=[anchors[0].id],seen=new Set(queue);
  for(let j=0;j<queue.length;j++)for(const m of incident.get(queue[j])??[])for(const id of [m.startNode,m.endNode])if(!seen.has(id)){seen.add(id);queue.push(id);}
  need(seen.size===geometry.nodes.length&&(general||incident.get(anchors[0].id)?.length===1&&incident.get(guides[0].id)?.length===1)&&[...incident.values()].every(v=>v.length<=2)&&expected.filter(r=>r.knownDryKg==null).length===(complete?0:3),'Only a bounded connected route with selected exact mass basis.');
  if(general)checkReviewedRouteTangents(geometry,incident);
  const profile=(general||named)?compilePtsNativeNamedCases(geometry,original.caseInputs??{}):null;
  const cases=profile?.cases??[{id:'SUS',category:'SUSTAINED',settings:{caseThermalFactor:0}},{id:'OPE1',category:'OPERATING'},{id:'HYD',category:'SUSTAINED',settings:{caseThermalFactor:0,fluidDensityOverrideKgM3:1000}}];
  return {status:'READY',complete,named:named||general,general,nodeCount:geometry.nodes.length,memberCount:geometry.segments.length,snapshot:snap,rawText:src.rawText,expected,request:{geometry,cases,ranges:profile?.ranges??[],baseSettings:{trackContactTrials:true,contactRampSustained:true,caseResultSharing:false,elasticResidualTolerance:1e-6}}};
 }catch(e){return hold('NOT_QUALIFIED',e.message);}
}

export async function runPtsNativeProjectCases({readState,readEngineeringSettings=()=>null,options,signal,workerFactory,run=runInWorker}){
 const state=readState(),frozen=structuredClone(options),p=preparePtsNativeProjectCases(state,frozen,readEngineeringSettings());if(p.status!=='READY')return p;
 try{
  const sourceSha256=await hash(p.rawText),inputSha256=await hash(JSON.stringify(sorted(p.request))),result=await run('native-pts-project-cases',p.request,{signal,workerFactory});
  if(signal?.aborted)return hold('CANCELLED','Cancelled.');
  const now=readState(),again=preparePtsNativeProjectCases(now,frozen,readEngineeringSettings());
  if(again.status!=='READY'||!p.snapshot.matches(now,readEngineeringSettings())||now.analysisRevision!==state.analysisRevision||again.rawText!==p.rawText||!same(again.request,p.request))return hold('STALE','Original source or current Calc changed.');
  if(result.inputSha256!==inputSha256||!same(result.engine,PCD_UPSTREAM))return hold('NOT_QUALIFIED','Native case worker receipt mismatch.');
  const out=[];
  for(const c of p.request.cases){
   const v=result.run?.results?.cases?.[c.id],f=v?.frame?.results,n=f?.nodeResults,w=f?.equilibriumWrench,rows=f?.massProperties?.rows;
   const expected=p.named?p.expected.map(e=>{const s=p.request.geometry.segments.find(q=>q.id===e.id),a=s.meta,over=c.settings?.memberCaseOverrides?.[e.id]??{},rho=c.settings?.fluidDensityOverrideKgM3??over.fluidDensityKgM3??a.fluidDensityKgM3,t=over.insulationMm??a.insulationMm,ri=over.insulationDensityKgM3??a.insulationDensityKgM3,di=s.diameter-2*s.thickness,fluid=Math.PI/4*di**2*e.lengthMm*1e-9*rho,ins=t===0?0:Math.PI*t*(s.diameter+t)*e.lengthMm*ri*1e-9;need(finite(fluid)&&finite(ins),'Incomplete named case physical mass '+e.id);return {...e,fluidKg:fluid,insulationKg:ins,knownMassKg:e.knownDryKg+fluid+ins};}):p.expected;
   const total=expected.reduce((sum,e)=>sum+e.knownMassKg,0);
   need(v?.status==='PARTIAL'&&(p.complete?v?.frame?.status==='CALCULATED':['CALCULATED','PARTIAL'].includes(v?.frame?.status))&&f.contactConverged!==false&&f.elasticResidualRefinement?.method==='MEMBER_DEFORMATION_RESIDUAL'&&f.elasticResidualRefinement.tolerance===1e-6&&near(f.totalMassKg,total)&&finite(f.freeResidualMax)&&Math.abs(f.freeResidualMax)<1e-4&&vec(w?.forceResidualN,3)&&Math.hypot(...w.forceResidualN)<1e-4&&vec(w?.momentResidualNmm,3)&&Math.hypot(...w.momentResidualNmm)<.01&&Array.isArray(rows)&&rows.length===p.expected.length,'Native partial frame or known mass/wrench closure failed '+c.id);
   // The arc mesh creates intermediate nodes; report every original source
   // node, not a positional nearest-match of unrelated mesh points.
   const ns=Object.fromEntries(p.request.geometry.nodes.map(a=>[a.id,n?.[a.id]]));
   need(Object.values(ns).every(a=>vec(a?.displacement,6)&&vec(a?.reaction,6)),'Missing signed original node result.');
   for(const e of expected){
    const rr=rows.filter(r=>r.id==='member:'+e.id),r=rr[0];need(rr.length===1&&near(r.knownMassKg,e.knownMassKg)&&near(r.knownDryKg,e.knownDryKg??0)&&near(r.fluidKg,e.fluidKg)&&(!p.named||near(r.insulationKg,e.insulationKg))&&r.unavailableDry===(e.knownDryKg==null)&&!r.assumedDry&&r.unavailableInsulation===!p.complete,'Original unknown mass was lost or replaced by an estimate: '+e.id);
   }
   const recovered=Object.fromEntries(Object.entries(f.elementResults??{}).map(([id,r])=>{
    const keys=['nominalMaxEquivalentStressMPa','intensifiedMaxEquivalentStressMPa','thermalStrain','pressureStrain'];
    need(p.expected.some(e=>e.id===r.sourceMemberId)&&vec(r.localEndForces,12)&&keys.every(k=>finite(r[k])),'Unrepresented physical member recovery '+id);
    return [id,{sourceMemberId:r.sourceMemberId,localEndForces:r.localEndForces,...Object.fromEntries(keys.map(k=>[k,r[k]]))}];
   }));
   need((p.general?Object.keys(recovered).length>=p.expected.length:Object.keys(recovered).length>p.expected.length)&&p.expected.every(e=>Object.values(recovered).some(v=>v.sourceMemberId===e.id)),'Incomplete native member recovery.');
   out.push({id:c.id,status:v.status,frameStatus:v.frame.status,equilibrium:{...f.equilibriumWrench,refinement:f.elasticResidualRefinement},recovered,knownMassKg:f.totalMassKg,members:rows.map(r=>({id:r.id,knownMassKg:r.knownMassKg,knownDryKg:r.unavailableDry?null:r.knownDryKg,fluidKg:r.fluidKg,insulationKg:r.insulationKg,insulationKnown:!r.unavailableInsulation})),nodes:Object.fromEntries(Object.entries(ns).map(([id,a])=>[id,{reaction:a.reaction,displacement:a.displacement}]))});
  }
  const rangeResults=p.named?Object.fromEntries(p.request.ranges.map(c=>{const r=result.run?.results?.ranges?.[c.id];need(r&&r.status!=='UNDEFINED'&&r.from===c.from&&r.to===c.to&&Object.keys(r.members??{}).length===Object.keys(out[0].recovered).length,'Missing native signed range '+c.id);const values=Object.fromEntries(Object.entries(r.members).map(([id,x])=>{need(finite(x.stressMPa),'Missing native range stress '+id);return [id,x.stressMPa];}));const from=out.find(x=>x.id===c.from),to=out.find(x=>x.id===c.to),localEndForceRanges=Object.fromEntries(Object.keys(values).map(id=>{const a=from?.recovered[id],b=to?.recovered[id];need(a?.sourceMemberId===b?.sourceMemberId&&vec(a?.localEndForces,12)&&vec(b?.localEndForces,12),'Range endpoint ownership mismatch '+id);return [id,b.localEndForces.map((x,i)=>x-a.localEndForces[i])];}));return [c.id,{from:c.from,to:c.to,status:r.status,members:values,localEndForceRanges}];})):null;
  return {status:p.general?'CALCULATED_REVIEWED_ROUTE_FRAMES_ONLY':p.named?'CALCULATED_NAMED_FRAMES_ONLY':p.complete?'CALCULATED_FRAME_ONLY':'PARTIAL_KNOWN_LOADS',engineeringQualified:false,authority:'SCOPED_NATIVE_PCD_CASE_DIAGNOSTIC_ONLY',result:{cases:out,...(rangeResults?{ranges:rangeResults}:{})},receipt:{sourceSha256,inputSha256,engine:PCD_UPSTREAM,calc:p.snapshot.receipt,scope:p.general?'Reviewed original flexible source route with explicit mass/temperature/pressure, physical arcs, cardinal restraints and retained named case inputs; frame and signed mechanical range only, code and normal Calc withheld.':p.named?'Exact retained source OPE2/SUS2 and HYD member profiles, signed load and range endpoints on reviewed flexible mock; frame and mechanical force range only, code and ordinary Calc withheld.':p.complete?'Explicit complete mock variant: 42.55 kg/m for all five members, water, zero insulation, zero external pressure, closed-end extension; frame only, code/design and ordinary Calc result withheld.':'Original partial Sample Loop: source known loads only, membrane stress without pressure extension, unknown dry/insulation excluded, no code/design or full ordinary Calc result.'}};
 }catch(e){return hold(isCancelled(e)?'CANCELLED':'NOT_QUALIFIED',e.message);}
}
