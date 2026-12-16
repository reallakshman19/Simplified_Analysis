// WT-01 SP-12 (S-06): a Sketcher support as restraint rows (Rest vertical, Guide lateral) instead of
// one type. The node keeps its single `type` (saved files stay readable); the rows are derived from
// it and from the UXML source rows, and editing a row sets the type that carries that combination:
// Rest + Guide -> 'guide' (a guide holds vertical and across the pipe), Rest -> 'support',
// Guide without Rest -> 'guide' with the vertical released, none -> 'free'.
const kinds = (node) => {
  const out = new Set();
  for (const r of node?.meta?.uxmlSupportRecords || []) for (const row of r.rows || []) if (row?.kind) out.add(String(row.kind).toUpperCase());
  return out;
};
const gapOf = (node, kind) => {
  for (const r of node?.meta?.uxmlSupportRecords || []) for (const row of r.rows || []) if (String(row?.kind).toUpperCase() === kind && Number.isFinite(row.gap)) return row.gap;
  return null;
};
/** Rows shown for a rest/guide node, or null for other node types (anchor, spring, free...). */
export function supportRows(node, verticalAxis = 'Z') {
  const t = String(node?.supportType || node?.type || '').toLowerCase();
  if (!['support', 'rest', 'guide'].includes(t)) return null;
  const v = String(verticalAxis).toLowerCase(), restOff = t === 'guide' && node?.restraint?.[v] === false;
  const source = kinds(node);
  return [
    { kind: 'REST', label: 'Rest', direction: 'vertical', on: !restOff, gap_mm: gapOf(node, 'REST'), fromFile: source.has('REST') },
    { kind: 'GUIDE', label: 'Guide', direction: 'lateral', on: t === 'guide', gap_mm: gapOf(node, 'GUIDE'), fromFile: source.has('GUIDE') },
  ];
}
/** "Rest + Guide (lateral, gap 3 mm)" */
export function supportRowsLabel(rows) {
  const on = (rows || []).filter((r) => r.on);
  if (!on.length) return 'No restraint';
  return on.map((r) => r.label + (r.kind === 'GUIDE' ? ' (' + r.direction + (r.gap_mm != null ? ', gap ' + r.gap_mm + ' mm' : '') + ')' : '')).join(' + ');
}
/** Node update for rows with one row switched. */
export function supportRowsUpdate(node, kind, on, verticalAxis = 'Z') {
  const rows = supportRows(node, verticalAxis);
  if (!rows) return null;
  const want = Object.fromEntries(rows.map((r) => [r.kind, r.kind === kind ? !!on : r.on]));
  const v = String(verticalAxis).toLowerCase();
  if (want.GUIDE) return { type: 'guide', supportType: 'guide', restraint: want.REST ? {} : { [v]: false } };
  if (want.REST) return { type: 'support', supportType: 'support', restraint: {} };
  return { type: 'free', supportType: undefined, restraint: {} };
}
