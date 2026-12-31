/** Bind PipeSpec DB catalog rows strictly onto 3D Iso elements & cascade specs. */

import { propagateSegmentProperties } from './isoPropertyPropagation.js';
import { isoCatalogComponentMass, isoCatalogInlineLength } from './isoCatalogDimensions.js';

const finitePos = (v) => typeof v === 'number' && Number.isFinite(v) && v > 0;
const numOrNull = (v) => {
  if (v === '' || v === null || v === undefined || typeof v === 'boolean') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

const FAMILY_COMPAT = Object.freeze({
  PIPE: new Set(['PIPE']),
  ELBOW: new Set(['FITTING', 'ELBOW', 'BEND', 'PIPE']),
  TEE: new Set(['FITTING', 'TEE', 'PIPE']),
  OLET: new Set(['OLET', 'FITTING', 'PIPE']),
  REDUCER: new Set(['REDUCER', 'FITTING', 'PIPE']),
  VALVE: new Set(['VALVE']),
  FLANGE: new Set(['FLANGE']),
});

export function catalogRowMatchesIsoType(segmentType, row) {
  if (!row || typeof row !== 'object') return false;
  const segFamily = String(segmentType ?? 'PIPE').toUpperCase();
  const rowFamily = String(row.componentType ?? row.componentFamily ?? row.component ?? '').toUpperCase();
  const allowed = FAMILY_COMPAT[segFamily];
  return Boolean(allowed && rowFamily && allowed.has(rowFamily));
}

function readRowMeasure(row, keys) {
  for (const k of keys) {
    const raw = row[k] ?? row.dimensions?.[k] ?? row.weights?.[k];
    const val = raw && typeof raw === 'object' ? raw.value : raw;
    const n = numOrNull(val);
    if (n !== null) return n;
  }
  return null;
}

const cleanNps = (v) => String(v ?? '').split(/[x×]/i)[0].trim().replace(/["']/g, '');

function matchPipeDimensions(pipeRows = [], targetNps, targetSch) {
  const npsKey = cleanNps(targetNps);
  if (!npsKey || !Array.isArray(pipeRows) || !pipeRows.length) return null;
  const candidates = pipeRows.filter((r) => cleanNps(r.nps) === npsKey && finitePos(numOrNull(r.odMm)) && finitePos(numOrNull(r.wallMm)));
  if (!candidates.length) return null;
  const schKey = String(targetSch ?? '').toUpperCase().replace(/^SCH\s*/, '');
  const exact = schKey ? candidates.find((r) => String(r.schedule ?? '').toUpperCase().replace(/^SCH\s*/, '') === schKey) : null;
  const std = exact ?? candidates.find((r) => ['40', 'STD'].includes(String(r.schedule ?? '').toUpperCase())) ?? candidates[0];
  return { odMm: numOrNull(std.odMm), wallMm: numOrNull(std.wallMm), schedule: std.schedule ?? null, exact: Boolean(exact) };
}

/** Extract exact dimensional & mass properties from a PipeSpec DB row without inventing defaults. */
export function extractSpecBindingFromRow(row, context = {}) {
  const { fallbackOdMm = null, fallbackWallMm = null, pipeRows = [] } = typeof context === 'number'
    ? { fallbackWallMm: context }
    : (context ?? {});

  const npsRun = row.largeNps ?? row.nps;
  const schRun = row.largeSchedule ?? row.schedule;
  const matchedPipe = matchPipeDimensions(pipeRows, npsRun, schRun);
  const explicitRowOd = readRowMeasure(row, ['odMm', 'od_mm', 'pipeOdMm', 'runOdMm', 'largeEndOdMm']);
  const explicitRowWall = readRowMeasure(row, ['wallMm', 'wall_mm', 'wtMm', 'thicknessMm', 'runWallMm']);

  const odMm = explicitRowOd ?? matchedPipe?.odMm ?? (finitePos(fallbackOdMm) ? fallbackOdMm : null);
  const wallMm = explicitRowWall ?? matchedPipe?.wallMm ?? (finitePos(fallbackWallMm) ? fallbackWallMm : null);

  if (!finitePos(odMm)) return { ok: false, error: 'Selected PipeSpec row lacks a resolvable positive pipe OD (mm).' };
  if (!finitePos(wallMm) || 2 * wallMm >= odMm) {
    return { ok: false, error: `Selected PipeSpec row (${odMm} mm OD) lacks a valid wall thickness < OD/2.` };
  }

  const faceToFaceMm = isoCatalogInlineLength(row);
  const flangeOdMm = readRowMeasure(row, ['flangeOdMm']);
  const outletMatch = row.smallNps ? matchPipeDimensions(pipeRows, row.smallNps, row.smallSchedule ?? schRun) : null;
  const outletOdMm = readRowMeasure(row, ['outletOdMm', 'branchOdMm', 'smallEndOdMm']) ?? outletMatch?.odMm ?? null;
  const outletWallMm = readRowMeasure(row, ['outletWallMm', 'branchWallMm']) ?? outletMatch?.wallMm ?? null;
  const weightKg = isoCatalogComponentMass(row);
  const weightKgPerM = readRowMeasure(row, ['weightKgPerM', 'massKgPerM']);
  const family = typeof row.materialFamily==='string' ? row.materialFamily.trim() : '';
  const exactMaterial = typeof row.material==='string' ? row.material.trim() : '';
  const material = exactMaterial || ({CS:'Carbon Steel',SS:'Austenitic Stainless Steel 18 Cr 8 Ni'})[family] || family || undefined;

  return {
    ok: true,
    patch: {
      odMm,
      wallMm,
      schedule: schRun ?? matchedPipe?.schedule ?? undefined,
      catalogRowId: row.id ?? undefined,
      sectionBasis: explicitRowOd != null && explicitRowWall != null ? 'catalogue'
        : matchedPipe?.exact ? 'matchedPipe' : matchedPipe ? 'preliminary' : 'inherited',
      material,
      weightKgPerM: finitePos(weightKgPerM) ? weightKgPerM : null,
      outletOdMm: finitePos(outletOdMm) ? outletOdMm : undefined,
      outletWallMm: finitePos(outletWallMm) && finitePos(outletOdMm) && 2 * outletWallMm < outletOdMm ? outletWallMm : undefined,
      componentMeta: {
        subtype: row.subtype ?? row.valveType ?? row.reducerType ?? null,
        classRating: row.classRating ?? null,
        endType: row.endType ?? null,
        facing: row.facing ?? null,
        nps: row.nps ?? (row.largeNps && row.smallNps ? `${row.largeNps}×${row.smallNps}` : null),
        source: row.source ?? row.provenance?.source ?? null,
        ...(finitePos(faceToFaceMm) ? { faceToFaceMm } : {}),
        ...(finitePos(flangeOdMm) ? { flangeOdMm } : {}),
        ...(finitePos(weightKg) ? { massKg: weightKg } : {}),
      },
    },
  };
}

/** Assign a PipeSpec DB row onto selected segmentId (+ automatic downstream cascade). */
export function assignCatalogRowToSegment(
  doc,
  segmentId,
  row,
  { cascade = true, outletOnly = false, manualOverrideWallMm = null, pipeRows = [] } = {},
) {
  const seg = doc.segments.find((s) => s.id === segmentId);
  if (!seg) return { ok: false, error: `Unknown segment ${segmentId}.` };
  if (!catalogRowMatchesIsoType(seg.type, row)) {
    const rf = String(row?.componentType ?? row?.component ?? 'UNKNOWN').toUpperCase();
    return { ok: false, error: `Family mismatch: cannot bind ${rf} PipeSpec row to ${seg.type} element.` };
  }

  const extracted = extractSpecBindingFromRow(row, {
    fallbackOdMm: seg.diameter ?? doc.activeDefaults?.diameter ?? null,
    fallbackWallMm: manualOverrideWallMm ?? seg.thickness ?? doc.activeDefaults?.thickness ?? null,
    pipeRows,
  });
  if (!extracted.ok) return extracted;

  const prop = propagateSegmentProperties(doc, segmentId, { sectionPatch: extracted.patch, cascade, outletOnly });
  const warnings = [];
  const f2f = extracted.patch.componentMeta?.faceToFaceMm;
  if (finitePos(f2f) && (seg.type === 'VALVE' || seg.type === 'FLANGE')) {
    const a = doc.nodes.find((n) => n.id === seg.startNodeId), b = doc.nodes.find((n) => n.id === seg.endNodeId);
    const drawn = a && b ? Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) : null;
    if (drawn && Math.abs(drawn - f2f) > Math.max(5, f2f * 0.1)) {
      warnings.push(`${seg.id} drawn ${Math.round(drawn)} mm vs catalog F2F ${f2f} mm (use Edit -> Resize Pipe if needed).`);
    }
  }
  return { ok: true, ...prop, patch: extracted.patch, warnings };
}

/** Manual OD/Wall edit with strict physical bounds check (OD > 2*wall > 0). */
export function applyManualSectionToSegment(doc, segmentId, { odMm, wallMm, schedule, material }, { cascade = true, outletOnly = false } = {}) {
  const od = numOrNull(odMm);
  const wt = numOrNull(wallMm);
  if (!finitePos(od) || !finitePos(wt) || 2 * wt >= od) {
    return { ok: false, error: 'Manual section requires finite OD > 2 × wall thickness > 0.' };
  }
  const prop = propagateSegmentProperties(doc, segmentId, {
    sectionPatch: { odMm: od, wallMm: wt, schedule, catalogRowId:null, material: material || undefined },
    cascade,
    outletOnly,
  });
  return { ok: true, ...prop };
}
