const finite = (x) => typeof x === 'number' && Number.isFinite(x);

export function vendorInteraction(values = {}, allowables = {}, method = 'max') {
  const ratios = {};
  const missing = [];
  for (const key of ['F_r', 'F_l', 'F_c', 'M_r', 'M_l', 'M_c']) {
    const a = allowables?.[key];
    const v = values[key];
    const limit = typeof a === 'number' ? a : (v < 0 ? a?.negative : a?.positive);
    if (!finite(v) || !finite(limit) || limit <= 0) {
      missing.push(key);
      continue;
    }
    ratios[key] = Math.abs(v) / limit;
  }
  const used = Object.values(ratios);
  const methods = {
    max: () => Math.max(...used),
    linear: () => used.reduce((s, v) => s + v, 0),
    srss: () => Math.hypot(...used),
  };
  if (!methods[method]) throw new Error(`Unknown allowable interaction method '${method}'.`);
  const ratio = used.length ? methods[method]() : null;
  const status = ratio === null ? 'UNDEFINED' : ratio > 1 ? 'EXCEEDS' : missing.length ? 'PARTIAL' : 'WITHIN';
  return { method, ratios, missing, ratio, status };
}

export function mistShell({ R, T, r, f, F_r, M_l, M_c, coefficients = {} } = {}) {
  const K = [R, T, r, f].every((v) => finite(v) && v > 0) ? ((r * T) ** 2 * f) / Math.sqrt(R * T) : null;
  const { radial = 3, longitudinal = 1.5, circumferential = 1.15, referenceRadiusIn = 10 } = coefficients;
  const ok = K !== null && K > 0
    && [F_r, M_l, M_c].every(finite)
    && [radial, longitudinal, circumferential].every((v) => finite(v) && v >= 0)
    && finite(referenceRadiusIn) && referenceRadiusIn > 0;
  const stressRadial = ok ? radial * r * Math.abs(F_r) : null;
  const stressLong = ok ? longitudinal * Math.abs(M_l) : null;
  const stressCirc = ok ? circumferential * Math.sqrt(r / referenceRadiusIn) * Math.abs(M_c) : null;
  const interactionRatio = ok ? (stressRadial + stressLong + stressCirc) / (Math.PI * K) : null;
  return {
    K,
    stress_radial: stressRadial,
    stress_long: stressLong,
    stress_circ: stressCirc,
    interactionRatio,
    status: interactionRatio === null ? 'UNDEFINED' : interactionRatio > 1 ? 'EXCEEDS' : 'WITHIN',
  };
}

export function flangeScreen({ F_r, M_l, M_c, G, P_D, P_R, F_M = 1, axialCoefficient = 4, momentCoefficient = 16 } = {}) {
  const loads = [F_r, M_l, M_c].every(finite);
  const M_E = loads ? Math.hypot(M_l, M_c) : null;
  const F_E = loads ? Math.abs(F_r) : null;
  const dim = finite(G) && G > 0;
  const press = finite(P_D) && P_D >= 0 && finite(P_R) && P_R > 0;
  const validF = finite(F_M) && F_M >= 0 && [axialCoefficient, momentCoefficient].every((v) => finite(v) && v >= 0);

  const equivalentLoad = loads && dim && validF ? momentCoefficient * M_E + axialCoefficient * F_E * G : null;
  const allowableCapacity = dim && press && validF ? Math.PI * (G ** 3) * (P_R - P_D + F_M * P_R) : null;
  const externalEquivalentPsi = equivalentLoad !== null ? equivalentLoad / (Math.PI * (G ** 3)) : null;
  const totalEquivalentPsi = externalEquivalentPsi !== null && finite(P_D) && P_D >= 0 ? P_D + externalEquivalentPsi : null;
  const ratio = equivalentLoad !== null && allowableCapacity > 0 ? equivalentLoad / allowableCapacity : null;

  return {
    M_E,
    F_E,
    equivalentLoad,
    allowableCapacity,
    externalEquivalentPsi,
    totalEquivalentPsi,
    ratio,
    legacyStatus: press && P_D > P_R ? 'EXCEEDS' : ratio === null ? 'UNDEFINED' : ratio > 1 ? 'EXCEEDS' : 'WITHIN',
    equivalentPressureStatus: totalEquivalentPsi === null || !press ? 'UNDEFINED' : totalEquivalentPsi > P_R ? 'EXCEEDS' : 'WITHIN',
  };
}
