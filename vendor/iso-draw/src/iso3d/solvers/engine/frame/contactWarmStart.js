// Numerical guesses are separate from the physical plastic/displacement reference.
// A changed law, geometry or incomplete set invalidates the whole predictor.
export function contactSeed(previous, specs, acceptedSpecs) {
  const rows = previous?.results?.contact;
  if (!rows?.converged || !specs.length || rows.records.length !== specs.length) return null;
  const byId = new Map(rows.records.map(row => [row.id, row]));
  const seed = new Map();
  for (const c of specs) {
    const prior = acceptedSpecs?.get(c.id);
    if (!prior || prior.gapMm !== c.gapMm || prior.settlementMm !== c.settlementMm ||
        prior.frictionCoefficient !== c.frictionCoefficient) return null;
    const old = byId.get(c.id);
    if (!old || old.nodeId !== c.nodeId || old.normal.some((v,i)=>Math.abs(v-c.normal[i])>1e-10)
      || Boolean(old.bilateral) !== Boolean(c.bilateral)
      || (old.normalStiffnessNPerMm ?? null) !== c.normalStiffnessNPerMm
      || (old.tangentialStiffnessNPerMm ?? null) !== c.tangentialStiffnessNPerMm
      || ![old.normalReactionN,...old.frictionGlobalN].every(Number.isFinite)) return null;
    const normal = c.bilateral ? Math.abs(old.normalReactionN) : Math.max(0,old.normalReactionN);
    const limit = normal * c.frictionCoefficient;
    const magnitude = Math.hypot(...old.frictionGlobalN);
    const scale = magnitude > limit ? limit / magnitude : 1;
    seed.set(c.id,{ active:old.active, mode:old.mode, force:old.frictionGlobalN.map(v=>v*scale) });
  }
  return seed;
}

export function initializeContacts(contacts, seed, coupled) {
  if (!seed) return;
  for (const c of contacts) {
    const prior = seed.get(c.sourceId);
    c.active = c.bilateral || prior.active;
    if (!c.active || !c.mu) continue;
    // Coupled projection represents stick and slip with the same force unknowns.
    c.mode = coupled || prior.mode === 'SLIP' ? 'SLIP' : 'STICK';
    if (c.mode === 'SLIP') c.slip = c.t.map(t=>t.reduce((s,v,i)=>s+v*prior.force[i],0));
  }
}
