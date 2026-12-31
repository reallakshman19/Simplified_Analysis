import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {verifyIsoDrawSnapshot,verifyIsoDrawPackagedRuntime} from './iso-draw-runtime.mjs';

const candidate=resolve(process.env.ISO_PACKAGED_RUNTIME??'dist/iso-draw-runtime');
const donor=resolve('vendor/iso-draw');
verifyIsoDrawSnapshot(donor);
const files=verifyIsoDrawPackagedRuntime(candidate);
const E=200000,G=80000,rho=7850,D=100,t=5,L=1000;
const A=Math.PI*(D**2-(D-2*t)**2)/4,I=Math.PI*(D**4-(D-2*t)**4)/64,Z=I/(D/2);
const geometry=()=>({unit:'mm',nodes:[{id:'A',x:0,y:0,z:0,restraint:'ANCHOR'},{id:'B',x:L,y:0,z:0,restraint:'FREE',meta:{loads:{z:-1000}}}],segments:[{id:'P',startNodeId:'A',endNodeId:'B',type:'PIPE',diameter:D,thickness:t,material:'Explicit',meta:{}}]});
const settings={modulusMPa:E,shearModulusMPa:G,poisson:.25,thermalEnabled:false,densityKgM3:rho,fluidDensityKgM3:0,insulationMm:0,accelerationMmS2:[0,0,0]};
async function audit(root) {
  const {createIso3dEngine}=await import(pathToFileURL(join(root,'src/iso3d/solvers/isoSolverRegistry.js')).href);
  const {runSolver}=createIso3dEngine(),rows=[],cases=[];
  let method;
  const run=(id,data)=>{method=id;const output=runSolver(id,data);cases.push({method:id,status:output.status,methodId:output.methodId,warnings:output.warnings??[]});return output;};
  const check=(id,actual,expected,units='',tol=1e-7)=>{const abs=Math.abs(actual-expected),allowed=tol*Math.max(1,Math.abs(expected));rows.push({method,quantity:id,actual,expected,units,absError:abs,errorPct:expected===0?null:100*abs/Math.abs(expected),tolerance:allowed,pass:Number.isFinite(actual)&&abs<=allowed});assert.ok(rows.at(-1).pass,method+' / '+id+': '+actual+' != '+expected);};
  const negative=(label,condition,status)=>{assert.ok(condition,label);cases.push({method,negative:label,status});};

  let g=geometry(),r=run('physical-flexibility-3d',{geometry:g,settings});
  assert.equal(r.status,'CALCULATED');
  check('root Fz',r.results.nodeResults.A.reaction[2],1000,'N');
  check('root My',r.results.nodeResults.A.reaction[4],-1000*L,'Nmm');
  check('tip Uz',r.results.nodeResults.B.displacement[2],-1000*L**3/(3*E*I),'mm');
  g=geometry();g.nodes[1].meta={};r=run('physical-flexibility-3d',{geometry:g,settings:{...settings,densityKgM3:undefined,accelerationMmS2:[0,0,-10000]}});
  negative('missing density does not invent dry weight',r.status==='PARTIAL'&&r.results.inputRecords.P.mass.steelKg===null,r.status);

  g=geometry();g.nodes[1].meta={};g.nodes[1].restraint='ANCHOR';
  r=run('physical-flexibility-cases',{geometry:g,baseSettings:{...settings,thermalEnabled:true,thermalStrain:.001},cases:[{id:'SUS',category:'SUSTAINED'},{id:'OPE',category:'OPERATING'}]});
  assert.equal(r.status,'CALCULATED');
  const cold=r.results.cases.SUS.frame.results.nodeResults,hot=r.results.cases.OPE.frame.results.nodeResults;
  check('SUS root Fx',cold.A.reaction[0],0,'N');check('OPE root Fx',hot.A.reaction[0],E*A*.001,'N');check('OPE opposing end Fx',hot.B.reaction[0],-E*A*.001,'N');

  g=geometry();g.nodes[1].meta={};g.segments[0].meta={modulusMPa:E,thermalStrain:0,poisson:.3,massKg:0};
  const project={frameSettings:{accelerationMmS2:[0,0,0],thermalEnabled:false,pressure:{internalMPa:0,externalMPa:0,axialBasis:'CLOSED_END_EXTENSION'}},stressBasis:{source:'Analytical synthetic fixture',codeEdition:'Screening fixture',hotAllowableMPa:100,displacementAllowableMPa:200},cases:[{id:'POS',kind:'OPERATING',settings:{nodeLoadTerms:[{nodeId:'B',dof:'z',value:1000,mode:'ADD'}]}},{id:'NEG',kind:'OPERATING',settings:{nodeLoadTerms:[{nodeId:'B',dof:'z',value:-1000,mode:'ADD'}]}},{id:'H',kind:'HISTORY',stageId:'HALF'}],loadHistory:[{id:'HALF',m:.5,t:0,steps:1}],combinations:[{id:'R',category:'DISPLACEMENT',caseId:'POS',referenceCaseId:'NEG'}]};
  r=run('piping-stress-project',{geometry:g,project});const rec=r.results.combinations.R.records.P;
  check('signed reversal stress range',rec.stressMPa,2*1000*L/Z,'MPa');check('range ratio',rec.ratio,2*1000*L/Z/200);
  check('positive signed tip Uz',r.results.frames.POS.results.nodeResults.B.displacement[2],1000*L**3/(3*E*I),'mm');check('negative signed tip Uz',r.results.frames.NEG.results.nodeResults.B.displacement[2],-1000*L**3/(3*E*I),'mm');
  check('history mechanical factor',r.results.frames.H.results.caseMechanicalFactor,.5);
  negative('missing pressure design basis remains PARTIAL',r.status==='PARTIAL'&&rec.missing.includes('pressureDesignInputs'),r.status);

  g=geometry();g.nodes[1]={id:'B',x:L,y:0,z:0,meta:{sketcherSupport:{restraint:{y:true,z:true,rx:true,ry:true,rz:true}}}};
  const spectrum={axis:'X',method:'SRSS',points:[{periodSec:0,accelerationMmS2:1000},{periodSec:1,accelerationMmS2:1000}],source:'Synthetic constant acceleration'};
  const sp={...settings,modalAnalysis:{count:1},responseSpectrum:spectrum};
  r=run('response-spectrum-3d',{geometry:g,settings:sp});assert.equal(r.status,'CALCULATED');
  // One axial free DOF with consistent mass. SI stiffness and mass give omega²=3E/(rho L²); participation=1.5, effective mass=3/4 total.
  const omega2=3*(E*1e6)/(rho*(L/1000)**2),u=1.5*1000/omega2,mass=rho*A*L*1e-9;
  check('axial modal eigenvalue',r.results.modal.modes[0].eigenvalue,omega2,'s^-2');
  check('modal frequency',r.results.modal.modes[0].frequencyHz,Math.sqrt(omega2)/(2*Math.PI),'Hz');
  check('effective mass',r.results.spectrum.effectiveMassKg,.75*mass,'kg');
  check('relative displacement',r.results.spectrum.nodeDisplacement.B[0],u,'mm');
  check('absolute elastic end force',r.results.spectrum.memberEndForce.P.absoluteLocalEndForce[6],E*A*u/L,'N');
  r=run('response-spectrum-3d',{geometry:g,settings:{...sp,responseSpectrum:{...spectrum,points:[{periodSec:1,accelerationMmS2:1000},{periodSec:2,accelerationMmS2:1000}]}}});
  negative('mode outside supplied spectrum is not extrapolated',r.status==='PARTIAL'&&Object.keys(r.results.spectrum.nodeDisplacement).length===0&&r.results.spectrum.coveredModes.length===0&&r.results.spectrum.warnings.some(w=>w.includes('No computed mode falls within')),r.status);

  const eq={requireAllowableSource:true,connections:[{id:'E',pointMm:[0,0,0],orientation:{radial:[1,0,0],longitudinal:[0,1,0]},allowables:{F_r:200,F_l:200,F_c:200,M_r:1000,M_l:1000,M_c:1000},allowableSource:'Synthetic',interactionMethod:'max',combinations:[{id:'C',terms:[{factor:2,wrench:{forceN:[10,20,30],momentNmm:[40,50,60],pointMm:[10,0,0]}},{factor:-1,wrench:{forceN:[0,10,0],momentNmm:[0,0,5],pointMm:[0,20,0]}}]}]}]};
  r=run('equipment-loads',{geometry:geometry(),project:eq});let c=r.results.connections.E.records.C;
  assert.equal(c.status,'CALCULATED'); // signed sum, with r×F translated to origin
  [20,30,60].forEach((v,i)=>check('local force '+i,c.local.forceN[i],v,'N'));
  [80,-500,515].forEach((v,i)=>check('local moment '+i,c.local.momentNmm[i],v,'Nmm'));
  check('max component ratio',c.vendor.ratio,.515);
  const noSource=structuredClone(eq);delete noSource.connections[0].allowableSource;
  r=run('equipment-loads',{geometry:geometry(),project:noSource});
  negative('missing allowable source holds positive interaction',r.status==='PARTIAL'&&r.results.connections.E.records.C.incomplete.includes('ALLOWABLE_SOURCE'),r.status);

  g={unit:'mm',nodes:{A:{pos:[0,0,0]},B:{pos:[1200,0,0]},C:{pos:[1200,2400,0]}},segments:[{id:'BC',startNode:'C',endNode:'B'},{id:'AB',startNode:'A',endNode:'B'}]};
  const p={tOperate:220,tInstall:70,E_psi:29e6,expansionInPer100ft:1.5,od_in:4.5,wt_in:.237,Sa_psi:20000,restraintPolicy:'ASSUME_ENDPOINT_ANCHORS'};
  r=run('simplified-2d',{geometry:g,params:p});assert.equal(r.status,'SCREENING_ONLY');assert.equal(r.results.geometryType,'L_SHAPE');
  const gen=2400/304.8,abs=1200/304.8,delta=gen/100*1.5,Lreq=Math.sqrt(3*29e6*4.5*delta/(144*20000));
  check('generated leg',r.results.stats.genLeg,gen,'ft');check('absorbing leg',r.results.stats.absLeg,abs,'ft');check('thermal movement',r.results.stats.dx,delta,'in');check('guided cantilever required length',r.results.stats.Lreq,Lreq,'ft');
  const missing=run('simplified-2d',{geometry:g,params:{...p,Sa_psi:null}});
  negative('missing allowable does not produce ratio or required length',missing.results.stats.ratio===null&&missing.results.stats.Lreq===null,missing.status);
  const nonplanar=structuredClone(g);nonplanar.nodes.D={pos:[1200,2400,500]};nonplanar.segments.push({id:'CD',startNode:'C',endNode:'D'});
  r=run('simplified-2d',{geometry:nonplanar,params:p});
  negative('nonplanar route rejected',r.status==='NOT_QUALIFIED',r.status);
  return {rows,cases};
}
const a=await audit(donor),b=await audit(candidate);
assert.deepEqual(b,a,'donor and packaged recipient API receipts differ');
const out=resolve(process.env.ISO_STAGE_EVIDENCE??'iso-api-evidence');await mkdir(out,{recursive:true});
await writeFile(join(out,'six-api-route-parity.json'),JSON.stringify({schema:'sa-iso-api-parity/v1',packagedFiles:files,methods:6,quantityCount:b.rows.length,identicalDonorAndRecipient:true,scope:'API-only bounded controls; not UI or code qualification',donor:a,recipient:b},null,2));
console.log('Six API-only routes; '+b.rows.length+' independent quantities per runtime; '+files+' package files; exact receipts identical; '+b.cases.filter(c=>c.negative).length+' negative guards.');
