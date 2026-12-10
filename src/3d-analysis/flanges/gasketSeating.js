/**
 * Gasket reaction diameter G for the flange check (step S8a of docs/PLAN_3D_ONE_TAB_2026-12-10.md),
 * by ASME BPVC VIII-1 Mandatory Appendix 2, Table 2-5.2, from PipeComponentData's gasket and
 * flange rows (the vendored PCD normalized data, loaded by pcdApi.loadPcdFlangeCatalog).
 *
 * - Contact face: from the gasket's sealing width, cut at the flange's raised-face diameter.
 *   Spiral wound (B16.20): the winding (landing ID to OD). Flat ring (B16.21): ring ID to the
 *   smaller of ring OD and raised-face OD.
 * - N = (contact OD - contact ID) / 2; raised face (sketch 1a): b0 = N / 2.
 * - b0 <= 1/4 in: b = b0, G = the mean contact diameter. b0 > 1/4 in: b = 0.5 sqrt(b0) (in),
 *   G = contact OD - 2b.
 * - Ring joint (sketch 6): G = the ring's pitch diameter, ring number from the RTJ flange row.
 */
export const GASKET_TYPES = Object.freeze(['SPIRAL_WOUND', 'FLAT_RING', 'RTJ']);
export const GASKET_LABELS = Object.freeze({ SPIRAL_WOUND: 'Spiral wound (B16.20)', FLAT_RING: 'Flat ring (B16.21)', RTJ: 'Ring joint (B16.20)' });
// Owner, 2026-12-10: spiral wound unless a flange says otherwise.
export const DEFAULT_GASKET = 'SPIRAL_WOUND';

const MM_PER_IN = 25.4;
const FRACTIONS = new Map([[0.25, '1/4'], [0.5, '1/2'], [0.75, '3/4']]);

/** PCD's NPS key: 6 -> '6', 0.5 -> '0+1/2', 2.5 -> '2+1/2'. */
export function npsKey(nps) {
  const n = Number(nps);
  if (!(n > 0)) return null;
  const whole = Math.floor(n), frac = FRACTIONS.get(Math.round((n - whole) * 100) / 100);
  if (n === whole) return String(whole);
  return frac ? `${whole}+${frac}` : null;
}

/** G (mm) from the contact face, App 2 Table 2-5.2; null when the face is not usable. */
export function gasketG({ type, contactOd_mm, contactId_mm, pitch_mm }) {
  if (type === 'RTJ') return pitch_mm > 0 ? { G_mm: pitch_mm, rule: 'ring joint: G = ring pitch diameter (App 2 sketch 6)' } : null;
  if (!(contactId_mm > 0 && contactOd_mm > contactId_mm)) return null;
  const N_mm = (contactOd_mm - contactId_mm) / 2, b0_mm = N_mm / 2;
  const narrow = b0_mm / MM_PER_IN <= 0.25;
  const b_mm = narrow ? b0_mm : 0.5 * Math.sqrt(b0_mm / MM_PER_IN) * MM_PER_IN;
  const G_mm = narrow ? (contactOd_mm + contactId_mm) / 2 : contactOd_mm - 2 * b_mm;
  const rule = narrow ? 'b0 <= 1/4 in: G = mean contact diameter' : 'b0 > 1/4 in: G = contact OD - 2b, b = 0.5 sqrt(b0)';
  return { G_mm, N_mm, b0_mm, b_mm, contactOd_mm, contactId_mm, rule };
}

const dim = (row, key) => row?.dimensions?.[key]?.value ?? null;

/**
 * G for one flange from the PCD catalog {gaskets, flanges, rtjFlanges} (each {rows}).
 * Returns {G_mm, source, ...} or {G_mm: null, missing} when the catalog has no row.
 */
export function catalogGasketG(catalog, { nps, ratingClass, type = DEFAULT_GASKET }) {
  const key = npsKey(nps), cls = String(ratingClass);
  if (!key) return { G_mm: null, missing: 'the pipe OD is not a standard NPS' };
  if (type === 'RTJ') {
    const flange = catalog.rtjFlanges.rows.find((r) => r.subtype === 'WN' && r.nps === key && r.classRating === cls && r.ringNo);
    const ring = flange && catalog.gaskets.rows.find((r) => r.subtype === 'RTJ' && r.nps === `R-${flange.ringNo}`);
    const g = gasketG({ type, pitch_mm: dim(ring, 'pitchDiaMm') });
    return g ? { ...g, source: `PCD ${ring.id} (${ring.standard}), ring R-${flange.ringNo} from ${flange.id}` } : { G_mm: null, missing: `no B16.5 ring-joint row for NPS ${key} class ${cls}` };
  }
  const rf = catalog.flanges.rows.find((r) => r.facing === 'RF' && r.nps === key && r.rfDiaMm > 0)?.rfDiaMm ?? null;
  const standard = type === 'FLAT_RING' ? 'ASME B16.21' : 'ASME B16.20';
  const row = catalog.gaskets.rows.find((r) => r.subtype === type && r.standard === standard && r.nps === key && r.classRating === cls);
  if (!row) return { G_mm: null, missing: `no ${standard} ${type === 'FLAT_RING' ? 'flat ring' : 'spiral wound'} gasket row for NPS ${key} class ${cls}` };
  if (type === 'FLAT_RING' && !rf) return { G_mm: null, missing: `no B16.5 raised-face diameter for NPS ${key}` };
  const od = type === 'FLAT_RING' ? dim(row, 'outerDiaMm') : dim(row, 'landingOdMm');
  const id = type === 'FLAT_RING' ? dim(row, 'innerDiaMm') : dim(row, 'landingIdMm');
  const g = gasketG({ type, contactOd_mm: rf ? Math.min(od, rf) : od, contactId_mm: id });
  if (!g) return { G_mm: null, missing: `the ${row.id} row has no usable contact face` };
  const face = rf ? `, raised face ${rf} mm (B16.5)` : ', no raised-face row (winding OD used)';
  return { ...g, source: `PCD ${row.id} (${row.standard})${face}` };
}
