/**
 * The options a support-load solve reads, built in one place so the store and the model panel
 * share one cached result. Load cases (PCD) (step S6a) also reads the heat inputs, the anchor
 * movements and the OCC g-load; the other methods do not, so their cache key is unchanged.
 */
export const LOAD_CASE_METHODS = new Set(['LOAD_CASES_PCD']);

export const movementsOf = (nodes = {}) => Object.fromEntries(Object.entries(nodes).filter(([, n]) => n?.imposedMovement_in).map(([id, n]) => [id, n.imposedMovement_in]));

export function supportLoadOptionsOf({ supportLoadMethod, verticalAxis, weightDefaults, params = {}, nodes = {}, loadCases = null }) {
  const options = { method: supportLoadMethod, verticalAxis, weightDefaults };
  if (!LOAD_CASE_METHODS.has(supportLoadMethod)) return options;
  const { E_psi, alpha_in_in_F, deltaT_F } = params;
  return { ...options, cases: { params: { E_psi, alpha_in_in_F, deltaT_F }, movements_in: movementsOf(nodes), occasional: loadCases?.occasional ?? null } };
}
