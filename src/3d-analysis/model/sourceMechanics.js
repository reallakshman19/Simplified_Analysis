const string = (v, max) => typeof v === 'string' && v.trim().length && v.length <= max;
const finite = Number.isFinite;
export const SOURCE_MECHANICS_SCHEMA = 'sa-source-mechanics/v1';
export const MECHANICS_WITNESS_LENGTH = 16;
export const FILE_MECHANICS_SCHEMA='sa-source-mechanics/v2';
export const FILE_MECHANICS_WITNESS_LENGTH=21;
export const BOURDON_MODES=Object.freeze(['TRANSLATION','TRANSLATION_AND_ROTATION']);
export function normalizeMechanicsProfile(raw) {
  const file=raw?.schema===FILE_MECHANICS_SCHEMA;
  if (!raw || (!file&&raw.schema!==SOURCE_MECHANICS_SCHEMA) || !string(raw.source, 300) ||
      (file&&((typeof raw.sourceSha256!=='string'||!/^[a-f0-9]{64}$/.test(raw.sourceSha256))||!string(raw.scope,300))) ||
      !finite(raw.installation_F) || raw.installation_F <= -459.67 ||
      !Array.isArray(raw.rows) || raw.rows.length < 1 || raw.rows.length > 5000) return null;
  const ids = new Set(), byOwner = new Map(), rows = [];
  for (const r of raw.rows) {
    if (!r || !string(r.id, 160) || ids.has(r.id) || !string(r.owner, 160) || !string(r.material, 100) ||
        !Array.isArray(r.witness) || r.witness.length !== (file?FILE_MECHANICS_WITNESS_LENGTH:MECHANICS_WITNESS_LENGTH) || !r.witness.every(finite) ||
        (file&&(!Array.isArray(r.identity)||r.identity.length!==4||!r.identity.every(x=>string(x,160)))) ||
        !finite(r.strain) || Math.abs(r.strain) >= 0.1 ||
        !finite(r.E_MPa) || !(r.E_MPa > 0) || !finite(r.G_MPa) || !(r.G_MPa > 0) ||
        !finite(r.poisson) || !(r.poisson > -1 && r.poisson < 0.5)) return null;
    const basis=JSON.stringify([r.material,r.strain,r.E_MPa,r.G_MPa,r.poisson]);
    if(byOwner.has(r.owner)&&byOwner.get(r.owner)!==basis)return null;
    byOwner.set(r.owner,basis);
    ids.add(r.id);
    rows.push({id:r.id, owner:r.owner, material:r.material, witness:[...r.witness], ...(file?{identity:[...r.identity]}:{}), strain:r.strain, E_MPa:r.E_MPa, G_MPa:r.G_MPa, poisson:r.poisson});
  }
  return {schema:raw.schema, source:raw.source.trim(), ...(file?{sourceSha256:raw.sourceSha256,scope:raw.scope.trim()}:{}), installation_F:raw.installation_F, rows};
}

export function normalizeSourceMechanics(raw, notes = []) {
  if (!raw || typeof raw !== 'object') return null;
  const profile = normalizeMechanicsProfile(raw.profile);
  if(raw.pressure&&!['CLOSED_END_EXTENSION','MEMBRANE_ONLY',...BOURDON_MODES].includes(raw.pressure))notes.push('Unknown source pressure setting; existing closed-end behavior retained.');
  if (raw.profile && !profile) notes.push('Invalid source mechanics profile was not loaded.');
  return {
    ...(['MEMBRANE_ONLY',...BOURDON_MODES].includes(raw.pressure)?{pressure:raw.pressure}:{}),
    ...(raw.bend === 'APP_D_PRESSURE' ? {bend:'APP_D_PRESSURE'} : {}),
    ...(profile ? {profile} : {}),
    ...(raw.useProfile === true && profile ? {useProfile:true} : {}),
  };
}
