const GQ_X = [-0.7745966692414834, 0, 0.7745966692414834];
const GQ_W = [5 / 9, 8 / 9, 5 / 9];

export function solveTridiagonal(n, a, b, c, rhs) {
  if (n <= 0) return [];
  const c2 = [...c];
  const d2 = [...rhs];
  const b2 = [...b];
  for (let i = 1; i < n; i += 1) {
    const m = a[i] / b2[i - 1];
    b2[i] -= m * c2[i - 1];
    d2[i] -= m * d2[i - 1];
  }
  const x = Array(n).fill(0);
  x[n - 1] = d2[n - 1] / b2[n - 1];
  for (let i = n - 2; i >= 0; i -= 1) x[i] = (d2[i] - c2[i] * x[i + 1]) / b2[i];
  return x;
}

export function spanEndSlopeTerms(loads, x0, x1) {
  const L = x1 - x0;
  let sixAaL = 0;
  let sixAbL = 0;
  let totalF = 0;
  let momentRight = 0;
  for (const ld of loads) {
    if (ld.chainageMm !== undefined) {
      if (ld.chainageMm < x0 || ld.chainageMm >= x1) continue;
      const a = ld.chainageMm - x0;
      const b = L - a;
      totalF += ld.forceN;
      momentRight += ld.forceN * a;
      sixAaL += (ld.forceN * a * (L * L - a * a)) / L;
      sixAbL += (ld.forceN * b * (L * L - b * b)) / L;
    } else {
      const s = Math.max(x0, ld.startMm);
      const e = Math.min(x1, ld.endMm);
      if (e <= s) continue;
      const w = ld.forceN / Math.max(1e-9, ld.endMm - ld.startMm);
      const segF = w * (e - s);
      totalF += segF;
      momentRight += segF * ((s + e) / 2 - x0);
      const mid = (s + e) / 2;
      const half = (e - s) / 2;
      for (let g = 0; g < 3; g += 1) {
        const a = mid + half * GQ_X[g] - x0;
        const b = L - a;
        const dw = w * half * GQ_W[g];
        sixAaL += (dw * a * (L * L - a * a)) / L;
        sixAbL += (dw * b * (L * L - b * b)) / L;
      }
    }
  }
  return { L, sixAaL, sixAbL, totalF, momentRight };
}
