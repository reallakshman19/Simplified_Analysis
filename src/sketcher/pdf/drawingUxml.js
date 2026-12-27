import {exportAuthoredUxml} from '../adapters/exportAuthoredUxml.js';
import {exportEditedUxml} from '../adapters/exportEditedUxml.js';
import {toUxmlXml,fromUxmlXml} from '../../core/pcd/pcdApi.js';

// Drawing-only adaptation of native authored v2 UXML for the source renderer.
// Native connectedPortIds is an explicit graph witness, not a proximity candidate.
// The renderer accepts one reciprocal connectsTo per physical port.
export function drawingGraph(graph){
 const g=structuredClone(graph),ports=new Map(g.ports.map(p=>[p.id,p]));
 if(ports.size!==g.ports.length)throw Error('Duplicate drawing port identity.');
 const anchors=new Map(g.anchors.map(a=>[a.id,a]));
 const xyz=p=>{const a=anchors.get(p.anchorId)?.point;return [a?.x,a?.y,a?.z];};
 for(const c of g.components){
  if(!c.normalizedType){
   if(c.type!=='SUPPORT')throw Error('Drawing component '+c.id+' lacks an explicit normalized type.');
   c.normalizedType='SUPPORT';
  }
 }
 let pairs=0;
 for(const p of g.ports){
  if(!Object.hasOwn(p,'connectedPortIds'))continue;
  const peers=p.connectedPortIds;
  if(!Array.isArray(peers)||new Set(peers).size!==peers.length)throw Error('Invalid authored port links: '+p.id);
  if(peers.length>1)throw Error('Drawing renderer cannot represent an unmodeled multi-port joint at '+p.authoredNodeId+'. Insert a reviewed fitting first.');
  if(!peers.length){if(p.connectsTo&&p.connectsTo!=='ENDPOINT')throw Error('Conflicting endpoint: '+p.id);continue;}
  const peer=ports.get(peers[0]),a=xyz(p),b=peer&&xyz(peer);
  if(!peer||peer.componentId===p.componentId||peer.authoredNodeId!==p.authoredNodeId||
     peer.connectedPortIds?.length!==1||peer.connectedPortIds[0]!==p.id||!b||!a.every(Number.isFinite)||!b.every(Number.isFinite)||
     !a.every((v,i)=>v===b[i])||(p.connectsTo&&p.connectsTo!=='ENDPOINT'&&p.connectsTo!==peer.id))
     throw Error('Inconsistent authored reciprocal port witness: '+p.id);
  p.connectsTo=peer.id;p.connectionConfidence='EXPLICIT_ENGINEERING';pairs++;
 }
 return {graph:g,reciprocalPorts:pairs};
}
export function createPdfDrawing(sketch,frame){
 if(!sketch.segments.length)throw Error('Draw or open a piping model first.');
 if(sketch.sourceModel){
  if(sketch.sourceModel.schema!=='uxml-source/v1')throw Error('Edited-source PDF requires a supported UXML export. PCF/staged source cannot be silently converted.');
  if(sketch.sketchCaseProfile)throw Error('Reviewed case settings cannot be represented in edited-source UXML. No drawing exported.');
  const result=exportEditedUxml({sourceModel:sketch.sourceModel,nodes:sketch.nodes,segments:sketch.segments});
  return {text:result.text,warning:'Original source restraint records are retained by the edited UXML export. Native review decisions and Calc results are not written. Drawing layout/QA is not engineering approval.',mode:'EDITED_SOURCE_UXML',reciprocalPorts:null};
 }
 const authored=exportAuthoredUxml(sketch,frame);
 const mapping=drawingGraph(authored.graph);
 const text=toUxmlXml(mapping.graph);
 const back=fromUxmlXml(text);
 const links=new Map(back.ports.map(p=>[p.id,p.connectsTo]));
 if(mapping.graph.ports.some(p=>links.get(p.id)!==p.connectsTo))throw Error('Drawing port mapping failed UXML round-trip.');
 return {text,warning:authored.loss.length+' authored peer-interpretation review entries. Drawing-only port adaptation; native UXML and model remain unchanged. Layout/QA is not engineering approval.',mode:'AUTHORED_UXML',reciprocalPorts:mapping.reciprocalPorts};
}
export const pdfInputSha256=async text=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text))),x=>x.toString(16).padStart(2,'0')).join('');
export function validDrawingPdf(bytes,receipt,expected){
 return bytes instanceof Uint8Array&&bytes.length>5&&String.fromCharCode(...bytes.subarray(0,5))==='%PDF-'&&
  Number.isInteger(receipt?.pages)&&receipt.pages>0&&[receipt.layoutClashes,receipt.qaFindings].every(x=>Number.isInteger(x)&&x>=0)&&receipt.inputSha256===expected;
}
export const pdfDrawingWitness=(s,frame)=>({nodes:s.nodes,segments:s.segments,sourceModel:s.sourceModel,case:s.sketchCaseProfile,revision:s.modelRevision,frame});
export const pdfDrawingCurrent=(a,s,frame)=>{const b=pdfDrawingWitness(s,frame);return a&&Object.keys(b).every(k=>a[k]===b[k]);};
