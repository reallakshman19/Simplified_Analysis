import assert from 'node:assert/strict';import test from 'node:test';import {mkdtemp,mkdir,copyFile,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {dirname,join} from 'node:path';import {pathToFileURL} from 'node:url';import {isoDrawRuntimeFiles} from '../scripts/iso-draw-runtime.mjs';
test('authored shoe bears on the below-pipe side; conflicting saved legacy sign is held without mutation',async()=>{
 const temp=await mkdtemp(join(tmpdir(),'sa-shoe-'));
 try{
  for(const [p,file] of isoDrawRuntimeFiles())if(p.startsWith('src/')&&p.endsWith('.js')){const dest=join(temp,p);await mkdir(dirname(dest),{recursive:true});await copyFile(file,dest);}
  const get=name=>import(pathToFileURL(join(temp,'src/iso3d',name)).href);
  const {createEmptyIsoDoc,extricateRouteFromNode}=await get('isoRouteModel.js'),{applyNodeSupport}=await get('isoSupportModel.js'),{isoSupportIssues}=await get('isoSupportIssues.js');
  let doc=extricateRouteFromNode(createEmptyIsoDoc(),{axis:'+X',lengthMm:2000});const a=applyNodeSupport(doc,'N2',{preset:'FRICTION_SHOE',gapMm:0,frictionCoefficient:.2,normalStiffnessNPerMm:1000,tangentialStiffnessNPerMm:1000});
  assert.ok(a.ok);doc=a.doc;const c=doc.nodes[1].meta.contacts[0];assert.deepEqual([c.axis,c.sign,c.gapMm,c.frictionCoefficient,c.normalStiffnessNPerMm,c.tangentialStiffnessNPerMm],['z',1,0,.2,1000,1000]);assert.deepEqual(isoSupportIssues(doc.nodes,[],true).blockers,[]);
  const old=structuredClone(doc);old.nodes[1].meta.contacts[0].sign=-1;const copy=structuredClone(old);const h=isoSupportIssues(old.nodes,[],true);assert.match(h.blockers[0],/Friction shoe at N2 faces above the pipe/);assert.deepEqual(old,copy);
  const repair=applyNodeSupport(old,'N2',{preset:'FRICTION_SHOE',gapMm:0,frictionCoefficient:.2,normalStiffnessNPerMm:1000,tangentialStiffnessNPerMm:1000});assert.ok(repair.ok);assert.equal(repair.doc.nodes[1].meta.contacts[0].sign,1);
  const explicit=structuredClone(old);delete explicit.nodes[1].meta.isoSupport;assert.deepEqual(isoSupportIssues(explicit.nodes,[],true).blockers,[],'arbitrary explicit contact is not silently treated as preset shoe');
  const {fromIsoUxmlXml,parseIsoUxmlGraph,serializeIsoUxmlGraph,toIsoPipingAdapterUxmlXml}=await get('isoUxmlCodec.js');
  const graph=parseIsoUxmlGraph(toIsoPipingAdapterUxmlXml(doc));const oldSource=structuredClone(graph);delete oldSource.header.axes;oldSource.supports[0].restraint.direction='X';
  const held=fromIsoUxmlXml(serializeIsoUxmlGraph(oldSource));assert.ok(!held.nodes.some(n=>n.meta?.contacts?.length));assert.match(held.exchangeRestraintIssues[0],/Friction shoe source bearing direction/);assert.equal(held.sourceMap.graph.supports[0].restraint.direction,'X');
  const rest=applyNodeSupport(doc,'N2',{preset:'REST',gapMm:0,normalStiffnessNPerMm:1000});assert.equal(rest.doc.nodes[1].meta.contacts[0].sign,1);
 }finally{await rm(temp,{recursive:true,force:true});}
});
