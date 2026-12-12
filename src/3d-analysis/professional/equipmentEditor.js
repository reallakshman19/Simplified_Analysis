export const equipmentCases = ['SUS', 'OPE', 'OCC'];
export const equipmentComponents = ['F_r', 'F_l', 'F_c', 'M_r', 'M_l', 'M_c'];
export const equipmentAxes = { radial: [1, 0, 0], longitudinal: [0, 0, 1] };

export function nextEquipmentId(prefix, items) {
    const used = new Set(items.map((item) => item.id));
    let number = 1;
    while (used.has(`${prefix}${number}`)) number += 1;
    return `${prefix}${number}`;
}

const vector = (value) => Array.isArray(value) && value.length === 3 && value.every(Number.isFinite);
const identifier = (item) => String(item.id ?? '').trim();
const distinctIds = (items) => items.every(identifier) && new Set(items.map(identifier)).size === items.length;
const parallel = ([a, b, c], [d, e, f]) => Math.hypot(b * f - c * e, c * d - a * f, a * e - b * d) < 1e-12;
const nonpositive = (value) => value != null && !(Number.isFinite(value) && value > 0);

function checkInputError(item, name) {
    const invalidLimit = Object.values(item.allowables ?? {}).some((limit) => typeof limit === 'object' && limit !== null
        ? nonpositive(limit.positive) || nonpositive(limit.negative)
        : nonpositive(limit));
    if (invalidLimit) return `${name} needs positive magnitudes for any entered allowable limits.`;
    if (['radiusMm', 'wallMm', 'nozzleRadiusMm', 'designStressMPa'].some((key) => nonpositive(item.shell?.[key]))) {
        return `${name} needs positive values for the shell dimensions and design stress.`;
    }
    if (['ratingPsi', 'gasketDiameterMm', 'F_M'].some((key) => nonpositive(item.flange?.[key])) || item.flange?.designPressureMPa < 0) {
        return `${name} needs positive flange dimensions, rating, and moment factor, and nonnegative design pressure.`;
    }
    return '';
}

export function equipmentInputError(config, nodes, segments) {
    if (!config || !Array.isArray(config.connections) || config.connections.some((c) => !c || typeof c !== 'object')) {
        return 'Equipment configuration needs a connections array.';
    }
    const { connections } = config;
    if (!distinctIds(connections)) return 'Enter a unique name for every connection.';
    for (const connection of connections) {
        const { id, loadSource, memberId, nodeId, end, pointMm, orientation, combinations } = connection;
        if (pointMm != null && !vector(pointMm)) return `${id} needs all three reference coordinates.`;
        if (orientation && (!vector(orientation.radial) || !vector(orientation.longitudinal) || parallel(orientation.radial, orientation.longitudinal))) {
            return `${id} needs complete, non-parallel nozzle axes.`;
        }
        if (!Array.isArray(combinations) || !combinations.length || combinations.some((combo) => !combo || typeof combo !== 'object') || !distinctIds(combinations)) {
            return `${id} needs at least one combination, with a unique name for each.`;
        }
        const needsSource = !pointMm || combinations.some((combo) => Array.isArray(combo.terms) && combo.terms.some((term) => term?.frameCase && term.factor !== 0));
        const sourceExists = loadSource === 'MEMBER_END'
            ? segments.some((s) => s.id === memberId) && ['START', 'END'].includes(end)
            : Object.hasOwn(nodes, nodeId);
        if (needsSource && !sourceExists) return `${id} needs a connection point on the current model.`;
        const checkIssue = checkInputError(connection, id);
        if (checkIssue) return checkIssue;
        for (const combo of combinations) {
            if (!Array.isArray(combo.terms) || !combo.terms.length) return `${id} / ${combo.id} needs at least one load term.`;
            if (combo.terms.some((term) => !term || !Number.isFinite(term.factor) || (term.frameCase
                ? !equipmentCases.includes(term.frameCase)
                : !vector(term.wrench?.forceN) || !vector(term.wrench?.momentNmm) || (term.wrench.pointMm != null && !vector(term.wrench.pointMm))))) {
                return `${id} / ${combo.id} needs a factor and complete load inputs for every term.`;
            }
            const activeTerms = combo.terms.filter((term) => term.factor !== 0);
            if (!activeTerms.length) return `${id} / ${combo.id} needs at least one nonzero load factor.`;
            if (combo.mode === 'STATE_RANGE' && !(activeTerms.length === 2 &&
                activeTerms.some((t) => t.frameCase === 'OPE' && t.factor === 1) &&
                activeTerms.some((t) => t.frameCase === 'SUS' && t.factor === -1))) {
                return `${id} / ${combo.id} must use +1 OPE and −1 SUS for a state range.`;
            }
            const checkIssue = checkInputError(combo, `${id} / ${combo.id}`);
            if (checkIssue) return checkIssue;
        }
    }
    return '';
}
