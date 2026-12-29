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
import {reviewedNativeSupport} from './ptsNativeReviewedSupports.js';
import {recoverNativeReducerEnvelope} from './ptsNativeReducerEnvelope.js';
import {PTS_ISO_UPSTREAM} from '../../core/ptsIso3d/ptsIso3dApi.js';
import {validateNativeLocalSolidReview,makeNativeLocalSolidRequest,localSolidInputHash} from './ptsNativeLocalSolidReview.js';
import {reviewedNativeTaperClearance} from './ptsNativeTaperClearance.js';
import {planNativeOpe2Group} from './ptsNativeOpe2GroupReview.js';
import {reviewedAllowableReferenceTable} from './ptsReviewedAllowableReference.js';
import {verifySourceBendFactorTrace} from './ptsReviewedSourceBend.js';
import {isoMaterialInputs,validateIsoMaterialPack,isoMaterialCode} from '../../sketcher/material/isoMaterialLibrary.js';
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
const generalMemberFields=[...memberFields,'densityKgM3','insulationDensityKgM3','bendPressureCorrection','corrosionMm','millTolerance','outletOdMm','outletWallMm','taperPressureModel','lineNo','sourceLineRef','sourceRackLineId','manualLock'];
const referenceFields=['scMaterialId','scMaterialBasis','originalMaterial','codeEdition','coldAllowableMPa','hotAllowableMPa','hot2AllowableMPa','caseAllowableSource','bundledMaterialId','bundledMaterialUnavailable'];
function checkReviewedFlexibleSourceMember(s,a,review=false,sourceBend=false){
 const D=s.diameter,t=s.thickness;
 need(['PIPE','ELBOW','REDUCER'].includes(s.type)&&Object.keys(a).every(k=>generalMemberFields.includes(k)||sourceBend&&k==='bendFlexibilityOption'||review&&referenceFields.includes(k))&&['Carbon Steel','A106-B'].includes(s.material),'Unreviewed source member/material '+s.id);
 if(review){need(s.type==='PIPE','Reviewed source allowable references currently limited to exact straight pipe '+s.id);
  for(const k of ['coldAllowableMPa','hotAllowableMPa','hot2AllowableMPa'])need(a[k]==null||finite(a[k])&&a[k]>0,'Invalid explicit source allowable '+s.id+' '+k);
  for(const k of ['scMaterialId','scMaterialBasis','originalMaterial','codeEdition','caseAllowableSource','bundledMaterialId'])need(a[k]==null||typeof a[k]==='string'&&a[k].trim(),'Invalid source reference metadata '+s.id+' '+k);
  need(a.bundledMaterialUnavailable==null||typeof a.bundledMaterialUnavailable==='boolean','Invalid bundled material availability');
 }
 need(finite(D)&&finite(t)&&D>2*t&&t>0&&a.pipe?.od_mm===D&&a.pipe?.wall_mm===t&&(a.od_mm==null||a.od_mm===D)&&(a.wall_mm==null||a.wall_mm===t),'Source source section differs '+s.id);
 need([a.tOperate,a.tInstall].every(x=>finite(x)&&x>=-459.67)&&nonneg(a.internalMPa)&&nonneg(a.externalMPa)&&a.axialBasis==='CLOSED_END_EXTENSION'&&nonneg(a.fluidDensityKgM3)&&nonneg(a.insulationMm)&&(a.insulationMm===0||nonneg(a.insulationDensityKgM3)),'Explicit temperature, closed-end pressure, fluid and insulation required '+s.id);
 need((a.massKgPerM!=null?nonneg(a.massKgPerM):finite(a.densityKgM3)&&a.densityKgM3>0&&!a.catalogRowId)&&(a.densityKgM3==null||finite(a.densityKgM3)&&a.densityKgM3>0)&&(a.insulationDensityKgM3==null||nonneg(a.insulationDensityKgM3)),'Explicit valid dry mass rate or geometry density required '+s.id);
 need((a.corrosionMm??0)===0&&(a.millTolerance??0)===0,'Nonzero structural wall adjustment requires separate review '+s.id);
 if(s.type==='REDUCER')need(a.subtype==='CONCENTRIC'&&finite(a.outletOdMm)&&finite(a.outletWallMm)&&a.outletWallMm>0&&a.outletOdMm>2*a.outletWallMm&&a.outletOdMm<D&&a.taperPressureModel==='LOCAL_CYLINDER_SCREEN'&&!a.arc&&!a.bendFactorMethod,'Explicit concentric taper annulus and local-cylinder pressure choice required '+s.id);
 else need(a.outletOdMm==null&&a.outletWallMm==null&&a.taperPressureModel==null,'Unexpected taper property '+s.id);
 need(s.type==='ELBOW'?a.arc&&(sourceBend?a.bendFactorMethod==='B31J2017_WELDING_BEND'&&a.arc.sweepRad>=Math.PI/4-1e-7&&a.arc.sweepRad<=Math.PI/2+1e-7&&['YES','NO'].includes(a.bendPressureCorrection)&&a.bendFlexibilityOption==='STANDARD_165'&&D/t<=100&&a.bendRadiusMm>D/2:a.bendFactorMethod==='B31J2017_UNFLANGED_90'&&near(a.arc.sweepRad,Math.PI/2)&&[undefined,'YES','NO'].includes(a.bendPressureCorrection)):!a.arc&&!a.bendFactorMethod,'Only straight and explicitly selected reviewed circular elbow method '+s.id);
}
// Independent integrated nominal annulus volumes and constant radial
// insulation envelope; exact for a straight concentric linear taper.
function reviewedSectionMass(s,L,rho,t,ri){
 const D=s.diameter,I=D-2*s.thickness,endD=s.type==='REDUCER'?s.meta.outletOdMm:D,endI=s.type==='REDUCER'?endD-2*s.meta.outletWallMm:I;
 const meanSquare=(a,b)=>(a*a+a*b+b*b)/3,area=Math.PI/4*(meanSquare(D,endD)-meanSquare(I,endI)),bore=Math.PI/4*meanSquare(I,endI),meanOD=(D+endD)/2;
 const dry=s.meta.massKgPerM==null?area*L*s.meta.densityKgM3*1e-9:s.meta.massKgPerM*L/1000,fluid=bore*L*rho*1e-9,ins=t===0?0:Math.PI*t*(meanOD+t)*L*ri*1e-9;
 need([dry,fluid,ins].every(nonneg),'Incomplete physical mass '+s.id);return {knownDryKg:dry,fluidKg:fluid,insulationKg:ins,knownMassKg:dry+fluid+ins};
}
function checkReviewedRouteTangents(geometry,incident){
 const nodes=new Map(geometry.nodes.map(n=>[n.id,n]));
 for(const n of geometry.nodes.filter(n=>['REST_STOP','REST_GUIDE_STOP'].includes(n.meta?.isoSupport?.preset))){const i=['X','Y','Z'].indexOf(n.meta.isoSupport.tangentAxis),list=incident.get(n.id)??[];need(list.length>0&&list.every(m=>m.properties.type==='PIPE'&&Math.abs(unit(sub(xyz(nodes.get(m.startNode===n.id?m.endNode:m.startNode)),xyz(n)))[i])>1-1e-7),'Compound source axial stop requires exact cardinal pipe tangent '+n.id);}
 for(const [id,list] of incident){
  if(list.length!==2||list.some(m=>m.properties.type!=='PIPE'))continue;
  const p=xyz(nodes.get(id)),dir=m=>unit(sub(xyz(nodes.get(m.startNode===id?m.endNode:m.startNode)),p));
  need(Math.abs(dot(dir(list[0]),dir(list[1]))+1)<1e-7,'Unrepresented source pipe corner requires explicit fitting review '+id);
 }
 for(const s of geometry.segments.filter(s=>s.type==='REDUCER')){
  const a=xyz(nodes.get(s.startNodeId)),b=xyz(nodes.get(s.endNodeId)),axis=unit(sub(b,a));
  for(const [id,sign,D,t] of [[s.startNodeId,-1,s.diameter,s.thickness],[s.endNodeId,1,s.meta.outletOdMm,s.meta.outletWallMm]]){
   const other=(incident.get(id)??[]).filter(m=>m.id!==s.id);
   need(other.length===1&&other[0].properties.type==='PIPE'&&other[0].properties.od_mm===D&&other[0].properties.wall_mm===t,'Reducer exact adjacent section required '+s.id);
   const end=other[0].startNode===id?other[0].endNode:other[0].startNode,q=unit(sub(xyz(nodes.get(end)),xyz(nodes.get(id))));
   need(Math.abs(dot(q,axis)-sign)<1e-7,'Noncollinear concentric reducer '+s.id);
  }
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
  need(options?.confirmed===true&&Object.keys(options).every(k=>['confirmed','completeMock','namedSourceCases','reviewedFlexibleSource','ope2Group','taperClearanceMm','localSolidReview','allowableReference','sourceBendFactors','guiMaterialPack'].includes(k))&&(options.completeMock===undefined||typeof options.completeMock==='boolean')&&(options.namedSourceCases===undefined||typeof options.namedSourceCases==='boolean')&&(options.reviewedFlexibleSource===undefined||typeof options.reviewedFlexibleSource==='boolean'),'Explicitly confirm scoped comparison.');
  const general=options.reviewedFlexibleSource===true,sourceBend=options.sourceBendFactors===true,review=options.allowableReference===true,complete=options.completeMock===true||general,named=options.namedSourceCases===true;need(options.allowableReference===undefined||options.allowableReference===true&&general&&!options.ope2Group&&options.taperClearanceMm===undefined&&!options.localSolidReview,'Separate explicit straight-pipe source allowable reference required');need(!general||!options.completeMock,'Choose original explicit flexible source or fixed mock, not both.');need(!options.ope2Group||general,'OPE2 group override diagnostic requires the exact general flexible source route.');need(!named||complete,'Named source cases require complete reviewed flexible mass/pressure model.');need(options.localSolidReview===undefined||general,'Local solid requires reviewed original flexible source.');need(options.taperClearanceMm===undefined||general&&finite(options.taperClearanceMm)&&options.taperClearanceMm>=0,'Explicit nonnegative clearance requires reviewed flexible source.');
  need(options.sourceBendFactors===undefined||sourceBend&&general&&!review&&!options.ope2Group&&options.taperClearanceMm===undefined&&!options.localSolidReview,'Separate opt-in original-source 45–90 bend factor route required.');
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
  const expected=[],geometry={unit:'mm',nodes:[],segments:[]},incident=new Map(),contacts=[];
  for(const [id,n] of Object.entries(raw.nodes)){
   const live=state.nodes[id],preset=n.meta.ptsNativeAnchor.restraint??'FREE',support=model.supports.find(s=>s.nodeId===id);
   need(same(n.pos,live.pos)&&live.type===n.type&&(live.supportType||live.type)===n.type&&same(n.meta,live.rawProperties?.sketcherSourceMeta)&&same(n.restraint??{},live.restraint??{})&&live.gap_mm==null&&live.frictionFactor==null&&(live.spring_N_per_mm??null)===(general?n.spring_N_per_mm??null:null)&&live.spring_preload_N==null&&!live.nozzle&&!live.massKg&&!live.support&&!live.loads&&!live.pointLoad&&!Object.keys(live.anchorSpringRates??{}).length&&!Object.values(live.anchorMovement??{}).some(Boolean)&&!Object.values(live.anchorMovements??{}).some(Boolean),'Changed native station, loads or support '+id);
   const review=general?reviewedNativeSupport(n.meta.ptsNativeAnchor):null;
   if(general?!n.supportType:preset==='FREE')need(!support,'Added support '+id);
   else need(support?.id===n.supportTag&&same(support.restraint,n.restraint),'Changed support '+id);
   if(review)contacts.push(...review.contacts);
   geometry.nodes.push({id,x:live.pos[0],y:live.pos[1],z:live.pos[2],restraint:preset,...(review?{meta:review.meta}:{})});
  }
  const anchors=geometry.nodes.filter(n=>n.restraint==='ANCHOR'),guides=geometry.nodes.filter(n=>/^GUIDE_[XY]$/.test(n.restraint));
  need(general?anchors.length>=1:anchors.length===1&&guides.length===1,'Reviewed fixed anchor required.');
  for(const m of raw.segments){
   const p=m.properties,rawMember=p.ptsNativeMember,a=rawMember.meta??{},live=model.segments.find(s=>s.id===m.id),d=live?.pipe;
   if(general)checkReviewedFlexibleSourceMember(rawMember,a,review,sourceBend);else need(Object.keys(a).every(k=>memberFields.includes(k))&&rawMember.material==='Carbon Steel'&&a.tInstall===70&&a.tOperate===350&&a.internalMPa===1.5&&a.axialBasis===(complete?'CLOSED_END_EXTENSION':'MEMBRANE_ONLY')&&a.fluidDensityKgM3===1000&&(complete?a.massKgPerM===42.55&&a.insulationMm===0&&a.externalMPa===0:(a.massKgPerM==null||finite(a.massKgPerM)&&a.massKgPerM>0)&&a.insulationMm==null&&a.externalMPa==null)&&(!a.arc||a.bendFactorMethod==='B31J2017_UNFLANGED_90'&&near(a.arc.sweepRad,Math.PI/2)),'Unsupported source material/operating/pressure/mass/fitting basis '+m.id);
   need(live?.type===p.type&&live.startNode===m.startNode&&live.endNode===m.endNode&&same(live.raw.rawProperties,p)&&d.od_mm===p.od_mm&&d.wall_mm===p.wall_mm&&d.material===p.material&&d.materialDensity_kg_m3===(general?a.densityKgM3??null:null)&&live.contents.fluidDensity_kg_m3===a.fluidDensityKgM3&&live.insulation.thickness_mm===(general?a.insulationMm:complete?0:null)&&live.insulation.density_kg_m3===(general?a.insulationDensityKgM3??null:null)&&live.operating.designTemperature_C===(a.tOperate-32)*5/9&&live.operating.designPressure_barg===a.internalMPa*10&&!live.rigid&&(general&&rawMember.type==='REDUCER'?live.reducerOutlet?.od_mm===a.outletOdMm&&live.reducerOutlet?.wall_mm===a.outletWallMm:!live.reducerOutlet)&&!live.componentStiffness&&live.component.componentWeight_kg==null,'Changed live physical input '+m.id);
   const L=live.materialLength_mm,D=d.od_mm,di=D-2*d.wall_mm,dry=a.massKgPerM==null?(general?Math.PI/4*(D**2-di**2)*L*1e-9*a.densityKgM3:null):a.massKgPerM*L/1000,fluid=Math.PI/4*di**2*L*1e-9*a.fluidDensityKgM3,ins=general&&a.insulationMm>0?Math.PI*a.insulationMm*(D+a.insulationMm)*L*a.insulationDensityKgM3*1e-9:0;
   need(finite(L)&&L>0&&live.materialLengthBasis===(a.arc?'LIVE_SOURCE_BEND_ARC':'LIVE_PORT_CHORD'),'Wrong current material length '+m.id);
   expected.push({id:m.id,lengthMm:L,...(general?reviewedSectionMass(rawMember,L,a.fluidDensityKgM3,a.insulationMm,a.insulationDensityKgM3):{knownDryKg:dry,fluidKg:fluid,insulationKg:ins,knownMassKg:(dry??0)+fluid+ins})});
   for(const id of [m.startNode,m.endNode])incident.set(id,[...(incident.get(id)??[]),m]);
   geometry.segments.push({id:m.id,type:p.type,startNodeId:live.startNode,endNodeId:live.endNode,diameter:d.od_mm,thickness:d.wall_mm,material:d.material,meta:{...structuredClone(review?Object.fromEntries(Object.entries(a).filter(([k])=>!referenceFields.includes(k)&&!['allowableMPa','allowableBasis'].includes(k))):a),...(general?{pipe:{od_mm:d.od_mm,wall_mm:d.wall_mm}}:{}),pressure:{internalMPa:a.internalMPa,...(complete?{externalMPa:general?a.externalMPa:0}:{}),axialBasis:a.axialBasis,axialBasisSource:'MEMBER'},...(a.arc?{bendPressureCorrection:general?a.bendPressureCorrection??'YES':'YES',bendPressureCorrectionSource:general&&a.bendPressureCorrection?'MEMBER':'PROJECT_DEFAULT'}:{}),...(general&&d.material==='A106-B'?{materialCurves:sourceGradeCurves()}:{})}});
  }
  let guiMaterialReview=null;
  if(options.guiMaterialPack!==undefined){
   need(general&&!sourceBend&&!review&&!options.ope2Group&&options.taperClearanceMm===undefined&&!options.localSolidReview&&!original.caseInputs?.registry&&geometry.segments.every(s=>s.type==='PIPE'), 'Exact ISO Draw GUI grade comparison currently requires the reviewed straight flexible route, without another material/variant review.');
   const pack=validateIsoMaterialPack(options.guiMaterialPack,'3');
   const sourceMembers=raw.segments.map(m=>m.properties.ptsNativeMember);
   need(sourceMembers.every(s=>isoMaterialCode(s,'3')==='3'),'Explicit different material code requires separate review.');
   const resolved=isoMaterialInputs({segments:sourceMembers},{'3':pack},'3');
   need(resolved.registry&&Object.keys(resolved.assignments).length>0&&!Object.keys(resolved.issues).length,'No unambiguous exact source grade mapping; review source material.');
   for(const m of geometry.segments){const id=resolved.assignments[m.id];if(!id)continue;m.meta.originalMaterial=m.material;m.meta.bundledMaterialId=id;m.material=id;delete m.meta.materialCurves;}
   guiMaterialReview={revision:resolved.registry.revision,assignments:resolved.assignments,registry:resolved.registry};
  }
  const queue=[anchors[0].id],seen=new Set(queue);
  for(let j=0;j<queue.length;j++)for(const m of incident.get(queue[j])??[])for(const id of [m.startNode,m.endNode])if(!seen.has(id)){seen.add(id);queue.push(id);}
  need(seen.size===geometry.nodes.length&&(general||incident.get(anchors[0].id)?.length===1&&incident.get(guides[0].id)?.length===1)&&[...incident.values()].every(v=>v.length<=2)&&expected.filter(r=>r.knownDryKg==null).length===(complete?0:3),'Only a bounded connected route with selected exact mass basis.');
  if(general)checkReviewedRouteTangents(geometry,incident);
  if(sourceBend){need(geometry.segments.some(s=>s.type==='ELBOW')&&geometry.segments.every(s=>['PIPE','ELBOW'].includes(s.type)&&s.material==='Carbon Steel')&&contacts.length===0&&geometry.nodes.every(n=>!n.meta?.springs)&&anchors.length===1,'Reviewed source bend scope requires one anchor, explicit flexible Carbon Steel pipe/arc only: no contact, rigid body or spring.');for(const s of geometry.segments.filter(s=>s.type==='ELBOW')){const a=geometry.nodes.find(n=>n.id===s.startNodeId),b=geometry.nodes.find(n=>n.id===s.endNodeId),arc=s.meta.arc;need(near(Math.hypot(...sub(xyz(a),arc.centerMm)),s.meta.bendRadiusMm)&&near(Math.hypot(...sub(xyz(b),arc.centerMm)),s.meta.bendRadiusMm),'Source bend physical radius mismatch '+s.id);}}
  need(options.taperClearanceMm===undefined||geometry.segments.some(s=>s.type==='REDUCER'),'Reviewed taper clearance requires actual concentric reducer.');
  need(contacts.length<=128&&new Set(contacts.map(c=>c.id)).size===contacts.length,'Duplicate or excessive source contact faces');
  const groupReview=options.ope2Group?planNativeOpe2Group(raw.segments,original.caseInputs??{},options.ope2Group):null;
  const sourceProfile=groupReview?.profile??original.caseInputs??{},registry=review?sourceProfile.registry:null;
  const physicalProfile=review?Object.fromEntries(Object.entries(sourceProfile).filter(([k])=>k!=='registry')):sourceProfile;
  const referenceMembers=review?raw.segments.map(m=>m.properties.ptsNativeMember):[];
  const profile=(general||named)?compilePtsNativeNamedCases(geometry,physicalProfile,{reviewedFrictionlessSupport:general,referenceHot2:review&&referenceMembers.some(m=>m.meta?.hot2AllowableMPa>0)}):null;
  const cases=profile?.cases??[{id:'SUS',category:'SUSTAINED',settings:{caseThermalFactor:0}},{id:'OPE1',category:'OPERATING'},{id:'HYD',category:'SUSTAINED',settings:{caseThermalFactor:0,fluidDensityOverrideKgM3:1000}}];
  const allowableReview=review?reviewedAllowableReferenceTable(referenceMembers,registry,[...profile.cases,...profile.ranges].map(c=>c.id),sourceProfile.OPE2??{}):null;
  const localSolidReview=options.localSolidReview===undefined?null:validateNativeLocalSolidReview(geometry,cases,options.localSolidReview);
  return {status:'READY',complete,named:named||general,general,...(sourceBend?{sourceBend:true}:{}),hasTaper:general&&geometry.segments.some(s=>s.type==='REDUCER'),nodeCount:geometry.nodes.length,memberCount:geometry.segments.length,snapshot:snap,rawText:src.rawText,expected,...(localSolidReview?{localSolidReview}:{}),...(options.taperClearanceMm!==undefined?{taperClearanceMm:options.taperClearanceMm}:{}),...(groupReview?{groupReview}:{}),...(allowableReview?{allowableReview}:{}),...(guiMaterialReview?{guiMaterialReview}:{}),request:{geometry,cases,ranges:profile?.ranges??[],baseSettings:{...(guiMaterialReview?{engineeringData:guiMaterialReview.registry}:{}),...(contacts.length?{contacts,requireContactEquilibrium:true}:{}),trackContactTrials:true,contactRampSustained:true,caseResultSharing:false,elasticResidualTolerance:1e-6}}};
 }catch(e){return hold('NOT_QUALIFIED',e.message);}
}

export async function runPtsNativeProjectCases({readState,readEngineeringSettings=()=>null,options,signal,workerFactory,run=runInWorker}){
 const state=readState(),frozen=structuredClone(options),p=preparePtsNativeProjectCases(state,frozen,readEngineeringSettings());if(p.status!=='READY')return p;
 try{
  if(p.guiMaterialReview)need(await hash(JSON.stringify(frozen.guiMaterialPack))==='871900c65994747f74108665ab0a5615f57a49a60ab49a8eb16008ead4576340','Exact source code-3 material pack content hash mismatch.');
  const sourceSha256=await hash(p.rawText),inputSha256=await hash(JSON.stringify(sorted(p.request))),groupReviewSha256=p.groupReview?await hash(JSON.stringify(sorted({sourceSha256,inputSha256,groupReview:p.groupReview}))):null,result=await run(p.sourceBend?'pts-reviewed-source-bend-cases':'native-pts-project-cases',p.request,{signal,workerFactory});
  if(signal?.aborted)return hold('CANCELLED','Cancelled.');
  const now=readState(),again=preparePtsNativeProjectCases(now,frozen,readEngineeringSettings());
  if(again.status!=='READY'||!p.snapshot.matches(now,readEngineeringSettings())||now.analysisRevision!==state.analysisRevision||again.rawText!==p.rawText||!same(again.request,p.request)||!same(again.groupReview,p.groupReview)||again.taperClearanceMm!==p.taperClearanceMm||!same(again.localSolidReview,p.localSolidReview)||!same(again.allowableReview,p.allowableReview))return hold('STALE','Original source or current Calc changed.');
  if(result.inputSha256!==inputSha256||!same(result.engine,p.sourceBend?PTS_ISO_UPSTREAM:PCD_UPSTREAM))return hold('NOT_QUALIFIED','Native case worker receipt mismatch.');
  const out=[];let localSolidRequest=null;
  for(const c of p.request.cases){
   const v=result.run?.results?.cases?.[c.id],f=v?.frame?.results,n=f?.nodeResults,w=f?.equilibriumWrench,rows=f?.massProperties?.rows;
   const expected=p.named?p.expected.map(e=>{const s=p.request.geometry.segments.find(q=>q.id===e.id),a=s.meta,over=c.settings?.memberCaseOverrides?.[e.id]??{},rho=c.settings?.fluidDensityOverrideKgM3??over.fluidDensityKgM3??a.fluidDensityKgM3,t=over.insulationMm??a.insulationMm,ri=over.insulationDensityKgM3??a.insulationDensityKgM3;return {...e,...reviewedSectionMass(s,e.lengthMm,rho,t,ri)};}):p.expected;
   const total=expected.reduce((sum,e)=>sum+e.knownMassKg,0);
   need((p.sourceBend?['PARTIAL','CALCULATED'].includes(v?.status):v?.status==='PARTIAL')&&(p.hasTaper?v?.frame?.status==='PARTIAL':p.complete?v?.frame?.status==='CALCULATED':['CALCULATED','PARTIAL'].includes(v?.frame?.status))&&(p.request.baseSettings.contacts?.length?f.contactConverged===true:f.contactConverged!==false&&(p.sourceBend||f.elasticResidualRefinement?.method==='MEMBER_DEFORMATION_RESIDUAL'&&f.elasticResidualRefinement.tolerance===1e-6))&&near(f.totalMassKg,total)&&finite(f.freeResidualMax)&&Math.abs(f.freeResidualMax)<1e-4&&vec(w?.forceResidualN,3)&&Math.hypot(...w.forceResidualN)<1e-4&&vec(w?.momentResidualNmm,3)&&Math.hypot(...w.momentResidualNmm)<.01&&Array.isArray(rows)&&rows.length===p.expected.length,'Native partial frame or known mass/wrench closure failed '+c.id);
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
   const sourceFaces=p.request.baseSettings.contacts??[],activeFaces=sourceFaces.length?f.contact?.records:null;
   if(sourceFaces.length)need(Array.isArray(activeFaces)&&activeFaces.length===sourceFaces.length&&sourceFaces.every(q=>activeFaces.some(x=>{
    if(x.id!==q.id||x.nodeId!==q.nodeId||!['NORMAL','OPEN'].includes(x.mode)||!finite(x.normalReactionN)||x.normalReactionN< -1e-7||!near(x.clearanceMm,q.gapMm+q.sign*ns[q.nodeId].displacement[['x','y','z'].indexOf(q.axis)]))return false;
    if(q.normalStiffnessNPerMm!=null){
     const g=x.clearanceMm,k=q.normalStiffnessNPerMm,R=x.normalReactionN;
     return x.normalStiffnessNPerMm===k&&vec(x.normal,3)&&x.normal.every((v,i)=>v===(['x','y','z'][i]===q.axis?q.sign:0))&&near(R,Math.max(0,-k*g))&&near(x.normalSpringEnergyNmm,R*R/(2*k))&&(x.mode==='OPEN'?g>=-1e-7&&Math.abs(R)<1e-7:g<=1e-7);
    }
    const compound=['REST_STOP','REST_GUIDE_STOP'].includes(p.request.geometry.nodes.find(n=>n.id===q.nodeId)?.meta?.isoSupport?.preset);
    return x.normalStiffnessNPerMm==null&&x.clearanceMm>=-1e-7&&Math.abs(x.clearanceMm*x.normalReactionN)<1e-4&&(!compound||vec(x.normal,3)&&x.normal.every((v,i)=>v===(['x','y','z'][i]===q.axis?q.sign:0))&&(x.mode==='OPEN'?Math.abs(x.normalReactionN)<1e-7:Math.abs(x.clearanceMm)<1e-7));
   })),'Native source face equilibrium closure failed '+c.id);
   for(const n of p.request.geometry.nodes.filter(n=>['REST_STOP','REST_GUIDE_STOP'].includes(n.meta?.isoSupport?.preset)))for(const [i,axis] of ['x','y','z'].entries())need(near(ns[n.id].reaction[i],sourceFaces.filter(q=>q.nodeId===n.id&&q.axis===axis).reduce((v,q)=>v+q.sign*activeFaces.find(x=>x.id===q.id).normalReactionN,0)),'Native compound axial/lateral/vertical reaction closure failed '+n.id+' '+c.id);
   for(const n of p.request.geometry.nodes.filter(n=>n.meta?.isoSupport?.preset==='VERTICAL'))need(near(ns[n.id].reaction[2],sourceFaces.filter(q=>q.nodeId===n.id).reduce((v,q)=>v+q.sign*activeFaces.find(x=>x.id===q.id).normalReactionN,0)),'Native opposed normal reaction closure failed '+n.id+' '+c.id);
   for(const q of p.request.geometry.nodes.filter(n=>n.meta?.springs))need(near(ns[q.id].reaction[2],-q.meta.springs.z*ns[q.id].displacement[2]),'Native source spring law closure failed '+q.id+' '+c.id);
   const sourceBendFactors=p.sourceBend?verifySourceBendFactorTrace(p.request.geometry,c,v.frame):null;
   const taperScreens=p.hasTaper?Object.fromEntries(p.request.geometry.segments.filter(s=>s.type==='REDUCER').map(s=>{const r=f.elementResults[s.id]?.pressure;need(r?.taperBasis==='LOCAL_CYLINDER_TAPER_SCREEN'&&finite(r.meanClosedEndAxialMPa)&&finite(r.extensionStrain)&&r.axialMembraneMPa===null&&r.warnings?.some(w=>w.includes('conical shell stresses and junction loads not established')),'Unrepresented explicit taper pressure screen '+s.id);return [s.id,{taperBasis:r.taperBasis,modulusMPa:f.elementResults[s.id].E_MPa,internalMPa:r.internalMPa,externalMPa:r.externalMPa,meanClosedEndAxialMPa:r.meanClosedEndAxialMPa,extensionStrain:r.extensionStrain,warnings:r.warnings,envelope:recoverNativeReducerEnvelope(f.elementResults[s.id])}];})):null;
   if(p.localSolidReview?.caseId===c.id)localSolidRequest=makeNativeLocalSolidRequest(p.localSolidReview,p.request.geometry,v.frame,sourceSha256,inputSha256);
   const taperClearance=p.taperClearanceMm!==undefined?reviewedNativeTaperClearance(p.request.geometry,v.frame,c,p.taperClearanceMm):null;
   out.push({id:c.id,status:v.status,...(sourceBendFactors?{sourceBendFactors}:{}),...(taperClearance?{taperClearance}:{}),...(activeFaces?{faces:activeFaces.map(x=>({id:x.id,nodeId:x.nodeId,mode:x.mode,normalReactionN:x.normalReactionN,clearanceMm:x.clearanceMm,...(x.normalStiffnessNPerMm!=null?{normalStiffnessNPerMm:x.normalStiffnessNPerMm,normal:x.normal,signedForceN:x.normal.map(v=>v*x.normalReactionN),compressionMm:Math.max(0,-x.clearanceMm),normalSpringEnergyNmm:x.normalSpringEnergyNmm}: ['REST_STOP','REST_GUIDE_STOP'].includes(p.request.geometry.nodes.find(n=>n.id===x.nodeId)?.meta?.isoSupport?.preset)?{normal:x.normal,signedForceN:x.normal.map(v=>v*x.normalReactionN)}:{})}))}:{}),...(taperScreens?{taperScreens}:{}),frameStatus:v.frame.status,equilibrium:{...f.equilibriumWrench,refinement:f.elasticResidualRefinement},recovered,knownMassKg:f.totalMassKg,members:rows.map(r=>({id:r.id,knownMassKg:r.knownMassKg,knownDryKg:r.unavailableDry?null:r.knownDryKg,fluidKg:r.fluidKg,insulationKg:r.insulationKg,insulationKnown:!r.unavailableInsulation})),nodes:Object.fromEntries(Object.entries(ns).map(([id,a])=>[id,{reaction:a.reaction,displacement:a.displacement}]))});
  }
  const rangeResults=p.named?Object.fromEntries(p.request.ranges.map(c=>{const r=result.run?.results?.ranges?.[c.id];need(r&&r.status!=='UNDEFINED'&&r.from===c.from&&r.to===c.to&&Object.keys(r.members??{}).length===Object.keys(out[0].recovered).length,'Missing native signed range '+c.id);const reducerRangeScreens={};const hot=out.find(x=>x.id===c.to);
  const values=Object.fromEntries(Object.entries(r.members).map(([id,x])=>{
   need(finite(x.stressMPa),'Missing native range stress '+id);
   if(p.hasTaper&&p.request.geometry.segments.some(s=>s.id===id&&s.type==='REDUCER')){
    const hotEnvelope=hot?.taperScreens?.[id]?.envelope?.peak?.result?.governing?.vonMisesMPa;
    need(finite(hotEnvelope),'Missing achieved hot-state reducer local cylinder envelope '+id);
    reducerRangeScreens[id]={mechanicalRangeMPa:x.stressMPa,hotStateEnvelopeMPa:hotEnvelope,sourceStyleEnvelopeMPa:Math.max(x.stressMPa,hotEnvelope),status:'PARTIAL',basis:'MAX_MECHANICAL_RANGE_AND_TO_STATE_LOCAL_CYLINDER_VM',codeRatio:null};
    return [id,x.stressMPa];
   }
   return [id,x.stressMPa];
  }));const from=out.find(x=>x.id===c.from),to=out.find(x=>x.id===c.to),localEndForceRanges=Object.fromEntries(Object.keys(values).map(id=>{const a=from?.recovered[id],b=to?.recovered[id];need(a?.sourceMemberId===b?.sourceMemberId&&vec(a?.localEndForces,12)&&vec(b?.localEndForces,12),'Range endpoint ownership mismatch '+id);return [id,b.localEndForces.map((x,i)=>x-a.localEndForces[i])];}));return [c.id,{from:c.from,to:c.to,status:r.status,members:values,localEndForceRanges,...(Object.keys(reducerRangeScreens).length?{reducerRangeScreens}:{})}];})):null;
  let localSolidReceipt=null;if(p.localSolidReview){need(localSolidRequest,'Missing achieved selected local-solid physical case.');const localInputSha256=await localSolidInputHash(localSolidRequest),local=await run('native-pts-local-solid-screen',localSolidRequest,{signal,workerFactory});if(signal?.aborted)return hold('CANCELLED','Cancelled.');const latest=readState();if(latest.analysisRevision!==state.analysisRevision||!p.snapshot.matches(latest,readEngineeringSettings())||latest.archivedSourceSketch?.document?.sourceModel?.rawText!==p.rawText)return hold('STALE','Source or Calc changed during local solid review.');need(local?.inputSha256===localInputSha256&&same(local.engine,PTS_ISO_UPSTREAM)&&local.engineeringQualified===false&&local.result?.status==='PARTIAL','Reviewed source local-solid worker receipt mismatch.');localSolidReceipt={sourceSha256,nativeInputSha256:inputSha256,localInputSha256,engine:local.engine,caseId:p.localSolidReview.caseId,memberId:p.localSolidReview.memberId,profile:p.localSolidReview.profile,basis:'SOURCE_PINNED_ROTATIONAL_KERNEL_ON_NATIVE_FRAME_NO_CODE',engineeringQualified:false};out.find(c=>c.id===p.localSolidReview.caseId).localSolid={receipt:localSolidReceipt,result:local.result};}
  const taperClearanceReviewSha256=p.taperClearanceMm!==undefined?await hash(JSON.stringify(sorted({sourceSha256,inputSha256,requiredMm:p.taperClearanceMm,cases:out.map(x=>x.taperClearance)}))):null;
  if(p.allowableReview){
   for(const c of out){c.sourceAllowableReferences=p.allowableReview[c.id];}
   for(const [id,r] of Object.entries(rangeResults??{})){
    r.sourceAllowableReferences=Object.fromEntries(Object.entries(p.allowableReview[id]).map(([mid,a])=>{
     need(finite(r.members[mid])&&r.members[mid]>=0&&vec(r.localEndForceRanges[mid],12),'Missing exact achieved signed range for reference '+mid);
     const x=r.members[mid],ratio=finite(a.allowableMPa)&&a.allowableMPa>0?x/a.allowableMPa:null;
     return [mid,{...a,mechanicalRangeMPa:x,referenceRatio:ratio,referenceComparison:ratio===null?'UNASSESSED':ratio>1?'EXCEEDS_REFERENCE':'WITHIN_REFERENCE_ONLY',codeRatio:null}];
    }));
   }
  }
  const allowableReviewSha256=p.allowableReview?await hash(JSON.stringify(sorted({sourceSha256,inputSha256,review:p.allowableReview}))):null;
  if(signal?.aborted)return hold('CANCELLED','Cancelled.');
  if(allowableReviewSha256||taperClearanceReviewSha256){const latest=readState();if(latest.analysisRevision!==state.analysisRevision||!p.snapshot.matches(latest,readEngineeringSettings())||latest.archivedSourceSketch?.document?.sourceModel?.rawText!==p.rawText)return hold('STALE','Source or Calc changed during clearance / allowable reference review.');}
  return {status:p.sourceBend?'CALCULATED_REVIEWED_SOURCE_BEND_FRAMES_ONLY':p.hasTaper?'CALCULATED_REVIEWED_TAPER_FRAME_PARTIAL':p.general?'CALCULATED_REVIEWED_ROUTE_FRAMES_ONLY':p.named?'CALCULATED_NAMED_FRAMES_ONLY':p.complete?'CALCULATED_FRAME_ONLY':'PARTIAL_KNOWN_LOADS',engineeringQualified:false,authority:p.sourceBend?'SCOPED_PINNED_PTS_BEND_DIAGNOSTIC_ONLY':'SCOPED_NATIVE_PCD_CASE_DIAGNOSTIC_ONLY',result:{cases:out,...(rangeResults?{ranges:rangeResults}:{})},receipt:{sourceSha256,inputSha256,...(p.guiMaterialReview?{guiMaterialReview:{revision:p.guiMaterialReview.revision,assignments:p.guiMaterialReview.assignments,sourcePackSha256:'3aa6f2f3a4f04e45620f3ae7176e7ea39cc807e46b6beb1da7c328d61ac9b78b',basis:'EXPLICIT_ISO_DRAW_GUI_MATERIAL_BASIS_NOT_CODE_APPROVAL'}}:{}),...(allowableReviewSha256?{allowableReviewSha256,allowableReferenceBasis:'SOURCE_STYLE_REFERENCE_ONLY_NO_CODE_AUTHORITY'}:{}),...(localSolidReceipt?{localSolidReview:localSolidReceipt}:{}),...(taperClearanceReviewSha256?{taperClearanceReviewSha256,taperClearanceMm:p.taperClearanceMm}:{}),...(p.groupReview?{ope2GroupReview:{group:p.groupReview.group,rows:p.groupReview.rows,skipped:p.groupReview.skipped,basis:'SEPARATE_REVIEWED_DIAGNOSTIC_VARIANT_NOT_SOURCE_CHANGE',sha256:groupReviewSha256}}:{}),engine:p.sourceBend?PTS_ISO_UPSTREAM:PCD_UPSTREAM,calc:p.snapshot.receipt,scope:p.sourceBend?'Explicit current original 45–90 bend source factor and signed frame comparison through pinned PTS solver, no ordinary native or code authority.':p.groupReview?'Separate explicitly reviewed OPE2 group blank-fill variant of immutable original flexible source; input and case hashes retained. Signed frame equilibrium only; code, shell/junction assessment and ordinary Calc remain withheld.':p.hasTaper?'Reviewed exact concentric reducer inlet/outlet and explicitly selected local-cylinder pressure screen. Tapered frame forces, extension and sampled local-cylinder pressure/mechanical envelope only; source-style range envelope is separate from mechanical range; conical shell stress/junction loads and code/ordinary Calc withheld.':p.general?'Reviewed original flexible source route with explicit mass/temperature/pressure, physical arcs, cardinal restraints, explicit frictionless contact/spring equilibrium (not contact-history qualification), and retained named case inputs; frame and signed mechanical range only, code and normal Calc withheld.':p.named?'Exact retained source OPE2/SUS2 and HYD member profiles, signed load and range endpoints on reviewed flexible mock; frame and mechanical force range only, code and ordinary Calc withheld.':p.complete?'Explicit complete mock variant: 42.55 kg/m for all five members, water, zero insulation, zero external pressure, closed-end extension; frame only, code/design and ordinary Calc result withheld.':'Original partial Sample Loop: source known loads only, membrane stress without pressure extension, unknown dry/insulation excluded, no code/design or full ordinary Calc result.'}};
 }catch(e){return hold(isCancelled(e)?'CANCELLED':'NOT_QUALIFIED',e.message);}
}
