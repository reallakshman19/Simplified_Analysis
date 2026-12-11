/**
 * Supports from a UXML file (GLB-PCF-2.5-Editor "Export UXML") to 3D Calc support fields.
 * The editor writes SUPPORT-KIND as tokens joined by '+' (support-restraints.js there):
 *   ANCHOR -> anchor; SPRING -> spring; GUIDE (with or without REST) -> guide (a 3D Calc guide
 *   already holds the vertical); REST -> rest ('support', the Sketcher's name).
 *   LINESTOP / LIMITSTOP add the pipe's own axis as a held direction.
 * The REST row's gap becomes the support gap. A kind 3D Calc does not know is kept as a free
 * point with a note, never guessed.
 */
const KINDS = ['ANCHOR', 'SPRING', 'GUIDE', 'REST'];
const SKETCHER = { ANCHOR: 'anchor', SPRING: 'spring', GUIDE: 'guide', REST: 'support' };
const CANONICAL = { ANCHOR: 'ANCHOR', SPRING: 'SUPPORT', GUIDE: 'GUIDE', REST: 'SUPPORT' };

function rows(attrs) {
  try {
    const parsed = JSON.parse(attrs?.['ENGINEERING-RESTRAINTS'] || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

const finitePositive = (v) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null);

/**
 * @param {object} component UXML component (type SUPPORT) with rawAttributes
 * @param {object} support UXML support record (supportKind), if any
 * @param {string|null} pipeAxis 'x' | 'y' | 'z' of the pipe at the support, for a line stop
 * @param {string} verticalAxis 'x' | 'y' | 'z'
 * @returns {{ kind: string|null, sketcherType: string, restraint: string, flags: object, gap_mm: number|null, note: string|null }}
 */
export function uxmlSupport(component, support, pipeAxis, verticalAxis = 'z') {
  const attrs = component?.rawAttributes || {};
  const raw = String(support?.supportKind || attrs['SUPPORT-KIND'] || attrs.SUPPORT_KIND || attrs.SUBTYPE || attrs.TYPE || '').toUpperCase();
  const tokens = raw.replaceAll(' ', '').split('+').filter(Boolean);
  const kind = KINDS.find((k) => tokens.includes(k)) ?? null;
  const stop = tokens.some((t) => t === 'LINESTOP' || t === 'LIMITSTOP');
  const flags = {};
  if (stop && pipeAxis) flags[pipeAxis] = true;
  const rest = rows(attrs).find((r) => String(r?.kind).toUpperCase() === 'REST');
  const gap_mm = finitePositive(rest?.gap);
  const name = component?.name || component?.id;
  let note = null;
  if (!kind && !stop) note = `Support ${name} has kind "${raw || 'none'}", which 3D Calc does not know; it was kept as a free point.`;
  else if (!kind) note = `Support ${name} is a line stop only; it holds the pipe axis (${pipeAxis ?? 'unknown'}) and nothing else.`;
  else if (stop && !pipeAxis) note = `Support ${name}: the line stop's pipe axis is not clear; only its ${kind.toLowerCase()} part was kept.`;
  if (kind === 'SPRING') note = `Support ${name} is a spring; enter its rate in the support editor (the UXML file carries none).`;
  if (!kind && stop) {
    // A line stop alone: a rest that does not hold the vertical, plus the pipe axis.
    return { kind: 'REST', sketcherType: 'support', restraint: 'SUPPORT', flags: { ...flags, [verticalAxis]: flags[verticalAxis] ?? false }, gap_mm: null, note, lineStopOnly: true };
  }
  return { kind, sketcherType: kind ? SKETCHER[kind] : 'free', restraint: kind ? CANONICAL[kind] : 'FREE', flags, gap_mm, note };
}
