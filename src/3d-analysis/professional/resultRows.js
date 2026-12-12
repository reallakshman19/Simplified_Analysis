import { legRatio } from '../view/resultView.js';
export const AXES = ['X', 'Y', 'Z'];
export const finite = v => Number.isFinite(v) ? v : null;
export const settled = loads => Boolean(loads && !loads.pending && !loads.failed);
export const columns = {
    movements: [['id', 'Node'], ...['dx', 'dy', 'dz'].map(k => [k, `${k} mm`]), ...['rx', 'ry', 'rz'].map(k => [k, `${k} mrad`])],
    supports: [['id', 'Tag'], ['nodeId', 'Node'], ['kind', 'Kind'], ['fixedDofs', 'Fixed DOFs'], ...AXES.map(a => [`F${a}`, `F${a} N`]), ...AXES.map(a => [`M${a}`, `M${a} N·m`]), ['reported', 'Reported reaction N'], ['stateLabel', 'State']],
    stress: [['id', 'Location'], ['category', 'Category'], ['stress', 'Stress MPa'], ['allowable', 'Allowable MPa'], ['ratio', 'Ratio'], ['sif', 'SIF']]
};
export function movementRows(ds) { return Object.entries(ds ?? {}).filter(([, v]) => v && typeof v === 'object').map(([id, v]) => ({ id, kind: 'node', ...Object.fromEntries(['dx', 'dy', 'dz'].map(k => [k, finite(v[`${k}_mm`])])), ...Object.fromEntries(['rx', 'ry', 'rz'].map(k => [k, finite(Number.isFinite(v[`${k}_rad`]) ? 1000 * v[`${k}_rad`] : null)])) })); }
export function supportCases(loads) { if (!settled(loads))
    return []; const cases = loads.loadCases?.cases ?? []; return cases.filter(c => c.id && Array.isArray(c.rows)); }

export function contactStateLabel(state, axis) {
    return state && axis ? `${state} (${axis.toUpperCase()} contact)` : state;
}

export function fixedDofsLabel(dofs) {
    if (!Array.isArray(dofs)) return null;
    return dofs.length ? dofs.join(', ').toUpperCase() : 'None';
}

export function supportRows(loads, caseId, verticalAxis) {
    if (!settled(loads))
        return [];
    const cases = supportCases(loads), c = cases.find(x => x.id === caseId);
    if (loads.loadCases && !c)
        return [];
    return (c?.rows ?? loads.supportReactions ?? []).map(r => {
        const state = r.state ?? (r.released ? 'lifted off' : r.pullsDown ? 'would lift off' : null);
        const row = {
            id: r.supportId, nodeId: r.nodeId, kind: r.type ?? r.supportType ?? null, reported: c ? null : finite(r.reaction_N),
            state, stateLabel: contactStateLabel(state, r.contactAxis), fixedDofs: fixedDofsLabel(r.fixedDofs),
        };
        for (const a of AXES) {
            const low = a.toLowerCase(), parts = r.reactionComponents;
            row[`F${a}`] = finite(c ? r.F_N?.[a] : parts ? parts[`f${low}_N`] : a === verticalAxis && loads.verticalAxis === verticalAxis ? r.reaction_N : null);
            row[`M${a}`] = finite(c ? r.M_Nm?.[a] : parts?.[`m${low}_Nm`]);
        }
        return row;
    });
}
export function codeCategories(codeStress, loads, calcMethod) {
    if (calcMethod === 'CODE_PCD')
        return codeStress?.status === 'done' ? codeStress.code ?? [] : [];
    return settled(loads) ? loads.loadCases?.code ?? [] : [];
}
export function codeRows(code, category) { return code.filter(c => !category || c.id === category).flatMap(c => (c.rows ?? []).map(r => ({ id: r.segmentId, category: c.id ?? c.category, stress: finite(r.stress_MPa), allowable: finite(r.allowable_MPa), ratio: finite(r.ratio), sif: finite(r.sif), ...(c.windCoverage ? {coverage:c.windCoverage.state} : {}) }))); }
export function stressRows({ calcMethod, codeStress, legResults, Sa_psi }) {
    if (calcMethod === 'CODE_PCD')
        return codeRows(codeCategories(codeStress, null, calcMethod));
    return (legResults ?? []).map(r => ({ id: r.legId ?? r.id, category: 'Per leg', ratio: finite(legRatio(r, Sa_psi)) })).filter(r => r.id != null);
}
export function sortedRows(rows, key, descending = false, filter = 'all') {
    const filtered = rows.filter(r => filter === 'ratio' ? Number.isFinite(r.ratio) && r.ratio >= .8 : filter === 'lifted' ? r.state === 'lifted off' : true);
    if (!key)
        return filtered;
    return [...filtered].sort((a, b) => { const x = a[key], y = b[key]; if (x == null)
        return y == null ? 0 : 1; if (y == null)
        return -1; const cmp = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true }); return descending ? -cmp : cmp; });
}
export function stressSummary(rows) { const ranked = rows.filter(r => Number.isFinite(r.ratio)).sort((a, b) => b.ratio - a.ratio), maxima = new Map(); for (const r of ranked)
    if (!maxima.has(r.category))
        maxima.set(r.category, r); return { worst: ranked.slice(0, 10), maxima: [...maxima.values()], missing: rows.length - ranked.length }; }
