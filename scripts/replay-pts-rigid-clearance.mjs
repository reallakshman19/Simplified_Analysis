// Source authoring from original known flange example + separately authored
// parallel anchored line. Explicit hypothetical max flange OD supplied only
// for clearance review; no unknown vendor geometry reconstructed.
import fs from 'node:fs';import path from 'node:path';import {pathToFileURL} from 'node:url';import {execFileSync} from 'node:child_process';import {createHash} from 'node:crypto';import assert from 'node:assert/strict';
const source=path.resolve(process.argv[2]),pin='622edddc88d560f0228f4f19c3757c55ec352f67';assert.equal(execFileSync('git',['-C',source,'rev-parse','HEAD'],{encoding:'utf8'}).trim(),pin);const load=p=>import(pathToFileURL(path.join(source,p)));
const {fromIsoUxmlXml,toIsoPipingAdapterUxmlXml}=await load('src/iso3d/isoUxmlCodec.js'),{createEmptyIsoDoc}=await load('src/iso3d/isoRouteModel.js'),{runIsoSolver}=await load('src/iso3d/isoSolverCompiler.js'),{isoReviewPhysicalClashes}=await load('src/iso3d/isoReviewClashes.js');
const existing=fromIsoUxmlXml(fs.readFileSync('tests/fixtures/uxml/source-contact-reference/pts-exact-catalogue-flange.uxml','utf8')),d=createEmptyIsoDoc();
d.nodes=structuredClone(existing.nodes);d.segments=existing.segments.map(s=>{const m={...s.meta};for(const k of ['sourceComponentId','sourceSegmentId','sourceLineRef'])delete m[k];return {...s,material:'Carbon Steel',meta:{...m,rawMaterial:'Carbon Steel'}};});
for(const [id,x] of [['N5',900],['N6',1100]])d.nodes.push({id,x,y:0,z:-169.15,restraint:'ANCHOR',meta:{isoSupport:{preset:'ANCHOR',tag:'ANCHOR',tangentAxis:'X'}}});
d.segments.push({...structuredClone(d.segments[0]),id:'S4',startNodeId:'N5',endNodeId:'N6'});
d.nextNodeSeq=7;d.nextSegSeq=5;
const xml=toIsoPipingAdapterUxmlXml(d,{now:'2026-12-28T00:00:00.000Z'}),reopened=fromIsoUxmlXml(xml),out=runIsoSolver(reopened,'AUTO'),c=out.raw?.results?.cases?.OPE1;assert.ok(c?.frame?.results,JSON.stringify(out.warnings));
const f=c.frame.results;const review={...reopened,segments:reopened.segments.map(s=>s.id==='S2'?{...s,meta:{...s.meta,envelopeOdMm:220,envelopeSource:'Synthetic comparison maximum OD, not vendor data'}}:s)};
const result={caseId:'OPE1',reviewStations:{},reviewDisplacements:Object.fromEntries(reopened.nodes.map(n=>[n.id,f.nodeResults[n.id].displacement.slice(0,3)])),reviewRotations:Object.fromEntries(reopened.nodes.map(n=>[n.id,f.nodeResults[n.id].displacement.slice(3)]))};
const report=isoReviewPhysicalClashes(review,result,10),pair=report.rows.find(r=>r.ids.includes('S2')&&r.ids.includes('S4'));assert.ok(pair,JSON.stringify(report));
const root='tests/fixtures/uxml/pts-rigid-clearance/',expected={sourcePin:pin,sourceSha256:createHash('sha256').update(xml).digest('hex'),envelopeOD_mm:220,reference:'Synthetic comparison maximum OD, not vendor data',nodeResults:reopened.nodes.map(n=>[n.id,[n.x,n.y,n.z],f.nodeResults[n.id].displacement]),pair,drawn:report.drawn,deformed:report.deformed};
const json=JSON.stringify(expected,null,2)+'\n';
if(process.argv.includes('--write')){fs.writeFileSync(root+'source-project.uxml',xml);fs.writeFileSync(root+'source-oracle.json',json);}else{assert.equal(fs.readFileSync(root+'source-project.uxml','utf8'),xml);assert.equal(fs.readFileSync(root+'source-oracle.json','utf8'),json);}
console.log(expected.sourceSha256,pair,report.drawn.checked,report.deformed.checked);
