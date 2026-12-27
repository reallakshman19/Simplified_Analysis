import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {prepareSourceImport} from '../src/core/geometry/adapters/prepareSourceImport.js';
import {uxmlToCanonical} from '../src/core/geometry/adapters/uxmlToCanonical.js';
import {fromUxmlXml,toUxmlXml,runPcdSolver} from '../src/core/pcd/pcdApi.js';
import {ptsPrivateClearanceIssue} from '../src/core/geometry/adapters/uxmlPtsClearance.js';
import {sourceMechanicsHold} from '../src/sketcher/commands/sourceMechanicsHold.js';
import {buildSketchAnalysisInput} from '../src/sketcher/adapters/sketchAnalysisInput.js';
import {build3DSimplifiedModelContract} from '../src/3d-analysis/model/3dSimplifiedModelContract.js';
import {useAnalysisStore} from '../src/3d-analysis/AnalysisStore.js';
import {useSketchStore} from '../src/sketcher/SketcherStore.js';
import {pushSketchToCalc} from '../src/sketcher/adapters/pushSketchToCalc.js';
import {lastBackgroundRun,lastCodeStressRun} from '../src/3d-analysis/store/runAnalysis.js';
import {authoredMechanicsHolds} from '../src/3d-analysis/store/authoredMechanicsHold.js';
import {loadCaseInput} from '../src/3d-analysis/solvers/pcdLoadCases.js';
const root='./fixtures/uxml/source-contact-reference/pts-exact-rest-guide-clearance',raw=fs.readFileSync(new URL(root+'.uxml',import.meta.url),'utf8'),oracle=JSON.parse(fs.readFileSync(new URL(root+'-source-oracle.json',import.meta.url),'utf8'));
const near=(a,b,t=1e-7)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<=t*Math.max(1,Math.abs(b)),a+' != '+b);
const held=(p,up='Z')=>sourceMechanicsHold(p.nodes.U3,p.nodes.U3.meta.uxmlSupportRecords,{verticalAxis:up,nodeId:'U3',nodes:p.nodes,segments:p.segments});
test('actual PTS REST_GUIDE source shared guide row gap=null but private ±3mm faces: Sketcher and Calc refuse false hard-hold publication',async()=>{
 for(const up of ['Y','Z']){const p=prepareSourceImport('uxml',raw,{verticalAxis:up});assert.ok(held(p,up).some(x=>x.includes('independent clearance faces (3 / 3 mm)')));}
 const p=prepareSourceImport('uxml',raw);assert.ok(useSketchStore.getState().applySourceImport(p));assert.ok(pushSketchToCalc());await lastBackgroundRun();await lastCodeStressRun();
 let s=useAnalysisStore.getState();assert.ok(authoredMechanicsHolds(s).some(x=>x.includes('independent clearance faces')));assert.equal(s.importPreview,true);assert.equal(s.supportLoads,null);
 const direct=uxmlToCanonical(raw);assert.ok(useAnalysisStore.getState().importFromUxmlResult(direct));await lastBackgroundRun();await lastCodeStressRun();s=useAnalysisStore.getState();assert.ok(authoredMechanicsHolds(s).some(x=>x.includes('independent clearance faces')));assert.equal(s.importPreview,true);assert.equal(s.supportLoads,null);
});
test('zero bilateral guide is distinct from unequal, one-sided or missing private clearance evidence',()=>{
 for(const [neg,pos,isHeld] of [[0,0,false],[0,3,true],[3,'free',true],[null,0,true]]){const g=fromUxmlXml(raw),attrs=g.components.find(c=>c.id==='SUP_N3').rawAttributes,values=JSON.parse(attrs['PIPETOOLS-SUPPORT-CLEARANCES']);values.clearances[1].neg=neg;values.clearances[1].pos=pos;attrs['PIPETOOLS-SUPPORT-CLEARANCES']=JSON.stringify(values);const p=prepareSourceImport('uxml',toUxmlXml(g));assert.equal(Boolean(ptsPrivateClearanceIssue(p.nodes.U3.meta.uxmlSupportRecords[0])),isHeld);if(isHeld)assert.ok(held(p).length);}
 const g=fromUxmlXml(raw);g.components.find(c=>c.id==='SUP_N3').rawAttributes['PIPETOOLS-SUPPORT-CLEARANCES']='{';assert.ok(held(prepareSourceImport('uxml',toUxmlXml(g))).length);
});
test('isolated actual native PCD engine capability, explicit three source contact faces, matches original source and independent beam; does not publish through production HOLD',()=>{
 const p=prepareSourceImport('uxml',raw);assert.ok(held(p).length);p.projectFrame={upAxis:'Z',lengthUnit:'mm'};p.modelRevision=1;
 const i=buildSketchAnalysisInput(p);useAnalysisStore.getState().importFromSketcher(i.nodes,i.segments,{...i.settings,deferRun:true});
 const s=useAnalysisStore.getState(),model=build3DSimplifiedModelContract({...s,verticalAxis:'Z'}),prepared=loadCaseInput(model,{verticalAxis:'Z',params:{...s.params,installTemp_F:68},useMemberProcess:true,usePtsSourceGradeCurves:true,poisson:.3,elbows:'ARCS'});
 const faces=[{id:'rest',axis:'z',sign:1,gapMm:0,frictionCoefficient:0},{id:'guide-neg',axis:'y',sign:1,gapMm:3,frictionCoefficient:0},{id:'guide-pos',axis:'y',sign:-1,gapMm:3,frictionCoefficient:0}];
 const D=114.3,d=102.26,L=4000,E=oracle[0].modulus,I=Math.PI/64*(D**4-d**4),A=Math.PI/4*(D**2-d**2),Ai=Math.PI/4*d**2,W=(7850*A+1000*Ai)*L*1e-9*9.80665;
 const verticalR=3*W/8,lateralR=verticalR-3*(3*E*I/L**3);
 for(const o of oracle){
  const geom=structuredClone(prepared.geometry),tip=geom.nodes.find(n=>n.id==='U3');
  tip.meta.sketcherSupport.restraint={x:false,y:false,z:false,rx:false,ry:false,rz:false};
  const settings={...prepared.baseSettings,nodeOverrides:{...prepared.baseSettings.nodeOverrides,U3:{contacts:faces}},accelerationMmS2:[0,o.a*1000,-9806.65]};
  const r=runPcdSolver('spatial-frame-3d',{geometry:geom,settings});assert.equal(r.status,'CALCULATED');assert.equal(r.results.contact.converged,true);
  for(const [key,n] of Object.entries(o.results)){const got=r.results.nodeResults['U'+key.slice(1)];n.displacement.forEach((v,i)=>near(got.displacement[i],v));n.reaction.forEach((v,i)=>near(got.reaction[i],v));}
  const n=r.results.nodeResults.U3;near(n.reaction[2],verticalR);near(n.reaction[1],-Math.sign(o.a)*lateralR);near(n.displacement[1],Math.sign(o.a)*3);
  assert.equal(n.contacts.length,3);n.contacts.forEach((c,i)=>{const ref=o.results.N3.contacts[i];assert.equal(c.mode,ref.mode);near(c.clearanceMm,ref.clearanceMm);near(c.normalReactionN,ref.normalReactionN);});
 }
 assert.ok(authoredMechanicsHolds(useAnalysisStore.getState()).some(x=>x.includes('independent clearance faces')));
});
