/** Reconstructs connected 3D Iso docs from external piping-adapter/v1 (CEG) UXML topologies. */
import { restoreGeneratedElbowMass } from './isoDryMassAuthority.js';
import { stationId, ciiKey, ciiNodeId, warnCiiLocations } from './isoCiiNodeIdentity.js';
import { importIsoSourceSupports } from './isoSourceSupportHost.js';
import { captureIsoSourceMap } from './isoSourceMap.js';
import { fitIsoElbowAtNode } from './isoFittingFitters.js';
import { fitImportedIsoElbow, ISO_ELBOW_REPAIR_ATTRIBUTE } from './isoSourceElbowRepair.js';
import { importIsoOutletAttachments, importIsoTeeAssembly } from './isoUxmlBranchRead.js';
import { interpretCiiRigidSegment } from './isoSourceRigid.js';
import {
  computeElbowArcMeta,
  extractExternalProcessMeta,
  externalFittingMaterial,
  mapUxmlSegmentType,
  resolveComponentOdWall,
  splitClosestSegmentAtPoint,
} from './isoUxmlAttrHelper.js';
const dist3 = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
const ptKey = (pt) => pt.map((c) => Math.round(c * 2) / 2).join(',');
export function buildExternalUxmlDoc(g, { scale = 1, readPt, maxSeqFrom, schemaName, axesStated, sourceNodeIds, explicitAnchors=new Map(), skipPointElbows=false }) {
  const compById = new Map((g.components ?? []).map((c) => [c.id, c]));
  const anchorById = new Map((g.anchors ?? []).map((a) => [a.id, a]));
  const units = g.units ?? {};
  const nodes = [];
  const coordBuckets = new Map();
  const anchorToNode = new Map();
  const ensureNodeForAnchor = (anchorId) => {
    if (!anchorId) return null;
    if (anchorToNode.has(anchorId)) return anchorToNode.get(anchorId);
    const a = anchorById.get(anchorId);
    const pt = a ? readPt(a.point ?? a.coords, scale) : null;
    if (!pt) return null;
    const editorId=compById.get(a.componentId)?.rawAttributes?.SOURCE==='pipetools-iso3d'?a.meta?.isoEditorNodeId:null;
    const sourceId=sourceNodeIds?.get(anchorId);
    const cii = !editorId && !sourceId && (stationId(a,compById) ?? ciiNodeId(compById.get(a.componentId), a.role));
    const key=cii ? ciiKey(cii, ptKey(pt)) : sourceId?'source:'+sourceId:editorId?'editor:'+editorId+':'+ptKey(pt):ptKey(pt);
    let node = coordBuckets.get(key);
    if (!node) {
      node = { id: `N${nodes.length + 1}`, x: pt[0], y: pt[1], z: pt[2], meta: structuredClone(a.meta ?? {}) };
      if(editorId)delete node.meta.isoEditorNodeId;
      if(cii) node.meta.sourceNodeId=cii;
      if(sourceId){node.meta.sourceNodeId=sourceId;node.meta.nodeName=sourceId;}
      if (a.restraint) node.restraint = a.restraint;
      nodes.push(node);
      coordBuckets.set(key, node);
    }
    anchorToNode.set(anchorId, node.id);
    if(editorId||sourceId||cii)explicitAnchors.set(anchorId,node.id);
    return node.id;
  };
  const segments = [];
  const pendingOlets = [];
  const teeParts=new Map(), teed=new Set();
  for (const part of g.segments??[]) {
    if (!String(part.type).startsWith('TEE_')) continue;
    if (!teeParts.has(part.componentId)) teeParts.set(part.componentId,[]);
    teeParts.get(part.componentId).push(part);
  }
  let sIdx = 1;
  const pushSeg = (startNodeId, endNodeId, type, od, wall, mat, meta) => {
    if (!startNodeId || !endNodeId || startNodeId === endNodeId) return;
    segments.push({
      id: `S${sIdx++}`, startNodeId, endNodeId, type,
      diameter: od, thickness: wall, material: mat, meta,
    });
  };
  for (const s of g.segments ?? []) {
    const sTypeUp = String(s.type ?? '').toUpperCase();
    if (sTypeUp === 'SUPPORT_ASSOCIATION') continue;
    const c = compById.get(s.componentId ?? s.id) ?? {};
    const type = mapUxmlSegmentType(s.type, c.normalizedType ?? c.type);
    const { od, wall, sch, sectionBasis } = resolveComponentOdWall(c, s.bore);
    const { material, meta: pMeta } = extractExternalProcessMeta(c, units);
    const baseMeta = {
      ...pMeta, sectionBasis, ...(sch ? { schedule: sch } : {}),
      ...(type === 'VALVE' || type === 'FLANGE' || type === 'GASKET' ? { rigid: true } : {}),
      ...(c.id ? { sourceComponentId: c.id, sourceSegmentId: s.id, sourceLineRef: c.pipelineRef } : {}),
    };
    if (type==='TEE' && c.id) {
      if (teed.has(c.id)) continue;
      const sourceParts=teeParts.get(c.id)??[], main=sourceParts.find(part=>part.type==='TEE_MAIN_RUN');
      const explicit=(c.anchorIds??[]).map(id=>anchorById.get(id)?.role);
      if (main && main!==s && ['CP','EP1','EP2','BP'].every(role=>explicit.includes(role))) continue;
      if (importIsoTeeAssembly({component:c,source:s,sourceParts,anchorById,ensureNode:ensureNodeForAnchor,
        nodes,pushSeg,od,wall,material,baseMeta,units})) { teed.add(c.id); continue; }
    }
    const startNodeId = ensureNodeForAnchor(s.startAnchorId);
    const endNodeId = ensureNodeForAnchor(s.endAnchorId);
    if (!startNodeId || !endNodeId) {
      throw Error(`UXML segment ${s?.id ?? sIdx} has missing endpoint or zero 3D length.`);
    }
    const nMapTmp = new Map(nodes.map((n) => [n.id, n]));
    const a = nMapTmp.get(startNodeId), b = nMapTmp.get(endNodeId);
    if (!a || !b || a.id === b.id || dist3([a.x, a.y, a.z], [b.x, b.y, b.z]) <= 1e-3) {
      throw Error(`UXML segment ${s?.id ?? sIdx} has missing endpoint or zero 3D length.`);
    }
    const ciiRigid = interpretCiiRigidSegment(g,c,s,dist3([a.x,a.y,a.z],[b.x,b.y,b.z]),baseMeta);
    pushSeg(startNodeId, endNodeId, ciiRigid?.type ?? type, od, wall, material,
      ciiRigid ? { ...baseMeta,...ciiRigid.meta } : baseMeta);
    if (type === 'OLET' && !stationId(anchorById.get(s.startAnchorId),compById)) {
      pendingOlets.push({ oletStartNodeId: startNodeId, c, od, wall, material, meta: baseMeta });
    }
  }
  if (!nodes.length) throw Error('UXML import rejected: no valid 3D coordinate anchors found.');

  let doc = {
    schema: schemaName, unit: 'mm',
    nextNodeSeq: maxSeqFrom(nodes, 'N'), nextSegSeq: maxSeqFrom(segments, 'S'),
    nodes, segments,
    activeNodeId: nodes.at(-1)?.id ?? nodes[0].id,
    selectedNodeId: null, selectedSegmentId: segments[0]?.id ?? null,
    activeDefaults: { diameter: segments[0]?.diameter ?? null, thickness: segments[0]?.thickness ?? null, schedule: segments[0]?.meta?.schedule ?? null, catalogRowId: null, material: segments[0]?.material ?? null, process: {} },
    history: { past: [], future: [] },
  };

  warnCiiLocations(doc, coordBuckets);
  for (const ol of pendingOlets) {
    const startN = doc.nodes.find((n) => n.id === ol.oletStartNodeId);
    if (!startN) continue;
    const eq = ol.c.derived?.engineeringGeometry?.equipmentJoint;
    const hostPt = eq ? [startN.x - (eq.normal?.x ?? 0) * (eq.shellRadiusMm ?? 0), startN.y - (eq.normal?.y ?? 0) * (eq.shellRadiusMm ?? 0), startN.z - (eq.normal?.z ?? 0) * (eq.shellRadiusMm ?? 0)] : [startN.x, startN.y, startN.z];
    const split = splitClosestSegmentAtPoint(doc, hostPt, 20);
    if (split) {
      doc = split.doc;
      doc.nodes = doc.nodes.map((n) => (n.id === split.nodeId ? { ...n, meta: { ...n.meta, fittingKind: 'OLET',
        outletSourceComponentId:ol.c.id } } : n));
      if (split.nodeId !== ol.oletStartNodeId) {
        doc.segments.push({ id: `S${doc.nextSegSeq++}`, startNodeId: split.nodeId, endNodeId: ol.oletStartNodeId, type: 'OLET', diameter: ol.od, thickness: ol.wall, material: ol.material, meta: { ...ol.meta, rigid: true } });
      }
    }
  }
  const outletNodes=new Map();
  for (const a of g.anchors??[]) {
    if (a.role!=='OLET_HEADER_TAP' || !compById.get(a.componentId)?.derived?.pipeToolsOutletAttachment) continue;
    const pt=readPt(a.point??a.coords,scale);
    const generatedId=a.meta?.isoEditorNodeId;
    const node=pt&&coordBuckets.get(generatedId?'editor:'+generatedId+':'+ptKey(pt):ptKey(pt));
    if (node && dist3([node.x,node.y,node.z],pt)<=.002) outletNodes.set(a.id,node.id);
  }
  doc=importIsoOutletAttachments(doc,g,id=>outletNodes.get(id));

  if(sourceNodeIds){const bySource=new Map(nodes.map(n=>[n.meta.sourceNodeId,n.id]));for(const [aid,id] of sourceNodeIds)explicitAnchors.set(aid,bySource.get(id));}
  doc = importIsoSourceSupports(doc, g, { anchorById, compById, explicitAnchors, readPt, scale, axesStated });
  for (const elb of sourceNodeIds||skipPointElbows?[]:g.components ?? []) {
    if (String(elb.type ?? '').toUpperCase() !== 'ELBOW' || elb.segmentIds?.length) continue;
    if (Object.hasOwn(elb.rawAttributes ?? {},ISO_ELBOW_REPAIR_ATTRIBUTE)) {
      const repair=fitImportedIsoElbow(doc,g,elb,scale,elb.rawAttributes[ISO_ELBOW_REPAIR_ATTRIBUTE]);
      if (repair.ok) doc=repair.doc;
      else (doc.importWarnings ??= []).push(elb.id+': '+repair.error+' Source corner retained.');
      continue;
    }
    const roleMap = new Map((elb.anchorIds ?? []).map((aid) => [String(anchorById.get(aid)?.role ?? '').toUpperCase(), aid]));
    const cpPt = readPt(anchorById.get(roleMap.get('CP'))?.point, scale);
    const ep1Pt = readPt(anchorById.get(roleMap.get('EP1'))?.point, scale);
    const ep2Pt = readPt(anchorById.get(roleMap.get('EP2'))?.point, scale);
    if (!cpPt || !ep1Pt || !ep2Pt) continue;
    const cpId=roleMap.get('CP'), cpAnchor=anchorById.get(cpId), editorId=elb.rawAttributes?.SOURCE==='pipetools-iso3d'?cpAnchor?.meta?.isoEditorNodeId:null;
    const bendId = !editorId && (stationId(cpAnchor,compById) ?? ciiNodeId(elb, 'CP'));
    const generatedNode=bendId ? coordBuckets.get(ciiKey(bendId, ptKey(cpPt))) : editorId?coordBuckets.get('editor:'+editorId+':'+ptKey(cpPt)):null;
    const cpNode=generatedNode?doc.nodes.find(n=>n.id===generatedNode.id):bendId ? null : doc.nodes.find((n)=>dist3([n.x,n.y,n.z],cpPt)<=1.5);
    const c2e = dist3(cpPt, ep1Pt);
    if (bendId && !cpNode) (doc.importWarnings ??= []).push(elb.id + ': Source bend node unavailable. Source corner retained.');
    if (!cpNode || !(c2e > 1)) continue;
    const adj = doc.segments.find((s) => s.startNodeId === cpNode.id || s.endNodeId === cpNode.id);
    const eraw = elb.rawAttributes ?? {};
    const generated = eraw.SOURCE === 'pipetools-iso3d';
    const section = resolveComponentOdWall(elb);
    const missing = eraw['WALL-SPEC-UNAVAILABLE'] === true || (!generated && adj?.meta?.sectionUnavailable === true);
    const odMm = (generated ? section.od : adj?.diameter ?? section.od) ?? null;
    const candidateWall = missing ? null : (generated ? section.wall : adj?.thickness ?? section.wall);
    const wallMm = Number.isFinite(candidateWall) && candidateWall > 0 &&
      Number.isFinite(odMm) && candidateWall < odMm/2 ? candidateWall : null;
    const sourceSection = { odMm, wallMm, schedule: generated ? section.sch : adj?.meta?.schedule ?? section.sch, catalogRowId: eraw['CATALOGUE-RECORD-ID'] ?? null };
    const fit = fitIsoElbowAtNode(doc, cpNode.id, {
      id: elb.id, subtype: 'ELBOW', componentType: 'ELBOW', centerToEndMm: c2e,
    }, { sourceSection });
    if (fit.ok) {
      const arcMeta = computeElbowArcMeta(ep1Pt, cpPt, ep2Pt, c2e);
      const fittingMaterial=externalFittingMaterial(elb);
      doc = {
        ...fit.doc,
        segments: fit.doc.segments.map((s) => (s.id === fit.fittedSegmentId ? {
          ...s, material:fittingMaterial?fittingMaterial.material:s.material,
          meta: { ...restoreGeneratedElbowMass(s.meta,extractExternalProcessMeta(elb,units).meta,elb),...fittingMaterial?.meta, sourceComponentId: elb.id, sourceSegmentId: null, sourceLineRef: elb.pipelineRef, ...arcMeta,
            ...(eraw['BEND-FACTOR-METHOD'] ? { bendFactorMethod: eraw['BEND-FACTOR-METHOD'] } : {}),
            ...(eraw['BEND-PRESSURE-CORRECTION'] ? { bendPressureCorrection: eraw['BEND-PRESSURE-CORRECTION'] } : {}) },
        } : s)),
      };
      if (wallMm == null) (doc.importWarnings ??= []).push(elb.id + ': source elbow wall unknown; geometry retained.');
    } else (doc.importWarnings ??= []).push(elb.id + ': ' + fit.error + ' Source corner retained.');
  }
  doc.history = { past: [], future: [] };
  doc.activeNodeId = doc.nodes.at(-1)?.id ?? doc.nodes[0].id;
  doc.selectedSegmentId = doc.segments[0]?.id ?? null;
  doc.selectedNodeId = null;
  doc.sourceMap = captureIsoSourceMap(g, doc, scale, explicitAnchors);
  return doc;
}
