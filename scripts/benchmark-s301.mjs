import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isDeepStrictEqual, parseArgs } from 'node:util';
import { buildS301BenchmarkInput, runS301Benchmark } from '../src/3d-analysis/benchmarks/s301Benchmark.js';

const commits = {
  pinned: '8b12499de87a6b62fbf41d1839d633586e373e74',
  candidate: 'd396b5d5cc124c5913fd5639fd8584ea7d5da853',
};
const appRoot = fileURLToPath(new URL('../', import.meta.url));

async function benchmarkS301({ pinned = appRoot, candidate = null } = {}) {
  const { solverId, geometry, baseSettings, cases, ranges } = buildS301BenchmarkInput();
  const input = { solverId, geometry, baseSettings, cases, ranges };
  const runs = {};
  for (const [version, path] of Object.entries({ pinned, candidate })) {
    if (!path) continue;
    const api = await import(pathToFileURL(resolve(path, 'src/core/pcd/pcdApi.js')).href);
    assert.equal(api.PCD_UPSTREAM.commit, commits[version], `Unexpected PCD pin in ${path}`);
    runs[version] = { commit: commits[version], result: runS301Benchmark({ input, solve: api.runPcdSolver }) };
  }
  return { source: 'ASME B31.3-2022 Appendix S Example 1',
    inputSha256: createHash('sha256').update(JSON.stringify(input)).digest('hex'),
    identicalPinResults: candidate ? isDeepStrictEqual(runs.pinned.result, runs.candidate.result) : null, runs };
}

function markdown(report) {
  const versions = Object.values(report.runs);
  const pins = versions.map(({ commit }) => commit.slice(0, 7));
  const lines = [`# ${report.source}`, '', `Input SHA256 \`${report.inputSha256}\``, ''];
  if (report.identicalPinResults !== null) {
    lines.push(report.identicalPinResults ? 'Both pins returned identical benchmark results.' : 'The benchmark results differ between pins.', '');
  }
  lines.push('References use the published SI values from Tables S301.5.1, S301.5.2, S301.6, and S301.7.', '',
    `| Reference check | Units | ASME | ${pins.join(' | ')} |`, `| --- | --- | ---: | ${pins.map(() => '---:').join(' | ')} |`);
  versions[0].result.checks.forEach(({ label, units, expected }, i) => {
    lines.push(`| ${label} | ${units} | ${expected} | ${versions.map(({ result }) => result.checks[i].actual.toFixed(3)).join(' | ')} |`);
  });
  return lines.join('\n');
}

const { values } = parseArgs({ options: { pinned: { type: 'string' }, candidate: { type: 'string' }, json: { type: 'boolean' } } });
const report = await benchmarkS301(values);
process.stdout.write(values.json ? `${JSON.stringify(report, null, 2)}\n` : `${markdown(report)}\n`);
