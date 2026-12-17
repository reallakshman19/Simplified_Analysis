import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isDeepStrictEqual, parseArgs } from 'node:util';
import { buildS302BenchmarkInputs, runS302Benchmark } from '../src/3d-analysis/benchmarks/s302Benchmark.js';
import { S302_SUSTAINED_ALLOWABLE_MPA } from '../src/3d-analysis/benchmarks/s302Project.js';

const commits = {
  pinned: '8b12499de87a6b62fbf41d1839d633586e373e74',
  candidate: 'd396b5d5cc124c5913fd5639fd8584ea7d5da853',
};
const appRoot = fileURLToPath(new URL('../', import.meta.url));
const profiles = ['3D Calc', 'Appendix S settings'];

export async function benchmarkS302({ pinned = appRoot, candidate = null } = {}) {
  const inputs = buildS302BenchmarkInputs();
  const runs = {};
  for (const [version, path] of Object.entries({ pinned, candidate })) {
    if (!path) continue;
    const api = await import(pathToFileURL(resolve(path, 'src/core/pcd/pcdApi.js')).href);
    assert.equal(api.PCD_UPSTREAM.commit, commits[version], `Unexpected PCD pin in ${path}`);
    const solve = api.runPcdSolver;
    runs[version] = { commit: commits[version], profiles: {
      [profiles[0]]: runS302Benchmark({ inputs, solve, appendixS: false }),
      [profiles[1]]: runS302Benchmark({ inputs, solve }),
    } };
  }
  return { source: 'ASME B31.3-2022 Appendix S Example 2', allowableMPa: S302_SUSTAINED_ALLOWABLE_MPA,
    inputSha256: createHash('sha256').update(JSON.stringify(inputs)).digest('hex'),
    identicalPinResults: candidate ? isDeepStrictEqual(runs.pinned.profiles, runs.candidate.profiles) : null,
    runs };
}

function markdown(report) {
  const versions = Object.values(report.runs);
  const pins = versions.map(({ commit }) => commit.slice(0, 7));
  const number = (x) => `${Math.abs(x) < 0.0005 ? '0.000' : x.toFixed(3)}`;
  const lines = ['# ASME B31.3-2022 Appendix S Example 2', '', `Input SHA256 \`${report.inputSha256}\``, ''];
  if (report.identicalPinResults !== null) {
    lines.push(report.identicalPinResults ? 'Both pins returned identical reported values and solver states.' : 'The reported values or solver states differ between pins.', '');
  }
  for (const profile of profiles) {
    const values = versions.map((version) => version.profiles[profile]);
    lines.push(`## ${profile}`, '', '| Reference check | Units | ASME | ' + pins.join(' | ') + ' |',
      '| --- | --- | ' + Array(pins.length + 1).fill('---:').join(' | ') + ' |');
    values[0].checks.forEach(({ label, units, expected }, i) => {
      lines.push(`| ${label} | ${units} | ${expected} | ${values.map((v) => number(v.checks[i].actual)).join(' | ')} |`);
    });
    for (const [i, v] of values.entries()) {
      const worst = v.checks.reduce((a, b) => (b.percentError ?? 0) > (a.percentError ?? 0) ? b : a);
      lines.push('', `- \`${pins[i]}\` gave ${number(v.liftOff_mm)} mm operating vertical movement at node 50. Contact was ${v.contact.asInstalled.toLowerCase()} as installed, ${v.contact.operating.toLowerCase()} in OPE, ${v.contact.condition2.toLowerCase()} in sustained condition 2, and ${v.contact.condition3.toLowerCase()} in sustained condition 3. The computed sustained condition 3 stress at node 50 ${v.sustainedExceeded ? 'exceeded' : 'was within'} the published ${report.allowableMPa} MPa allowable. The largest relative difference was ${worst.percentError.toFixed(2)}% at ${worst.label}.`);
    }
    lines.push('');
  }
  return lines.join('\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const { values } = parseArgs({ options: { pinned: { type: 'string' }, candidate: { type: 'string' }, json: { type: 'boolean' } } });
  const result = await benchmarkS302(values);
  process.stdout.write(values.json ? `${JSON.stringify(result, null, 2)}\n` : markdown(result));
}
