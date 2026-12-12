import { supportKind, resolveRestraint, pipeAxesAt } from './supportPresets.js';
import { finitePoint, norm, sub, odMm, wallMm } from '../view/vectorMath.js';
const cell = p => p.map(x => Math.floor(x));
const key = p => p.join(',');
// Neighbour cells avoid comparing every pair of distant nodes.
export function modelCheck({ nodes = {}, segments = [], elbowPlan, verticalAxis = 'Z', calcMethod, codeBasis }) {
    const findings = [], incident = new Map(Object.keys(nodes).map(id => [id, []])), joined = new Map();
    const add = (code, level, text, where = {}) => findings.push({ code, level, text, ...where });
    for (const s of segments) {
        const a = nodes[s.startNode]?.pos, b = nodes[s.endNode]?.pos;
        for (const id of new Set([s.startNode, s.endNode]))
            incident.get(id)?.push(s);
        if (!joined.has(s.startNode))
            joined.set(s.startNode, new Set());
        joined.get(s.startNode).add(s.endNode);
        if (!joined.has(s.endNode))
            joined.set(s.endNode, new Set());
        joined.get(s.endNode).add(s.startNode);
        if (!finitePoint(a) || !finitePoint(b))
            add('E1', 'error', `${s.id}: missing or invalid endpoint`, { segmentId: s.id });
        else if (norm(sub(a, b)) < 1)
            add('E1', 'error', `${s.id}: pipe shorter than 1 mm`, { segmentId: s.id });
        const od = odMm({ ...s, od_mm: s.pipe?.od_mm ?? s.properties?.pipe?.od_mm ?? s.od_mm }), wall = wallMm({ ...s, wall_mm: s.pipe?.wall_mm ?? s.properties?.pipe?.wall_mm ?? s.wall_mm ?? s.wt_mm });
        if (!(od > 0 && wall > 0 && 2 * wall < od) || !Number.isFinite(od) || !Number.isFinite(wall) || !String(s.pipe?.material ?? s.properties?.pipe?.material ?? s.material ?? '').trim() || String(s.pipe?.material ?? s.properties?.pipe?.material ?? s.material ?? '').toUpperCase() === 'UNSPECIFIED')
            add('E3', 'error', `${s.id}: missing or invalid pipe size, wall or material`, { segmentId: s.id });
    }
    let supported = false;
    const cells = new Map();
    for (const [id, n] of Object.entries(nodes)) {
        const legs = incident.get(id), kind = supportKind(n.supportType) || supportKind(n.type), held = resolveRestraint(kind, n.restraint, { verticalAxis, pipeAxes: pipeAxesAt(id, legs, k => nodes[k]?.pos) });
        const hasSupport = Boolean(kind) && Object.values(held).some(Boolean);
        supported ||= hasSupport && legs.length > 0;
        if (!legs.length)
            add('E2', 'error', `${id}: node has no pipe`, { nodeId: id });
        if (legs.length === 1 && !hasSupport)
            add('I1', 'info', `${id}: free end`, { nodeId: id });
        if (!finitePoint(n.pos))
            continue;
        const c = cell(n.pos);
        for (let x = -1; x <= 1; x++)
            for (let y = -1; y <= 1; y++)
                for (let z = -1; z <= 1; z++) {
                    for (const other of cells.get(key([c[0] + x, c[1] + y, c[2] + z])) ?? []) {
                        if (!joined.get(id)?.has(other) && norm(sub(n.pos, nodes[other].pos)) < 1)
                            add('W1', 'warning', `${other} and ${id}: closer than 1 mm, not joined`, { nodeId: id, otherNodeId: other });
                    }
                }
        const k = key(c);
        if (!cells.has(k))
            cells.set(k, []);
        cells.get(k).push(id);
    }
    if (Object.keys(nodes).length && !supported)
        add('E4', 'error', 'No connected support holds the model');
    if (calcMethod === 'CODE_PCD' && !String(codeBasis?.source ?? '').trim())
        add('W2', 'warning', 'Code stress: name the source of the allowables');
    for (const a of elbowPlan?.sharp ?? [])
        add('W3', 'warning', `${a.corner}: sharp corner — ${a.reason}`, { nodeId: a.corner });
    for (const a of elbowPlan?.arcs ?? [])
        if (a.solverReason)
            add('W3', 'warning', `${a.corner}: display arc differs — ${a.solverReason}`, { nodeId: a.corner });
    return findings;
}
