/** Source identity for external UXML. Editor-only subdivision is not a physical component. */
import {findSourceVirtualStations,collapseSourceVirtualStations,appendSourceVirtualStations} from './isoSourceVirtualStation.js';
import {findIsoSourcePipeSplits,collapseIsoSourcePipeSplits,applyIsoSourcePipeSplits} from './isoSourcePipeSplit.js';
import {collectSourcePropertyEdits,applySourcePropertyEdits} from './isoSourceProperties.js';
import {reconcilePhysicalSourceGeometry} from './isoSourceGeometryEdit.js';
import {sourceRestNodeDelta,writeSourceRestMapping} from './isoSourceRestMapping.js';
import {includeIsoInsertedElbows,ISO_ELBOW_REPAIR_ATTRIBUTE} from './isoSourceElbowRepair.js';
import {projectIsoSourcePipeReplacements} from './isoSourcePipeReplacement.js';
const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const xyz = n => [n.x, n.y, n.z];
const coords = a => Array.isArray(a.point) ? a.point : [a.point?.x, a.point?.y, a.point?.z];
const close = (a, b) => Math.hypot(...a.map((v,i) => v-b[i])) <= 0.01;
const byId = items => new Map(items.map(x => [x.id,x]));
const nodeData = n => {
  const { nodeName, isoCornerDecision, sourceBranchCatalog, ...meta } = n.meta ?? {};
  return { restraint:n.restraint, meta };
};
const sets = items => new Set(items.map(x=>x.id));

/** Keep structured records, not the original XML bytes; baseline is outside edit history. */
export function captureIsoSourceMap(graph, doc, scale, explicitAnchors = new Map()) {
  const buckets = new Map();
  for (const n of doc.nodes) {
    const k = xyz(n).map(v => Math.round(v * 100)).join(',');
    const list = buckets.get(k) ?? [];
    list.push(n); buckets.set(k,list);
  }
  const bindings = {};
  const liveById=byId(doc.nodes);
  for (const a of graph.anchors) {
    const pt = coords(a).map(v=>v*scale);
    const declared=liveById.get(explicitAnchors.get(a.id));
    if(declared&&close(xyz(declared),pt)){bindings[a.id]=declared.id;continue;}
    if (explicitAnchors.has(a.id)) continue; // A consumed corner must not bind to a coincident neighbor.
    const candidates = buckets.get(pt.map(v=>Math.round(v*100)).join(',')) ?? [];
    const exact = candidates.filter(n=>close(xyz(n),pt));
    if (exact.length === 1) bindings[a.id] = exact[0].id;
  }
  return { graph:structuredClone(graph), scale, anchors:bindings,
    nodes:structuredClone(doc.nodes), segments:structuredClone(doc.segments) };
}

export function assertIsoSourceCanRegenerate(doc,source) {
  if (!doc.sourceMap) return;
  if (source?.replacementError) throw Error('Cannot preserve the imported connections for converted piece '+source.replacementError+'.');
  if (doc.exchangeRestraintIssues?.length) {
    throw Error('UXML_SUPPORT_UNRESOLVED: Regenerating geometry would discard these source restraints: '+doc.exchangeRestraintIssues.join(' '));
  }
  if ([doc.nodes,doc.sourceMap.nodes].some(nodes=>nodes.some(node=>node.meta?.isoSupport?.sourceSupportId))) {
    throw Error('UXML_SUPPORT_UNRESOLVED: The geometry changes cannot preserve the mapped source support identities.');
  }
  const repairs=doc.sourceTopologyBaseline?.repairs;
  if (source?.lossIds?.length && (doc.sourceTopologyBaseline?.insertedElbows?.length || Object.keys(repairs ?? {}).length || doc.sourceMap.graph.components.some(c=>
    Object.hasOwn(c.rawAttributes ?? {},ISO_ELBOW_REPAIR_ATTRIBUTE)))) {
    throw Error('UXML_TOPOLOGY_UNRESOLVED: The geometry changes cannot preserve the repaired source elbows.');
  }
}

/**
 * Source-backed export for unchanged topology, safe straight endpoint movements and appends.
 * Unsupported edits are not replayed: caller emits editable regenerated geometry with a loss receipt.
 */
export function isoSourceBaseline(doc) {
  const baseline=doc.sourceTopologyBaseline;
  return baseline && doc.sourceMap ? {...doc.sourceMap,...baseline,
    graph:includeIsoInsertedElbows(doc.sourceMap.graph,baseline.insertedElbows)} : doc.sourceMap;
}

export function reconcileIsoSource(doc, generate) {
  const {source,errorId}=projectIsoSourcePipeReplacements(isoSourceBaseline(doc),doc);
  if (errorId) return {replacementError:errorId};
  if (!source?.graph) return null;
  // A component-anchor graph has no original segment records to replay geometric edits against.
  // Refuse an unqualified topology edit rather than emit a mixed graph that cannot be re-imported.
  if(source.graph.components.some(c=>Object.hasOwn(c.rawAttributes??{},'ENGINEERING-TOPOLOGY'))&&
     (!equal(source.nodes.map(n=>[n.id,...xyz(n)]),doc.nodes.map(n=>[n.id,...xyz(n)]))||
      !equal(source.segments.map(s=>[s.id,s.startNodeId,s.endNodeId,s.type]),doc.segments.map(s=>[s.id,s.startNodeId,s.endNodeId,s.type])))){
    throw Error('UXML_SOURCE_TOPOLOGY: edited component-anchor geometry cannot yet be exported without losing source node identity.');
  }
  const stations=findSourceVirtualStations(source,doc);
  if(stations.length){
    const collapsed=collapseSourceVirtualStations(doc,stations);
    const r=reconcileIsoSource(collapsed,generate);
    if(r?.graph){const graph=appendSourceVirtualStations(r.graph,stations,doc,generate,source.scale);if(graph)return {graph};}
    return {lossIds:stations.map(x=>x.old.id)};
  }
  const splits=findIsoSourcePipeSplits(source,doc);
  if(splits.length){
    const collapsed=collapseIsoSourcePipeSplits(doc,splits);
    const result=reconcileIsoSource(collapsed,generate);
    if(result?.graph){const graph=applyIsoSourcePipeSplits(result.graph,splits);if(graph)return {graph};}
    return {lossIds:splits.map(x=>x.old.id)};
  }
  const baseNodes = byId(source.nodes), currentNodes = byId(doc.nodes);
  const baseSegs = byId(source.segments);
  const moved = new Set(), failures = [];
  const supportEdits = [];
  for (const old of source.nodes) {
    const cur = currentNodes.get(old.id);
    if (!cur) { failures.push(old.id); continue; }
    if (!equal(nodeData(old),nodeData(cur))) {
      if (cur.meta?.isoSupport?.sourceSupportId && equal(nodeData(sourceRestNodeDelta(old)),nodeData(sourceRestNodeDelta(cur)))) {
        supportEdits.push(cur);
      } else failures.push(old.id);
    }
    if (!equal(xyz(old),xyz(cur))) moved.add(old.id);
  }
  const geometry=reconcilePhysicalSourceGeometry(source,doc,moved);
  const nameChanges=new Map(source.nodes.filter(old=>currentNodes.has(old.id) && old.meta?.nodeName!==currentNodes.get(old.id).meta?.nodeName)
    .map(old=>[old.id,currentNodes.get(old.id).meta?.nodeName]));
  const mapped=new Set();
  for (const anchor of geometry.graph?.anchors ?? []) {
    const id=source.anchors[anchor.id];
    if (!nameChanges.has(id)) continue;
    const meta={...anchor.meta};
    const name=nameChanges.get(id);
    if (name) meta.nodeName=name;
    else delete meta.nodeName;
    anchor.meta=meta;
    mapped.add(id);
  }
  failures.push(...[...nameChanges.keys()].filter(id=>!mapped.has(id)));
  failures.push(...geometry.lossIds);
  if(failures.length) return {lossIds:[...new Set(failures)]};
  const property=collectSourcePropertyEdits(source,geometry.doc); failures.push(...property.lossIds);
  if(failures.length) return {lossIds:[...new Set(failures)]};
  const graph=geometry.graph;
  for (const component of graph.components) {
    if (Object.hasOwn(source.repairs ?? {},component.id)) {
      component.rawAttributes={...component.rawAttributes,[ISO_ELBOW_REPAIR_ATTRIBUTE]:source.repairs[component.id]};
    }
  }
  for (const node of supportEdits) if (!writeSourceRestMapping(graph,node)) failures.push(node.meta.isoSupport.sourceSupportId);
  if (failures.length) return {lossIds:failures};
  applySourcePropertyEdits(graph,property.edits);
  const additions=doc.segments.filter(s=>!baseSegs.has(s.id));
  const newNodes=doc.nodes.filter(n=>!baseNodes.has(n.id));
  if (!additions.length && !newNodes.length) return { graph };
  if (!additions.length) return {lossIds:newNodes.map(n=>n.id)};
  // Appending generated records is qualified for the canonical MM/C/kPa profile only.
  if (source.scale!==1 || String(graph.units.temperature).toUpperCase()!=='C' ||
      String(graph.units.pressure).toLowerCase()!=='kpa' || additions.some(s=>s.type!=='PIPE')) return {lossIds:additions.map(s=>s.id)};
  const newIds=sets(newNodes);
  const endpoints=new Set(additions.flatMap(s=>[s.startNodeId,s.endNodeId]));
  const nodes=doc.nodes.filter(n=>endpoints.has(n.id)).map(n=>newIds.has(n.id)?n:{...n,restraint:'FREE',meta:{nodeName:n.meta?.nodeName}});
  const extra=generate({...doc, sourceMap:null,nodes,segments:additions});
  // Prefix generated identities against collisions with original IDs.
  const remap=new Map(), used=new Set(['components','anchors','ports','segments','supports'].flatMap(k=>graph[k].map(x=>x.id)));
  let prefix='ISO-EDIT:';
  while(extra.components.some(x=>used.has(prefix+x.id))) prefix='ISO-EDIT:'+prefix;
  for (const key of ['components','anchors','ports','segments','supports']) {
    for (const x of extra[key]) remap.set(x.id,prefix+x.id);
  }
  const rename = v => Array.isArray(v)?v.map(rename):v&&typeof v==='object'?Object.fromEntries(Object.entries(v).map(([k,x])=>[k,rename(x)])):typeof v==='string'&&remap.has(v)?remap.get(v):v;
  for (const key of ['components','anchors','ports','segments','supports']) graph[key].push(...extra[key].map(rename));
  return { graph };
}
