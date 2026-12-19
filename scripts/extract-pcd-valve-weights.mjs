/**
 * Copies PipeComponentData's valve weights into src/core/pcd/pcdValveWeights.json as compact rows, so the
 * app does not download PCD's valve packs (about 4 MB) to look up a weight.
 *   node scripts/extract-pcd-valve-weights.mjs <PipeComponentData checkout>
 * The checkout must be committed: its commit is recorded.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const repo = process.argv[2];
if (!repo) throw new Error('Usage: node scripts/extract-pcd-valve-weights.mjs <PipeComponentData checkout>');
const PACKS = ['valves', 'valves-expanded', 'valves-loadcalc-expanded', 'valves-specialty-expanded'].map((name) => `data/normalized/${name}.json`);
const TYPES = ['GATE', 'GLOBE', 'SWING_CHECK', 'CONTROL', 'WAFER_CHECK', 'BUTTERFLY_WAFER', 'BUTTERFLY_LUG', 'BALL_FULL_BORE', 'BALL_REDUCED_BORE', 'BALL_SHORT_PATTERN', 'BUTTERFLY_TRIPLE_OFFSET', 'ESDV', 'XCV'];
const git = (...args) => execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8' }).trim();
if (git('status', '--porcelain', '--', ...PACKS)) throw new Error('The PCD valve packs have uncommitted changes');

const files = {}, weights = new Map();
for (const file of PACKS) {
  const text = fs.readFileSync(path.join(repo, file), 'utf8').replace(/\r\n/g, '\n');
  files[file] = createHash('sha256').update(text).digest('hex');
  for (const row of JSON.parse(text).rows) {
    const fact = row.weights?.rfRtjKg ?? row.weights?.waferKg ?? row.weights?.lugKg;
    if (!TYPES.includes(row.valveType) || row.endType === 'BUTTWELD' || fact?.basis !== 'SOURCE_VALUE' || !(fact.value > 0)) continue;
    const key = JSON.stringify([row.valveType, row.dn, Number(row.classRating)]);
    const entry = row.source.startsWith('docs/LoadCalc/') ? [fact.value, 'LOADCALC'] : [fact.value], known = weights.get(key);
    if (known && String(known) !== String(entry)) throw new Error(`${key}: PCD lists ${known} and ${entry} kg`);
    weights.set(key, entry);
  }
}
const rows = [...weights].map(([key, entry]) => [...JSON.parse(key), ...entry]).sort((a, b) => TYPES.indexOf(a[0]) - TYPES.indexOf(b[0]) || a[2] - b[2] || a[1] - b[1]);
const missing = TYPES.filter((type) => !rows.some((row) => row[0] === type));
if (missing.length) throw new Error(`No PCD weights for ${missing.join(', ')}`);
const out = path.join(path.dirname(fileURLToPath(import.meta.url)), '../src/core/pcd/pcdValveWeights.json');
const head = { source: 'PipeComponentData data/normalized', upstreamCommit: git('rev-parse', 'HEAD'), files, columns: ['valve type', 'DN', 'class', 'kg', 'LOADCALC when PCD took the weight from there'] };
fs.writeFileSync(out, JSON.stringify(head, null, 2).replace(/\n}$/, ',\n  "rows": [\n') + rows.map((row) => `    ${JSON.stringify(row)}`).join(',\n') + '\n  ]\n}\n');
console.log(`wrote ${rows.length} valve weights from ${head.upstreamCommit.slice(0, 7)}:`, TYPES.map((type) => `${type} ${rows.filter((row) => row[0] === type).length}`).join(', '));
