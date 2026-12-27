const positiveZero=v=>v===0?0:v;
const finite = (x) => typeof x === 'number' && Number.isFinite(x);
const isVec = (v, n) => Array.isArray(v) && v.length === n && v.every(finite);
const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

const unit = (v) => {
  if (!isVec(v, 3) || Math.hypot(...v) < 1e-12) throw new Error('Invalid nozzle direction vector.');
  const mag = Math.hypot(...v);
  return v.map((x) => x / mag);
};

export function nozzleAxes(radial, longitudinal) {
  const r = unit(radial);
  const v = unit(longitudinal);
  const proj = dot(r, v);
  const l = unit(v.map((x, i) => x - proj * r[i]));
  return [r, l, cross(r, l)];
}

export function translateWrench(w, pointMm) {
  if (!isVec(w?.forceN, 3) || !isVec(w?.momentNmm, 3) || !isVec(w?.pointMm, 3) || !isVec(pointMm, 3)) {
    throw new Error('Complete 3D wrench and target point required.');
  }
  const offset = w.pointMm.map((v, i) => v - pointMm[i]);
  const mShift = cross(offset, w.forceN);
  return {
    ...w,
    pointMm: [...pointMm],
    forceN: [...w.forceN],
    momentNmm: w.momentNmm.map((v, i) => v + mShift[i]),
  };
}

export function fromFrameReaction(frameResult, geometry, nodeId) {
  const n = geometry?.nodes?.find((node) => node.id === nodeId);
  const r = frameResult?.nodeResults?.[nodeId] ?? frameResult?.results?.nodeResults?.[nodeId];
  if (!n || !isVec(r?.reaction, 6)) throw new Error(`Spatial reaction unavailable at ${nodeId}.`);
  if (!r.fixed?.length && !r.springs?.some((x) => x > 0) && !r.contacts?.length && !r.reaction.some(x=>Math.abs(x)>1e-8)) {
    throw new Error(`Node ${nodeId} is not a restrained equipment connection.`);
  }
  return {
    forceN: r.reaction.slice(0, 3).map(v=>positiveZero(-v)),
    momentNmm: r.reaction.slice(3).map(v=>positiveZero(-v)),
    pointMm: [n.x, n.y, n.z],
    source: 'PIPE_ON_EQUIPMENT',
    nodeId,
  };
}

export function combineWrenches(terms = [], pointMm) {
  if (!Array.isArray(terms) || !terms.length) throw new Error('Load combination terms cannot be empty.');
  const forceN = [0, 0, 0];
  const momentNmm = [0, 0, 0];
  for (const { wrench, factor = 1 } of terms) {
    if (!finite(factor)) throw new Error('Non-finite load combination factor.');
    const shifted = translateWrench(wrench, pointMm);
    for (let i = 0; i < 3; i += 1) {
      forceN[i] += factor * shifted.forceN[i];
      momentNmm[i] += factor * shifted.momentNmm[i];
    }
  }
  return { forceN, momentNmm, pointMm: [...pointMm], source: 'SIGNED_LINEAR_COMBINATION' };
}

export function toNozzleLoads(wrench, pointMm, orientation) {
  const axes = nozzleAxes(orientation.radial, orientation.longitudinal);
  const shifted = translateWrench(wrench, pointMm);
  const f = axes.map((a) => dot(a, shifted.forceN));
  const m = axes.map((a) => dot(a, shifted.momentNmm));
  return {
    axes,
    forceN: f,
    momentNmm: m,
    F_r: f[0], F_l: f[1], F_c: f[2],
    M_r: m[0], M_l: m[1], M_c: m[2],
    pointMm: shifted.pointMm,
  };
}
