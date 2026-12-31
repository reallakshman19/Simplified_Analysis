/** IM-01: report the one non-identical mass screening admission rule.
 * No material properties, defaults, geometry or solver code are changed here.
 * The full Iso port must use the donor's admission behavior, not broaden it
 * with the existing SA diagnostic's source-component identity shortcut.
 */
export function isoMassAuthorityReview(segment, settings) {
  const meta=segment?.meta??{};
  if(settings?.isoMaterialMassScreening!==true || meta.rigid || meta.dryMassUnavailable || !['PIPE','ELBOW','REDUCER','TEE'].includes(segment?.type)) return {status:'RULE_NOT_APPLICABLE'};
  // User/catalogue material basis and source record lookup are common guards.
  // This receipt reports the remaining explicit-source condition only; do not
  // infer a density, or claim the full material resolver has been qualified.
  const donorExplicit=meta.sourceDensityScreening===true;
  const recipientSourceIdentity=Boolean(meta.sourceComponentId);
  return {status:donorExplicit===recipientSourceIdentity?'SOURCE_ADMISSION_MATCH':'SOURCE_ADMISSION_DIFFERS',donorExplicit,recipientSourceIdentity,requiresDonorPolicy:donorExplicit!==recipientSourceIdentity,densityKgM3:null};
}
