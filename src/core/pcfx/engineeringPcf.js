import {captureCalculation} from '../solvers/calculationRevision.js';
import {canonicalToPcfComponents} from '../geometry/adapters/canonicalToPcfComponents.js';
import {pcfToCanonicalGeometry} from '../geometry/adapters/pcfToCanonicalGeometry.js';
import {validateCanonicalGeometry} from '../geometry/validateCanonicalGeometry.js';
import {serializePcf} from '../../pcf/pcfSerializer.js';
import {parsePcf} from '../../pcf/pcfParser.js';
const TAG='SA-ENGINEERING-V1',enc=v=>encodeURIComponent(JSON.stringify(v)),dec=v=>JSON.parse(decodeURIComponent(v));
// Opt-in app-specific metadata on conservative PCF centerline rows. PCFX is the full fidelity format.
export function exportEngineeringPcf(geometry){
 if(geometry.unit!=='mm')throw Error('Engineering PCF requires mm.');
 const nodes=new Map(geometry.nodes.map(n=>[n.id,n]));
 const {nodes:ignoredNodes,segments:ignoredSegments,...root}=geometry;
 const manifestOf=(ns,ss)=>captureCalculation({nodes:ns.map(n=>n.id).sort(),segments:ss.map(s=>[s.id,s.startNodeId,s.endNodeId]).sort((a,b)=>String(a[0]).localeCompare(String(b[0])))}).revision;
 const manifest=manifestOf(geometry.nodes,geometry.segments);
 const components=geometry.segments.map((s,index)=>{
  const a=nodes.get(s.startNodeId),b=nodes.get(s.endNodeId);if(!a||!b)throw Error('Missing endpoint '+s.id);
  const c=canonicalToPcfComponents({...geometry,nodes:[a,b],segments:[{...s,sourceComponentUid:undefined}]})[0];
  const type=['PIPE','VALVE','FLANGE','REDUCER'].includes(s.type)?s.type:'PIPE';
  const nodeMeta=n=>{const {x,y,z,...rest}=n;return rest;};
  const {startNodeId,endNodeId,...data}=s;
  return {...c,id:s.id,type,attributes:{...c.attributes,[TAG]:enc({segment:data,start:nodeMeta(a),end:nodeMeta(b),manifest,...(index===0?{root}:{} )})}};
 });
 const connected=new Set(geometry.segments.flatMap(s=>[s.startNodeId,s.endNodeId]));
 if(geometry.nodes.some(n=>!connected.has(n.id)))throw Error('Use PCFX to retain disconnected nodes.');
 return serializePcf(components);
}
export function importEngineeringPcf(text){
 const components=parsePcf(text).filter(c=>c.type!=='MESSAGE-SQUARE'||c.points?.length||c.coOrds||c.centrePoint||c.branch1Point||c.branch2Point||c.branch3Point);
 if(!components.some(c=>c.attributes?.[TAG]))return {geometry:pcfToCanonicalGeometry(components),extension:false,warnings:['Ordinary PCF: app-only mechanical settings may be missing.']};
 if(!components.every(c=>c.attributes?.[TAG]&&c.points?.length===2))throw Error('Incomplete engineering PCF extension; use ordinary PCF or PCFX.');
 const nodes=new Map(),segments=[],ids=new Set();let root=null,manifest=null,manifestRows=0;
 for(const c of components){
  const d=dec(c.attributes[TAG]);if(d.manifest){manifestRows++;if(manifest&&manifest!==d.manifest)throw Error('Engineering PCF manifest mismatch');manifest=d.manifest;if(d.root){if(root)throw Error('Duplicate engineering PCF root');root=d.root;}}
  const add=(n,p)=>{if(typeof n?.id!=='string'||!n.id||![p.x,p.y,p.z].every(Number.isFinite))throw Error('Invalid engineering PCF node');const value={...n,x:p.x,y:p.y,z:p.z};const old=nodes.get(n.id);if(old&&JSON.stringify(old)!==JSON.stringify(value))throw Error('Inconsistent node metadata or coordinates: '+n.id);nodes.set(n.id,value);return n.id;};
  const a=add(d.start,c.points[0]),b=add(d.end,c.points[1]);
  if(!d.segment?.id||ids.has(d.segment.id))throw Error('Duplicate or missing engineering segment ID');ids.add(d.segment.id);
  segments.push({...d.segment,startNodeId:a,endNodeId:b,length:Math.hypot(c.points[1].x-c.points[0].x,c.points[1].y-c.points[0].y,c.points[1].z-c.points[0].z)});
 }
 const geometry={schemaVersion:'canonical-geometry-v1',source:'engineering-pcf',...root,unit:'mm',nodes:[...nodes.values()],segments};
 if(root&&!Object.hasOwn(root,'source'))delete geometry.source;
 if(manifest){const actual=captureCalculation({nodes:geometry.nodes.map(n=>n.id).sort(),segments:segments.map(s=>[s.id,s.startNodeId,s.endNodeId]).sort((a,b)=>String(a[0]).localeCompare(String(b[0])))}).revision;if(manifestRows!==components.length||!root||actual!==manifest)throw Error('Engineering PCF member or connectivity manifest mismatch');}
 const v=validateCanonicalGeometry(geometry);if(!v.ok)throw Error('Invalid engineering PCF geometry: '+v.errors.map(x=>x.message).join('; '));geometry.valid=v.ok;geometry.diagnostics=[...(root?.diagnostics??[]),...v.diagnostics];geometry.summary={...root?.summary,...v.summary};
 return {geometry,extension:true,warnings:['SA-ENGINEERING-V1 is app-specific; other PCF consumers may discard it. Junction fittings are centerline idealizations.']};
}
