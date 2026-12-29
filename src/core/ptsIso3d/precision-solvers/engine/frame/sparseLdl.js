import {compensatedRow} from './linearRefinement.js';
import {degreeQueue} from '../../../../../vendors/pts-iso3d/src/iso3d/solvers/engine/frame/degreeQueue.js';
export function sparseMatrix(n) {
  return Array.from({ length: n }, () => new Map());
}

export function addSparse(rows, i, j, v) {
  if (v === 0) return;
  const r = rows[i];
  const next = (r.get(j) ?? 0) + v;
  if (next === 0) r.delete(j);
  else r.set(j, next);
}

export function sparseMultiply(rows, x) {
  return rows.map((r) => {
    return compensatedRow(r,x,true);
  });
}

export function solveDenseScaled(K, rhs, free, fixed, springs, pivotTolerance = 1e-13) {
  const n = free.length;
  const u = Array(rhs.length).fill(0);
  for (const [i, v] of fixed) u[i] = v;
  if (!n) return { u, statistics: { algorithm: 'trivial-all-fixed', denseEquivalentEntries: rhs.length ** 2 } };

  const fr = free.map((i) => rhs[i] - [...fixed].reduce((s, [j, v]) => s + (K[i][j] || 0) * v, 0));
  const red = free.map((i) => free.map((j) => K[i][j] + (i === j ? springs[i] : 0)));
  const d = red.map((r, i) => Math.sqrt(r[i]));
  if (d.some((v) => !(v > 0))) throw new Error('Unrestrained or zero-stiffness DOF.');

  const a = red.map((r, i) => [...r.map((v, j) => v / d[i] / d[j]), fr[i] / d[i]]);
  for (let i = 0; i < n; i += 1) {
    let p = i;
    for (let j = i + 1; j < n; j += 1) if (Math.abs(a[j][i]) > Math.abs(a[p][i])) p = j;
    if (!Number.isFinite(a[p][i]) || Math.abs(a[p][i]) < pivotTolerance) {
      throw new Error('Singular or ill-conditioned frame: check physical supports.');
    }
    [a[p], a[i]] = [a[i], a[p]];
    for (let j = i + 1; j < n; j += 1) {
      const q = a[j][i] / a[i][i];
      for (let k = i; k <= n; k += 1) a[j][k] -= q * a[i][k];
    }
  }
  const x = Array(n).fill(0);
  for (let i = n - 1; i >= 0; i -= 1) {
    let v = a[i][n];
    for (let j = i + 1; j < n; j += 1) v -= a[i][j] * x[j];
    x[i] = v / a[i][i];
  }
  for (let i = 0; i < n; i += 1) u[free[i]] = x[i] / d[i];
  return { u, statistics: { algorithm: 'dense-scaled-pivoted', denseEquivalentEntries: rhs.length ** 2 } };
}

export function solveSparseSystem(rows, rhs, free, fixed, springs, { pivotTolerance = 1e-13 } = {}) {
  const n = free.length;
  const u = Array(rows.length).fill(0);
  for (const [i, v] of fixed) u[i] = v;
  if (!n) return { u, statistics: { algorithm: 'sparse-all-fixed', assembledNonzeros: 0 } };

  const index = new Map(free.map((d, i) => [d, i]));
  const d = free.map((i) => Math.sqrt((rows[i].get(i) ?? 0) + springs[i]));
  if (d.some((v) => !(v > 0))) throw new Error('Unrestrained or zero-stiffness DOF.');

  const a = sparseMatrix(n);
  const b = free.map((i, k) => {
    let f = rhs[i];
    for (const [j, v] of rows[i]) {
      if (fixed.has(j)) f -= v * fixed.get(j);
      else if (index.has(j)) addSparse(a, k, index.get(j), v / d[k] / d[index.get(j)]);
    }
    addSparse(a, k, k, springs[i] / (d[k] ** 2));
    return f / d[k];
  });

  const active = degreeQueue(a);
  const steps = [];
  let entries = a.reduce((s, r) => s + r.size, 0);
  let peak = entries;

  while (active.size) {
    const p = active.pop();
    const pivot = a[p].get(p) ?? 0;
    if (!Number.isFinite(pivot) || pivot <= pivotTolerance) {
      throw new Error('Singular or ill-conditioned frame: check physical supports.');
    }
    const neighbors = [...a[p]].filter(([j]) => j !== p && active.has(j));
    const factors = neighbors.map(([j, v]) => [j, v / pivot]);
    steps.push({ p, pivot, rhs: b[p], neighbors });
    for (const [i, li] of factors) {
      b[i] -= li * b[p];
      if (a[i].delete(p)) entries -= 1;
      for (const [j, v] of neighbors) {
        const had = a[i].has(j);
        addSparse(a, i, j, -li * v);
        entries += Number(a[i].has(j)) - Number(had);
      }
    }
    entries -= a[p].size;
    a[p].clear();
    for(const [i] of neighbors)active.update(i);
    peak = Math.max(peak, entries);
  }

  const x = Array(n).fill(0);
  for (let k = steps.length - 1; k >= 0; k -= 1) {
    const { p, pivot, rhs: rVal, neighbors } = steps[k];
    let v = rVal;
    for (const [j, c] of neighbors) v -= c * x[j];
    x[p] = v / pivot;
  }
  for (let i = 0; i < n; i += 1) u[free[i]] = x[i] / d[i];
  return {
    u,
    statistics: {
      algorithm: 'sparse-scaled-LDL-min-degree',
      assembledNonzeros: rows.reduce((s, r) => s + r.size, 0),
      peakReducedNonzeros: peak,
      factorNonzeros: steps.reduce((s, r) => s + r.neighbors.length + 1, 0),
      denseEquivalentEntries: rows.length ** 2,
    },
  };
}
