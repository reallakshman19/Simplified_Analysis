function isVector(value) {
  return Array.isArray(value) && value.length > 0 && Array.from(value).every(Number.isFinite);
}

function isId(value) {
  return (typeof value === 'string' && value.trim() !== '') || Number.isFinite(value);
}

function readRows(rows, side, issues) {
  if (!Array.isArray(rows) || !rows.length) {
    issues.push({ type: 'EMPTY_OR_INVALID_ROWS', side });
    return [];
  }
  const ids = new Set();
  return Array.from(rows).filter((row, index) => {
    if (!row || !isId(row.id) || row.pointMm?.length !== 3 ||
        !isVector(row.pointMm) || !isVector(row.value)) {
      issues.push({ type: 'INVALID_ROW', side, index });
      return false;
    }
    if (ids.has(row.id)) {
      issues.push({ type: 'DUPLICATE_ID', side, id: row.id });
      return false;
    }
    ids.add(row.id);
    return true;
  });
}

function distance(a, b) {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

function compareValue(actual, expected, relTol, absTol) {
  const absError = Math.abs(actual - expected);
  const relError = expected === 0 ? null : absError / Math.abs(expected);
  return {
    key: 'metric', actual, expected, absError, relError,
    passed: Number.isFinite(absError) && (absError <= absTol || (relError !== null && relError <= relTol)),
  };
}

function pairRows(candidate, reference, pointToleranceMm, issues) {
  const referencesByCandidate = new Map();
  const plausibleMatches = reference.map(expected => {
    const matches = [];
    for (const actual of candidate) {
      const distanceMm = distance(actual.pointMm, expected.pointMm);
      if (distanceMm > pointToleranceMm) continue;
      matches.push({ actual, distanceMm });
      const owners = referencesByCandidate.get(actual.id) ?? [];
      owners.push(expected.id);
      referencesByCandidate.set(actual.id, owners);
    }
    return { expected, matches };
  });
  return plausibleMatches.flatMap(({ expected, matches }) => {
    if (!matches.length) {
      issues.push({ type: 'MISSING_MATCH', referenceId: expected.id });
      return [];
    }
    const owners = referencesByCandidate.get(matches[0].actual.id);
    if (matches.length > 1 || owners.length > 1) {
      issues.push({
        type: 'AMBIGUOUS_MATCH',
        referenceId: expected.id,
        candidateIds: matches.map(({ actual }) => actual.id),
        competingReferenceIds: [...new Set(matches.flatMap(({ actual }) =>
          referencesByCandidate.get(actual.id)))].filter(id => id !== expected.id),
      });
      return [];
    }
    return [{ expected, ...matches[0] }];
  });
}

function summaryOf(pairs, relTol, absTol) {
  if (!pairs.length) {
    return { rmsError: null, referenceRms: null, normalizedRmsError: null,
      fieldPassed: false, peak: null, componentErrors: [] };
  }
  let candidatePeak = { magnitude: -1 };
  let referencePeak = { magnitude: -1 };
  let errorNorm = 0;
  let referenceNorm = 0;
  const componentErrors = [];
  for (const { actual, expected } of pairs) {
    const actualMagnitude = Math.hypot(...actual.value);
    const expectedMagnitude = Math.hypot(...expected.value);
    if (actualMagnitude > candidatePeak.magnitude) {
      candidatePeak = { id: actual.id, magnitude: actualMagnitude };
    }
    if (expectedMagnitude > referencePeak.magnitude) {
      referencePeak = { id: expected.id, magnitude: expectedMagnitude };
    }
    referenceNorm = Math.hypot(referenceNorm, expectedMagnitude);
    const components = expected.value.map((value, component) => {
      const comparison = compareValue(actual.value[component], value, relTol, absTol);
      errorNorm = Math.hypot(errorNorm, actual.value[component] - value);
      return { ...comparison, component };
    });
    componentErrors.push({ referenceId: expected.id, candidateId: actual.id, components });
  }
  const rmsError = errorNorm / Math.sqrt(pairs.length);
  const referenceRms = referenceNorm / Math.sqrt(pairs.length);
  const normalizedRmsError = referenceNorm > 0 ? errorNorm / referenceNorm : null;
  const fieldPassed = Number.isFinite(rmsError) && Number.isFinite(referenceRms) &&
    (rmsError <= absTol || (normalizedRmsError !== null && normalizedRmsError <= relTol));
  return {
    rmsError, referenceRms, normalizedRmsError, fieldPassed, componentErrors,
    peak: {
      candidateId: candidatePeak.id, referenceId: referencePeak.id,
      ...compareValue(candidatePeak.magnitude, referencePeak.magnitude, relTol, absTol),
    },
  };
}

export function compareBenchmarkVectors(candidateRows, referenceRows, options = {}) {
  const { pointToleranceMm = 0.01, relativeTolerance = 0.10, absoluteTolerance = 0,
    criticalReferenceIds = [] } = options ?? {};
  const issues = [];
  const validOptions = !!options && typeof options === 'object' && !Array.isArray(options) &&
    [pointToleranceMm, relativeTolerance, absoluteTolerance].every(n => Number.isFinite(n) && n >= 0) &&
    Array.isArray(criticalReferenceIds) && Array.from(criticalReferenceIds).every(isId);
  if (!validOptions) issues.push({ type: 'INVALID_OPTIONS' });
  const reference = readRows(referenceRows, 'reference', issues);
  const candidate = readRows(candidateRows, 'candidate', issues);
  const width = reference[0]?.value.length;
  const consistentWidth = width !== undefined &&
    [...reference, ...candidate].every(row => row.value.length === width);
  if (width !== undefined && !consistentWidth) issues.push({ type: 'INCONSISTENT_VECTOR_WIDTH' });
  const pairs = validOptions && consistentWidth ? pairRows(candidate, reference, pointToleranceMm, issues) : [];
  const { componentErrors, ...metrics } = summaryOf(pairs, relativeTolerance, absoluteTolerance);
  const critical = validOptions ? [...new Set(criticalReferenceIds)].map(referenceId => {
    const pair = componentErrors.find(row => row.referenceId === referenceId);
    if (!pair) issues.push({ type: 'UNVERIFIED_CRITICAL_LOCATION', referenceId });
    return { referenceId, candidateId: pair?.candidateId ?? null, components: pair?.components ?? [],
      passed: !!pair && pair.components.every(component => component.passed) };
  }) : [];
  const worstComponents = componentErrors.flatMap(({ referenceId, candidateId, components }) =>
    components.map(component => ({ referenceId, candidateId, ...component })))
    .sort((a, b) => (b.absError ?? Infinity) - (a.absError ?? Infinity)).slice(0, 10);
  const referenceCount = Array.isArray(referenceRows) ? referenceRows.length : 0;
  return {
    passed: issues.length === 0 && pairs.length === referenceCount &&
      metrics.fieldPassed && metrics.peak?.passed === true &&
      critical.every(location => location.passed),
    coverage: { matched: pairs.length, reference: referenceCount,
      candidate: Array.isArray(candidateRows) ? candidateRows.length : 0,
      fraction: referenceCount ? pairs.length / referenceCount : 0 },
    issues, ...metrics, critical, worstComponents,
    pairs: pairs.map(({ actual, expected, distanceMm }) =>
      ({ candidateId: actual.id, referenceId: expected.id, distanceMm })),
  };
}
