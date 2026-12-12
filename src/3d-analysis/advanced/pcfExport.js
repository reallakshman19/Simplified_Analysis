import { finitePoint } from '../view/vectorMath.js';
// Prepare the existing Sketcher adapter's graph for the existing engineering PCF route.
// Never substitute OD for nominal bore. Missing DN remains missing and is reported.
export function nominalNps(value){
 if(typeof value==='number')return Number.isFinite(value)&&value>0?value:null;
 if(typeof value!=='string')return null;
 const t=value.trim();if(!t)return null;
 const m=/^(?:(\d+)[ -])?(\d+)\/(\d+)$/.exec(t);
 if(m){const den=Number(m[3]);const n=den>0?Number(m[1]??0)+Number(m[2])/den:0;return n>0?n:null;}
 const n=Number(t);return Number.isFinite(n)&&n>0?n:null;
}
export function preparePcfGraph(graph, resolveDn) {
 const issues=[],invalidEndpoints=[],nodes=structuredClone(graph.nodes),segments=structuredClone(graph.segments);
 const connected=new Set();
 for(const s of segments){
  const p=s.properties??(s.properties={});
  const explicit=p.pipe?.dn_mm??p.dn_mm??p.bore;
  const nps=p.pipe?.nps??p.nps;
  const dn=Number.isFinite(explicit)&&explicit>0?explicit:nominalNps(nps)!==null?resolveDn(nominalNps(nps)):null;
  if(Number.isFinite(dn)&&dn>0)p.bore=dn;else {delete p.bore;issues.push(`${s.id}: nominal bore unavailable; PCF bore is unspecified.`);}
  if(!finitePoint(nodes[s.startNode]?.pos)||!finitePoint(nodes[s.endNode]?.pos)){invalidEndpoints.push(s.id);issues.push(`${s.id}: invalid endpoint; PCF cannot represent it without inventing coordinates.`);}
  connected.add(s.startNode);connected.add(s.endNode);
 }
 for(const [id,n] of Object.entries(nodes)){
  if(!connected.has(id))issues.push(`${id}: disconnected; use the native project file for full data.`);
  if(n.nozzle||n.imposedMovement_in)issues.push(`${id}: specialist settings require native project custody.`);
 }
 return {nodes,segments,issues,invalidEndpoints};
}
export function exportWarnings(state){
 const notices=['PCF is a centreline exchange. Engineering PCF adds app-specific metadata; other readers may drop it. Keep the native 3D Calc project for full analysis settings.'];
 if(Object.values(state.nodes??{}).some(n=>n?.nozzle||n?.imposedMovement_in))notices.push('Nozzle checks and imposed anchor movements are not fully represented by this export.');
 if((state.segments??[]).some(s=>['ELBOW','TEE','BEND','FITTING_LEG','BRANCH'].includes(String(s?.compType??s?.type).toUpperCase())))notices.push('Junction legs may be exported as centreline idealizations, not physical fitting tangent geometry.');
 return notices;
}
/** The native serializer cannot represent orphan nodes or invalid endpoints.
 * Preserve the original model, export its representable portion with a visible loss report.
 */
export function representablePcfGraph(prepared){
 const invalid=new Set(prepared.invalidEndpoints),segments=prepared.segments.filter(s=>!invalid.has(s.id));
 const connected=new Set(segments.flatMap(s=>[s.startNode,s.endNode]));
 const nodes=Object.fromEntries(Object.entries(prepared.nodes).filter(([id])=>connected.has(id)));
 return {nodes,segments,issues:prepared.issues,omittedMembers:prepared.segments.length-segments.length,omittedNodes:Object.keys(prepared.nodes).length-Object.keys(nodes).length};
}
