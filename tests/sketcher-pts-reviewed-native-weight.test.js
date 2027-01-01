import test from 'node:test';
import assert from 'node:assert/strict';
import {Worker} from 'node:worker_threads';
import {toUxmlXml} from '../src/core/pcd/pcdApi.js';
import {prepareSourceImport} from '../src/core/geometry/adapters/prepareSourceImport.js';
import {useSketchStore} from '../src/sketcher/SketcherStore.js';
import {useAnalysisStore} from '../src/3d-analysis/AnalysisStore.js';
import {pushSketchToCalc} from '../src/sketcher/adapters/pushSketchToCalc.js';
import {lastBackgroundRun,lastCodeStressRun} from '../src/3d-analysis/store/runAnalysis.js';
import {authoredMechanicsHolds} from '../src/3d-analysis/store/authoredMechanicsHold.js';
import {buildCalc3DProject,parseCalc3DProject} from '../src/3d-analysis/project/calc3DProject.js';
import {prepareReviewedPtsNativeWeight,runReviewedPtsNativeWeight} from '../src/3d-analysis/run/ptsReviewedNativeWeight.js';

const inputs={densityKgM3:7850,modulusMPa:200000,poisson:.3,gravityMmS2:9806.65,materialBasis:'Closed-form analytical control, explicit physical constants',anchorId:'A',confirmFixedAnchor:true,confirmFreeTerminal:true,confirmDryProcess:true};
function graph(){
 const isoSupport={preset:'ANCHOR',tag:'FIXED',tangentAxis:'X',supportCatalogId:null,supportLabel:null};
 const meta={od_mm:100,wall_mm:5,pipe:{od_mm:100,wall_mm:5},sectionBasis:'user',tInstall:68,tOperate:68,internalMPa:0,externalMPa:0,fluidDensityKgM3:0,insulationMm:0,insulationDensityKgM3:0};
 const piece={id:'P',type:'PIPE',diameter:100,thickness:5,material:'Explicit steel',meta};
 return {header:{source:'pipetools-iso3d-sketch/v1',unit:'mm'},units:{coordinates:'MM',length:'MM',temperature:'C',pressure:'kPa',weight:'KG',bore:'MM',rotation:'DEGREES'},adapter:{kind:'ISO3D_ROUNDTRIP_ADAPTER',isoDocState:{schema:'pipetools-iso3d-sketch/v1',unit:'mm'}},anchors:[{id:'A',componentId:'ISO3D_NODE:A',role:'SUPPORT_POINT',point:[0,0,0],restraint:'ANCHOR',meta:{isoSupport}},{id:'B',componentId:'ISO3D_NODE:B',role:'CP',point:[2000,0,0],meta:{}}],components:[piece],ports:[{id:'P:EP1',componentId:'P',anchorId:'A',role:'EP1',connectsTo:'A'},{id:'P:EP2',componentId:'P',anchorId:'B',role:'EP2',connectsTo:'B'}],segments:[{...piece,componentId:'P',startAnchorId:'A',endAnchorId:'B'}],supports:[{id:'SUP:A',componentId:'ISO3D_SUP:A',supportAnchorId:'A',supportKind:'ANCHOR',restraint:'ANCHOR',meta:{nodeId:'A',isoSupport}}]};
}
async function open(g=graph()){assert.ok(useSketchStore.getState().applySourceImport(prepareSourceImport('uxml',toUxmlXml(g))));assert.ok(pushSketchToCalc());await lastBackgroundRun();await lastCodeStressRun();return useAnalysisStore.getState();}
function worker(){const w=new Worker(new URL('./fixtures/pts-iso3d/workerHarness.mjs',import.meta.url),{type:'module'}),p={postMessage:x=>w.postMessage(x),terminate:()=>w.terminate()};w.on('message',data=>p.onmessage?.({data}));w.on('error',e=>p.onerror?.(e));return p;}
const near=(a,b)=>assert.ok(Math.abs(a-b)<=1e-8*Math.max(1,Math.abs(b)),a+' != '+b);
test('reviewed native PTS source actual worker, six signed quantities, preserved archive and ordinary HOLD after save/reopen',async()=>{
 const s=await open();const initial=authoredMechanicsHolds(s);assert.ok(initial.length);assert.equal(s.importPreview,true);
 const p=await prepareReviewedPtsNativeWeight(s,inputs);assert.equal(p.status,'READY',p.message);const r=await runReviewedPtsNativeWeight({readState:useAnalysisStore.getState,profile:p.profile,workerFactory:worker});assert.equal(r.status,'CALCULATED',r.message);
 const D=100,d=90,L=2000,A=Math.PI/4*(D**2-d**2),I=Math.PI/64*(D**4-d**4),mass=A*L*inputs.densityKgM3*1e-9,F=mass*inputs.gravityMmS2/1000;
 const frame=r.result.results,n=frame.nodeResults,member=frame.elementResults.P;
 near(frame.totalMassKg,mass);near(n.A.reaction[2],F);near(n.A.reaction[4],-F*L/2);near(n.B.displacement[2],-F*L**3/(8*inputs.modulusMPa*I));near(n.B.displacement[4],F*L**2/(6*inputs.modulusMPa*I));near(Math.hypot(member.localEndForces[4],member.localEndForces[5])*D/2/I,F*L*D/(4*I));
 assert.equal(r.engineeringQualified,false);assert.deepEqual(authoredMechanicsHolds(useAnalysisStore.getState()),initial);
 useAnalysisStore.setState({reviewedPtsNativeWeightProfile:p.profile});const saved=buildCalc3DProject(useAnalysisStore.getState());assert.deepEqual(saved.reviewedPtsNativeWeightProfile,p.profile);assert.equal(saved.editableSource.document.sourceModel.rawText,s.archivedSourceSketch.document.sourceModel.rawText);assert.equal(saved.reviewedPtsNativeWeightProfile.result,undefined);
 assert.ok(useAnalysisStore.getState().loadCalc3DProject(parseCalc3DProject(JSON.stringify(saved))));await lastBackgroundRun();await lastCodeStressRun();const current=useAnalysisStore.getState();const rr=await runReviewedPtsNativeWeight({readState:useAnalysisStore.getState,profile:current.reviewedPtsNativeWeightProfile,workerFactory:worker});assert.equal(rr.status,'CALCULATED',rr.message);assert.equal(current.importPreview,true);assert.ok(authoredMechanicsHolds(current).length);
});
test('all adverse source authority inputs fail — exact geometry, hash, material properties, support law, conflicting process and reversed member',async()=>{
 const s=await open(),p=await prepareReviewedPtsNativeWeight(s,inputs);assert.equal(p.status,'READY',p.message);
 for(const x of [{...inputs,densityKgM3:0},{...inputs,modulusMPa:NaN},{...inputs,poisson:.5},{...inputs,materialBasis:''},{...inputs,anchorId:'UNKNOWN'},{...inputs,confirmDryProcess:false}])assert.equal((await prepareReviewedPtsNativeWeight(s,x)).status,'NOT_QUALIFIED');
 const changedNode={...s,nodes:{...s.nodes,B:{...s.nodes.B,pos:[1999,0,0]}}};
 const changedSupport={...s,nodes:{...s.nodes,A:{...s.nodes.A,restraint:{...s.nodes.A.restraint,rz:false}}}};
 const reversed={...s,segments:s.segments.map(m=>({...m,startNode:m.endNode,endNode:m.startNode}))};
 const changedArchive=structuredClone(s.archivedSourceSketch);changedArchive.document.sourceModel.rawText=changedArchive.document.sourceModel.rawText+'\n';
 const stale={...s,archivedSourceSketch:changedArchive};
 for(const v of [changedNode,changedSupport,reversed])assert.equal((await runReviewedPtsNativeWeight({readState:()=>v,profile:p.profile})).status,'NOT_QUALIFIED');
 assert.equal((await runReviewedPtsNativeWeight({readState:()=>stale,profile:p.profile})).status,'NOT_QUALIFIED');
 assert.throws(()=>parseCalc3DProject({...buildCalc3DProject(s),reviewedPtsNativeWeightProfile:{...p.profile,result:{status:'CALCULATED'}}}),/Invalid saved/);
 const wet=graph();wet.segments[0].meta.fluidDensityKgM3=1000;const bad=await open(wet);assert.equal((await prepareReviewedPtsNativeWeight(bad,inputs)).status,'NOT_QUALIFIED');
 const opaque=graph();opaque.segments[0].unknownMass=7;const opaqueState=await open(opaque);assert.equal((await prepareReviewedPtsNativeWeight(opaqueState,inputs)).status,'NOT_QUALIFIED');
 const explicit=graph();explicit.segments[0].meta.densityKgM3=8000;const different=await open(explicit);assert.equal((await prepareReviewedPtsNativeWeight(different,inputs)).status,'NOT_QUALIFIED');
});
