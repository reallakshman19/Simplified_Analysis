import { ciiNodeId } from './isoCiiNodeIdentity.js';
import { isIsoNodeUnrestrained } from './isoFittingFitters.js';
import { pushIsoHistory } from './isoRouteModel.js';
import { restoreGeneratedElbowMass } from './isoDryMassAuthority.js';
import { computeElbowArcMeta, externalFittingMaterial, resolveComponentOdWall,extractExternalProcessMeta } from './isoUxmlAttrHelper.js';
import {ciiFarTangentWitness,validateCiiFarCarrier} from './cii14/ciiFarTangentReview.js';
import { isoCornerStatus } from './isoCornerReview.js';

// Only used to initialize the editable preview. Never apply it silently on import.
export const ISO_REVIEW_TOLERANCE_MM = 7;
export const ISO_ELBOW_REPAIR_TOLERANCE_MM = 0.01;
export const ISO_ELBOW_REPAIR_ATTRIBUTE = 'PIPETOOLS-ELBOW-TOLERANCE-MM';
const FLOOR_MM = 0.002;
const fail = error => ({ok:false,error});
const xyz = n => [n.x,n.y,n.z];
const point = (p,scale) => {
  const a = Array.isArray(p) ? p : p && xyz(p);
  return a?.length===3 && a.every(Number.isFinite) ? a.map(v=>v*scale) : null;
};
const delta = (a,b) => a.map((v,i)=>v-b[i]);
const length = a => Math.hypot(...a);
const distance = (a,b) => length(delta(a,b));
const dot = (a,b) => a.reduce((sum,v,i)=>sum+v*b[i],0);
const along = (a,u,L) => a.map((v,i)=>v+u[i]*L);
const rounded = value => Number(value.toFixed(3));
const asTolerance = raw => typeof raw==='string' && !raw.trim() || raw==null ? NaN : Number(raw);
const validTolerance = n => Number.isFinite(n) && n>=0 && n<=500;

export function fitImportedIsoElbow(doc,graph,component,scale,rawTolerance,options={}) {
  const tolerance = asTolerance(rawTolerance);
  if (!validTolerance(tolerance)) return fail('Enter an elbow tolerance from 0 to 500 mm.');
  const anchors = new Map(graph.anchors.map(anchor=>[anchor.id,anchor]));
  const ports = new Map((component.anchorIds ?? []).map(id=>[anchors.get(id)?.role,point(anchors.get(id)?.point,scale)]));
  const cp=ports.get('CP'), ep1=ports.get('EP1'), ep2=ports.get('EP2');
  if (!cp || !ep1 || !ep2) return fail('Source elbow needs a corner and two tangent ports.');
  const centerKey=component.anchorIds.map(id=>anchors.get(id)).find(a=>a?.role==='CP')?.meta?.psiStationId;
  const sourceBendId = centerKey ? 'psi:'+centerKey : ciiNodeId(component, 'CP');
  const corners = doc.nodes.filter(node=>(!sourceBendId || node.meta?.sourceNodeId === sourceBendId) && distance(xyz(node),cp)<=FLOOR_MM);
  if (corners.length!==1 || !isIsoNodeUnrestrained(corners[0])) return fail('The source corner is ambiguous or carries a restraint.');
  const [corner]=corners, center=xyz(corner);
  const far=ciiFarTangentWitness(doc,graph,component,corner,options);
  if (corner.meta?.equipmentLoads?.length || corner.meta?.loads || corner.meta?.movement || corner.meta?.nodeName ||
      corner.meta?.equipmentJoint || corner.meta?.flangeJoint || doc.caseInputs?.OPE2?.nodeOverrides?.[corner.id] || !far&&graph.supports.some(support=>{
    const at=point(anchors.get(support.supportAnchorId)?.point,scale);
    return at && distance(at,center)<=FLOOR_MM;
  })) return fail('The source corner has a node name, support, equipment or case-specific input that needs review.');
  const members=doc.segments.filter(s=>s.startNodeId===corner.id || s.endNodeId===corner.id);
  if (isoCornerStatus(corner,members,new Map(doc.nodes.map(node=>[node.id,node])))==='kept') {
    return fail('Reopen the saved corner decision before fitting this elbow.');
  }
  if (members.length!==2 || members.some(s=>s.type!=='PIPE' || s.meta?.arc || s.meta?.rigid || s.meta?.manualLock)) {
    return fail('Select a source corner between two editable straight pipes.');
  }
  const rays=members.map(seg=>{
    const atStart=seg.startNodeId===corner.id;
    const other=doc.nodes.find(node=>node.id===(atStart?seg.endNodeId:seg.startNodeId));
    const vector=other && delta(xyz(other),center), span=vector?length(vector):0;
    return { seg,atStart,other,span,u:span>FLOOR_MM?vector.map(v=>v/span):null };
  });
  if (rays.some(ray=>!ray.u)) return fail('A source leg has no usable axis.');
  const portsOnRays=[ep1,ep2].map(port=>{
    const offset=delta(port,center), takeout=length(offset);
    const candidates=rays.filter(({u})=>dot(offset,u)>0 && distance(port,along(center,u,takeout))<=FLOOR_MM);
    return candidates.length===1?{...candidates[0],takeout}:null;
  });
  if (portsOnRays.some(ray=>!ray) || portsOnRays[0].seg===portsOnRays[1].seg) return fail('Source ports do not identify the two pipe axes.');
  if(far&&!validateCiiFarCarrier(graph,component,portsOnRays))return fail('Original incoming/far carrier ownership is ambiguous.');
  const detail=portsOnRays.map(ray=>`${ray.seg.id} ${rounded(ray.span)} mm / C2E ${rounded(ray.takeout)} mm`).join(' · ');
  const eps=1e-8;
  if (portsOnRays.some(ray=>ray.span+eps<ray.takeout-tolerance)) return fail(detail+' · Leg shortfall exceeds tolerance.');
  const ends=portsOnRays.map(ray=>Math.abs(ray.span-ray.takeout)<=tolerance+eps);
  if(far&&ends[1])return fail('Far support tangent already occupied; station cannot be merged.');
  const snapped=portsOnRays.filter((_,i)=>ends[i]);
  const cut=snapped[0]?.span ?? portsOnRays[0].takeout;
  if (portsOnRays.some((ray,i)=>Math.abs(cut-ray.takeout)>tolerance+eps ||
    (ends[i] ? Math.abs(ray.span-cut)>eps : ray.span-cut<=FLOOR_MM))) return fail(detail+' · No common circular tangent within tolerance.');
  if (portsOnRays.some((ray,i)=>ends[i] && (!ray.seg.meta?.sourceComponentId || !ray.seg.meta?.sourceSegmentId))) {
    return fail(detail+' · A consumed span must be traceable to its source.');
  }
  const nextNodes=doc.nodes.filter(n=>n.id!==corner.id);
  let nextNodeSeq=doc.nextNodeSeq;
  const tangentNodes=portsOnRays.map((ray,i)=>{
    if (ends[i]) return ray.other;
    const [x,y,z]=along(center,ray.u,cut);
    const node=far&&i===1?{...corner,x,y,z,meta:{...corner.meta,fittingKind:'ELBOW_PORT',ciiReviewedFarTangent:{element:far.element,originalCorner:center}}}:{id:'N'+nextNodeSeq++,x,y,z,meta:{fittingKind:'ELBOW_PORT'}};
    nextNodes.push(node);
    return node;
  });
  const arc=computeElbowArcMeta(xyz(tangentNodes[0]),center,xyz(tangentNodes[1]),cut);
  if (!arc.arc) return fail(detail+' · The source tangent ports do not form an arc.');
  if(far&&(Math.abs(arc.bendRadiusMm-far.sourceRadiusMm)>1e-6||distance(xyz(tangentNodes[1]),ep2)>FLOOR_MM))return fail('Protected support requires its exact original far tangent and radius.');
  const nextSegments=doc.segments.filter(seg=>!portsOnRays.some((ray,i)=>ends[i] && ray.seg.id===seg.id)).map(seg=>{
    const i=portsOnRays.findIndex(ray=>ray.seg.id===seg.id);
    return i<0 ? seg : {...seg,[portsOnRays[i].atStart?'startNodeId':'endNodeId']:tangentNodes[i].id};
  });
  const incoming=portsOnRays[0].seg, source=resolveComponentOdWall(component), raw=component.rawAttributes ?? {};
  const diameter=incoming.diameter ?? source.od ?? null;
  const thickness=incoming.meta?.sectionUnavailable || raw['WALL-SPEC-UNAVAILABLE'] ? null : incoming.thickness ?? source.wall ?? null;
  const {sourceComponentId,sourceSegmentId,arc:oldArc,bendFactorMethod,bendPressureCorrection,...meta}=incoming.meta ?? {};
  const installedMass=raw['PIPETOOLS-COMPONENT-MASS-KG']??component.derived?.dimensions?.weightKg;
  if (raw['CATALOGUE-RECORD-ID'] || Number.isFinite(installedMass) && installedMass>=0) {
    delete meta.massKgPerM;
    delete meta.weightKg;
    delete meta.massKg;
    if (Number.isFinite(installedMass) && installedMass>=0) meta.massKg=installedMass;
  }
  if (Math.abs(arc.arc.sweepRad-Math.PI/2)>1e-6) delete arc.bendFactorMethod;
  const bendId=`S${doc.nextSegSeq}`;
  const absorbedSourceEnds=snapped.map(({seg,other})=>({componentId:seg.meta.sourceComponentId,
    segmentId:seg.meta.sourceSegmentId,nodeId:other.id}));
  const fittingMaterial=externalFittingMaterial(component);
  nextSegments.push({id:bendId,type:'ELBOW',startNodeId:tangentNodes[0].id,endNodeId:tangentNodes[1].id,diameter,thickness,
    material:fittingMaterial?fittingMaterial.material:incoming.material,
    meta:{...restoreGeneratedElbowMass(meta,extractExternalProcessMeta(component).meta,component),...fittingMaterial?.meta,...arc,sourceComponentId:component.id,sourceSegmentId:null,sourceLineRef:component.pipelineRef,absorbedSourceEnds,
      ...(raw['PIPETOOLS-LINE-NO']?{lineNo:raw['PIPETOOLS-LINE-NO']}:{}),
      ...(raw['PIPETOOLS-BULK-ELBOW-RATIO']?{bulkTopologyRatio:Number(raw['PIPETOOLS-BULK-ELBOW-RATIO'])}:{}),
      ...(raw['BEND-FACTOR-METHOD']?{bendFactorMethod:raw['BEND-FACTOR-METHOD']}:{}),
      ...(raw['BEND-PRESSURE-CORRECTION']?{bendPressureCorrection:raw['BEND-PRESSURE-CORRECTION']}:{}),
      pipe:{od_mm:diameter,wall_mm:thickness},od_mm:diameter,wall_mm:thickness,c2eMm:cut,
      sectionUnavailable:thickness==null,catalogFittingBasis:'SOURCE_BEND_C2E',catalogRowId:raw['CATALOGUE-RECORD-ID'] ?? null}});
  const farReceipt=far?{...far,recordId:component.id,nodeId:corner.id,originalCorner:center,farTangent:xyz(tangentNodes[1]),authority:'EXPLICIT_NATIVE_FAR_TANGENT_REVIEW_ONLY'}:null;
  const radiusText=' · radius '+rounded(Number(raw['BEND-RADIUS-MM']??arc.bendRadiusMm))+' → '+rounded(arc.bendRadiusMm)+' mm';
  return {ok:true,farReceipt,detail:detail+(snapped.length?' · Reuse '+snapped.map(ray=>ray.other.id).join(', '):' · Trim both legs')+radiusText+(far?' · station '+far.station+' support: '+center.join(' / ')+' → '+xyz(tangentNodes[1]).join(' / ')+' mm':''),
    doc:{...doc,nodes:nextNodes,segments:nextSegments,nextNodeSeq,nextSegSeq:doc.nextSegSeq+1,
      activeNodeId:tangentNodes[1].id,selectedNodeId:null,selectedSegmentId:bendId}};
}

export function sourceElbowTopologyKey(doc) {
  return JSON.stringify([doc.nodes.map(n=>[n.id,...xyz(n)]),doc.segments.map(s=>[s.id,s.type,s.startNodeId,s.endNodeId,s.meta?.arc])]);
}

export function includeIsoInsertedElbows(graph,insertedElbows) {
  if (!insertedElbows?.length) return graph;
  return {...graph,
    components:[...graph.components,...insertedElbows.map(record=>record.component)],
    anchors:[...graph.anchors,...insertedElbows.flatMap(record=>record.anchors)]};
}

export function planIsoSourceElbowRepairs(doc,rawTolerance,selectedIds=null,options={}) {
  const tolerance=asTolerance(rawTolerance);
  if (!validTolerance(tolerance)) return fail('Enter an elbow tolerance from 0 to 500 mm.');
  const source=doc.sourceMap, baseline=doc.sourceTopologyBaseline ?? source;
  if (!source?.graph) return fail('Open an imported sketch with source elbow records.');
  if (sourceElbowTopologyKey(doc)!==sourceElbowTopologyKey(baseline)) return fail('Source topology changed after import. Repair elbows before other geometry edits.');
  const candidates=source.graph.components.filter(component=>component.type==='ELBOW' && !component.segmentIds?.length &&
    doc.importWarnings?.some(message=>message.startsWith(component.id+':') && message.endsWith('Source corner retained.')));
  const selected=selectedIds && new Set(selectedIds);
  const results=[], repairs={...baseline.repairs},farReceipts=[];
  let live=doc, original={...doc,nodes:baseline.nodes,segments:baseline.segments};
  for (const component of candidates) {
    if (selected && !selected.has(component.id)) continue;
    const candidate=fitImportedIsoElbow(live,source.graph,component,source.scale,tolerance,options);
    const baseFit=candidate.ok && fitImportedIsoElbow(original,source.graph,component,source.scale,tolerance,options);
    if (!candidate.ok || !baseFit?.ok) { results.push({id:component.id,error:candidate.error ?? baseFit.error}); continue; }
    live=candidate.doc;
    original=baseFit.doc;
    repairs[component.id]=tolerance;
    if(candidate.farReceipt)farReceipts.push(candidate.farReceipt);
    results.push({id:component.id,detail:candidate.detail,farReceipt:candidate.farReceipt});
  }
  const fixed=results.filter(result=>!result.error);
  if (!fixed.length) return { ...fail(results.length?'No selected source elbow fits within tolerance.':'No unresolved source elbows found.'),results };
  const anchors={...baseline.anchors};
  for (const anchor of source.graph.anchors) {
    const p=point(anchor.point,source.scale);
    if (!p) continue;
    const matches=original.nodes.filter(n=>distance(xyz(n),p)<=FLOOR_MM);
    if (matches.length===1) anchors[anchor.id]=matches[0].id;
    else if (!original.nodes.some(n=>n.id===anchors[anchor.id])) delete anchors[anchor.id];
  }
  return {ok:true,results,doc:{...live,history:pushIsoHistory(doc).history,
    ...(farReceipts.length?{cii14SourceReview:{...doc.cii14SourceReview,farTangentReviews:[...(doc.cii14SourceReview.farTangentReviews??[]),...farReceipts]}}:{}),
    importWarnings:doc.importWarnings.filter(message=>!fixed.some(({id})=>message.startsWith(id+':') && message.endsWith('Source corner retained.'))),
    sourceTopologyBaseline:{...(baseline.insertedElbows?{insertedElbows:baseline.insertedElbows}:{}),
      nodes:original.nodes,segments:original.segments,anchors,repairs}}};
}
