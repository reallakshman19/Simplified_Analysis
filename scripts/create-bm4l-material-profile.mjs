import assert from 'node:assert/strict';
import {prepareSourceImport} from '../src/core/geometry/adapters/prepareSourceImport.js';
import {withSupportProfile,buildSupportReview,createSupportDecision} from '../src/sketcher/commands/supportMapper.js';
import {buildSketchAnalysisInput} from '../src/sketcher/adapters/sketchAnalysisInput.js';
import {useAnalysisStore} from '../src/3d-analysis/AnalysisStore.js';
import {compileBm4lFrameBasis} from './bm4l-frame-profile.mjs';
import {compileBm4lTeeProfile} from './bm4l-tee-profile.mjs';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve,join} from 'node:path';
import {BM4L_ACCDB_SHA,convertBm4lAccdb} from './bm4l-accdb-projection.mjs';
import {parseCalc3DProject} from '../src/3d-analysis/project/calc3DProject.js';
import {build3DSimplifiedModelContract} from '../src/3d-analysis/model/3dSimplifiedModelContract.js';
import {loadCaseInput} from '../src/3d-analysis/solvers/pcdLoadCases.js';
import {fileMechanicsWitness,fileMechanicsIdentity} from '../src/3d-analysis/solvers/pcdSourceMechanics.js';
import {FILE_MECHANICS_SCHEMA,normalizeMechanicsProfile} from '../src/3d-analysis/model/sourceMechanics.js';

const [checkout,projectFile,output]=process.argv.slice(2);
if(!output||process.argv.length!==5)throw Error('Usage: node scripts/create-bm4l-material-profile.mjs <LFEA checkout> <reviewed 3D Calc project JSON> <new profile JSON>');
const lfea=resolve(checkout);
const authorityText=readFileSync(join(lfea,'benchmarks/LFEA/CAESAR_ACCDB/m047-bm4l-t1-interval-authority.json'),'utf8').replaceAll('\r\n','\n');
const sha=createHash('sha256').update(authorityText).digest('hex');
if(sha!=='273de39988cd8a14c9586bc36d64c0e4a2635d52e2fcadf7072cd96a310eac10')throw Error('BM4_L thermal interval authority digest differs from the reviewed version.');
const {interval}=JSON.parse(authorityText);
const source=await convertBm4lAccdb(readFileSync(join(lfea,'benchmarks/LFEA/BM4/BM4_L/BM4_L.ACCDB')),lfea);
const p=parseCalc3DProject(readFileSync(resolve(projectFile),'utf8'));
if(p.kind!=='calc3d'||p.settings.verticalAxis!=='Z'||p.loadCases.useMemberProcess!==true||p.loadCases.elbows!=='ARCS'||
  Math.abs(p.params.installTemp_F-(interval.installationTemperatureC*9/5+32))>1e-7||
  !Number.isFinite(p.params.installTemp_F))throw Error('Use the reviewed Z-up BM4_L project with imported process, declared elbows and 21 C installation temperature.');
const verticalAxis='Z', model=build3DSimplifiedModelContract({...p.model,verticalAxis});
const input=loadCaseInput(model,{...p.loadCases,params:p.params,verticalAxis,sourceMechanics:null,useMemberProcess:true});
if(model.segments.length!==96||input.geometry.segments.length!==108||input.corners.size!==12||
  input.geometry.segments.filter(s=>s.type==='REDUCER').length!==4)throw Error('Model topology differs from pinned BM4_L benchmark.');
const at=new Map(input.geometry.nodes.map(n=>[n.id,[n.x,n.y,n.z]]));
// Reconstruct the pinned source independently: do not let an edited project
// become the witness merely because it retains the same source digest.
const original=withSupportProfile(prepareSourceImport('uxml',source.uxml),[]);
const reviews=buildSupportReview(original,'Z');
original.sourceModel.supportMapping.decisions=Object.fromEntries(reviews.map(r=>[r.key,
  r.kind==='REST'&&r.values.friction>0?createSupportDecision(r,'override',{kind:'REST',sense:'two-way',axis:'Z',friction:0}):createSupportDecision(r,'accept')]));
const draft=buildSketchAnalysisInput(original,'FULL_MODEL',{verticalAxis});
useAnalysisStore.getState().importFromSketcher(draft.nodes,draft.segments,{...draft.settings,deferRun:true});
const clean=useAnalysisStore.getState();
const baselineModel=build3DSimplifiedModelContract({nodes:clean.nodes,segments:clean.segments,verticalAxis});
const baseline=loadCaseInput(baselineModel,{params:p.params,verticalAxis,elbows:'ARCS',useMemberProcess:true});
const originalNodes=new Map(baseline.geometry.nodes.map(n=>[n.id,[n.x,n.y,n.z]]));
const originalMembers=new Map(baseline.geometry.segments.map(s=>[s.id,s]));
for(const s of input.geometry.segments){
  const before=originalMembers.get(s.id);
  if(!before||s.material!==before.material)throw Error(s.id+': member changed since conversion');
  assert.deepEqual(fileMechanicsIdentity(s),fileMechanicsIdentity(before),s.id+': member identity changed since conversion');
  const actual=fileMechanicsWitness(s,at),expected=fileMechanicsWitness(before,originalNodes);
  if(actual.length!==expected.length||!actual.every((v,i)=>Number.isFinite(v)&&Math.abs(v-expected[i])<=1e-7))
    throw Error(s.id+': witness differs from the freshly converted source model');
}
const raw=new Map(source.inputArchive.tables.INPUT_BASIC_ELEMENT_DATA.rows.map(r=>[r.ELEMENTID,r]));
const mapped=input.geometry.segments.map(s=>{
  const proc=s.meta.sourceProcess;
  const owner=s.meta.elbow?.sourceElbowId??s.id;
  const id=+(proc?.sourceComponentId?.match(/^(?:E|BEND-)(\d+)$/)?.[1]);
  const r=raw.get(id),witness=fileMechanicsWitness(s,at);
  if(!r||proc.accdbSha256!==BM4L_ACCDB_SHA||proc.temperature_C!==interval.operatingTemperatureC||
    r.TEMP_EXP_C1!==interval.operatingTemperatureC||!Number.isFinite(r.MODULUS)||!Number.isFinite(r.POISSONS))throw Error(s.id+': source temperature, material or file identity mismatch.');
  const E_MPa=r.MODULUS/1000,poisson=r.POISSONS;
  return {id:s.id,owner,material:s.material,witness,identity:fileMechanicsIdentity(s),strain:interval.epsilonT1,E_MPa,G_MPa:E_MPa/(2*(1+poisson)),poisson};
});
const tees=await compileBm4lTeeProfile(lfea,source.inputArchive);
const frameBasis=await compileBm4lFrameBasis(lfea,source.inputArchive,input.geometry);
const json=normalizeMechanicsProfile({schema:FILE_MECHANICS_SCHEMA,source:'BM4_L ACCDB cold modulus and Poisson ratio; LFEA M047 T1 interval evidence '+sha,
  sourceSha256:BM4L_ACCDB_SHA, installation_F:p.params.installTemp_F,scope:'BM4_L only: 21 C to 120 C. T1 strain reconstructed from the reference case; not a general A106 material curve or independent CAESAR qualification.',rows:mapped,tees,frameBasis});
if(!json)throw Error('Generated invalid material profile.');
writeFileSync(resolve(output),JSON.stringify(json,null,2)+'\n',{flag:'wx'});
console.log('Wrote '+json.rows.length+' witnessed source rows.');
