import {readFileSync} from 'node:fs';
import {prepareReference,runColdReference} from '../src/3d-analysis/rust/runColdReference.js';
import {digestText} from '../src/3d-analysis/rust/adapter.js';
import {canonicalPriorEvidenceJson} from '../src/vendors/cfdei-rust-v13/pipeStressPriorEvidence.js';
import * as benchmark from '../src/3d-analysis/rust/signedBenchmark.js';
import {registerSignedBenchmarkFalsifiers} from './signedBenchmarkFalsifiers.js';
const L=2,E=200e9;
const snapshot={nodes:{A:{pos:[0,0,0],type:'anchor'},B:{pos:[L*1000,0,0],type:'free'}},segments:[{id:'P',startNode:'A',endNode:'B',type:'PIPE',length_mm:L*1000,pipe:{material:'A106-B',od_mm:114.3,wall_mm:6,materialDensity_kg_m3:7850},contents:{fluidDensity_kg_m3:0},insulation:{thickness_mm:0},component:{componentWeight_kg:0}}],fittingData:{},params:{E_psi:E/6894.757293168},loadCases:{includeFriction:true},weightDefaults:{enabled:false},verticalAxis:'Z'};
const run=async()=>{
 const i={origin:'LIVE_MODEL',snapshot,review:{formula:'W',evidenceRef:'Independent dry cantilever, explicit material, dimensions and gravity',poisson:.3},engine:'RUST'};
 const p=await prepareReference(i);i.acceptedSpecSha256=await digestText(canonicalPriorEvidenceJson(p.spec));
 return (await runColdReference(i,{wasmBytes:readFileSync(new URL('../src/vendors/cfdei-rust-v13/wasm-pkg-seq/fea_kernel_rs_bg.wasm',import.meta.url))})).receipt;
};
registerSignedBenchmarkFalsifiers({...benchmark,run,L,root:'A',tip:'B',member:'P'});
