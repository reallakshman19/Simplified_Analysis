import assert from 'node:assert/strict';import {pathToFileURL} from 'node:url';import {resolve} from 'node:path';
import {authorWt01} from '../tests/helpers/authorWt01.js';
import {exportAuthoredUxml,parseAuthoredUxml,authoredUxmlGraph,AUTHORED_LEGACY_SCHEMA} from '../src/sketcher/adapters/exportAuthoredUxml.js';
import {exportSketchGraphToPCFX,importPCFXToSketchGraph} from '../src/core/pcfx/pcfxRoundtripAdapter.js';
import {pcfxExchangeManifest,readPCFXExchange} from '../src/sketcher/adapters/neutralExchange.js';
const peat=process.argv[2];if(!peat)throw Error('Pass pinned PipingTools_Analysis checkout path.');
const {fromIsoUxmlXml,parseIsoUxmlGraph}=await import(pathToFileURL(resolve(peat,'src/iso3d/isoUxmlParser.js')));
import {toUxmlXml} from '../src/core/pcd/pcdApi.js';
const frame={upAxis:'Z',lengthUnit:'mm'},rows=[];
const coords=n=>[n.x,n.y,n.z];const key=p=>p.map(x=>x.toPrecision(14)).join(',');
for(const scale of [1,2]){
 const s=authorWt01(scale),u=exportAuthoredUxml(s,frame),own=parseAuthoredUxml(u.text),peer=fromIsoUxmlXml(u.text),graph=parseIsoUxmlGraph(u.text);
 assert.deepEqual(own.native.nodes,JSON.parse(JSON.stringify(s.nodes)));assert.deepEqual(own.native.segments,JSON.parse(JSON.stringify(s.segments)));
 const peerNodes=new Map(peer.nodes.map(n=>[n.id,n]));assert.equal(peer.nodes.length,Object.keys(s.nodes).length);assert.equal(peer.segments.length,s.segments.length);
 const maxXYZ=Math.max(...Object.values(s.nodes).map(n=>Math.min(...peer.nodes.map(q=>Math.hypot(...n.pos.map((v,i)=>v-coords(q)[i]))))));assert.equal(maxXYZ,0);
 const edges=(a,b)=>[key(a),key(b)].sort().join('|');
 const sourceEdges=s.segments.map(m=>edges(s.nodes[m.startNode].pos,s.nodes[m.endNode].pos)).sort(),peerEdges=peer.segments.map(m=>edges(coords(peerNodes.get(m.startNodeId)),coords(peerNodes.get(m.endNodeId)))).sort();assert.deepEqual(peerEdges,sourceEdges);
 const peerByEdge=new Map(peer.segments.map(m=>[edges(coords(peerNodes.get(m.startNodeId)),coords(peerNodes.get(m.endNodeId))),m]));
 let physicalChecks=0,maxPhysicalResidual=0;
 for(const m of s.segments){
  const r=peerByEdge.get(edges(s.nodes[m.startNode].pos,s.nodes[m.endNode].pos)),v=m.properties;
  const comparisons=[[v.od_mm,r.diameter],[v.wall_mm,r.thickness],[v.material,r.material],[v.operating?.designTemperature_C!=null?v.operating.designTemperature_C*1.8+32:null,r.meta.tOperate],[v.operating?.designPressure_barg!=null?v.operating.designPressure_barg/10:null,r.meta.internalMPa],[v.materialDensity_kg_m3,r.meta.densityKgM3],[v.fluidDensity_kg_m3,r.meta.fluidDensityKgM3],[v.insulationThickness_mm,r.meta.insulationMm],[v.insulationDensity_kg_m3,r.meta.insulationDensityKgM3]];
  for(const [rawA,rawB] of comparisons){const a=rawA??null,b=rawB??null;if(typeof a==='number'&&typeof b==='number'){maxPhysicalResidual=Math.max(maxPhysicalResidual,Math.abs(a-b));assert.ok(Math.abs(a-b)<1e-8);}else assert.equal(a,b);physicalChecks++;}
 }
 const old=toUxmlXml(authoredUxmlGraph(s,frame,{schema:AUTHORED_LEGACY_SCHEMA}));assert.deepEqual(parseAuthoredUxml(old).native.nodes,JSON.parse(JSON.stringify(s.nodes)));const legacyPeer=fromIsoUxmlXml(old);
 const legacyWrong=legacyPeer.segments.filter(m=>m.meta.teeRole==='branch').map(m=>({expected:peer.segments.find(n=>n.meta.sourceComponentId===m.meta.sourceComponentId&&n.meta.teeRole==='branch').diameter,actual:m.diameter}));assert.equal(legacyWrong.filter(m=>m.expected!==m.actual).length,2);
 const mapped=peer.nodes.filter(n=>n.restraint&&n.restraint!=='FREE').length;assert.equal(mapped,3);assert.equal(peer.exchangeRestraintIssues.length,8);assert.equal(graph.supports.length,11);assert.equal(graph.lossContract.length,u.loss.length);
 const pcfx=pcfxExchangeManifest(s,frame,exportSketchGraphToPCFX(s)),round=readPCFXExchange(pcfx,importPCFXToSketchGraph(JSON.parse(JSON.stringify(pcfx))));assert.ok(round.ok);assert.equal(round.segments.length,s.segments.length);
 let metadataChecks=0;
 for(const m of s.segments){const r=round.segments.find(x=>x.id===m.id);assert.equal(r.startNode,m.startNode);assert.equal(r.endNode,m.endNode);for(const [k,v] of Object.entries(m.properties)){assert.equal(JSON.stringify(r.properties[k]),JSON.stringify(v));metadataChecks++;}}
 for(const [id,n] of Object.entries(s.nodes)){assert.deepEqual(round.nodes[id].pos,n.pos);if(n.meta?.authoredSupport){assert.deepEqual(round.nodes[id].meta.authoredSupport,n.meta.authoredSupport);metadataChecks++;}}
 rows.push({scale,physicalChecks,maxPhysicalResidual,legacyWrong,ownNodes:Object.keys(s.nodes).length,ownMembers:s.segments.length,exactPeerEdges:peerEdges.length,maxXYZ,peerRestraintsMapped:mapped,peerRestraintsHeld:peer.exchangeRestraintIssues,rawSupportRecords:graph.supports.length,lossCount:u.loss.length,pcfxMetadataChecks:metadataChecks,pcfxLoss:pcfx.lossContract.map(l=>l.code)});
}
console.log(JSON.stringify({source:'PipingTools_Analysis peer parser, pinned source checkout externally verified',rows},null,2));
