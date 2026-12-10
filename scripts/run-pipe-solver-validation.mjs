/**
 * Produce the Pipe Solver configuration validation record from production
 * solver replays and Chromium observations. Inputs are the frozen mock cases
 * and the browser spec. Missing, skipped, incomplete, or failed required
 * evidence produces a nonzero exit and remains visible in both reports.
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { stableStringify } from '../src/benchmarking/tabBenchmarkContracts.js';
import { PIPE_SOLVER_METHODS, PIPE_SOLVER_MOCKS, PIPE_SOLVER_REGRESSION_MOCKS } from '../src/calc-extended/mocks/pipeSolverMocks.js';
import { buildManual2DProfile } from '../src/calc-extended/solver/buildManual2DProfile.js';
import { runExtendedSolver } from '../src/calc-extended/solver/ExtendedSolver.js';
import { run2DScreeningSolver } from '../src/calc-extended/solver/run2DScreeningSolver.js';
import { solvePipeRack } from '../src/core/solvers/piperack/solvePipeRack.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SPEC = 'e2e/pipe-solver-validation.spec.js';
const RUNNER = ['scripts/run-playwright.mjs', SPEC, '--project=chromium', '--reporter=json', '--workers=1', '--retries=0', '--timeout=60000'];
const REPORT = 'reports/pipe-solver-validation';
const TOLERANCE = Object.freeze({ absolute: 1e-8, relative: 1e-9, formula: 'max(absolute, relative × |expected|)' });
// S9b: the 3D Solver sub-tab is retired, so its four fixtures have no Pipe Solver browser case; they
// keep their numerical case here (ExtendedSolver still runs the 3D Calc lumped route) and open in
// 3D Calc in e2e/3d-calc-former-3d-solver.spec.js.
const PRIMARY = Object.values(PIPE_SOLVER_MOCKS).flat().filter((fixture) => fixture.subtab !== '3d');
const NUMERICAL = [...PIPE_SOLVER_MOCKS['2d'], ...PIPE_SOLVER_MOCKS['3d'], ...PIPE_SOLVER_MOCKS.piperack];
const NUMERICAL_IDS = new Set(NUMERICAL.map(({ id }) => id));

/** Run each primary engineering case using the same production adapter and solver as the UI. */
export function evaluatePipeSolverAnalytical() {
  return NUMERICAL.flatMap((fixture) => PIPE_SOLVER_METHODS.map((methodology) => {
    const expectedResult = fixture.expectations[methodology];
    const base = { fixtureId: fixture.id, methodology, fixtureHash: hashJson(fixture.inputs) };
    try {
      const { inputs, subtab } = fixture;
      let result;
      let differences;
      if (subtab === 'piperack') {
        result = solvePipeRack(inputs.lines, inputs.globalSettings, methodology, inputs.globalInputs);
        differences = compareValues(expectedResult, result, 'result');
      } else if (subtab === '2d') {
        const geometry = buildManual2DProfile(inputs.shape, inputs.geometry);
        const { nodes, segments, anchors, ...engineSettings } = fixture.engineInput;
        result = run2DScreeningSolver({
          shape: inputs.shape,
          geometry: inputs.geometry,
          ...engineSettings,
          ...geometry,
          methodology,
        });
        differences = [
          ...compareValues({ nodes, segments, anchors }, geometry, 'profile'),
          ...compareValues(expectedResult, result, 'result'),
        ];
      } else {
        result = runExtendedSolver({ ...inputs, methodology });
        differences = compareValues(expectedResult, result, 'result');
      }
      return { ...base, outcome: differences.length === 0 ? 'PASS' : 'FAIL', solverVerdict: result.status, differences };
    } catch (error) {
      return { ...base, outcome: 'FAIL', solverVerdict: null, differences: [error.message] };
    }
  }));
}

/** Run the required browser matrix, preserve observations, and write Markdown and JSON evidence. */
export function runPipeSolverValidation() {
  const source = readSourceFingerprint();
  const analytical = evaluatePipeSolverAnalytical();
  const browserRun = spawnSync(process.execPath, RUNNER, {
    cwd: ROOT,
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
  });
  const errors = [];
  let specs = [];
  try {
    const browserReport = JSON.parse(browserRun.stdout);
    specs = readSpecs(browserReport.suites);
    errors.push(...(browserReport.errors || []).map((error) => error.message));
  } catch (error) {
    errors.push(`Playwright did not return its JSON report. ${error.message}`);
  }
  if (browserRun.error) errors.push(browserRun.error.message);
  if (browserRun.status !== 0 && browserRun.stderr?.trim()) errors.push(browserRun.stderr.trim());
  if (readSourceFingerprint().sha256 !== source.sha256) {
    errors.push('Source files changed while validation was running. Rerun against a stable worktree.');
  }
  const cases = [
    ...readCases(PRIMARY, 'PRIMARY', specs),
    ...readCases(PIPE_SOLVER_REGRESSION_MOCKS, 'REGRESSION', specs),
  ];
  const summary = {
    primary: cases.filter((row) => row.category === 'PRIMARY').length,
    regressions: cases.filter((row) => row.category === 'REGRESSION').length,
    browserPassed: cases.filter((row) => row.outcome === 'PASS').length,
    browserFailed: cases.filter((row) => row.outcome === 'FAIL').length,
    browserNotRun: cases.filter((row) => row.outcome === 'NOT_RUN').length,
    analyticalPassed: analytical.filter((row) => row.outcome === 'PASS').length,
    analyticalFailed: analytical.filter((row) => row.outcome === 'FAIL').length,
    browserExitCode: browserRun.status ?? 1,
  };
  if (summary.primary !== 16 || summary.regressions !== 12 || analytical.length !== 18) {
    errors.push('Required matrix must define 16 primary, 12 regression, and 18 analytical cases.');
  }
  const passed = errors.length === 0 && summary.browserPassed === 28 && summary.analyticalPassed === 18 && summary.browserExitCode === 0;
  const report = {
    schema: 'pipe-solver-validation/v1', basis: '[SIMULATED]', outcome: passed ? 'PASS' : 'FAIL', source,
    reproduction: { validation: 'npm run benchmark:pipe-solver', browser: `node ${RUNNER.join(' ')}` },
    tolerance: TOLERANCE, summary, errors, analytical, cases,
  };
  fs.mkdirSync(path.join(ROOT, 'reports'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, `${REPORT}.json`), `${JSON.stringify(report, null, 2)}\n`);
  fs.writeFileSync(path.join(ROOT, `${REPORT}.md`), renderMarkdown(report));
  console.log(`Pipe Solver validation: ${summary.browserPassed}/28 browser cases, ${summary.analyticalPassed}/18 analytical cases.`);
  for (const row of cases.filter(({ outcome }) => outcome !== 'PASS')) {
    console.error(` - ${row.caseId}/${row.methodology}: ${row.outcome} ${row.validationErrors[0] || ''}`);
  }
  for (const row of analytical.filter(({ outcome }) => outcome !== 'PASS')) {
    console.error(` - analytical ${row.fixtureId}/${row.methodology}: ${row.differences[0]}`);
  }
  errors.forEach((error) => console.error(error));
  return report;
}

function readCases(fixtures, category, specs) {
  return fixtures.flatMap((fixture) => PIPE_SOLVER_METHODS.map((methodology) => {
    const title = `PIPE-SOLVER/${fixture.id}/${methodology}`;
    const matches = specs.filter((entry) => entry.title === title);
    const results = matches[0]?.tests.flatMap((test) => test.results) || [];
    const result = results.at(-1);
    const validationErrors = [];
    if (matches.length !== 1) validationErrors.push(`Expected one browser case named ${title}. Found ${matches.length}.`);
    if (result?.status && result.status !== 'passed') {
      validationErrors.push(`Playwright verdict: ${result.status}.`, ...(result.errors || []).map((error) => error.message));
    }
    const attachment = result?.attachments?.findLast(({ name }) => name === 'pipe-solver-evidence');
    const observation = readObservation(attachment, validationErrors);
    const expected = fixture.expectations?.[methodology] ?? observation?.expected ?? null;
    if (observation) {
      if (observation.caseId !== fixture.id || observation.fixtureId !== fixture.id || observation.methodology !== methodology || observation.subtab !== fixture.subtab) {
        validationErrors.push('Browser evidence fixture, subtab, or methodology differs from the required case.');
      }
      if (category === 'PRIMARY' && NUMERICAL_IDS.has(fixture.id)) {
        validationErrors.push(...compareValues(expected, observation.actual, 'browser result'));
      }
    }
    let outcome = validationErrors.length === 0 && result?.status === 'passed' ? 'PASS' : 'FAIL';
    if (matches.length === 0 || result?.status === 'skipped' || !result) outcome = 'NOT_RUN';
    return {
      caseId: fixture.id, fixtureId: fixture.id, configuration: fixture.label, subtab: fixture.subtab, methodology, category,
      basis: '[SIMULATED]', fixtureHash: hashJson(fixture.inputs),
      input: observation?.input ?? fixture.inputs,
      inputHash: hashJson(observation?.input ?? fixture.inputs),
      expected, actual: observation?.actual ?? null, units: observation?.units ?? null, tolerance: TOLERANCE,
      solverVerdict: observation?.solverStatus ?? null, runId: observation?.runId ?? null,
      diagnostic: observation?.diagnostic ?? null,
      artifact: attachment?.path ? path.relative(ROOT, attachment.path).replaceAll('\\', '/') : observation ? `${SPEC} · ${title}` : null,
      outcome, validationErrors,
    };
  }));
}

function readSpecs(suites) {
  return suites.flatMap((suite) => [...(suite.specs || []), ...readSpecs(suite.suites || [])]);
}

function readObservation(attachment, errors) {
  if (!attachment) {
    errors.push('Missing pipe-solver-evidence attachment.');
    return null;
  }
  try {
    const content = attachment.body ? Buffer.from(attachment.body, 'base64').toString('utf8') : fs.readFileSync(attachment.path, 'utf8');
    const data = JSON.parse(content);
    if (!data || typeof data !== 'object' || !Object.hasOwn(data, 'actual') || !Object.hasOwn(data, 'expected')) {
      throw new TypeError('Expected a JSON observation with actual and expected values.');
    }
    return data;
  } catch (error) {
    errors.push(`Invalid pipe-solver-evidence attachment. ${error.message}`);
    return null;
  }
}

function compareValues(expected, actual, location) {
  if (typeof expected === 'number') {
    const limit = Math.max(TOLERANCE.absolute, TOLERANCE.relative * Math.abs(expected));
    if (Number.isFinite(actual) && Math.abs(actual - expected) <= limit) return [];
  } else if (Array.isArray(expected) && Array.isArray(actual) && expected.length === actual.length) {
    return expected.flatMap((value, index) => compareValues(value, actual[index], `${location}[${index}]`));
  } else if (expected && !Array.isArray(expected) && typeof expected === 'object' && actual && typeof actual === 'object') {
    return Object.entries(expected).flatMap(([key, value]) => compareValues(value, actual[key], `${location}.${key}`));
  } else if (Object.is(expected, actual)) {
    return [];
  }
  return [`${location} expected ${JSON.stringify(expected)}, received ${JSON.stringify(actual)}.`];
}

function hashJson(value) {
  return createHash('sha256').update(stableStringify(value)).digest('hex');
}

function readSourceFingerprint() {
  const paths = ['src', 'scripts', 'e2e', 'benchmarks', 'package.json', 'package-lock.json', 'playwright.config.js'];
  const revision = readGit(['rev-parse', 'HEAD']).trim();
  const files = readGit(['ls-files', '--cached', '--others', '--exclude-standard', '-z', '--', ...paths]).split('\0').filter(Boolean);
  const entries = [...new Set(files)].sort().map((name) => {
    const filename = path.join(ROOT, name);
    const digest = fs.existsSync(filename) ? createHash('sha256').update(fs.readFileSync(filename)).digest('hex') : null;
    return [name, digest];
  });
  const dirty = readGit(['status', '--porcelain=1', '--untracked-files=normal', '--', ...paths]).trim() !== '';
  return { revision, dirty, sha256: hashJson(entries) };
}

function readGit(args) {
  const result = spawnSync('git', args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 });
  if (result.status !== 0) throw new Error(`Cannot record source revision. ${result.error?.message || result.stderr}`);
  return result.stdout;
}

function renderMarkdown(report) {
  const result = [
    '# Pipe Solver validation record', '',
    `**${report.outcome}** · ${report.summary.browserPassed}/28 browser cases · ${report.summary.analyticalPassed}/18 analytical comparisons`, '',
    `- **Input basis** ${report.basis}`,
    `- **Source revision** ${report.source.revision}${report.source.dirty ? ' with local source changes' : ''}`,
    `- **Source SHA-256** ${report.source.sha256}`,
    `- **Reproduce** ${report.reproduction.validation}`,
    `- **Numerical tolerance** ${report.tolerance.formula} with absolute ${report.tolerance.absolute} and relative ${report.tolerance.relative}.`, '',
    'The [JSON record](pipe-solver-validation.json) contains case inputs, precision, units, and browser observations.', '',
    '| Subtab | Configuration | Executed method | Case | Solver verdict | Test | Input SHA-256 |',
    '| --- | --- | --- | --- | --- | --- | --- |',
  ];
  for (const row of report.cases) {
    result.push(`| ${row.subtab} | ${row.configuration} | ${row.methodology} | ${row.category} | ${row.solverVerdict ?? '—'} | **${row.outcome}** | \`${row.inputHash}\` |`);
  }
  result.push('', '## Principal numerical comparisons', '', 'Each cell shows expected / actual. The JSON record has the remaining values at full precision.', '',
    '| Case | Method | Force by axis (lbf) | Stress by axis (psi) | Required rack legs (ft) |',
    '| --- | --- | --- | --- | --- |');
  for (const row of report.cases.filter(({ caseId }) => NUMERICAL_IDS.has(caseId))) {
    const forces = axisValues(row.expected?.axes, row.actual?.axes, 'force');
    const stresses = axisValues(row.expected?.axes, row.actual?.axes, 'stress');
    const legs = row.expected?.lines?.map(({ id, dimensions }, index) => (
      `${id} ${comparison(dimensions.L_req_ft, row.actual?.lines?.[index]?.dimensions?.L_req_ft)}`
    )).join(', ');
    result.push(`| ${row.caseId} | ${row.methodology} | ${forces ?? '—'} | ${stresses ?? '—'} | ${legs ?? '—'} |`);
  }
  const failed = report.cases.filter((row) => row.outcome !== 'PASS');
  if (failed.length || report.errors.length || report.summary.analyticalFailed) {
    result.push('', '## Outstanding evidence', '');
    result.push(...report.errors.map((error) => `- ${oneLine(error)}`));
    result.push(...failed.map((row) => `- ${row.caseId}/${row.methodology} ${row.outcome}. ${oneLine(row.validationErrors[0])}`));
    result.push(...report.analytical.filter((row) => row.outcome !== 'PASS').map((row) => `- Analytical ${row.fixtureId}/${row.methodology}. ${oneLine(row.differences.join(' '))}`));
  }
  return `${result.join('\n')}\n`;
}

function axisValues(expected, actual, quantity) {
  return expected && Object.entries(expected).map(([axis, values]) => `${axis} ${comparison(values[quantity], actual?.[axis]?.[quantity])}`).join(', ');
}

function comparison(expected, actual) {
  return `${expected.toFixed(4)} / ${Number.isFinite(actual) ? actual.toFixed(4) : '—'}`;
}

function oneLine(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const report = runPipeSolverValidation();
  if (report.outcome !== 'PASS') process.exitCode = 1;
}
