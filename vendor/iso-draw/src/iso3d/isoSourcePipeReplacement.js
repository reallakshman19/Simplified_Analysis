import { isoSourceAxisStation, updateIsoSourceSupportAttachment } from './isoSourceGeometryEdit.js';
import { clearUnusedElbowPorts, replaceIsoPieceSection } from './isoStraightPipeReplacement.js';
import { isoPieceRating } from './isoDesignations.js';

const xyz = p => Array.isArray(p) ? p : [p?.x,p?.y,p?.z];
const point = (anchor,scale) => xyz(anchor?.point).map(v=>v*scale);
const close = (a,b) => Math.hypot(...a.map((v,i)=>v-b[i]))<=.01;
const touches = (seg,id) => seg.startNodeId===id || seg.endNodeId===id;
const byId = records => new Map(records.map(record=>[record.id,record]));
const fittingAttributes = /^(BEND-|CII-BEND-|CII-RIGID-|PIPETOOLS-(BULK-ELBOW-|MANUAL-(MASS|LENGTH)|COMPONENT-MASS|CUSTOM-RIGID|INSTALLED-LENGTH|ELBOW-REPAIR-)|CATALOGUE-)/;
const fittingKeys = ['WEIGHT','LENGTH','ANGLE','RIGID','SKEY','massKgPerM','catalogueWeightKgPerM','PREV_SEGMENT_ID','NEXT_SEGMENT_ID'];

function pipeAttributes(component,seg) {
  const d=component.derived??={}, raw=component.rawAttributes??={};
  for (const attrs of [raw,d.engineeringAttributes].filter(Boolean)) {
    for (const key of Object.keys(attrs)) if (fittingAttributes.test(key) || fittingKeys.includes(key)) delete attrs[key];
    if (Object.hasOwn(attrs,'CII-ELEMENT-TYPE')) attrs['CII-ELEMENT-TYPE']='PIPE';
    if (seg.meta.schedule) attrs.SCHEDULE=seg.meta.schedule;
    if (isoPieceRating(seg)) attrs.RATING=isoPieceRating(seg);
    if (seg.meta.sectionBasis) attrs['PIPETOOLS-SECTION-BASIS']=seg.meta.sectionBasis;
    if (seg.thickness==null || seg.meta.sectionUnavailable) attrs['WALL-SPEC-UNAVAILABLE']=true;
  }
  component.normalized={...component.normalized,type:'PIPE',subtype:'',schedule:seg.meta.schedule??'',
    classRating:isoPieceRating(seg),endType:'',facing:''};
  const section={odMm:seg.diameter,wallThicknessMm:seg.thickness};
  d.engineeringGeometry=section;
  d.dimensions={...section,wallMm:seg.thickness};
  delete d.engineeringGeometryStatus;
  if (Object.hasOwn(component,'diameter')) component.diameter=seg.diameter;
  if (Object.hasOwn(component,'thickness')) component.thickness=seg.thickness;
}

// Import can shorten both straight legs to the tangent points while the source
// pipes still end at the design corner. Make those source axes physical once.
function trimCorner(context,component,original,ends,corner) {
  const {graph,scale,segments,nodes,anchors}=context;
  const cornerPoint=point(corner,scale);
  const trims=[];
  for (const [i,nodeId] of [original.startNodeId,original.endNodeId].entries()) {
    const neighbours=segments.filter(seg=>seg.id!==original.id && touches(seg,nodeId));
    if (!neighbours.length) continue;
    const leg=neighbours.length===1 && neighbours[0];
    const axis=leg?.type==='PIPE' && graph.segments.find(s=>s.id===leg.meta?.sourceSegmentId && s.type==='PIPE_AXIS');
    if (!axis) return false;
    const isEnd=leg.endNodeId===nodeId, key=isEnd?'endAnchorId':'startAnchorId';
    const at=graph.anchors.find(a=>a.id===axis[key]);
    if (anchors[at?.id]===nodeId) continue;
    const remote=graph.anchors.find(a=>a.id===axis[isEnd?'startAnchorId':'endAnchorId']);
    const tangent=xyz(nodes.get(nodeId));
    if (!at || !close(point(at,scale),cornerPoint) ||
      !isoSourceAxisStation(point(remote,scale),cornerPoint,tangent)) return false;
    trims.push({at,axis,isEnd,nodeId,fitAnchor:ends[i],tangent});
  }
  const retired=new Set([corner.id,...trims.map(item=>item.at.id)]);
  if (graph.anchors.some(a=>!retired.has(a.id) && close(point(a,scale),cornerPoint))) return false;
  for (const {at,axis,isEnd,nodeId,tangent} of trims) {
    const neighbour=graph.components.find(c=>c.id===axis.componentId);
    if (!neighbour || graph.components.some(c=>c.derived?.engineeringOutletHost?.hostComponentId===axis.componentId)) return false;
    const [x,y,z]=tangent.map(v=>v/scale);
    at.point={x,y,z};
    anchors[at.id]=nodeId;
    // A formerly shared design-corner CII node number has no valid tangent-node identity.
    for (const attrs of [neighbour.rawAttributes,neighbour.derived?.engineeringAttributes].filter(Boolean)) {
      delete attrs[isEnd?'CII-TO-NODE':'CII-FROM-NODE'];
    }
    const a=point(graph.anchors.find(anchor=>anchor.id===axis.startAnchorId),scale);
    const b=point(graph.anchors.find(anchor=>anchor.id===axis.endAnchorId),scale);
    const lengthMm=Math.hypot(...a.map((v,i)=>v-b[i]));
    if (!(lengthMm>.001) || String(axis.lengthUnit??graph.units.coordinates)!==String(graph.units.coordinates)) return false;
    axis.length=lengthMm/scale;
    for (const sup of graph.supports) {
      const host=sup.hostCandidates?.find(candidate=>candidate.segmentId===axis.id);
      if (!host) continue;
      const p=point(graph.anchors.find(anchor=>anchor.id===sup.supportAnchorId),scale);
      const r=isoSourceAxisStation(a,b,p);
      if (!r) return false;
      host.stationMm=r.station;
      if (host.confidence==='EXPLICIT_ENGINEERING' && !updateIsoSourceSupportAttachment(
        graph.components.find(c=>c.id===sup.componentId),r.station/r.length)) return false;
    }
  }
  const links = items => items.filter(link=>!(link.anchorIds??[]).some(id=>retired.has(id)));
  graph.topologyHints=links(graph.topologyHints??[]);
  for (const c of graph.components) if (c.derived?.engineeringTopologyLinks) {
    c.derived.engineeringTopologyLinks=links(c.derived.engineeringTopologyLinks);
  }
  component.derived??={};
  component.derived.engineeringTopologyLinks=[
    ...(component.derived.engineeringTopologyLinks??[]),
    ...trims.map(({at,fitAnchor})=>({anchorIds:[at.id,fitAnchor.id],metadata:{kind:'engineering-node'}})),
  ];
  for (const attrs of [component.rawAttributes,component.derived.engineeringAttributes].filter(Boolean)) {
    delete attrs['CII-FROM-NODE'];
    delete attrs['CII-TO-NODE'];
  }
  graph.anchors=graph.anchors.filter(anchor=>anchor.id!==corner.id);
  delete anchors[corner.id];
  return true;
}

function updateComponent(context,original,pipe) {
  const {graph,scale,segments,nodes,anchors}=context;
  const cid=original.meta.sourceComponentId;
  const c=graph.components.find(record=>record.id===cid);
  const axes=graph.segments.filter(s=>s.componentId===cid);
  if (!c || c.supportId || c.derived?.engineeringOutletHost || segments.filter(seg=>seg.meta?.sourceComponentId===cid).length!==1) return false;
  const anchorMap=byId(graph.anchors.filter(a=>c.anchorIds.includes(a.id)));
  const axis=axes.length===1 ? axes[0] : null;
  const selected=[original.startNodeId,original.endNodeId];
  const ends=selected.map(id=>[...anchorMap.values()].find(a=>anchors[a.id]===id && a.role!=='CP'));
  if (ends.some((a,i)=>!a || !close(point(a,scale),xyz(nodes.get(selected[i]))))) return false;
  const other=[...anchorMap.values()].filter(a=>!ends.includes(a));
  if (axis && ![axis.startAnchorId,axis.endAnchorId].every(id=>ends.some(a=>a.id===id))) return false;
  if (other.length || !axis) {
    if (original.type!=='ELBOW' || axes.length>1 || other.length!==1 || other[0].role!=='CP' ||
      !trimCorner(context,c,original,ends,other[0])) return false;
  }
  if (!axis && graph.segments.some(s=>s.id===pipe.meta.sourceSegmentId)) return false;
  const length = Math.hypot(...xyz(nodes.get(selected[0])).map((v,i)=>v-xyz(nodes.get(selected[1]))[i]))/scale;
  const record={...(axis??{id:pipe.meta.sourceSegmentId,componentId:cid,bore:c.bore,diagnostics:[]}),
    type:'PIPE_AXIS',startAnchorId:ends[0].id,endAnchorId:ends[1].id,length,lengthUnit:graph.units.coordinates};
  if (axis) Object.assign(axis,record); else graph.segments.push(record);
  Object.assign(c,{type:'PIPE',normalizedType:'PIPE',skey:'',anchorIds:ends.map(a=>a.id),segmentIds:[record.id]});
  for (const [i,a] of ends.entries()) Object.assign(a,{role:'EP'+(i+1),sourceField:'EP'+(i+1)});
  const oldPorts=graph.ports.filter(p=>p.componentId===cid);
  if (oldPorts.some(p=>!ends.some(a=>a.id===p.anchorId))) return false;
  const ports=ends.map((a,i)=>{
    const role='PIPE_END_'+(i+1), old=oldPorts.find(p=>p.anchorId===a.id);
    return {...(old??{id:cid+':'+role,componentId:cid,anchorId:a.id,bore:c.bore,connectsTo:'ENDPOINT',maxDegree:1,diagnostics:[]}),role};
  });
  graph.ports=[...graph.ports.filter(p=>p.componentId!==cid),...ports];
  c.portIds=ports.map(p=>p.id);
  pipeAttributes(c,pipe);
  return true;
}

export function projectIsoSourcePipeReplacements(source,doc) {
  const replacements=doc.segments.filter(seg=>seg.type==='PIPE' && seg.meta?.sourcePipeReplacement);
  if (!replacements.length || !source) return {source};
  const byPiece=byId(source.segments), graph=structuredClone(source.graph), anchors={...source.anchors};
  const sourcePieces=replacements.filter(pipe=>byPiece.has(pipe.id));
  const parents=new Set(sourcePieces.map(pipe=>pipe.meta.sourceComponentId));
  const unmatched=replacements.find(pipe=>!parents.has(pipe.meta.sourceComponentId));
  if (unmatched) return {errorId:unmatched.id};
  const context={graph,anchors,segments:source.segments,nodes:byId(source.nodes),scale:source.scale};
  const results=new Map(), affectedNodes=new Set(), repairs={...source.repairs};
  for (const pipe of sourcePieces) {
    const before=byPiece.get(pipe.id);
    if (!before || before.type!==pipe.meta.sourcePipeReplacement ||
      before.meta?.sourceComponentId!==pipe.meta.sourceComponentId) return {errorId:pipe.id};
    const section=replaceIsoPieceSection(before,true);
    if (!updateComponent(context,before,section)) return {errorId:pipe.id};
    delete repairs[before.meta.sourceComponentId];
    results.set(pipe.id,section);
    if (before.type==='ELBOW') for (const node of [pipe.startNodeId,pipe.endNodeId]) affectedNodes.add(node);
  }
  const segments=source.segments.map(seg=>results.get(seg.id)??seg);
  const nodes=clearUnusedElbowPorts(source.nodes,segments,affectedNodes);
  return {source:{...source,graph,anchors,nodes,segments,repairs}};
}
