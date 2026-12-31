// Import-only projection of component-anchor topology. The original UXML graph remains source custody.
import { buildExternalUxmlDoc } from './isoUxmlExternalAdapter.js';
import { captureIsoSourceMap } from './isoSourceMap.js';
import { fitSourceNodeElbows } from './isoSourceNodeElbows.js';
const ATTR='ENGINEERING-TOPOLOGY', SCHEMA='uxml-source-node-ids/v1';
const distance=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
const text=v=>typeof v==='string'&&v.trim()===v&&v.length>0;
const fail=msg=>{throw Error('UXML_SOURCE_TOPOLOGY: '+msg);};
const parse=v=>{try{return typeof v==='string'?JSON.parse(v):v;}catch{return null;}};
const byId=xs=>new Map(xs.map(x=>[x.id,x]));
export const hasSourceNodeTopology=g=>g.components.some(c=>Object.hasOwn(c.rawAttributes??{},ATTR));

function processComponent(c,t,units){
 const raw={...c.rawAttributes}, eng={...c.derived?.engineeringGeometry};
 // These source values carry explicit suffixes; accept only a matching declared unit.
 for(const [key,unit] of [['TEMPERATURE-1',units.temperature],['PRESSURE-1',units.pressure],['CORROSION-ALLOWANCE','MM']]){
  const m=typeof raw[key]==='string'&&raw[key].trim().match(/^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)\s+([a-z]+)$/i);
  if(m&&m[2].toUpperCase()===String(unit).toUpperCase())raw[key]=Number(m[1]);
 }
 const taper=eng.directedReducer;
 if(t.kind==='SPAN'&&taper?.version===1&&taper.from===t.i&&taper.to===t.j&&taper.outletOdMm>2*taper.outletWallMm&&taper.outletWallMm>0){
  eng.reducerSmallOdMm=taper.outletOdMm;eng.reducerSmallWallThicknessMm=taper.outletWallMm;
 }
 const source=parse(raw['ACCDB-SOURCE-RECORD']);
 const rigid=source?.childFeatures?.filter(f=>f.kind==='RIGID');
 if(t.kind==='SPAN'&&String(source?.fromNodeId)===t.i&&String(source?.toNodeId)===t.j&&rigid?.length===1&&
    typeof raw['DRY-MASS-KG']==='number'&&raw['DRY-MASS-KG']>=0){
  raw['PIPETOOLS-COMPONENT-MASS-KG']=raw['DRY-MASS-KG'];raw.RIGID=true;
 }
 return {...c,rawAttributes:raw,derived:{...c.derived,engineeringGeometry:eng}};
}

export function buildSourceNodeUxmlDoc(graph,options){
 if(graph.segments.length)fail('mixed explicit source-node and segment topology is not supported');
 const {readPt,scale}=options, anchorById=byId(graph.anchors), identities=new Map(), positions=new Map(), spans=new Map(), elbows=[], supports=new Map(), components=[];
 if(anchorById.size!==graph.anchors.length||byId(graph.components).size!==graph.components.length)fail('duplicate component or anchor ID');
 const anchor=(c,role)=>{
  const matches=(c.anchorIds??[]).map(id=>anchorById.get(id)).filter(a=>a?.role===role&&a.componentId===c.id);
  if(matches.length!==1)fail(c.id+' requires one owned '+role+' anchor');
  const a=matches[0], p=a.point??a.coords;
  if(!p||(Array.isArray(p)?p:[p.x,p.y,p.z]).slice(0,3).some(v=>typeof v!=='number'||!Number.isFinite(v)))fail(a.id+' has invalid coordinates');
  const pt=readPt(p,scale);if(!pt)fail(a.id+' has invalid coordinates');return {id:a.id,pt};
 };
 const bind=(a,id)=>{
  if(!text(id))fail(a.id+' has invalid source node ID');
  if(positions.has(id)&&distance(a.pt,positions.get(id))>0.00001)fail('conflicting coordinates for source node '+id);
  positions.set(id,a.pt);identities.set(a.id,id);
 };
 for(const c of graph.components){
  const t=parse(c.rawAttributes?.[ATTR]);
  if(t?.schema!==SCHEMA||!['SPAN','ELBOW','SUPPORT'].includes(t.kind))fail(c.id+' has missing or invalid '+ATTR);
  const cp=processComponent(c,t,graph.units);components.push(cp);
  if(t.kind==='SPAN'){
   const a=anchor(c,'EP1'),b=anchor(c,'EP2');bind(a,t.i);bind(b,t.j);
   if(t.i===t.j||distance(a.pt,b.pt)<=.001)fail(c.id+' has zero 3D length');
   const segment={id:c.id+':SPAN',componentId:c.id,type:c.type,startAnchorId:a.id,endAnchorId:b.id};
   spans.set(c.id,{segment,i:t.i,j:t.j,a,b});cp.segmentIds=[segment.id];
  }else if(t.kind==='ELBOW'){
   if(c.type!=='ELBOW')fail(c.id+' is not an ELBOW');
   const a=anchor(c,'EP1'),b=anchor(c,'EP2'),center=anchor(c,'CP');bind(center,t.at);
   elbows.push({component:cp,at:t.at,a,b,center});
  }else{
   if(c.type!=='SUPPORT')fail(c.id+' is not a SUPPORT');
   const a=anchor(c,'SUPPORT_POINT');bind(a,t.at);supports.set(c.id,{a,at:t.at,c});
  }
 }
 const spanNodes=new Set([...spans.values()].flatMap(s=>[s.i,s.j]));
 if(!spans.size)fail('no declared spans');
 for(const item of [...elbows,...supports.values()])if(!spanNodes.has(item.at))fail('source node '+item.at+' has no span endpoint');
 const skipped=[];
 if(!options.axesStated)fail('explicit source topology requires a stated Z-up coordinate basis');
 const normalizedSupports=graph.supports.flatMap(s=>{
  const p=supports.get(s.componentId);if(!p)fail(s.id+' has no declared support component');
  if(s.supportAnchorId&&s.supportAnchorId!==p.a.id)fail(s.id+' has conflicting support anchor');
  const rows=parse(p.c.rawAttributes?.['ACCDB-RESTRAINT-RECORDS']);
  if(Array.isArray(rows)&&rows.some(r=>Number(r.CNODE)>0)){skipped.push(s.id+': relative CNODE restraint retained in source, not applied as an absolute support.');return [];}
  const candidates=(s.hostCandidates??[]).map(h=>{
   const span=spans.get(h.componentId);
   if(!span||!['EXACT_SOURCE','EXPLICIT_ENGINEERING'].includes(h.confidence))return h;
   const station=span.i===p.at?0:span.j===p.at?distance(span.a.pt,span.b.pt):null;
   if(station===null||h.segmentId&&h.segmentId!==span.segment.id||h.stationMm!=null&&Math.abs(h.stationMm-station)>.01)fail(s.id+' has conflicting source host station');
   return {...h,segmentId:span.segment.id,stationMm:station};
  });
  return [{...s,supportAnchorId:p.a.id,hostCandidates:candidates}];
 });
 const explicitAnchors=new Map();
 const doc=buildExternalUxmlDoc({...graph,components,segments:[...spans.values()].map(s=>s.segment),supports:normalizedSupports},
  {...options,sourceNodeIds:identities,explicitAnchors});
 const nodeBySource=new Map(doc.nodes.map(n=>[n.meta.sourceNodeId,n.id]));
 if(graph.header?.accdbCoordinateReconciliation)(doc.importWarnings??=[]).push('ACCDB loop-closure coordinates were reconciled; review original and adjusted positions before analysis.');
 const rounded=components.filter(c=>c.rawAttributes?.['ACCDB-BEND-RADIUS-BASIS']==='BOUNDED_SOURCE_TAKEOUT_ROUNDING');
 if(rounded.length)(doc.importWarnings??=[]).push(rounded.length+' source bends have bounded takeout rounding adjustments. Review nominal and effective radii before analysis.');
 for(const [aid,source] of identities)explicitAnchors.set(aid,nodeBySource.get(source));
 for(const message of skipped){(doc.importWarnings??=[]).push(message);(doc.exchangeRestraintIssues??=[]).push(message);}
 fitSourceNodeElbows(doc,elbows,nodeBySource,explicitAnchors,graph.units);
 doc.history={past:[],future:[]};doc.activeNodeId=doc.nodes.at(-1)?.id??null;
 doc.selectedSegmentId=doc.segments[0]?.id??null;doc.selectedNodeId=null;
 doc.sourceMap=captureIsoSourceMap(graph,doc,scale,explicitAnchors);
 // Never fall back to coordinate-only identities when two source nodes coincide.
 for(const a of graph.anchors){
  const id=explicitAnchors.get(a.id),n=doc.nodes.find(n=>n.id===id),pt=readPt(a.point??a.coords,scale);
  if(!n||!pt||distance([n.x,n.y,n.z],pt)>.00001)delete doc.sourceMap.anchors[a.id];
  else doc.sourceMap.anchors[a.id]=id;
 }
 return doc;
}
