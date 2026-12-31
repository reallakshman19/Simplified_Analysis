import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdir,readFile,writeFile} from 'node:fs/promises';

const origin=process.env.ISO_PREVIEW_URL,out=process.env.ISO_STAGE_EVIDENCE||'/tmp/iso-rack-evidence';
if(!origin)throw Error('Set ISO_PREVIEW_URL to opt-in SA app.');
await mkdir(out,{recursive:true});
const browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']}:{});
const errors=[],failed=[],solverRequests=[];
try{
 const p=await browser.newPage({viewport:{width:1440,height:900}});
 p.on('pageerror',e=>errors.push(e.message));
 p.on('response',r=>{if(r.status()>=400&&r.url().includes('/iso-draw-runtime/'))failed.push([r.status(),r.url()]);});
 p.on('request',r=>{if(r.url().includes('/isoSolveWorker.js'))solverRequests.push(r.url());});
 p.on('dialog',d=>/Replace the current rack with BM-03/.test(d.message())?d.accept():d.dismiss());
 await p.goto(origin);
 await p.getByTestId('nav-tab-simpAnalysis').click();
 await p.getByRole('button',{name:'Pipe Rack Calc',exact:true}).click();
 const section=p.locator('details').filter({has:p.getByText('Multi-bay rack / spatial loads',{exact:true})});
 if(!await section.getAttribute('open'))await section.locator('summary').click();
 await p.getByRole('button',{name:'Load BM-03',exact:true}).click();
 await p.getByTestId('run-multibay-rack').click();
 const handoff=p.getByTestId('rack-iso-handoff');
 await handoff.waitFor();
 assert.equal(await handoff.isEnabled(),true);
 const exportPending=p.waitForEvent('download');
 await p.getByRole('button',{name:'Export spatial results',exact:true}).click();
 await (await exportPending).saveAs(out+'/rack-source.json');
 let source=JSON.parse(await readFile(out+'/rack-source.json','utf8'));
 assert.equal(source.calculationProvenance.freshness,'CURRENT');
 // Current source edits invalidate the handoff rather than silently using old geometry.
 const field=p.getByTestId('rack-operating-temp-L16');
 const original=await field.inputValue();
 await field.fill(String(Number(original)+1));await field.press('Tab');
 await p.getByTestId('rack-result-freshness').filter({hasText:'HISTORICAL'}).waitFor();
 assert.equal(await handoff.isDisabled(),true);
 await field.fill(original);await field.press('Tab');
 await p.getByTestId('run-multibay-rack').click();
 await p.getByTestId('rack-result-freshness').filter({hasText:'CURRENT'}).waitFor();
 const currentExport=p.waitForEvent('download');
 await p.getByRole('button',{name:'Export spatial results',exact:true}).click();
 await (await currentExport).saveAs(out+'/rack-current-source.json');
 source=JSON.parse(await readFile(out+'/rack-current-source.json','utf8'));
 await p.getByTestId('rack-iso-handoff').click();
 await p.getByTestId('rack-iso-receipt').filter({hasText:'90 nodes / 84 members'}).waitFor();
 const f=p.frameLocator('iframe[title="3D Iso Draw engineering migration preview"]');
 await f.locator('#iso3d-svg [data-seg-id]').first().waitFor({state:'attached'});
 assert.equal(await f.locator('#iso3d-svg [data-seg-id]').count(),84);
 const saved=p.waitForEvent('download');
 await f.locator('[data-iso-action="save-project"]').click();
 await (await saved).saveAs(out+'/rack-iso-project.json');
 const doc=JSON.parse(await readFile(out+'/rack-iso-project.json','utf8')).doc;
 assert.equal(doc.nodes.length,90);assert.equal(doc.segments.length,84);
 assert.equal(doc.rackHandoff.sourceRevision,source.calculationProvenance.inputRevision);
 const srcNodes=Object.values(source.result.geometries).flatMap(g=>g.nodes);
 const srcSegs=Object.values(source.result.geometries).flatMap(g=>g.segments);
 for(const node of doc.nodes){
  const n=srcNodes.find(n=>n.id===node.id);assert.ok(n);
  assert.deepEqual([node.x,node.y,node.z],[n.x,n.y,n.z]);
  assert.deepEqual(node.meta.sketcherSupport?.restraint,n.meta.sketcherSupport?.restraint);
  if(n.restraint==='SUPPORT')assert.equal(node.restraint,'VERTICAL');
 }
 for(const seg of doc.segments){
  const s=srcSegs.find(s=>s.id===seg.id);assert.ok(s);
  assert.deepEqual([seg.startNodeId,seg.endNodeId],[s.startNodeId,s.endNodeId]);
  assert.equal(seg.diameter,s.meta.od_mm);assert.equal(seg.thickness,s.meta.wall_mm);
 }
 assert.deepEqual(solverRequests,[],'Rack geometry handoff must not automatically execute Iso solver');
 assert.deepEqual(errors,[]);assert.deepEqual(failed,[]);
 await p.screenshot({path:out+'/rack-handoff.png'});
 await writeFile(out+'/rack-handoff-receipt.json',JSON.stringify({status:'PASS',sourceRevision:doc.rackHandoff.sourceRevision,nodes:90,members:84,staleInputRejected:true,coordinateAndRestraintParity:true,solverRequests,errors,failed},null,2));
}finally{await browser.close();}
