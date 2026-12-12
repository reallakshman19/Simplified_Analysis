import {coverageMessage} from '../advanced/windCoverage.js';
// Reference identity deliberately excludes view state and results; inputs are immutable store fields.
const INPUTS = ['nodes', 'segments', 'params', 'fittingData', 'calcMethod', 'supportLoadMethod', 'verticalAxis', 'loadCases', 'codeBasis', 'includeSIF', 'weightDefaults', 'expansionRule', 'forceConvention', 'ignoreShortDrops', 'frictionFactor', 'nozzleLoadBasis', 'flangeCheck', 'equipmentConfig', 'compatibility'];
export const runInputs = s => INPUTS.map(k => s[k]);
export const sameInputs = (a, b) => Boolean(a && b && a.length === b.length && a.every((v, i) => v === b[i]));
export const beginViewRun = (s, now) => ({ revision: s.analysisRevision, inputs: runInputs(s), start: now, end: null });
export const isCurrentViewRun = (run, s) => Boolean(run && run.revision === s.analysisRevision && sameInputs(run.inputs, runInputs(s)));
export function completeViewRun(run, s, now) {
    if (!isCurrentViewRun(run, s))
        return run;
    if (run.end != null || !s.viewSupportLoads || s.viewSupportLoads.pending || s.calcMethod === 'CODE_PCD' && !['done', 'failed'].includes(s.codeStress?.status))
        return run;
    return { ...run, end: now };
}
export function primaryRunState(s) {
    if (s.compatibility?.mode === 'preview') return { text: 'Legacy geometry preview', current: false };
    const r = s.viewRun;
    if (!Object.keys(s.nodes ?? {}).length || !s.segments?.length)
        return { text: 'No model', current: false };
    if (!isCurrentViewRun(r, s))
        return { text: r ? 'Changed: updating results' : 'Not run', current: false };
    if (s.viewSupportLoads?.pending || s.codeStress?.status === 'running' || r.end == null)
        return { text: 'Running…', current: true };
    if (s.viewSupportLoads?.failed || s.codeStress?.status === 'failed')
        return { text: 'Run failed — see results', current: true };
    const notes=[coverageMessage(s.viewSupportLoads?.loadCases?.windCoverage),coverageMessage(s.codeStress?.windCoverage)].filter(Boolean);
    return { text: `Stress / support run finished in ${Math.max(0, r.end - r.start).toFixed(0)} ms${notes.length?' — partial wind coverage':''}`, current: true };
}
