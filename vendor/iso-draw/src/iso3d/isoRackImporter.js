/** Pure zero-link converter importing Section Designer / Pipe Rack geometry & process into 3D Iso Draw. */

import { BORE_TO_STD_SECTION, computeElbowArcMeta, normalizeExternalMat } from './isoUxmlAttrHelper.js';
import { applyNodeSupport } from './isoSupportModel.js';

const MM_FT = 304.8, PSI_MPA = 0.006894757293168361;
const rnd = (v) => Math.round(v * 1000) / 1000;
const dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scl = (a, s) => [a[0] * s, a[1] * s, a[2] * s];

const NPS_BORE = { '0.5': 15, '0.75': 20, '1': 25, '1.25': 32, '1.5': 40, '2': 50, '2.5': 65, '3': 80, '4': 100, '5': 125, '6': 150, '8': 200, '10': 250, '12': 300, '14': 350, '16': 400, '18': 450, '20': 500, '24': 600 };
const EXTRA_BORE = { 125: [141.3, 6.55, '40'], 450: [457.2, 9.53, 'STD'], 500: [508, 9.53, 'STD'], 600: [609.6, 9.53, 'STD'] };

function resolveSection(line, pipeRows = []) {
  const npsNum = Number(line.sizeNps);
  if (!(npsNum > 0)) throw Error(`Pipe Rack line ${line.id ?? '?'} has invalid NPS "${line.sizeNps}".`);
  const npsKey = String(npsNum), schKey = String(line.schedule ?? '40').trim().toUpperCase();
  const rows = (pipeRows ?? []).filter((r) => String(r.nps ?? '') === npsKey);
  const hit = rows.find((r) => String(r.schedule ?? '').trim().toUpperCase() === schKey);
  if (hit && Number(hit.odMm) > 0 && Number(hit.wallMm ?? hit.thicknessMm) > 0) {
    return { odMm: Number(hit.odMm), wallMm: Number(hit.wallMm ?? hit.thicknessMm), schedule: String(hit.schedule ?? (line.schedule || '40')), catalogRowId: hit.id ?? null, sectionBasis: 'catalogue' };
  }
  if (pipeRows.length) {
    const ods=[...new Set(rows.map(r=>Number(r.odMm)).filter(v=>v>0))];
    return {odMm:ods.length===1?ods[0]:null,wallMm:null,schedule:schKey,catalogRowId:null,sectionBasis:'preliminary',
      warning:`Rack ${line.id}: no exact NPS ${npsKey} Sch${schKey} catalogue row; wall unknown.`};
  }
  const bore = NPS_BORE[npsKey] ?? Math.round(npsNum * 25);
  const std = BORE_TO_STD_SECTION[bore] ?? EXTRA_BORE[bore] ?? [null,null,null];
  const wallMm = bore === 400 && schKey === '40' ? 12.7 : (bore === 300 && schKey === '40' ? 10.31 : std[1]);
  const matches=schKey===String(std[2])||(bore===400&&schKey==='40')||(bore===300&&schKey==='40')||(bore===50&&schKey==='40')||(bore===400&&schKey==='STD');
  return { odMm:std[0],wallMm:matches?wallMm:null,schedule:schKey,catalogRowId:null,sectionBasis:'preliminary',warning:matches?`Rack ${line.id}: preliminary section; exact catalogue row unavailable.`:`Rack ${line.id}: catalogue unavailable for Sch${schKey}; wall unknown.` };
}

function buildMeta(line, g, sec) {
  const allowPsi = Number(line.allowableStressPsi ?? g.allowableStressPsi);
  const allowableMPa = allowPsi > 0 ? Math.round(allowPsi * PSI_MPA * 1000) / 1000 : 137.9;
  const pMPa = line.internalMPa != null ? Number(line.internalMPa) : (line.pressurePsi != null ? Number(line.pressurePsi) * PSI_MPA : null);
  const tInstall = line.tInstall ?? g.tInstall;
  return {
    pipe: { od_mm: sec.odMm, wall_mm: sec.wallMm }, od_mm: sec.odMm, wall_mm: sec.wallMm, schedule: sec.schedule,
    sectionBasis: sec.sectionBasis,
    materialBasis: normalizeExternalMat(line.material) ? 'rack' : 'preliminary',
    allowableBasis: allowPsi > 0 ? 'rack' : 'preliminary',
    ...(sec.catalogRowId ? { catalogRowId: sec.catalogRowId } : {}),
    ...(sec.wallMm==null?{sectionUnavailable:true}:{}),
    ...(line.tOperate != null ? { tOperate: Number(line.tOperate) } : {}),
    ...(tInstall!=null && Number.isFinite(Number(tInstall))?{ tInstall:Number(tInstall) }:{}),
    ...(Number.isFinite(pMPa) && pMPa >= 0 ? { internalMPa: Math.round(pMPa * 10000) / 10000 } : {}),
    allowableMPa, densityKgM3: Number(line.densityKgM3 ?? 7850),
    ...(Number(line.insulationThk) > 0 ? { insulationMm: Number(line.insulationThk), insulationDensityKgM3: Number(line.insulationDensityKgM3 ?? 130) } : {}),
    ...(line.corrosionMm != null ? { corrosionMm: Number(line.corrosionMm) } : {}),
    ...(line.fluidDensityKgM3 != null ? { fluidDensityKgM3: Number(line.fluidDensityKgM3) } : {}),
    rating: String(line.flange ?? '150#').replace('#', ''), sourceRackLineId: String(line.id ?? 'L1'),
    ...(line.service ? { service: String(line.service) } : {}),
  };
}

function buildWaypoints(line, idx, project) {
  const g = project.globalSettings || {}, ss = project.structuralSettings || {}, tier = Number(line.tier || 1);
  const elevZ = Number(ss.tierElevations_mm?.[tier] ?? (4600 + (tier - 1) * (Number(ss.tierDiff_mm) || 3000)));
  const baseY = line.spacing_override != null && Number.isFinite(Number(line.spacing_override))
    ? Number(line.spacing_override) : (Number(line.slotIndex ?? idx) || 0) * ((Number(g.defaultSpacingFt) || 2.5) * MM_FT);
  const bays = Array.isArray(g.bays) && g.bays.length ? g.bays : [{ id: 'B1', spanFt: g.anchorDistanceFt ?? 200, centerFraction: 0.5 }];
  if (bays.some((b) => !(Number(b.spanFt) > 0))) throw Error('Pipe Rack bay span must be positive.');
  const dims = (project.loopResults?.lineResults ?? project.loopResults?.lines ?? []).find((x) => (x.lineId ?? x.id) === line.id)?.dimensions;
  const pts = [];
  let startMm = 0;
  const addPt = (x, y, z, restraint = null) => {
    const prev = pts.at(-1);
    if (prev && Math.hypot(prev.x - x, prev.y - y, prev.z - z) <= 1) {
      if (restraint && (!prev.restraint || prev.restraint === 'FREE')) prev.restraint = restraint;
    } else pts.push({ x: rnd(x), y: rnd(y), z: rnd(z), restraint });
  };
  for (const bay of bays) {
    const ov = bay.id && line.loopOverrides?.bayDimensions?.[bay.id] ? { ...line.loopOverrides, ...line.loopOverrides.bayDimensions[bay.id] } : (line.loopOverrides ?? {});
    const spanFt = Number(bay.spanFt), spanMm = spanFt * MM_FT;
    const wMm = Math.min(spanMm * 0.7, Math.max(0, Number(ov.W_ft ?? dims?.W_ft ?? Math.max(4, Math.min(20, spanFt * 0.2))) * MM_FT));
    const hMm = (line.loopDir === 'South' ? 1 : -1) * Math.max(0, Number(ov.H_ft ?? dims?.H_ft ?? Math.max(3, Math.min(16, spanFt * 0.12))) * MM_FT);
    const riseFt = line.is3DLoop ? Number(line.loopRiseFt ?? 6) : 0, raisedZ = riseFt > 0 ? elevZ + riseFt * MM_FT : elevZ;
    const cf = Number(ov.bayCenterFractions?.[bay.id] ?? bay.centerFraction ?? 0.5);
    const ctr = startMm + spanMm * Math.max(0.15, Math.min(0.85, cf)), x1 = ctr - wMm / 2, x2 = ctr + wMm / 2, apexY = baseY + hMm;
    const defL = startMm + Math.min(spanMm * 0.1, Math.max(500, (x1 - startMm) / 2));
    const defR = startMm + spanMm - Math.min(spanMm * 0.1, Math.max(500, (startMm + spanMm - x2) / 2));
    addPt(startMm, baseY, elevZ, startMm === 0 ? (g.startPreset ?? 'ANCHOR') : 'ANCHOR');
    const stns = Array.isArray(bay.supportStationsFt ?? g.supportStationsFt) ? [...(bay.supportStationsFt ?? g.supportStationsFt)].sort((a, b) => a - b) : null;
    if (stns) stns.forEach((ft) => { const sx = startMm + Number(ft) * MM_FT; if (sx > startMm + 1 && sx < x1 - 1) addPt(sx, baseY, elevZ, 'VERTICAL'); });
    else if (defL < x1 - 50) addPt(defL, baseY, elevZ, 'VERTICAL');
    if (ov.guideLeftFt > 0 && startMm + ov.guideLeftFt * MM_FT < x1 - 50) addPt(startMm + ov.guideLeftFt * MM_FT, baseY, elevZ, 'GUIDE');
    if (Math.abs(hMm) >= 1 && wMm >= 10) {
      addPt(x1, baseY, elevZ);
      if (raisedZ !== elevZ) addPt(x1, baseY, raisedZ);
      addPt(x1, apexY, raisedZ); addPt(x2, apexY, raisedZ);
      if (raisedZ !== elevZ) addPt(x2, baseY, raisedZ);
      addPt(x2, baseY, elevZ);
    }
    if (ov.guideRightFt > 0 && startMm + spanMm - ov.guideRightFt * MM_FT > x2 + 50) addPt(startMm + spanMm - ov.guideRightFt * MM_FT, baseY, elevZ, 'GUIDE');
    if (stns) stns.forEach((ft) => { const sx = startMm + Number(ft) * MM_FT; if (sx > x2 + 1 && sx < startMm + spanMm - 1) addPt(sx, baseY, elevZ, 'VERTICAL'); });
    else if (defR > x2 + 50) addPt(defR, baseY, elevZ, 'VERTICAL');
    startMm += spanMm;
  }
  addPt(startMm, baseY, elevZ, g.endPreset ?? 'ANCHOR');
  return { pts, c2e: Math.round(1.5 * Number(line.sizeNps) * 25.4) };
}

/** Convert selected Pipe Rack line (or '__ALL__') into a self-contained 3D Iso sketch doc. */
export function buildIsoDocFromRackProject(rackProject = {}, lineIdOrAll = null, { pipeRows = [], autoElbows = true } = {}) {
  const lines = rackProject?.lines ?? [];
  if (!lines.length) throw Error('Section Designer has no Pipe Rack lines to import.');
  const targetLines = lineIdOrAll === '__ALL__' ? lines : [lines.find((l) => l.id === (lineIdOrAll || rackProject.selectedLineId || lines[0].id))].filter(Boolean);
  if (!targetLines.length) throw Error(`Unknown Pipe Rack line "${lineIdOrAll}".`);

  const doc = { schema: 'pipetools-iso3d-sketch/v1', unit: 'mm', nextNodeSeq: 1, nextSegSeq: 1, nodes: [], segments: [], activeNodeId: null, selectedNodeId: null, selectedSegmentId: null, activeDefaults: {}, history: { past: [], future: [] } };
  const sups = [];
  const pushN = (x, y, z, rest = null) => {
    const id = `N${doc.nextNodeSeq++}`;
    doc.nodes.push({ id, x: rnd(x), y: rnd(y), z: rnd(z), meta: {} });
    if (rest && rest !== 'FREE') sups.push({ id, preset: rest });
    return id;
  };
  const pushS = (a, b, type, mat, meta, extra = {}) => {
    if (a && b && a !== b) doc.segments.push({ id: `S${doc.nextSegSeq++}`, startNodeId: a, endNodeId: b, type, diameter: meta.od_mm, thickness: meta.wall_mm, material: mat, meta: { ...structuredClone(meta), ...extra } });
  };

  for (const line of targetLines) {
    const sec = resolveSection(line, pipeRows);if(sec.warning)(doc.importWarnings??=[]).push(sec.warning);
    const meta = buildMeta(line, rackProject.globalSettings || {}, sec), mat = normalizeExternalMat(line.material) || 'Carbon Steel';
    const hasPhysicalRoute = line.physicalRoute?.nodes?.length >= 2 && line.physicalRoute?.segments?.length >= 1;
    meta.rackGeometryBasis = hasPhysicalRoute ? 'Imported physical route' : 'Generated from rack settings';
    if (hasPhysicalRoute) {
      const sc = String(line.physicalRoute.lengthUnit || 'mm').toLowerCase() === 'ft' ? MM_FT : 1, nm = new Map();
      for (const n of line.physicalRoute.nodes) {
        const pt = Array.isArray(n.pos) ? n.pos : [n.x_mm ?? n.x ?? 0, n.y_mm ?? n.y ?? 0, n.z_mm ?? n.z ?? 4600];
        nm.set(n.id, pushN(pt[0] * sc, pt[1] * sc, pt[2] * sc, n.restraint ? String(n.restraint).toUpperCase() : (n.type === 'anchor' ? 'ANCHOR' : n.type === 'support' ? 'VERTICAL' : null)));
      }
      for (const s of line.physicalRoute.segments) pushS(nm.get(s.startNodeId ?? s.startNode), nm.get(s.endNodeId ?? s.endNode), s.type || 'PIPE', mat, meta);
      continue;
    }
    const { pts, c2e } = buildWaypoints(line, lines.indexOf(line), rackProject);
    let prevId = pushN(pts[0].x, pts[0].y, pts[0].z, pts[0].restraint);
    for (let k = 1; k < pts.length; k++) {
      const cur = pts[k], prev = pts[k - 1], next = pts[k + 1];
      const p0 = [prev.x, prev.y, prev.z], p1 = [cur.x, cur.y, cur.z], p2 = next ? [next.x, next.y, next.z] : null;
      const lIn = dist(p0, p1), lOut = p2 ? dist(p1, p2) : 0;
      const uIn = scl(sub(p1, p0), 1 / (lIn || 1)), uOut = p2 ? scl(sub(p2, p1), 1 / (lOut || 1)) : null;
      if (autoElbows && next && !cur.restraint && c2e > 5 && uOut && Math.abs(uIn[0] * uOut[0] + uIn[1] * uOut[1] + uIn[2] * uOut[2]) < 0.15 && lIn > c2e * 2 + 5 && lOut > c2e * 2 + 5) {
        const ep1 = add(p1, scl(uIn, -c2e)), ep2 = add(p1, scl(uOut, c2e));
        const n1 = pushN(ep1[0], ep1[1], ep1[2]), n2 = pushN(ep2[0], ep2[1], ep2[2]);
        pushS(prevId, n1, 'PIPE', mat, meta);
        pushS(n1, n2, 'ELBOW', mat, meta, { ...computeElbowArcMeta(ep1, p1, ep2, c2e), centerToEndMm: c2e, bendFactorMethod: 'B31J2017_UNFLANGED_90' });
        prevId = n2;
      } else {
        const nid = pushN(cur.x, cur.y, cur.z, cur.restraint);
        pushS(prevId, nid, 'PIPE', mat, meta);
        prevId = nid;
      }
    }
  }
  let out = doc;
  for (const sup of sups) { const a = applyNodeSupport(out, sup.id, { preset: sup.preset === 'REST' ? 'VERTICAL' : sup.preset }); if (a.ok) out = a.doc; }
  const s0 = out.segments[0];
  out.activeNodeId = out.nodes.at(-1)?.id ?? 'N1';
  out.selectedSegmentId = s0?.id ?? null;
  out.selectedNodeId = null;
  out.activeDefaults = { diameter: s0?.diameter ?? null, thickness: s0?.thickness ?? null, schedule: s0?.meta?.schedule ?? null, catalogRowId: s0?.meta?.catalogRowId ?? null, material: s0?.material ?? null, process: s0?.meta ? { tOperate: s0.meta.tOperate, tInstall: s0.meta.tInstall, internalMPa: s0.meta.internalMPa, allowableMPa: s0.meta.allowableMPa, insulationMm: s0.meta.insulationMm } : {} };
  out.history = { past: [], future: [] };
  return out;
}
