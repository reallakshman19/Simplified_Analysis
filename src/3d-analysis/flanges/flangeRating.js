/**
 * Flange pressure-temperature rating for the flange check (step S8a of
 * docs/PLAN_3D_ONE_TAB_2026-12-10.md). PCD's resolveFlangePressureBasis picks, in order: a rating
 * typed for the flange, then a material-group table with a source. Carbon steel lines use
 * Simplified's B16.5 Group 1.1 table (classes 150, 300, 600). Any other material or class needs
 * a typed rating: a carbon steel table is never applied to another material.
 */
import ratings from '../../calc-extended/db/flange_ratings.json' with { type: 'json' };

export const GROUP_11 = 'Group 1.1';
export const CARBON_STEEL = /carbon|\bA105\b|\bA106\b|\bA53\b|API ?5L|\bA234\b|\bA216\b|\bA350\b|\bA333\b/iu;
export const GROUP_11_SOURCE = 'ASME B16.5 Table 2-1.1, Group 1.1 (A105 assumed for a carbon steel line), as held in Simplified flange_ratings.json; -20 to 100 °F is the 100 °F value';

let tables = null;
/** {'150#': {curve: [[°F, psi], ...], source}, ...} for PCD's flangeRatingTables. */
export function group11Tables() {
  if (tables) return tables;
  const group = ratings.find((g) => /Group 1\.1/u.test(g.material_group));
  tables = Object.fromEntries(group.data.map((d) => [`${d.class}#`, {
    curve: [[-20, d.ratings[0].psi], ...d.ratings.map((r) => [r.temp_F, r.psi])],
    source: GROUP_11_SOURCE,
  }]));
  return tables;
}

/**
 * @param {function} resolve PCD resolveFlangePressureBasis
 * @returns {{ratingPsi: number|null, ratingSource: string, note: string|null}}
 */
export function flangeRating(resolve, { ratingClass, material = '', temperature_F, typed_psi = null }) {
  const carbon = CARBON_STEEL.test(material);
  const basis = resolve(
    { ratingPsi: typed_psi > 0 ? typed_psi : undefined, class: String(ratingClass), materialGroup: carbon ? GROUP_11 : '', temperatureF: temperature_F, allowScreeningTable: false },
    { flangeRatingTables: { [GROUP_11]: group11Tables() } },
  );
  let note = null;
  if (!(basis.ratingPsi > 0)) {
    note = carbon
      ? `no Group 1.1 rating for class ${ratingClass} at ${Number.isFinite(temperature_F) ? `${temperature_F.toFixed(0)} °F` : 'this temperature'}; type the rating`
      : `material "${material || 'not set'}" has no rating table here; type the rating`;
  }
  return { ratingPsi: basis.ratingPsi, ratingSource: basis.ratingSource, source: basis.source, note };
}
