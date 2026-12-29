// Exact support-reviewed WT01 provisional source, not WT02. Independent native
// PCD solver; the original public source and lossless editor export are frozen
// separately. No ordinary Calc, code or release authority is granted.
import {prepareSourceImport} from '../../core/geometry/adapters/prepareSourceImport.js';
import {fromUxmlXml,PCD_UPSTREAM,PCD_MATERIAL_MODULUS,PCD_MATERIAL_EXPANSION} from '../../core/pcd/pcdApi.js';
import {PTS_NATIVE_PROJECT_HOLD} from '../../core/geometry/adapters/uxmlPtsNativeProject.js';
import {authoredMechanicsHolds} from '../store/authoredMechanicsHold.js';
import {build3DSimplifiedModelContract} from '../model/3dSimplifiedModelContract.js';
import {captureAnalysisInput} from '../store/analysisInputSnapshot.js';
import {runInWorker,isCancelled} from './runInWorker.js';
import wt01CatalogueRows from './data/wt01CatalogueRows.json' with {type:'json'};
import wt01TenCatalogueRows from './data/wt01TenCatalogueRows.json' with {type:'json'};
import wt01ExplicitMassReviews from './data/wt01ExplicitMassReviews.json' with {type:'json'};
import {compileReviewedRigidCaseSeries} from './ptsNativeRigidMass.js';
const finite=Number.isFinite,sorted=x=>Array.isArray(x)?x.map(sorted):typeof x==='object'&&x?Object.fromEntries(Object.keys(x).sort().map(k=>[k,sorted(x[k])])):x;
const same=(a,b)=>JSON.stringify(sorted(a))===JSON.stringify(sorted(b)),vec=(x,n)=>Array.isArray(x)&&x.length===n&&x.every(finite);
const need=(ok,m)=>{if(!ok)throw Error(m);},hold=(status,message)=>({status,message,result:null,engineeringQualified:false});
const hash=async x=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(x))),v=>v.toString(16).padStart(2,'0')).join('');
const near=(a,b)=>finite(a)&&Math.abs(a-b)<=Math.max(1e-7,1e-7*Math.abs(b));
export const WT01_PROVISIONAL_NATIVE_SHA='5147792d03ff3734b19348ac54c91129954e5af04bcc611268f315e1204d49b4';
export const WT01_REVIEWED_OWNERS_SHA='5f571cdad9f278802c2444cc7ada77d87b598f16b2c6d4a4e95c0122eecb07c9';
export const WT01_ALL_DRY_REVIEWED_SHA='9bfa5781cccee65d4604f4e22f13e6e194094bd50ae0615eedafcf2292d751a5';
export const WT01_EXPLICIT_MASS_MOCK_SHA='820ffbda4eff8fb429b11ea178dc2bb93369dfc5f28bb544d456e06343d6d4a4';
const modulusKey='Carbon steels, C ≤ 0.3%',expansionKey='Carbon Steel Carbon-Moly-Low-Chrome (Through 3Cr-Mo)';
const curve=(table,key,scale)=>table.temperatures.map((x,i)=>[x,table.values[key][i]]).filter(x=>finite(x[1])).map(([x,y])=>[x,y*scale]);
// Explicit source grade alias, same repository screening tables in both
// engines. Preserve original grade; do not replace it with generic CS.
const gradeCurves=()=>({source:'PTS 622eddd A106-B repository grade alias (edition not qualified)',modulusPsi:curve(PCD_MATERIAL_MODULUS,modulusKey,1e6),expansion:curve(PCD_MATERIAL_EXPANSION,expansionKey,1)});
export function preparePtsWt01NativeCases(state,options,settings=null){
 try{
  need(options?.confirmed===true&&Object.keys(options).every(k=>['confirmed','catalogueSnapshot','reviewedOwnerVariant','allDryReviewed','explicitMassMock'].includes(k))&&(options.catalogueSnapshot===undefined||typeof options.catalogueSnapshot==='boolean')&&(options.reviewedOwnerVariant===undefined||typeof options.reviewedOwnerVariant==='boolean')&&(options.allDryReviewed===undefined||typeof options.allDryReviewed==='boolean')&&(options.explicitMassMock===undefined||typeof options.explicitMassMock==='boolean'),'Explicitly confirm provisional WT01 known-load comparison.');
  const catalogue=options.catalogueSnapshot===true,reviewedOwners=options.reviewedOwnerVariant===true,allDry=options.allDryReviewed===true,explicitMass=options.explicitMassMock===true;need((!reviewedOwners||catalogue)&&(!allDry||reviewedOwners)&&(!explicitMass||allDry),'Reviewed owners require explicit catalogue snapshot.');
  const archive=state.archivedSourceSketch,doc=archive?.document,src=doc?.sourceModel,binding=state.sketcherInput??state.savedSketcherInput;
  need(state.verticalAxis==='Z'&&doc?.projectFrame?.upAxis==='Z'&&!state.sketcherOutOfDate&&archive?.scope==='FULL_MODEL'&&binding?.scope==='FULL_MODEL'&&binding.revision===doc.savedModelRevision&&src?.ptsNativeProject&&typeof src.rawText==='string'&&src.rawText.length<2e6&&!state.equipmentConfig?.connections?.length,'Current full Z-up native source archive required.');
  const raw=prepareSourceImport('uxml',src.rawText),g=fromUxmlXml(src.rawText),original=g.adapter?.isoDocState;
  need(raw.sourceModel.ptsNativeProject&&same(raw.nodes,doc.nodes)&&same(raw.segments,doc.segments)&&same(raw.sourceModel.records,src.records)&&same(raw.sourceModel.sourceSupports,src.sourceSupports)&&same(raw.diagnostics,doc.sourceDiagnostics)&&!doc.sourceLossContract?.length&&!original?.caseInputs&&!original?.branchReviews,'Original frozen native project and default case inputs required.');
  const permitted=new Set([PTS_NATIVE_PROJECT_HOLD,...raw.segments.flatMap(s=>[s.id+': dimensional geometry only; verify fitting mechanics and source properties before analysis.',s.id+': reviewed geometry only; mechanical coverage not qualified.']),...raw.sourceModel.records.filter(r=>r.type==='SUPPORT').map(r=>r.id+': declared legacy restraint rows have no verified directional law; review the source.')]);
  const holds=authoredMechanicsHolds(state);need(holds.includes(PTS_NATIVE_PROJECT_HOLD)&&holds.every(x=>permitted.has(x)),'Additional unresolved source review or custody failure.');
  const snap=captureAnalysisInput(state,settings,state.analysisRevision??0),model=build3DSimplifiedModelContract(snap.input);
  need(Object.keys(raw.nodes).length===40&&raw.segments.length===39&&model.supports.length===11&&model.segments.length===39&&same(Object.keys(raw.nodes).sort(),Object.keys(state.nodes).sort()),'Only frozen 40-node/39-member provisional WT01 layout.');
  const geometry={unit:'mm',nodes:[],segments:[]},contacts=[];
  for(const [id,n] of Object.entries(raw.nodes)){
   const live=state.nodes[id],a=n.meta.ptsNativeAnchor,support=model.supports.find(s=>s.nodeId===id);
   need(same(n.pos,live.pos)&&live.type===n.type&&(live.supportType||live.type)===n.type&&same(n.meta,live.rawProperties?.sketcherSourceMeta)&&same(n.restraint??{},live.restraint??{})&&live.gap_mm==null&&live.frictionFactor==null&&(live.spring_N_per_mm??null)===(n.spring_N_per_mm??null)&&live.spring_preload_N==null&&!live.nozzle&&!live.massKg&&!live.support&&!live.loads&&!live.pointLoad&&!Object.keys(live.anchorSpringRates??{}).length&&!Object.values(live.anchorMovement??{}).some(Boolean)&&!Object.values(live.anchorMovements??{}).some(Boolean),'Changed native station, loads or support '+id);
   if(n.supportType)need(support?.id===n.supportTag&&same(support.restraint,n.restraint),'Changed support '+id);else need(!support,'Added support '+id);
   // Copy only the exact original support law, not the held display flags.
   geometry.nodes.push({id,x:live.pos[0],y:live.pos[1],z:live.pos[2],...(a.restraint?{restraint:a.restraint}:{}),meta:structuredClone(a.meta??{})});
   contacts.push(...(a.meta?.contacts??[]));
  }
  need(contacts.length===6&&new Set(contacts.map(r=>r.id)).size===6&&geometry.nodes.find(n=>n.id==='N34')?.meta?.springs?.z===2000,'Expected reviewed six source contact faces and explicit spring absent.');
  for(const m of raw.segments){
   const p=m.properties,a=p.ptsNativeMember,z=a.meta,live=model.segments.find(s=>s.id===m.id),d=live?.pipe;
   need(live?.type===p.type&&live.startNode===m.startNode&&live.endNode===m.endNode&&same(live.raw.rawProperties,p)&&d.od_mm===p.od_mm&&d.wall_mm===p.wall_mm&&d.material===p.material&&a.material==='A106-B'&&d.materialDensity_kg_m3===(z.densityKgM3??null)&&live.contents.fluidDensity_kg_m3===z.fluidDensityKgM3&&live.insulation.thickness_mm===z.insulationMm&&live.insulation.density_kg_m3===z.insulationDensityKgM3&&live.operating.designTemperature_C===(z.tOperate-32)*5/9&&live.operating.designPressure_barg===z.internalMPa*10&&!live.componentStiffness&&live.component.componentWeight_kg==null&&live.materialLengthBasis===(z.arc?'LIVE_SOURCE_BEND_ARC':'LIVE_PORT_CHORD'),'Changed live physical input '+m.id);
   geometry.segments.push({id:m.id,type:live.type,startNodeId:live.startNode,endNodeId:live.endNode,diameter:d.od_mm,thickness:d.wall_mm,material:d.material,meta:{...structuredClone(z),pipe:{od_mm:d.od_mm,wall_mm:d.wall_mm},pressure:{internalMPa:z.internalMPa,...(explicitMass?{externalMPa:z.externalMPa,axialBasis:z.axialBasis,axialBasisSource:'MEMBER'}:{axialBasis:'MEMBRANE_ONLY',axialBasisSource:'PROJECT_DEFAULT'})},...(z.arc?{bendPressureCorrection:'YES',bendPressureCorrectionSource:'PROJECT_DEFAULT'}:{}),materialCurves:gradeCurves()}});
  }
  const cases=[{id:'SUS',category:'SUSTAINED',settings:{caseThermalFactor:0}},{id:'OPE1',category:'OPERATING'},{id:'HYD',category:'SUSTAINED',settings:{caseThermalFactor:0,fluidDensityOverrideKgM3:1000}}];
  const compiled=explicitMass?compileReviewedRigidCaseSeries(geometry,wt01ExplicitMassReviews):{geometry};
  return {status:'READY',catalogue,reviewedOwners,allDry,explicitMass,snapshot:snap,rawText:src.rawText,request:{geometry:compiled.geometry,cases,ranges:[],baseSettings:{...(catalogue?{componentRows:structuredClone(allDry?wt01TenCatalogueRows:wt01CatalogueRows)}:{}),trackContactTrials:true,contactRampSustained:true,caseResultSharing:false,requireContactEquilibrium:true,isoMaterialMassScreening:true,elasticResidualTolerance:1e-6,contacts}}};
 }catch(e){return hold('NOT_QUALIFIED',e.message);}
}
export async function runPtsWt01NativeCases({readState,readEngineeringSettings=()=>null,options,signal,workerFactory,run=runInWorker}){
 const state=readState(),frozen=structuredClone(options),p=preparePtsWt01NativeCases(state,frozen,readEngineeringSettings());if(p.status!=='READY')return p;
 try{
  const sourceSha256=await hash(p.rawText);need(sourceSha256===(p.explicitMass?WT01_EXPLICIT_MASS_MOCK_SHA:p.allDry?WT01_ALL_DRY_REVIEWED_SHA:p.reviewedOwners?WT01_REVIEWED_OWNERS_SHA:WT01_PROVISIONAL_NATIVE_SHA),'Only the exact frozen support-reviewed WT01 provisional source is in this comparison scope.');
  const inputSha256=await hash(JSON.stringify(sorted(p.request))),r=await run('native-pts-project-cases',p.request,{signal,workerFactory});
  if(signal?.aborted)return hold('CANCELLED','Cancelled.');
  const now=readState(),again=preparePtsWt01NativeCases(now,frozen,readEngineeringSettings());if(again.status!=='READY'||!p.snapshot.matches(now,readEngineeringSettings())||now.analysisRevision!==state.analysisRevision||again.rawText!==p.rawText||!same(again.request,p.request))return hold('STALE','Source or current Calc changed.');
  need(r.inputSha256===inputSha256&&same(r.engine,PCD_UPSTREAM),'Native case worker receipt mismatch.');
  const out=[],wrenchClosed=w=>vec(w?.forceResidualN,3)&&vec(w?.momentResidualNmm,3)&&vec(w?.forceScaleN,3)&&vec(w?.momentScaleNmm,3)&&w.forceResidualN.every((x,i)=>Math.abs(x)<=Math.max(1e-4,1e-8*w.forceScaleN[i]))&&w.momentResidualNmm.every((x,i)=>Math.abs(x)<=Math.max(.01,1e-8*w.momentScaleNmm[i]));
  for(const c of p.request.cases){
   const v=r.run?.results?.cases?.[c.id],f=v?.frame?.results,n=f?.nodeResults,rows=f?.massProperties?.rows;
   need(v?.status==='PARTIAL'&&v.frame?.status==='PARTIAL'&&f.contactConverged===true&&finite(f.freeResidualMax)&&Math.abs(f.freeResidualMax)<1e-3&&wrenchClosed(f.equilibriumWrench)&&Array.isArray(rows)&&rows.length===35&&near(rows.reduce((a,x)=>a+x.knownMassKg,0),f.totalMassKg)&&rows.filter(x=>x.unavailableDry).length===(p.allDry?0:p.reviewedOwners?2:p.catalogue?3:9)&&rows.every(x=>!x.assumedDry)&&(!p.explicitMass||f.massProperties.complete===true&&rows.every(x=>!x.unavailableFluid&&!x.unavailableInsulation)),'Native partial contact/known-mass/wrench closure failed '+c.id);
   const ns=Object.fromEntries(p.request.geometry.nodes.map(a=>[a.id,n?.[a.id]]));need(Object.values(ns).every(a=>vec(a?.displacement,6)&&vec(a?.reaction,6)),'Missing signed original node result '+c.id);
   const faces=f.contact?.records;need(Array.isArray(faces)&&faces.length===6&&p.request.baseSettings.contacts.every(q=>faces.some(x=>x.id===q.id&&x.nodeId===q.nodeId&&['NORMAL','OPEN'].includes(x.mode)&&finite(x.normalReactionN)&&finite(x.clearanceMm)&&x.clearanceMm>=-1e-7&&x.normalReactionN>=-1e-7&&Math.abs(x.clearanceMm*x.normalReactionN)<1e-4)),'Native face identity/complementarity failed '+c.id);
   const recovered=Object.fromEntries(Object.entries(f.elementResults??{}).map(([id,e])=>[id,{sourceMemberId:e.sourceMemberId,localEndForces:e.localEndForces,nominalMaxEquivalentStressMPa:e.nominalMaxEquivalentStressMPa,intensifiedMaxEquivalentStressMPa:e.intensifiedMaxEquivalentStressMPa,thermalStrain:e.thermalStrain,pressureStrain:e.pressureStrain}]));
   need(Object.values(recovered).every(e=>vec(e.localEndForces,12)),'Missing recovered flexible element forces '+c.id);
   const rigidBodies=p.explicitMass?Object.fromEntries(Object.entries(f.rigidResults??{}).map(([id,e])=>[id,{dryKg:e.mass?.steelKg,fluidKg:e.mass?.fluidKg,insulationKg:e.mass?.insKg,totalKg:e.mass?.totalKg,centerMm:e.mass?.centerMm,forceAtRootN:e.forceAtRootN,momentAtRootNmm:e.momentAtRootNmm}])):null;
   if(p.explicitMass)need(Object.keys(rigidBodies).length===12&&Object.values(rigidBodies).every(e=>[e.dryKg,e.fluidKg,e.insulationKg,e.totalKg].every(finite)&&vec(e.centerMm,3)&&vec(e.forceAtRootN,3)&&vec(e.momentAtRootNmm,3)),'Missing native rigid physical owner wrench '+c.id);
   const pressureWarnings=(v.frame?.warnings??[]).filter(x=>/Pressure extension on tapered reducer|Cylinder pressure strain is a member approximation/.test(x));
   if(p.explicitMass)need(pressureWarnings.some(x=>x.includes('S13: Pressure extension on tapered reducer'))&&pressureWarnings.some(x=>x.includes('S25: Cylinder pressure strain')),'Missing explicit source pressure limitation '+c.id);
   out.push({id:c.id,status:v.status,...(p.explicitMass?{rigidBodies,pressureWarnings}:{}),frameStatus:v.frame.status,knownMassKg:f.totalMassKg,equilibrium:f.equilibriumWrench,faces:faces.map(x=>({id:x.id,nodeId:x.nodeId,mode:x.mode,normalReactionN:x.normalReactionN,clearanceMm:x.clearanceMm})),members:rows.map(x=>({id:x.id,knownMassKg:x.knownMassKg,knownDryKg:x.knownDryKg,dryUnknown:x.unavailableDry,fluidKg:x.fluidKg,fluidUnknown:x.unavailableFluid,insulationKg:x.insulationKg,nativeInsulationKnown:!x.unavailableInsulation,insulationKnown:!x.unavailableInsulation&&!x.memberIds.some(id=>{const a=p.request.geometry.segments.find(q=>q.id===id)?.meta;return a?.rigid===true&&a.insulationMm>0&&a.insulationOdMm==null;})})),recovered,nodes:Object.fromEntries(Object.entries(ns).map(([id,a])=>[id,{reaction:a.reaction,displacement:a.displacement}]))});
  }
  return {status:p.explicitMass?'MASS_COMPLETE_FRAME_PARTIAL':'PARTIAL_KNOWN_LOADS',engineeringQualified:false,authority:'SCOPED_NATIVE_PCD_CASE_DIAGNOSTIC_ONLY',result:{cases:out},receipt:{sourceSha256,inputSha256,...(p.explicitMass?{rigidOwnerReviewSha256:await hash(JSON.stringify(wt01ExplicitMassReviews))}:{}),...(p.catalogue?{catalogueSha256:await hash(JSON.stringify(p.allDry?wt01TenCatalogueRows:wt01CatalogueRows))}:{}),engine:PCD_UPSTREAM,calc:p.snapshot.receipt,scope:p.explicitMass?'Separate synthetic WT01 mass-complete variant: declared nonoverlap tee/rigid volumes and envelopes, 800 kg/m³ operating fluid and 1000 hydrotest, explicit zero external and closed-end pressure. Reducer/OLET local pressure mechanics remain partial; no code or normal Calc authority.':p.allDry?'Explicit reviewed provisional WT01 variant: exact dimension-matched approximate tee dry weights 28/16 kg, RF valve 144 kg, numerical OLET offset massless. All dry owner masses present; seven rigid insulation/fluid volumes unknown. No code/design or ordinary Calc authority.':p.reviewedOwners?'Explicit reviewed provisional WT01 variant: RF valve weight field and massless generated OLET radial offset; two tee dry owners and seven rigid insulation/fluid volumes remain unknown. No code/design or ordinary Calc authority.':p.catalogue?'Frozen provisional WT01 with explicit eight-row source catalogue snapshot. Three unresolved dry owners; OLET duplicated physical source owner requires review. No code/design or ordinary Calc authority.':'Frozen provisional WT01, explicit S05 ±3 mm and S06 2000 N/mm, source A106-B repository screening curves, membrane-only pressure, nine unresolved dry owner rows. No code/design or ordinary Calc authority.'}};
 }catch(e){return hold(isCancelled(e)?'CANCELLED':'NOT_QUALIFIED',e.message);}
}
