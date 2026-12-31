/** Presentation only: the solver returns signed support-on-pipe forces and moments. */
export const isoSupportLoadOptions = overlay => ({
  supportLoads: overlay?.supportLoads !== false,
  supportReactions: overlay?.supportReactions === true,
});

export function isoSupportLoadKinds(overlay) {
  const options = isoSupportLoadOptions(overlay);
  return [
    ...(options.supportLoads ? [{key:'load', label:'Support loads · Load on support', sign:-1}] : []),
    ...(options.supportReactions ? [{key:'reaction', label:'Support reactions · Load on pipe', sign:1}] : []),
  ];
}

export function isoSignedSupportVector(reaction, sign) {
  return Array.from({length:6}, (_,i) => Number.isFinite(reaction?.[i]) ?
    (reaction[i] === 0 ? 0 : sign * reaction[i]) : null);
}
