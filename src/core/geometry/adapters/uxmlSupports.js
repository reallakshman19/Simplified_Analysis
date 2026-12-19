/**
 * Supports from a UXML file (GLB-PCF-2.5-Editor "Export UXML") to 3D Calc support fields.
 * The editor writes SUPPORT-KIND as tokens joined by '+' (support-restraints.js there):
 *   ANCHOR -> anchor; SPRING -> spring; GUIDE (with or without REST) -> guide (a 3D Calc guide
 *   already holds the vertical); REST -> rest ('support', the Sketcher's name).
 *   LINESTOP / LIMITSTOP add the pipe's own axis as a held direction.
 *   A two-way RESTRAINT on a level axis (X or Y, contract uxml-axes/1) adds that axis.
 * Kinds in the support record's restraint.additionalRestraints count too, so a REST + GUIDE
 * support written as SUPPORT-KIND "REST" plus an additional GUIDE becomes a guide.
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
 * @param {object[]|null} declaredRows the support's rows as readUxmlSupportEvidence gives them
 * @returns {{ kind: string|null, sketcherType: string, restraint: string, flags: object, gap_mm: number|null, note: string|null }}
 */
export function uxmlSupport(component, support, pipeAxis, verticalAxis = 'z', declaredRows = null) {
  const attrs = component?.rawAttributes || {};
  const raw = String(support?.supportKind || attrs['SUPPORT-KIND'] || attrs.SUPPORT_KIND || attrs.SUBTYPE || attrs.TYPE || '').toUpperCase();
  // A multi-kind support (e.g. REST + GUIDE) declares its first kind in SUPPORT-KIND and the
  // others in the support record's restraint.additionalRestraints. Those count only when a
  // kind is declared; restraint rows alone still assign nothing.
  const additional = raw && Array.isArray(support?.restraint?.additionalRestraints) ? support.restraint.additionalRestraints : [];
  const extra = additional.map((r) => String(r?.kind || '').toUpperCase().replaceAll(' ', '')).filter(Boolean);
  const tokens = [...new Set([...raw.replaceAll(' ', '').split('+').filter(Boolean), ...extra])];
  const kind = KINDS.find((k) => tokens.includes(k)) ?? null;
  const stop = tokens.some((t) => t === 'LINESTOP' || t === 'LIMITSTOP');
  const flags = {};
  if (stop && pipeAxis) flags[pipeAxis] = true;
  const declared = declaredRows ?? rows(attrs);
  const level = [...new Set(declared.filter((r) => r?.kind === 'RESTRAINT' && r.frame === 'GLOBAL' && r.unilateral === false && /^[XY]$/.test(r.direction)).map((r) => r.direction.toLowerCase()))];
  for (const axis of level) flags[axis] = true;
  const rest = declared.find((r) => String(r?.kind).toUpperCase() === 'REST');
  const gap_mm = finitePositive(rest?.gap);
  const name = component?.name || component?.id;
  let note = null;
  if (!kind && !stop && level.length) note = `Support ${name} holds ${level.join(' and ').toUpperCase()} only; it does not carry weight.`;
  else if (!kind && !stop) note = `Support ${name} has kind "${raw || 'none'}", which 3D Calc does not know; it was kept as a free point.`;
  else if (!kind) note = `Support ${name} is a line stop only; it holds the pipe axis (${pipeAxis ?? 'unknown'}) and nothing else.`;
  else if (stop && !pipeAxis) note = `Support ${name}: the line stop's pipe axis is not clear; only its ${kind.toLowerCase()} part was kept.`;
  if (kind === 'SPRING') note = `Support ${name} is a spring; enter its rate in the support editor (the UXML file carries none).`;
  const guideGap = finitePositive(additional.find((r) => String(r?.kind).toUpperCase() === 'GUIDE' && finitePositive(r?.gap) > 0)?.gap);
  if (kind === 'GUIDE' && guideGap) note = `Support ${name}: guide lateral gap ${guideGap} mm is in the source rows; the 3D Calc guide is modelled without a lateral gap.`;
  const levelGap = level.length > 0 && declared.some((r) => r?.kind === 'RESTRAINT' && r.gap > 0);
  if (!kind && (stop || level.length)) {
    // A line stop or a level hold alone: a rest that does not hold the vertical, plus the pipe axis.
    return { kind: 'REST', sketcherType: 'support', restraint: 'SUPPORT', flags: { ...flags, [verticalAxis]: flags[verticalAxis] ?? false }, gap_mm: null, note, lineStopOnly: true, levelGap, stops: Boolean(pipeAxis) };
  }
  return { kind, sketcherType: kind ? SKETCHER[kind] : 'free', restraint: kind ? CANONICAL[kind] : 'FREE', flags, gap_mm, note, levelGap,
    stops: stop && Boolean(pipeAxis), loneGuide: kind === 'GUIDE' && !tokens.includes('REST') && !rest, twoWayRest: kind === 'REST' && rest?.unilateral === false };
}
