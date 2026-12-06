// Frame (stiffness) reference for LOADCALC's Accuracy step (port step 4).
// Reads a model LOADCALC exported (schema loadcalc-frame-model/v1: one 3D Calc
// model per load case, same geometry, plus the supports with tag, position and
// whether the support holds up only), solves each case with the 3D Calc frame
// method, and writes LOADCALC's reference CSV (# vertical: Z, # sign:
// down-positive; tag, node, case, FZ (N), X, Y, Z (mm)).
//
// Up-only supports (rests) may lift off: when one would pull down, the one
// pulling hardest is released and the case is solved again, until none pulls.
// A released rest is written with 0 N. Nothing project-specific is in this
// script: the model file stays where LOADCALC wrote it (not in this repo).
// Run: node scripts/frame-reference-from-model.mjs <model.json> <out.csv> [summary.json]
import { readFileSync, writeFileSync } from 'node:fs';
import { solveFrameSupportLoads } from '../src/3d-analysis/solvers/frameSupportLoads.js';

const [input, output, summaryPath] = process.argv.slice(2);
if (!input || !output) {
  console.error('Usage: node scripts/frame-reference-from-model.mjs <model.json> <out.csv> [summary.json]');
  process.exit(2);
}
const data = JSON.parse(readFileSync(input, 'utf8'));
if (data.schema !== 'loadcalc-frame-model/v1') throw new Error(`Unexpected schema ${data.schema}`);
const verticalAxis = data.verticalAxis || 'Z';
const v = verticalAxis.toLowerCase();
const MAX_RELEASES = 50;

/** Solves one case, releasing up-only supports that pull down, one at a time. */
export function solveWithLiftOff(model, supports) {
  const upOnly = new Set(supports.filter((s) => s.upOnly).map((s) => s.id));
  const released = [];
  let current = structuredClone(model), result;
  for (let i = 0; i <= MAX_RELEASES; i += 1) {
    result = solveFrameSupportLoads(current, { verticalAxis });
    if (result.frame?.status === 'UNDEFINED' || result.summary?.totalReaction_N === null) break;
    const pulling = result.supportReactions
      .filter((r) => upOnly.has(r.supportId) && !released.includes(r.supportId) && r.reaction_N < -0.5)
      .sort((a, b) => a.reaction_N - b.reaction_N);
    if (!pulling.length) break;
    released.push(pulling[0].supportId);
    current = { ...current, supports: current.supports.map((s) => (s.id === pulling[0].supportId ? { ...s, restraint: { ...s.restraint, [v]: false } } : s)) };
  }
  return { result, released };
}

// A tag on several supports is left blank: those rows are matched by node position.
const tagCount = data.supports.reduce((m, s) => m.set(s.tag, (m.get(s.tag) || 0) + 1), new Map());
const rows = ['# vertical: Z', '# sign: down-positive', `# source: Simplified_Analysis 3D Calc frame method (${data.source || 'LOADCALC export'}); rests lift off`, 'tag,node,case,FZ (N),X (mm),Y (mm),Z (mm)'];
const summary = { source: data.source, cases: {} };
for (const [caseId, model] of Object.entries(data.cases)) {
  const { result, released } = solveWithLiftOff(model, data.supports);
  const byId = new Map(result.supportReactions.map((r) => [r.supportId, r]));
  const totalWeightN = model.segments.reduce((s, seg) => s + (seg.component?.componentWeight_kg || 0), 0) * 9.80665;
  summary.cases[caseId] = {
    status: result.frame?.status, softRotationSprings: result.frame?.softRotationSprings, freeForceResidualN: result.frame?.freeForceResidualN,
    totalReactionN: result.summary?.totalReaction_N, totalWeightN, imbalanceN: result.summary?.imbalance_N,
    released: released.map((id) => data.supports.find((s) => s.id === id)?.tag || id),
    diagnostics: result.diagnostics.map((d) => `${d.code}: ${d.message}`),
  };
  for (const support of data.supports) {
    const reaction = byId.get(support.id)?.reaction_N;
    const value = released.includes(support.id) ? 0 : reaction;
    const p = support.positionMm;
    rows.push([tagCount.get(support.tag) > 1 ? '' : support.tag, support.nodeId, caseId, Number.isFinite(value) ? value.toFixed(1) : '', p.x, p.y, p.z].join(','));
  }
}
writeFileSync(output, `${rows.join('\n')}\n`);
if (summaryPath) writeFileSync(summaryPath, JSON.stringify(summary, null, 2));
for (const [caseId, s] of Object.entries(summary.cases)) {
  console.log(`${caseId}: ${s.status}, reactions ${(s.totalReactionN / 1000).toFixed(2)} kN of ${(s.totalWeightN / 1000).toFixed(2)} kN weight, released ${s.released.length ? s.released.join(' ') : 'none'}, soft springs ${s.softRotationSprings}, residual ${s.freeForceResidualN}`);
  s.diagnostics.forEach((d) => console.log(`  ${d}`));
}
console.log(`written ${output}`);
