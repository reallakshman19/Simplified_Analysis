import { drawingPointFromModel } from '../../../src/iso3d/isoDrawingAxes.js';
import { canEditIsoTableSection, isoTableEffectiveWall, isoTableFieldValue, isoTableLine } from '../../../src/iso3d/isoModelTableEdit.js';
import { isoSupportPresentation } from '../../../src/iso3d/isoSupportPresentation.js';
import { supportClearanceLabels } from '../../../src/iso3d/isoSupportClearances.js';
import { resolveSupportSpec } from '../../../src/iso3d/isoSupportExchange.js';
import { isoCertainHost } from '../../../src/iso3d/isoUxmlAxes.js';
import { isoNodeName, isoPieceRating } from '../../../src/iso3d/isoDesignations.js';
import { resolveIsoScreeningSc } from '../../../src/iso3d/isoCaseAllowables.js';
import { ISO_PROCESS_DEFAULTS } from '../../../src/iso3d/isoProcessDefaults.js';
import { describeSourceRestMapping } from '../../../src/iso3d/isoSourceRestMapping.js';
import { isoFittingRows } from '../../../src/iso3d/isoFittingRows.js';
import { isoPieceGroup } from '../../../src/iso3d/isoPieceGroup.js';

export const tableText = value => String(value ?? '').replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const numeric = new Intl.NumberFormat('en',{ maximumFractionDigits:3,useGrouping:false });
export const tableValue = value => value===null || value===undefined || value==='' ? '—'
  : typeof value==='number' ? numeric.format(value) : value;

function fillSources(rows,groupFor,accept) {
  const sources=new Set(), below=new Map();
  for (const row of [...rows].reverse()) {
    if (!row.seg || !accept(row.seg)) continue;
    const key=groupFor(row);
    if(key===null)continue;
    const groups=below.get(key)??new Set(),part=row.sourceId??row.id;
    if (groups.size>1 || groups.size===1 && !groups.has(part)) sources.add(row.id);
    groups.add(part);
    below.set(key,groups);
  }
  return sources;
}

export function isoTableFillSources(ui,iso,rows) {
  const active=iso.editMode&&ui.view==='pieces';
  return {
    sources:active&&ui.group!=='geometry'?fillSources(rows,row=>row.line,seg=>ui.group!=='section'||canEditIsoTableSection(seg)):new Set(),
    material:active?fillSources(rows,row=>isoPieceGroup(row.seg)?.key??null,()=>true):new Set(),
  };
}
const xyz = node => [node.x,node.y,node.z];
const label = component => component?.name || component?.refNo || component?.id || '';
const goodHost = support => { try { return isoCertainHost(support); } catch { return null; } };
const supportFrame = rows => [...new Set(rows.map(r=>r?.frame).filter(Boolean))].join(' + ');
const supportWay = rows => [...new Set(rows.filter(Boolean).map(r=>r.kind==='ANCHOR'?'Fixed':r.unilateral?'One-way':'Two-way'))].join(' + ');

export function isoModelTableRows(iso) {
  const doc=iso.doc;
  const source=doc.sourceMap;
  const components=new Map((source?.graph.components ?? []).map(c=>[c.id,c]));
  const graphSupports=(source?.graph.supports ?? []).filter(Boolean);
  const anchorsByNode=new Map();
  for (const anchor of source?.graph.anchors ?? []) {
    const nodeId=source.anchors[anchor.id];
    if (nodeId && !anchorsByNode.has(nodeId)) anchorsByNode.set(nodeId,anchor);
  }
  const nodes=new Map(doc.nodes.map(node=>[node.id,node]));
  const connection=new Map(doc.nodes.map(node=>[node.id,[]]));
  const pieceCounts = new Map();
  for (const seg of doc.segments) {
    connection.get(seg.startNodeId)?.push(seg.id);
    connection.get(seg.endNodeId)?.push(seg.id);
    const parent=seg.meta?.sourceComponentId;
    if (parent) pieceCounts.set(parent,(pieceCounts.get(parent) ?? 0)+1);
  }
  const pieces=doc.segments.map(seg=>{
    const a=nodes.get(seg.startNodeId), b=nodes.get(seg.endNodeId), m=seg.meta ?? {};
    const component=components.get(m.sourceComponentId);
    const length=a && b ? m.arc && m.bendRadiusMm>0 ? m.bendRadiusMm * Math.abs(m.arc.sweepRad) : Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z) : null;
    const raw={ ...component?.derived?.engineeringAttributes,...component?.rawAttributes };
    const units=source?.graph?.units ?? {};
    const cases=Object.keys(raw).filter(key=>/^(TEMPERATURE|PRESSURE)-[2-9]$/.test(key) && raw[key]!=null)
      .sort().map(key=>key.replace('TEMPERATURE-','T').replace('PRESSURE-','P')+' '+raw[key]+' '+(key.startsWith('T')?units.temperature ?? '':units.pressure ?? ''));
    const count=pieceCounts.get(m.sourceComponentId) ?? 0;
    const sc=resolveIsoScreeningSc(seg,doc.caseInputs?.registry,m.tInstall ?? iso.solverConfig?.tInstall);
    const defaults={...ISO_PROCESS_DEFAULTS,tInstall:iso.solverConfig?.tInstall ?? ISO_PROCESS_DEFAULTS.tInstall};
    const defaultFields=Object.keys(defaults).filter(key=>m[key]==null);
    return { ...m,...Object.fromEntries(defaultFields.map(key=>[key,defaults[key]])),defaultFields,
      id:seg.id,scEffective:sc.basis==='PROJECT_DEFAULT'?sc.value+' · Project default':sc.value,
      source:label(component) || m.sourceComponentId,sourceId:m.sourceComponentId,shared:count>1?count:null,
      line:isoTableLine(seg),lineNo:isoTableLine(seg),rating:isoPieceRating(seg),from:seg.startNodeId,to:seg.endNodeId,type:seg.type,length,
      odMm:seg.diameter,wallMm:seg.thickness,material:isoTableFieldValue(seg,'material'),
      branchSize:m.branchNps ?? m.catalogFittingBasis?.branchNps ?? m.branchOdMm ?? component?.derived?.engineeringGeometry?.branchOdMm,
      effectiveWall:isoTableEffectiveWall(seg),mass:m.massKg ?? m.weightKg,extraCases:cases.join(' · '), seg };
  });
  const nodeRows=doc.nodes.map(node=>{
    const anchor=anchorsByNode.get(node.id);
    const [x,y,z]=drawingPointFromModel(xyz(node),iso.drawingUpAxis);
    return { id:node.id,node,x,y,z,nodeName:isoNodeName(node),source:node.meta?.sourceName ?? anchor?.name ?? anchor?.meta?.name,
      connections:connection.get(node.id).join(', '),restraint:isoSupportPresentation(node,iso.drawingUpAxis).label };
  });
  const shown=new Set();
  const restraints=nodeRows.flatMap(row=>{
    const { node }=row, support=isoSupportPresentation(node,iso.drawingUpAxis);
    if (support.kind==='FREE') return [];
    const labelId=node.meta?.isoSupport?.supportLabel;
    const mappedId=node.meta?.isoSupport?.sourceSupportId;
    const original=graphSupports.find(s=>s.id===mappedId || s.id===node.meta?.unresolvedSourceSpring?.id || (labelId && s.componentId===labelId));
    if (original) shown.add(original.id);
    const sourceIssue=original&&(doc.exchangeRestraintIssues??[]).find(w=>w.startsWith(original.id+':'));
    const restraint=resolveSupportSpec(node)?.[1] ?? original?.restraint;
    const rows=[restraint,...(restraint?.additionalRestraints ?? [])];
    const contact=node.meta?.contacts?.[0];
    return [{ id:mappedId ?? node.id,node,source:original?.id,mapping:mappedId?describeSourceRestMapping(doc,mappedId):null,
      type:support.name,host:goodHost(original ?? {})?.componentId ?? row.connections,
      frame:supportFrame(rows),direction:support.rows.length?support.rows.map(r=>supportClearanceLabels(r,iso.drawingUpAxis)).flat().join(' · '):restraint?.direction,
      way:supportWay(rows), stiffness:node.meta?.springs?.z ?? contact?.normalStiffnessNPerMm ?? restraint?.stiffness,
      friction:contact?.frictionCoefficient ?? restraint?.frictionCoefficient,status:sourceIssue?`Partially applied / source review: ${sourceIssue}`:support.unresolved?'Stiffness unset':support.unconfirmedGaps.length?'Confirm gap sides':'Applied' }];
  });
  for (const support of graphSupports) {
    if (shown.has(support.id)) continue;
    const issue=[...(doc.exchangeRestraintIssues ?? []),...(doc.importWarnings ?? [])].find(w=>w.startsWith(support.id+':'));
    if (!issue) continue;
    const row=support.restraint;
    const mapping=row?.kind==='REST' && row.unilateral?describeSourceRestMapping(doc,support.id):null;
    const related=mapping?.node ?? nodes.get(source?.anchors[support.supportAnchorId]);
    const rows=[row,...(Array.isArray(row?.additionalRestraints)?row.additionalRestraints:[])];
    restraints.push({ id:support.id,node:related,source:support.id,type:row?.kind ?? support.supportKind,host:goodHost(support)?.componentId,
      frame:supportFrame(rows),direction:row?.direction,way:supportWay(rows),stiffness:row?.stiffness,
      friction:row?.frictionCoefficient,status:issue,mapping,needsMapping:true });
  }
  return { pieces,nodes:nodeRows,restraints,fittings:isoFittingRows(doc) };
}
