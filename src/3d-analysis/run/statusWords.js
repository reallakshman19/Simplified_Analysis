/**
 * Plain words for a 3D Calc result status (step S1 of docs/PLAN_3D_ONE_TAB_2026-12-10.md).
 *
 * PARTIAL is common from the PCD solvers (S3 on): the numbers are calculated but some inputs
 * were missing (no fluid density, no allowable). It is not a failure, so it reads
 * "Calculated; missing: …". Other statuses keep their code as the label (tests and reports
 * use it) and get the plain words as a tooltip.
 */
const WORDS = Object.freeze({
  PASSED: 'Calculated, and every check passed.',
  FAILED: 'Calculated, and at least one check failed.',
  NOT_QUALIFIED: 'Calculated, but the model or method does not qualify for a pass; see the notes.',
  SCREENING_ONLY: 'A screening result only; not a code check.',
  BRANCH_SCREENING_ONLY: 'Branch screening only; not a code check.',
  CALCULATED: 'Calculated. No code check was asked for.',
  PARTIAL: 'Calculated, but some inputs were missing; the missing items are listed.',
  UNDEFINED: 'No result: the model could not be solved (for example, a pipe free to move).',
  ERROR: 'No result: the calculation stopped with an error.',
});

/** { label, title } for a status; `missing` lists what a PARTIAL result lacked. */
export function statusWords(status, { missing = [] } = {}) {
  const code = String(status || '').trim().toUpperCase();
  if (code === 'PARTIAL') {
    const items = [...new Set(missing.map((m) => String(m).trim()).filter(Boolean))];
    return { label: items.length ? `Calculated; missing: ${items.join(', ')}` : 'Calculated; some inputs missing', title: WORDS.PARTIAL };
  }
  return { label: status, title: WORDS[code] ?? null };
}
