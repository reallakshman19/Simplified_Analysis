export const SEVERITY = Object.freeze({
  FATAL: 'FATAL',
  ERROR: 'ERROR',
  WARNING: 'WARNING',
  INFO: 'INFO',
});

const SEVERITY_RANK = Object.freeze({
  FATAL: 40,
  ERROR: 30,
  WARNING: 20,
  INFO: 10,
});

export function createDiagnostic({
  code = 'VALIDATION_ISSUE',
  severity = SEVERITY.ERROR,
  message = 'Validation failed.',
  field = null,
  entityId = null,
  remediationHint = null,
  data = null,
} = {}) {
  const normalizedSev = SEVERITY[String(severity).toUpperCase()] || SEVERITY.ERROR;
  return Object.freeze({
    code: String(code),
    severity: normalizedSev,
    message: String(message),
    ...(field ? { field: String(field) } : {}),
    ...(entityId ? { entityId: String(entityId) } : {}),
    ...(remediationHint ? { remediationHint: String(remediationHint) } : {}),
    ...(data != null ? { data } : {}),
  });
}

export function createValidationRegistry() {
  const rules = new Map();

  function registerRule(rule) {
    if (!rule || typeof rule.id !== 'string' || typeof rule.check !== 'function') {
      throw new TypeError('Validation rule requires string id and check function.');
    }
    rules.set(rule.id, {
      id: rule.id,
      stage: rule.stage || 'PRE_SOLVE',
      description: rule.description || rule.id,
      check: rule.check,
    });
  }

  function registerRules(list = []) {
    for (const rule of list) registerRule(rule);
  }

  function evaluate(ruleIds = [], context = {}, inlineChecks = []) {
    const diagnostics = [];
    const executedRules = [];
    const seenIds = new Set();

    for (const ruleId of ruleIds) {
      if (seenIds.has(ruleId)) continue;
      seenIds.add(ruleId);
      const rule = rules.get(ruleId);
      if (!rule) {
        diagnostics.push(createDiagnostic({
          code: 'UNKNOWN_VALIDATION_RULE',
          severity: SEVERITY.ERROR,
          message: `Unknown validation rule: ${ruleId}`,
        }));
        continue;
      }
      executedRules.push(ruleId);
      const res = rule.check(context);
      if (Array.isArray(res)) diagnostics.push(...res.filter(Boolean));
      else if (res) diagnostics.push(res);
    }

    for (const fn of inlineChecks) {
      if (typeof fn !== 'function') continue;
      const res = fn(context);
      if (Array.isArray(res)) diagnostics.push(...res.filter(Boolean));
      else if (res) diagnostics.push(res);
    }

    return summarizeValidation(diagnostics, executedRules);
  }

  function listRules() {
    return [...rules.values()].map(({ id, stage, description }) => ({ id, stage, description }));
  }

  return { registerRule, registerRules, evaluate, listRules };
}

export function summarizeValidation(diagnostics = [], executedRules = []) {
  const deduped = [];
  const seen = new Set();
  for (const item of diagnostics) {
    const diag = createDiagnostic(item);
    const key = `${diag.code}|${diag.entityId || ''}|${diag.message}`;
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(diag);
  }
  const maxRank = deduped.reduce((m, d) => Math.max(m, SEVERITY_RANK[d.severity] ?? 0), 0);
  const blocked = maxRank >= SEVERITY_RANK.ERROR;
  const warnings = deduped.filter((d) => d.severity === SEVERITY.WARNING || d.severity === SEVERITY.INFO);
  const errors = deduped.filter((d) => (SEVERITY_RANK[d.severity] ?? 0) >= SEVERITY_RANK.ERROR);
  return {
    ok: !blocked,
    blocked,
    maxSeverity: maxRank >= 40 ? SEVERITY.FATAL : maxRank >= 30 ? SEVERITY.ERROR : maxRank >= 20 ? SEVERITY.WARNING : maxRank >= 10 ? SEVERITY.INFO : null,
    executedRules,
    diagnostics: deduped,
    errors,
    warnings,
  };
}
