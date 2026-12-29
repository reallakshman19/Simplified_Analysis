// Source-bound handoff for the exact original rack UXML reference only.
// The ordinary Calc remains HOLD; this route verifies current live source
// custody before running the already-qualified fixed PTS reference worker.
import {prepareSourceImport} from '../../core/geometry/adapters/prepareSourceImport.js';
import {PTS_NATIVE_PROJECT_HOLD} from '../../core/geometry/adapters/uxmlPtsNativeProject.js';
import {authoredMechanicsHolds} from '../store/authoredMechanicsHold.js';
import {build3DSimplifiedModelContract} from '../model/3dSimplifiedModelContract.js';
import {captureAnalysisInput} from '../store/analysisInputSnapshot.js';
import {runIndustrialRackReference} from './ptsIndustrialRackHost.js';
const sort=x=>Array.isArray(x)?x.map(sort):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,sort(x[k])])):x,same=(a,b)=>JSON.stringify(sort(a))===JSON.stringify(sort(b)),need=(q,m)=>{if(!q)throw Error(m);},hold=(status,message)=>({status,message,result:null,engineeringQualified:false});
const hash=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),v=>v.toString(16).padStart(2,'0')).join('');
export async function prepareReviewedStraightSource(state,settings=null){
 try{
  const archive=state.archivedSourceSketch,doc=archive?.document,src=doc?.sourceModel,binding=state.sketcherInput??state.savedSketcherInput;
  need(state.verticalAxis==='Z'&&doc?.projectFrame?.upAxis==='Z'&&!state.sketcherOutOfDate&&archive?.scope==='FULL_MODEL'&&binding?.scope==='FULL_MODEL'&&binding.revision===doc.savedModelRevision&&src?.ptsNativeProject&&typeof src.rawText==='string'&&src.rawText.length<1e6&&!state.equipmentConfig?.connections?.length,'Current full original source archive required');
  const sha=await hash(src.rawText),raw=prepareSourceImport('uxml',src.rawText);need(raw.sourceModel.ptsNativeProject&&same(raw.nodes,doc.nodes)&&same(raw.segments,doc.segments)&&same(raw.sourceModel.records,src.records)&&same(raw.sourceModel.sourceSupports,src.sourceSupports)&&same(raw.diagnostics,doc.sourceDiagnostics)&&!doc.sourceLossContract?.length,'Changed archived source');
  const allowed=new Set([PTS_NATIVE_PROJECT_HOLD,...raw.segments.flatMap(s=>[s.id+': dimensional geometry only; verify fitting mechanics and source properties before analysis.',s.id+': reviewed geometry only; mechanical coverage not qualified.']),...raw.sourceModel.records.filter(r=>r.type==='SUPPORT').map(r=>r.id+': declared legacy restraint rows have no verified directional law; review the source.')]),holds=authoredMechanicsHolds(state);
  need(holds.includes(PTS_NATIVE_PROJECT_HOLD)&&holds.every(x=>allowed.has(x)),'Additional source or working model hold requires review');
  const snap=captureAnalysisInput(state,settings,state.analysisRevision??0),liveModel=build3DSimplifiedModelContract(snap.input);
  need(same(Object.keys(raw.nodes).sort(),Object.keys(state.nodes).sort())&&liveModel.segments.length===raw.segments.length ,'Changed live source topology');
  for(const [id,n] of Object.entries(raw.nodes)){
   const live=state.nodes[id],s=liveModel.supports.find(x=>x.nodeId===id);
   need(same(n.pos,live.pos)&&live.type===n.type&&(live.supportType||live.type)===n.type&&same(n.meta,live.rawProperties?.sketcherSourceMeta)&&same(n.restraint??{},live.restraint??{})&&live.gap_mm==null&&live.frictionFactor==null&&live.spring_N_per_mm==null&&live.spring_preload_N==null&&!live.nozzle&&!live.massKg&&!live.support&&!live.loads&&!live.pointLoad&&!Object.keys(live.anchorSpringRates??{}).length&&!Object.values(live.anchorMovement??{}).some(Boolean)&&!Object.values(live.anchorMovements??{}).some(Boolean),'Changed or unsupported source node '+id);
   need(n.supportType?s?.id===n.supportTag&&same(s.restraint,n.restraint):!s,'Changed source support '+id);
  }
  for(const s of raw.segments){
   const p=s.properties,m=p.ptsNativeMember.meta,live=liveModel.segments.find(x=>x.id===s.id),d=live?.pipe;
   need(live?.type==='PIPE'&&live.startNode===s.startNode&&live.endNode===s.endNode&&same(live.raw.rawProperties,p)&&d.od_mm===p.od_mm&&d.wall_mm===p.wall_mm&&d.material===p.material&&d.materialDensity_kg_m3===m.densityKgM3&&live.contents.fluidDensity_kg_m3===m.fluidDensityKgM3&&live.insulation.thickness_mm===m.insulationMm&&live.insulation.density_kg_m3==null&&live.operating.designTemperature_C===(m.tOperate-32)*5/9&&live.operating.designPressure_barg===m.internalMPa*10&&!live.rigid&&!live.reducerOutlet&&!live.componentStiffness&&live.component.componentWeight_kg==null&&live.materialLengthBasis==='LIVE_PORT_CHORD','Changed live source pipe '+s.id);
  }
  return {status:'READY',sourceSha256:sha,snapshot:snap,rawText:src.rawText,raw,engineeringQualified:false};
 }catch(e){return hold('NOT_QUALIFIED',e.message);}
}
export async function prepareIndustrialRackSource(state,settings=null){
 const p=await prepareReviewedStraightSource(state,settings);if(p.status!=='READY')return p;
 try{const custody=(await import('./fixtures/ptsRackSourceCustody.js')).default,modelEntry=Object.entries(custody.models).find(([,x])=>x.sourceSha256===p.sourceSha256);need(modelEntry,'This exact UXML is not the original frozen N48/N96 benchmark');
 const [key,reference]=modelEntry;need(p.raw.segments.length===reference.members&&p.raw.sourceModel.sourceSupports.length===reference.contacts+1,'Changed live rack topology');return {...p,count:Number(key),contacts:reference.contacts};
 }catch(e){return hold('NOT_QUALIFIED',e.message);}
}
export async function runIndustrialRackSource({readState,readEngineeringSettings=()=>null,start,signal,workerFactory,run}){
 const state=readState(),p=await prepareIndustrialRackSource(state,readEngineeringSettings());if(p.status!=='READY')return p;
 const r=await runIndustrialRackReference({count:p.count,start,signal,workerFactory,run});if(signal?.aborted)return hold('CANCELLED','Cancelled.');
 const latest=readState();if(latest.analysisRevision!==state.analysisRevision||!p.snapshot.matches(latest,readEngineeringSettings())||latest.archivedSourceSketch?.document?.sourceModel?.rawText!==p.rawText)return hold('STALE','Current Calc or original rack source changed.');
 if(r.status!=='MIGRATED_SOURCE_REFERENCE_VERIFIED')return r;
 return {...r,result:{...r.result,sourceCustody:{sourceSha256:p.sourceSha256,scope:'CURRENT_FULL_ORIGINAL_RACK_UXML',calc:p.snapshot.receipt,contacts:p.contacts,engineeringQualified:false}}};
}
