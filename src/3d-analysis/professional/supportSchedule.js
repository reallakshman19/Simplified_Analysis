import {coverageMessage} from '../advanced/windCoverage.js';
import { supportKind } from '../model/supportPresets.js';
import { AXES, settled, supportCases, supportRows } from './resultRows.js';
import { csvLines } from './csv.js';
const fields = [...AXES.map(a => `F${a}`), ...AXES.map(a => `M${a}`)];
export function supportSchedule({ nodes, loads, verticalAxis, method, modelName, date }) {
    if (!settled(loads))
        return null;
    const cases = supportCases(loads);
    if (loads.loadCases && !cases.length)
        return null;
    const ids = cases.length ? cases.map(c => c.id) : ['Reported'];
    const perCase = ids.map(id => new Map(supportRows(loads, id, verticalAxis).map(r => [`${r.nodeId}\u0000${r.id}`, r])));
    const union = new Map();
    for (const m of perCase)
        for (const [id, r] of m)
            union.set(id, r);
    // Keep distinct supports even if tags are repeated. Include declared supports lacking a row.
    const covered = new Set([...union.values()].map(r => r.nodeId));
    for (const [nodeId, node] of Object.entries(nodes)) {
        const kind = supportKind(node.supportType) || supportKind(node.type);
        if (!kind || covered.has(nodeId))
            continue;
        const id = String(node.supportTag ?? '').trim() || `SUP-${nodeId}`;
        union.set(`${nodeId}\u0000${id}`, { id, nodeId, kind });
    }
    const header = ['Tag', 'Node', 'Kind', 'X mm', 'Y mm', 'Z mm', ...ids.flatMap(id => fields.map(f => `${id} ${f} ${f.startsWith('F') ? 'N' : 'N·m'}`)), ...(!cases.length ? ['Reported reaction N'] : []), `Max F${verticalAxis} N`, `Min F${verticalAxis} N`, 'Lifted off in', 'Friction μ', 'Gap mm', 'Method'];
    const rows = [...union].map(([id, r]) => {
        const node = nodes[r.nodeId], rs = perCase.map(m => m.get(id)), vs = rs.map(x => x?.[`F${verticalAxis}`]).filter(Number.isFinite);
        return [r.id, r.nodeId, r.kind ?? supportKind(node?.supportType || node?.type), ...([0, 1, 2].map(i => node?.pos?.[i] ?? null)), ...rs.flatMap(x => fields.map(f => x?.[f] ?? null)), ...(!cases.length ? [rs[0]?.reported ?? null] : []), vs.length ? Math.max(...vs) : null, vs.length ? Math.min(...vs) : null, ids.filter((_, i) => rs[i]?.state === 'lifted off').join('; '), node?.frictionFactor ?? null, node?.gap_mm ?? null, method];
    });
    const friction = loads.loadCases?.includeFriction === false ? [['Friction in solve', 'Off (μ = 0). Friction μ column shows configured values.']] : [];
    return { header, rows, csv: csvLines([['Model', modelName], ['Date', date], ['Units', 'mm, N, N·m'], ['Force convention', 'Support on pipe'], ['Vertical axis', verticalAxis], ['Method', method], ...friction, ['Extrema', 'Available signed vertical results only; blanks are unavailable'], ...(loads.loadCases?.windCoverage ? [['Wind coverage',loads.loadCases.windCoverage.state],['Wind coverage notes',coverageMessage(loads.loadCases.windCoverage)]] : []), header, ...rows]) };
}
