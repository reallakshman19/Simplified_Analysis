import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// The app's first download holds only what main.jsx reaches through static imports.
// Benchmark samples and 3D Calc load on first use (sample panel, 3D Calc tab, "Send to GC 3D").
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const exts = ['', '.js', '.jsx', '.mjs', '.json', '/index.js', '/index.jsx'];
const resolve = (from, spec) => {
  if (!spec.startsWith('.')) return null;
  const base = path.resolve(path.dirname(from), spec);
  for (const e of exts) { const p = base + e; if (fs.existsSync(p) && fs.statSync(p).isFile()) return p; }
  return null;
};
function startGraph() {
  const entry = path.join(root, 'src/main.jsx');
  const seen = new Map([[entry, null]]);
  const queue = [entry];
  const staticImport = /(?:^|[;\n}])\s*(?:import|export)\s+(?:[^'"`;]*?\s+from\s+)?['"]([^'"]+)['"]/g;
  while (queue.length) {
    const file = queue.shift();
    if (!/\.(m?js|jsx)$/.test(file)) continue;
    const text = fs.readFileSync(file, 'utf8');
    for (const m of text.matchAll(staticImport)) {
      const dep = resolve(file, m[1]);
      if (dep && !seen.has(dep)) { seen.set(dep, file); queue.push(dep); }
    }
  }
  return seen;
}
const rel = (p) => path.relative(root, p).replace(/\\/g, '/');
const chain = (graph, file) => { const out = []; for (let f = file; f; f = graph.get(f)) out.unshift(rel(f)); return out.join(' -> '); };

test('the start download does not reach benchmark samples or 3D Calc', () => {
  const graph = startGraph();
  const kept = [
    /^src\/benchmarking\/samples\/(?!SampleTool\.jsx$)/,
    /^src\/3d-analysis\//,
    /^src\/calc-extended\/store\/useExtendedStore\.js$/,
    /^src\/vendors\/loadcalc-master-data\//,
  ];
  const leaks = [...graph.keys()].filter((f) => kept.some((re) => re.test(rel(f))));
  assert.deepEqual(leaks.map((f) => chain(graph, f)), []);
});

test('the sample button still loads its panel on demand', () => {
  const text = fs.readFileSync(path.join(root, 'src/benchmarking/samples/SampleTool.jsx'), 'utf8');
  assert.match(text, /lazy\(\(\)=>import\('\.\/SamplePanel\.jsx'\)\)/);
});
