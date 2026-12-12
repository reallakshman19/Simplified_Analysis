/** Coverage travels with existing calculated rows; it never manufactures a solved case. */
export function requestedWindCoverage(occasional, native, basis) {
  if (occasional?.wind?.enabled !== true) return null;
  const applied = !!native?.entry?.settings?.wind;
  const issues = [...new Set([...(native?.notes ?? []), ...(basis?.issues ?? [])])];
  return { requested: true, applied, state: !applied ? 'not-applied' : issues.length ? 'partial' : 'pending',
    coveredMembers: basis ? [...basis.covered] : [], issues };
}
export function completedWindCoverage(coverage, occ) {
  if (!coverage) return null;
  if (!coverage.applied) return coverage;
  const issues = [...coverage.issues];
  if (!occ) issues.push('No OCC frame result returned.');
  else if (occ.status !== 'CALCULATED') issues.push('OCC frame result is partial or unavailable.');
  return { ...coverage, state: !occ ? 'not-applied' : issues.length ? 'partial' : 'complete', issues: [...new Set(issues)] };
}
export const coverageIncomplete = c => !!c && c.state !== 'complete';
export function coverageMessage(c) {
  if (!coverageIncomplete(c)) return '';
  return `Wind coverage ${c.state}: ${(c.issues??[]).join('; ') || 'Wind calculation has not completed.'} Available values do not establish complete wind demand.`;
}
export function codeWithWindCoverage(code, coverage) {
  if (!coverage || !Array.isArray(code)) return code;
  return code.map(c => c.id === 'OCC' ? { ...c, windCoverage: coverage,
    label: coverageIncomplete(coverage) ? `${c.label ?? 'OCC'} — incomplete wind coverage` : c.label } : c);
}
/** Retain calculated loads/ratios; an incomplete envelope may exceed, but cannot establish within. */
export function flangeWithWindCoverage(out, coverage) {
  if (!coverage) return out;
  if (!coverageIncomplete(coverage)) return { ...out, windCoverage: coverage };
  const message = coverageMessage(coverage);
  return { ...out, windCoverage: coverage, message: [out.message,message].filter(Boolean).join(' '), status: out.status === 'NONE' || out.status === 'UNDEFINED' ? out.status : out.status === 'EXCEEDS' ? 'EXCEEDS' : 'PARTIAL',
    rows: (out.rows ?? []).map(r => ({ ...r, windCoverage: coverage, calculatedStatus: r.status,
      status: r.status === 'WITHIN' ? 'NEEDS_INPUT' : r.status,
      missing: [...new Set([...(r.missing ?? []), message])] })) };
}
export function unsupportedWindCoverage(occasional, method) {
  return occasional?.wind?.enabled === true ? { requested: true, applied: false, state: 'not-applied', coveredMembers: [], issues: [`${method} does not solve distributed wind.`] } : null;
}
