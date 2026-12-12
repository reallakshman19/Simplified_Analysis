/** Rebind OCC-only exposure overrides to the FINAL native code mesh.
 * codeSetup can split a physical straight into several differently named pieces.
 * Never derive source identity by truncating an ID (user IDs can contain '~').
 * Generated elbow IDs survive codeSetup unchanged and take precedence over display labels.
 */
export function rebindWindPieces(basis, setup) {
  if (!setup) return basis;
  const final = setup.geometry, overrides = {}, covered = new Set(), issues = [...basis.issues];
  const original = new Map(basis.geometry.segments.map(s => [s.id, s]));
  const segments = final.segments.map(s => {
    const owner = original.has(s.id) ? s.id : setup.pieceOf?.[s.id]?.segmentId;
    if (original.has(owner) && basis.covered.has(owner) && Object.hasOwn(basis.memberCaseOverrides, owner)) {
      overrides[s.id] = { ...basis.memberCaseOverrides[owner] };
      covered.add(s.id);
      return s;
    }
    if (!original.has(owner)) issues.push(`${s.id}: no source wind exposure for final code piece; wind omitted.`);
    return { ...s, meta: { ...s.meta, wind: { enabled: false } } };
  });
  return { ...basis, geometry: { ...final, segments }, covered, memberCaseOverrides: overrides, issues: [...new Set(issues)] };
}
