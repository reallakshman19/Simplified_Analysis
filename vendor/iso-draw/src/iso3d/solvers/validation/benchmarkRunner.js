export function compareWithinTolerance({ actual, expected, relTol = 0.005, absTol = 1e-4, key = 'metric' } = {}) {
  if (typeof expected === 'string' || typeof expected === 'boolean') {
    const passed = actual === expected;
    return { key, actual, expected, absError: null, relError: null, passed };
  }
  const a = actual;
  const e = expected;
  if (!Number.isFinite(a) || !Number.isFinite(e)) {
    return { key, actual, expected, absError: null, relError: null, passed: false };
  }
  const absError = Math.abs(a - e);
  const denom = Math.max(Math.abs(e), 1e-12);
  const relError = absError / denom;
  const passed = absError <= absTol || relError <= relTol;
  return { key, actual: a, expected: e, absError, relError, passed };
}

export function runBenchmarkSuite(suites = []) {
  const cases = [];
  for (const spec of suites) {
    try {
      const output = spec.run();
      const rows = (spec.assertions || []).map((check) => {
        let actual,extractionError;
        try {actual=typeof check.extract === 'function'?check.extract(output):readPath(output,check.path);}catch(e){extractionError=e?.message??String(e);}
        const relTol=check.relTol??spec.relTol??0.005,absTol=check.absTol??spec.absTol??1e-4;
        return {...compareWithinTolerance({
          key: check.key || check.path,
          actual,
          expected: check.expected,
          relTol,absTol,
        }),status:extractionError?'NOT_RUN':undefined,relTol,absTol,unit:check.unit??null,workspace:check.workspace??null,kind:check.kind??null,...(extractionError?{extractionError}:{})};
      });
      const failedRows = rows.filter((r) => !r.passed);
      cases.push({
        id: spec.id,
        title: spec.title || spec.id,
        reference:spec.reference??null,scope:spec.scope??'LEGACY',inputs:spec.inputs??null,observations:spec.observations?.(output)??null,
        passed: rows.length > 0 && failedRows.length === 0,
        passedCount: rows.length - failedRows.length,
        totalCount: rows.length,
        rows,
      });
    } catch (err) {
      cases.push({
        id: spec.id,
        title: spec.title || spec.id,
        reference:spec.reference??null,scope:spec.scope??'LEGACY',inputs:spec.inputs??null,
        passed: false,
        passedCount: 0,
        totalCount: (spec.assertions || []).length || 1,
        error: err?.message || String(err),
        rows: (spec.assertions??[]).map(check=>({key:check.key||check.path,actual:null,expected:check.expected,absError:null,relError:null,passed:false,status:'NOT_RUN',relTol:check.relTol??spec.relTol??0.005,absTol:check.absTol??spec.absTol??1e-4,unit:check.unit??null,workspace:check.workspace??null,kind:check.kind??null,extractionError:'Case execution failed: '+(err?.message??String(err))})),
      });
    }
  }
  const passedCases = cases.filter((c) => c.passed).length;
  return {
    schemaVersion: 'pipetools-benchmark-report/v1',
    status: cases.length > 0 && passedCases === cases.length ? 'PASSED' : 'FAILED',
    passed: passedCases,
    total: cases.length,
    cases,
  };
}

function readPath(obj, dotPath = '') {
  return String(dotPath).split('.').filter(Boolean).reduce((cur, key) => cur?.[key], obj);
}
