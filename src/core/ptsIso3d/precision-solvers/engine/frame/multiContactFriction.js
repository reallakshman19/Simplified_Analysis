import {addDD} from './ddFactor.js';
import {solveCoulombDisk} from '../../../../../vendors/pts-iso3d/src/iso3d/solvers/engine/frame/coulombDisk.js';
import {solveCoupledFriction} from '../../../../../vendors/pts-iso3d/src/iso3d/solvers/engine/frame/coupledFriction.js';
import { solveDenseScaled } from './sparseLdl.js';

const dot = (a, b) => a.reduce((sum, value, i) => sum + value * b[i], 0);
const at = (row, u) => row.reduce((sum, [dof, value]) => sum + value * u[dof], 0);

/** Affine compliance of the current structural and normal-contact active set. */
export function measureFrictionResponse(contacts, size, base, solveIncrement, cache = {}, active) {
  const tangents = contacts.flatMap(c => c.tangentRows);
  const normal = (c, frame) => (c.stiffness == null ? frame.multipliers : frame.elasticReactions).get(c.id + ':n') ?? 0;
  const force = contacts.flatMap(c => c.slip);
  const sampleN = Math.max(1000, ...contacts.map(c => Math.abs(normal(c, base))));
  // A homogeneous increment avoids subtracting two large loaded frame solutions.
  // Only homogeneous columns are reusable. Rebuild offsets from the current load and slip.
  const columns = cache.columns && cache.active === active ? cache.columns : tangents.map(row => {
    const rhs = Array(size).fill(0);
    for (const [dof, value] of row) rhs[dof] += sampleN * value;
    const trial = solveIncrement(rhs);
    return { tangent: tangents.map(t => at(t, trial.u) / sampleN),
      normal: contacts.map(c => normal(c, trial) / sampleN) };
  });
  Object.assign(cache, { active, columns });
  return contacts.map((c, i) => {
    const a = columns.map(col => col.tangent[2 * i]);
    const b = columns.map(col => col.tangent[2 * i + 1]);
    const dn = columns.map(col => col.normal[i]);
    const v0 = c.tangentRows.map((row, axis) => at(row, base.u) - c.ref[axis] - dot(axis ? b : a, force));
    // Plastic slip is total relative motion plus the signed force divided by tangential stiffness.
    if (c.kt != null) {
      a[2 * i] += 1 / c.kt;
      b[2 * i + 1] += 1 / c.kt;
    }
    // Numerical scale of the projection equation only.
    const scale = 1 / Math.max(1e-8, Math.abs(a[2 * i]) + Math.abs(b[2 * i + 1]));
    // Two ideal bilateral faces can restrain each other's tangents. A
    // zero-motion row leaves its multiplier arbitrary. Assign the reaction
    // to the normal constraint, removing the null column in the disk solve.
    if(c.bilateral&&c.kt==null)for(const [axis,row] of [a,b].entries()){
      if(v0[axis]===0&&row.every(v=>v===0)&&contacts.some(other=>
        other!==c&&other.j===c.j&&other.bilateral&&other.stiffness==null&&
        Math.abs(dot(c.t[axis],other.n))===1))row[2*i+axis]=1/scale;
    }
    return { c, a, b, dn, v0, n0: normal(c, base) - dot(dn, force), scale };
  });
}

export function applyFrictionIncrement(base, increment) {
  const sum = (a, b) => a.map((value, i) => value + b[i]);
  const sumMap = (a, b) => new Map([...a].map(([key, value]) => [key, value + (b.get(key) ?? 0)]));
  const residualVector=base.residualVector&&increment.residualVector&&base.residualVector.length===increment.residualVector.length?sum(base.residualVector,increment.residualVector):null;
  const disp=base.uLo&&increment.uLo?base.u.map((v,i)=>addDD([v,base.uLo[i]],[increment.u[i],increment.uLo[i]])):null;
  return { ...base, u:disp?disp.map(x=>x[0]):sum(base.u,increment.u),uLo:disp?disp.map(x=>x[1]):null, reactions:sum(base.reactions,increment.reactions),
    multipliers:sumMap(base.multipliers,increment.multipliers), elasticReactions:sumMap(base.elasticReactions,increment.elasticReactions),
    residualVector,residual:residualVector?Math.max(0,...residualVector.map(Math.abs)):base.residual+increment.residual };
}

// Zero residual implies zero plastic slip inside the disk or opposing friction at its edge.
// The disk radius uses the normal reaction at the same trial force.
function projection(rows, f, derivative) {
  const residual = [], jacobian = [];
  for (const [i, { c, a, b, dn, v0, n0, scale }] of rows.entries()) {
    const j = 2 * i;
    const normal = n0 + dot(dn, f);
    const radius = c.mu * (c.bilateral ? Math.abs(normal) : Math.max(0, normal));
    const v = [v0[0] + dot(a, f), v0[1] + dot(b, f)];
    const y = [f[j] - scale * v[0], f[j + 1] - scale * v[1]];
    const length = Math.hypot(...y);
    if (length <= radius && radius > 0) {
      residual.push(scale * v[0], scale * v[1]);
      if (derivative) jacobian.push(a.map(x => x * scale), b.map(x => x * scale));
      continue;
    }
    const u = length > 0 ? y.map(x => x / length) : [0, 0];
    const blend = length > 0 ? radius / length : 0;
    residual.push(f[j] - radius * u[0], f[j + 1] - radius * u[1]);
    if (!derivative) continue;
    const sign = c.bilateral ? Math.sign(normal) : Number(normal > 0);
    const first = [], second = [];
    for (let k = 0; k < f.length; k++) {
      const x = Number(k === j), y = Number(k === j + 1);
      const dx = x - scale * a[k], dy = y - scale * b[k];
      const radial = u[0] * dx + u[1] * dy, dr = sign * c.mu * dn[k];
      first.push(x - dr * u[0] - blend * (dx - radial * u[0]));
      second.push(y - dr * u[1] - blend * (dy - radial * u[1]));
    }
    jacobian.push(first, second);
  }
  return { residual, jacobian, score: Math.hypot(...residual) };
}

function leastSquares(jacobian, residual, regularization) {
  const transposed = jacobian.map((_, i) => jacobian.map(row => row[i]));
  const rhs = transposed.map(col => -dot(col, residual));
  const normal = transposed.map((col, i) => transposed.map((other, j) => dot(col, other) + (i === j ? regularization : 0)));
  const indices = rhs.map((_, i) => i);
  try {
    return solveDenseScaled(normal, rhs, indices, new Map(), rhs.map(() => 0)).u;
  } catch {
    return null;
  }
}

function diskSweep(rows,start,relax,toleranceN){
 const f=[...start];
 for(const [i,r] of rows.entries()){
  const j=2*i,current=[f[j],f[j+1]],slip=[r.v0[0]+dot(r.a,f),r.v0[1]+dot(r.b,f)],normal=r.n0+dot(r.dn,f),R=r.c.mu*(r.c.bilateral?Math.abs(normal):Math.max(0,normal)),columns=[[r.a[j],r.b[j]],[r.a[j+1],r.b[j+1]]];
  if(columns.flat().some(x=>!Number.isFinite(x)))continue;
  let p;
  try { p=(!r.c.bilateral?solveCoupledFriction({slip,current,columns,normal,beta:[r.dn[j],r.dn[j+1]],mu:r.c.mu,toleranceN}):null)??solveCoulombDisk(slip,current,columns,R,toleranceN); }catch{continue;}
  if(p.force.every(Number.isFinite)){f[j]+=relax*(p.force[0]-f[j]);f[j+1]+=relax*(p.force[1]-f[j+1]);}
 }
 return f;
}
export function solveFrictionProjection(rows, start, toleranceN, budget, refine=false, predictor=false) {
  let force = start, iterations = 0;

  if(rows.length>=16&&refine){
   for(let k=0;k<Math.min(24,Math.floor(budget/3));k++){
    const old=projection(rows,force,false).score;
    let best=force,score=old;
    for(const omega of [1,.5,.25,.125]){const trial=diskSweep(rows,force,omega,Math.max(toleranceN,1e-9)),v=projection(rows,trial,false).score;if(v<score){best=trial;score=v;}}
    if(best===force)break;force=best;iterations++;
    if(score<=toleranceN)return {force,iterations};
   }
  }

  while (iterations < budget) {
    const current = projection(rows, force, true);
    if (current.score <= toleranceN) return { force, iterations };
    if (!Number.isFinite(current.score)) break;
    iterations++;
    let improved = false;
    const dampings=refine ? [1e-12,1e-10,1e-8,1e-6,1e-4,1e-2,0.1,1,10] : [1e-12, 1e-8, 1e-4, 1e-1];
    // First try the actual Newton system on larger sets. Forming JᵀJ can
    // lose accuracy near a reversal. Use damped least squares on a bad pivot.
    if(rows.length>=3&&predictor)dampings.unshift(0);
    for (const damping of dampings) {
      let step;
      if(damping===0){
        const rhs=current.residual.map(x=>-x);
        try {step=solveDenseScaled(current.jacobian,rhs,rhs.map((_,i)=>i),new Map(),rhs.map(()=>0)).u;}
        catch {continue;}
      }else step = leastSquares(current.jacobian, current.residual, damping);
      if (!step) continue;
      for (let fraction = 1; fraction >= (refine ? 1/4096 : 1/128); fraction /= 2) {
        const candidate = force.map((value, i) => value + fraction * step[i]);
        if (!(projection(rows, candidate, false).score < current.score)) continue;
        force = candidate;
        improved = true;
        break;
      }
      if (improved) break;
    }
    if (!improved) break;
  }
  return { force, iterations };
}

