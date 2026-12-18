/**
 * E and expansion for 3D Calc from PCD's material curves (step S5a; owner, 2026-12-19: B31.3 basis).
 *
 * - Ea = E at 70 °F (B31.3 319.3.2 reference temperature). Every method solves with Ea, so the
 *   displacement stress range and the flexibility are on the code basis.
 * - alpha = the mean coefficient between the installation and the operating temperature, from the
 *   difference of the two table expansions (319.3.1). So alpha x deltaT is the table's own strain.
 * - Em = E at the operating temperature. It is not solved with: it gives the hot reaction,
 *   thermal part x Em/Ea (319.5.1), shown beside the Ea result.
 *
 * `params.materialBasis` records where E and alpha came from, each on its own:
 *   'CURVES' follows the material and the temperatures; 'TYPED' was typed in Params; 'FILE' came with
 *   a saved project that has no basis. TYPED and FILE values are never changed by a temperature edit.
 * A material or a property the curves do not have uses carbon steel, always with a warning.
 * One E and alpha serve the whole model (the first pipe's material), as before.
 */
import {
  PCD_MATERIAL_MODULUS as MODULUS, PCD_MATERIAL_EXPANSION as EXPANSION,
  interpolateMaterialTable, normalizeMaterialKey, resolveExpansionTableKey, resolveMaterialTableKey,
} from '../../core/pcd/pcdApi.js';

export const REFERENCE_TEMP_F = 70;
export const CARBON_STEEL = 'Carbon steels, C ≤ 0.3%';
const SOURCES = ['CURVES', 'TYPED', 'FILE'];
const finite = (v) => typeof v === 'number' && Number.isFinite(v);

/** The PCD curve name of a material or grade, or null when PCD does not know it. */
export const materialCurveKey = (name) => resolveMaterialTableKey(name) ?? resolveMaterialTableKey(normalizeMaterialKey(name));

/** E (psi) at a temperature from PCD's curve, or null outside it. */
export const modulusAt_psi = (name, temp_F) => interpolateMaterialTable(MODULUS, materialCurveKey(name), temp_F, 1e6);

/** Mean expansion coefficient (in/in/°F) between two temperatures from PCD's curve, or null outside it. */
export function meanAlpha_in_in_F(name, install_F, operating_F) {
  const key = resolveExpansionTableKey(materialCurveKey(name));
  // No temperature change: the slope just above the installation temperature (the strain is zero anyway).
  const to = Math.abs(operating_F - install_F) < 1e-9 ? install_F + 1 : operating_F;
  const [a, b] = [install_F, to].map((t) => interpolateMaterialTable(EXPANSION, key, t));
  return a === null || b === null ? null : (b - a) / 1200 / (to - install_F);
}

/** Ea, Em and alpha of one material, with a warning per property the curves could not give. alpha is null only when carbon steel has none either. */
export function resolveMaterialBasis(material, install_F = REFERENCE_TEMP_F, operating_F = install_F) {
  const name = String(material ?? '').trim() || CARBON_STEEL;
  const warnings = {};
  const pick = (key, label, read) => {
    const own = read(name);
    if (own !== null) return own;
    const steel = read(CARBON_STEEL);
    warnings[key] = steel === null ? `No ${label} curve covers these temperatures for ${name}. Type the value.`
      : `${name}: PCD has no ${label} curve for it at these temperatures, so carbon steel is used. Type the value if the pipe is not carbon steel.`;
    return steel;
  };
  const ownEa = modulusAt_psi(name, REFERENCE_TEMP_F);
  const Ea_psi = pick('E', 'E', (m) => modulusAt_psi(m, REFERENCE_TEMP_F));
  // Em must be the same material as Ea, or Em/Ea means nothing.
  const Em_psi = modulusAt_psi(ownEa === null ? CARBON_STEEL : name, operating_F);
  const alpha_in_in_F = pick('alpha', 'expansion', (m) => meanAlpha_in_in_F(m, install_F, operating_F));
  return { material: name, Ea_psi, Em_psi, alpha_in_in_F, warnings };
}

/** The saved or current basis, checked; null when there is none. */
export function readMaterialBasis(raw) {
  if (!raw || typeof raw !== 'object' || !SOURCES.includes(raw.E) || !SOURCES.includes(raw.alpha)) return null;
  return {
    E: raw.E, alpha: raw.alpha, material: typeof raw.material === 'string' ? raw.material : CARBON_STEEL,
    Em_psi: finite(raw.Em_psi) && raw.Em_psi > 0 ? raw.Em_psi : null,
    warnings: Array.isArray(raw.warnings) ? raw.warnings.filter((w) => typeof w === 'string') : [],
  };
}

/**
 * params with E and alpha from the curves, where they follow the curves. `keep` lists the sources to
 * leave alone: typed and file values by default; [] takes the curves for both.
 */
export function withMaterialBasis(params, material = null, { keep = ['TYPED', 'FILE'] } = {}) {
  const prev = readMaterialBasis(params.materialBasis) ?? { E: 'CURVES', alpha: 'CURVES', material: CARBON_STEEL };
  const install = finite(params.installTemp_F) ? params.installTemp_F : REFERENCE_TEMP_F;
  const found = resolveMaterialBasis(material ?? prev.material, install, install + (Number(params.deltaT_F) || 0));
  const sourceOf = (key) => (keep.includes(prev[key]) ? prev[key] : 'CURVES');
  const E = sourceOf('E'), alpha = sourceOf('alpha');
  return {
    ...params,
    ...(E === 'CURVES' ? { E_psi: found.Ea_psi } : {}),
    // Outside every curve alpha is undefined, not 0, so each solver refuses instead of running without heat.
    ...(alpha === 'CURVES' ? { alpha_in_in_F: found.alpha_in_in_F ?? undefined } : {}),
    materialBasis: {
      E, alpha, material: found.material, Em_psi: E === 'CURVES' ? found.Em_psi : null,
      warnings: [E === 'CURVES' && found.warnings.E, alpha === 'CURVES' && found.warnings.alpha].filter(Boolean),
    },
  };
}

/** A new sketch: a typed value stays while the pipe is the same material; another model's file value does not. */
export function materialBasisForSketch(params, material) {
  const prev = readMaterialBasis(params.materialBasis);
  const same = prev && (materialCurveKey(prev.material) ?? prev.material) === (materialCurveKey(material) ?? material);
  return withMaterialBasis(params, material, { keep: same ? ['TYPED'] : [] });
}

/** params after an edit: a changed E or alpha becomes TYPED; a changed temperature moves what follows the curves. */
export function editMaterialParams(before, patch, after) {
  if (patch?.materialBasis) return after;
  const typed = (key) => patch?.[key] !== undefined && patch[key] !== before[key];
  const basis = readMaterialBasis(before.materialBasis);
  const marked = basis && (typed('E_psi') || typed('alpha_in_in_F')) ? { ...after, materialBasis: {
    ...basis, ...(typed('E_psi') ? { E: 'TYPED' } : {}), ...(typed('alpha_in_in_F') ? { alpha: 'TYPED' } : {}),
  } } : after;
  const moved = ['installTemp_F', 'deltaT_F'].some((key) => after[key] !== before[key]);
  return basis && (moved || marked !== after) ? withMaterialBasis(marked) : marked;
}

/** params of a project file over the current ones. A file with its own E or alpha and no basis keeps its numbers. */
export function materialParamsFromFile(current, file = {}, material = CARBON_STEEL) {
  const merged = { ...current, ...file };
  const saved = readMaterialBasis(file.materialBasis);
  if (saved) return { ...merged, materialBasis: saved };
  return withMaterialBasis({ ...merged, materialBasis: {
    E: file.E_psi !== undefined ? 'FILE' : 'CURVES', alpha: file.alpha_in_in_F !== undefined ? 'FILE' : 'CURVES', material,
  } }, material);
}

/** Em/Ea for the hot reactions, or null when E was typed or Em is outside the curve. */
export function hotModulusRatio(params = {}) {
  const basis = readMaterialBasis(params.materialBasis);
  return basis?.E === 'CURVES' && basis.Em_psi > 0 && params.E_psi > 0 ? basis.Em_psi / params.E_psi : null;
}

/**
 * The heat inputs a frame or load-case solve reads. expansionMaterial: a member with its own
 * temperature takes alpha from the curve there. hotModulusRatio: Em/Ea for the hot reactions.
 */
export function heatParamsOf(params = {}) {
  const { E_psi, alpha_in_in_F, deltaT_F } = params;
  const basis = readMaterialBasis(params.materialBasis), ratio = hotModulusRatio(params);
  return {
    E_psi, alpha_in_in_F, deltaT_F,
    ...(basis?.alpha === 'CURVES' ? { expansionMaterial: basis.material } : {}),
    ...(ratio !== null && Math.abs(ratio - 1) > 1e-9 ? { hotModulusRatio: ratio } : {}),
  };
}

/** Hot reaction parts: cold + (operating - cold) x Em/Ea. The weight part does not depend on E. */
export const hotReaction = (cold, operating, ratio) => operating.map((v, i) => cold[i] + (v - cold[i]) * ratio);
