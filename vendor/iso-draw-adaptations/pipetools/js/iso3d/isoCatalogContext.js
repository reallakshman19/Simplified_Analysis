import { filterPipeSpecRows, getRowSubtype } from '../pipespecFilters.js';
import { classifyTeeMainBranch,missingIsoElbowAngle } from '../../../src/iso3d/isoTopology.js';
import { isoElbowRowAngle } from '../../../src/iso3d/isoElbowCatalogFit.js';
import { isoValveFace, isoValveFlangeCatalogError } from '../../../src/iso3d/isoValveFlangePlacement.js';
import { isoCatalogInlineLength, isoCatalogComponentMass } from '../../../src/iso3d/isoCatalogDimensions.js';
import { selectedIsoSegment } from './isoSelection.js';
import { isIsoNodeUnrestrained } from '../../../src/iso3d/isoFittingFitters.js';
import { isoPieceRating } from '../../../src/iso3d/isoDesignations.js';

const usesLineClass = type => type === 'FLANGE' || type === 'VALVE';
const classOf = value => /^(?:CL(?:ASS)?\s*)?#?\s*(\d+)#?$/i.exec(String(value ?? '').trim())?.[1];

export function currentIsoPlacement(iso) {
  const draft = iso.placementDraft, doc = iso.doc;
  return draft && iso.editMode && draft.nodes === doc.nodes && draft.segments === doc.segments
    && draft.selectedSegmentId === doc.selectedSegmentId && draft.selectedNodeId === doc.selectedNodeId ? draft : null;
}

export function isoCatalogTarget(iso) {
  const draft = currentIsoPlacement(iso);
  const selected = selectedIsoSegment(iso.doc);
  if (!draft) return selected;
  return iso.doc.segments.find(seg => seg.id === draft.segmentId)
    ?? iso.doc.segments.find(seg => seg.endNodeId === draft.nodeId)
    ?? iso.doc.segments.find(seg => seg.startNodeId === draft.nodeId)
    ?? selected;
}

export function isoCatalogContext(iso, seg) {
  const draft = currentIsoPlacement(iso);
  const { doc } = iso;
  const nodeId = draft?.nodeId ?? seg?.startNodeId;
  const incoming = doc.segments.filter(s => s.id !== seg?.id && s.endNodeId === nodeId);
  const adjacent = draft?.nodeId ? doc.segments.filter(s => s.startNodeId === nodeId || s.endNodeId === nodeId) : [];
  const valveFace = draft?.kind==='valveFlange' ? isoValveFace(doc,nodeId) : null;
  const preceding = valveFace?.valve ?? (incoming.length === 1 ? incoming[0] : null);
  const type = draft?.type ?? seg?.type ?? iso.drawType;
  const isElbow=draft?.kind==='node' && type==='ELBOW';
  const nodeMap=isElbow?new Map(doc.nodes.map(n=>[n.id,n])):null;
  const turn=nodeMap?.has(nodeId)?missingIsoElbowAngle(nodeMap.get(nodeId),adjacent,nodeMap):null;
  const tee = draft?.kind === 'node' && ['TEE', 'OLET'].includes(type) ? classifyTeeMainBranch(doc, nodeId) : null;
  const sizeSource = draft?.compact && draft.kind==='inline' ? seg : tee?.ok ? (type === 'OLET' ? tee.branch : tee.main[0])
    : draft?.nodeId ? preceding ?? adjacent.find(s => s.type === 'PIPE') ?? seg : seg;
  const outlet = draft?.kind === 'extend' && sizeSource?.endNodeId === nodeId && sizeSource.type === 'REDUCER' ? sizeSource.meta?.outletOdMm : null;
  const defaultPipeClass = usesLineClass(type) ? iso.defaultPipeClass : null;
  const allowBlind = draft?.compact && draft.kind==='extend' && type==='FLANGE' && adjacent.length===1 &&
    adjacent[0].type==='PIPE' && !adjacent[0].meta?.arc && isIsoNodeUnrestrained(doc.nodes.find(node=>node.id===nodeId));
  return { type, kind: draft?.kind, sizeSource, preceding, outlet, valveFace, defaultPipeClass, allowBlind, turn,
    own: !draft || draft.kind === 'inline' && seg?.type === type ? seg : null,
    key: JSON.stringify([type, draft?.kind, draft?.nodeId, seg?.id, sizeSource?.diameter, seg?.meta?.catalogRowId, seg?.material, isoPieceRating(sizeSource), preceding?.id, isoPieceRating(preceding), defaultPipeClass, allowBlind, turn]) };
}

export const isIsoBlindFlange = row => /(?:^|_)(?:BL|BLIND)(?:_|$)/.test(String(getRowSubtype(row ?? {})));

export function isoRowsForContext(rows, context) {
  if (context.valveFace) return rows.filter(row=>!isIsoBlindFlange(row) && !isoValveFlangeCatalogError(context.valveFace,row));
  if (context.type === 'FLANGE' && context.kind && !context.allowBlind) return rows.filter(row => isIsoBlindFlange(row) === (context.kind === 'node'));
  if (!['ELBOW', 'TEE', 'CAP'].includes(context.type)) return rows;
  const prefix = context.type;
  return rows.filter(row => String(getRowSubtype(row) ?? '').toUpperCase().startsWith(prefix) &&
    (prefix!=='ELBOW' || ![45,90].includes(context.turn) || isoElbowRowAngle(row)===context.turn));
}

export function isoFlangeCatalogFacts(row) {
  const length = isoCatalogInlineLength(row), mass = isoCatalogComponentMass(row);
  return [row.facing,length ? `L ${length} mm` : 'Length unavailable',mass ? `${mass} kg` : null].filter(Boolean).join(' · ');
}

export function defaultIsoCatalogFilters(context, preferences, family, rows, pipeRows) {
  const { type, sizeSource, preceding, outlet, own } = context;
  const filters = { component: family };
  const od = outlet ?? sizeSource?.meta?.pipe?.od_mm ?? sizeSource?.diameter
    ?? preceding?.meta?.outletOdMm ?? preceding?.meta?.pipe?.od_mm ?? preceding?.diameter;
  const pipe = od > 0 && pipeRows.find(row => Math.abs((row.odMm ?? row.dimensions?.odMm?.value) - od) <= 0.5);
  const nps = pipe?.nps ?? sizeSource?.meta?.nps;
  const saved = preferences?.[type];
  const useAvailable = (key, ...values) => {
    for (const value of values) {
      if (!value || !filterPipeSpecRows(rows, { ...filters, [key]: value }).length) continue;
      filters[key] = value;
      return;
    }
  };
  if (nps) filters.nps = nps;
  if (type==='PIPE' && own?.material) useAvailable('materialFamily',rows.find(row=>row.material===own.material)?.materialFamily);
  if (type==='ELBOW' && context.kind==='node' && [45,90].includes(context.turn)) {
    useAvailable('subtype','ELBOW_'+context.turn);
    useAvailable('schedule',sizeSource?.meta?.schedule);
    return filters;
  }
  const localClasses = [own,sizeSource,preceding].map(isoPieceRating);
  if (usesLineClass(type)) {
    const rating = [context.valveFace?.rating, ...localClasses, context.defaultPipeClass].map(classOf).find(Boolean);
    if (rating) filters.classRating = rating;
    else useAvailable('classRating', saved?.classRating);
  } else {
    useAvailable('classRating', ...localClasses, saved?.classRating);
  }
  if (!filters.classRating) useAvailable('pressureRating', saved?.pressureRating);
  useAvailable('subtype', own?.meta?.subtype, saved?.subtype, type === 'ELBOW' ? 'ELBOW_90' : null);
  return filters;
}

export function rememberIsoCatalogChoice(iso, type, selection) {
  if (type === 'PIPE') return iso;
  const keys = ['subtype', 'placedSubtype', 'classRating', 'pressureRating'];
  const patch = Object.fromEntries(keys.filter(key => Object.hasOwn(selection, key)).map(key => [key, selection[key] ? String(selection[key]) : null]));
  if (!Object.keys(patch).length) return iso;
  return { ...iso, fittingPreferences: { ...iso.fittingPreferences, [type]: { ...iso.fittingPreferences?.[type], ...patch } } };
}

export function isoDownstreamCatalogTargets(doc, sourceId) {
  const segs = doc?.segments ?? [];
  const start = segs.find(s => s.id === sourceId);
  if (!start) return [];
  // Keep original directed edge order and first-visit semantics. Index fresh
  // every call: no cached topology can survive an in-place edit or import.
  const outgoing = new Map();
  for (const seg of segs) {
    // Original strict comparison never connects NaN to NaN.
    if (typeof seg.startNodeId === 'number' && Number.isNaN(seg.startNodeId)) continue;
    let row=outgoing.get(seg.startNodeId);
    if (!row) outgoing.set(seg.startNodeId,row=[]);
    row.push(seg);
  }
  const out=[], seen=new Set([sourceId]), expanded=new Set(), q=[start];
  for (let i=0;i<q.length;i++) {
    const cur=q[i];
    // Every first expansion sees all outgoing edges in source order.
    if (expanded.has(cur.endNodeId)) continue;
    expanded.add(cur.endNodeId);
    for (const n of outgoing.get(cur.endNodeId)??[]) {
      if (seen.has(n.id)) continue;
      seen.add(n.id);
      if (n.meta?.manualLock !== true) out.push(n.id);
      q.push(n);
    }
  }
  return out;
}
