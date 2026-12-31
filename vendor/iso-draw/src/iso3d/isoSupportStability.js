import { cross, dot, norm, scale, sub } from './solvers/engine/flexibility/vector.js';
import { DOF_KEYS, modelRestraint } from './solvers/engine/frame/supportPresets.js';
import { resolveContactSpecs } from './solvers/engine/frame/contactSpecs.js';

const point = n => [n.x, n.y, n.z];
const unit = j => [0, 1, 2].map(k => Number(j === k));
const zero = [0, 0, 0];

function rank(rows) {
  const basis = [];
  for (const row of rows) {
    const residual = basis.reduce((v, q) => sub(v, scale(q, dot(q, v))), row);
    const length = norm(residual);
    if (length > 1e-8) basis.push(scale(residual, 1 / length));
    if (basis.length === 6) break;
  }
  return basis.length;
}

export function isoSupportStability(geometry, settings, report=()=>{}) {
  const nodes = new Map(geometry.nodes.map(n => [n.id, n]));
  const linked = new Map([...nodes.keys()].map(id => [id, []]));
  for (const { startNodeId: a, endNodeId: b } of [...geometry.segments,...(geometry.junctions??[]).filter(Boolean),
    ...(Array.isArray(settings.rigidLinks)?settings.rigidLinks:[]).filter(l=>l&&l.enabled!==false)
      .map(l=>({startNodeId:l.masterNodeId,endNodeId:l.slaveNodeId}))]) {
    if (!linked.has(a) || !linked.has(b)) continue;
    linked.get(a).push(b);
    linked.get(b).push(a);
  }
  let contacts;
  try { contacts = resolveContactSpecs(geometry.nodes, settings); }
  catch (error) { report(error.message,null,'Nodes');return [error.message]; }
  const groups = new Map();
  for (const contact of contacts) {
    if (!groups.has(contact.nodeId)) groups.set(contact.nodeId, []);
    groups.get(contact.nodeId).push(contact);
  }
  const seen = new Set();
  const problems = [];
  for (const [id, edges] of linked) {
    if (seen.has(id) || !edges.length) continue;
    const group = [id];
    seen.add(id);
    for (const item of group) {
      for (const next of linked.get(item)) {
        if (seen.has(next)) continue;
        seen.add(next);
        group.push(next);
      }
    }
    const origin = point(nodes.get(id));
    const span = Math.max(1, ...group.map(key => norm(sub(point(nodes.get(key)), origin))));
    const rows = group.flatMap(key => {
      const n = nodes.get(key);
      const position = scale(sub(point(n), origin), 1 / span);
      const fixed = modelRestraint(n);
      const wrench = direction => [...direction, ...cross(position, direction)];
      return [
        ...DOF_KEYS.flatMap((d, i) => fixed[d] || n.meta?.springs?.[d] > 0
          ? [i < 3 ? wrench(unit(i)) : [...zero, ...unit(i - 3)]] : []),
        ...(groups.get(key) ?? []).map(c => wrench(c.normal)),
      ];
    });
    // Credit only independent constraints wholly owned by this connected group.
    for(const c of Array.isArray(settings.constraints)?settings.constraints:[]){
      if(!Array.isArray(c?.terms)||!c.terms.every(t=>group.includes(t?.nodeId)&&DOF_KEYS.includes(t?.dof)&&Number.isFinite(t.coefficient)))continue;
      const row=Array(6).fill(0);
      for(const t of c.terms){
        const d=DOF_KEYS.indexOf(t.dof),axis=unit(d%3);
        const w=d<3?[...axis,...cross(scale(sub(point(nodes.get(t.nodeId)),origin),1/span),axis)]:[...zero,...scale(axis,1/span)];
        w.forEach((v,i)=>row[i]+=v*t.coefficient);
      }
      rows.push(row);
    }
    const directions = rank(rows);
    if (directions < 6) {problems.push(`Check physical supports near ${id}. Only ${directions} of 6 independent rigid-body directions are restrained.`);report(problems.at(-1),id);}
  }
  return problems;
}
