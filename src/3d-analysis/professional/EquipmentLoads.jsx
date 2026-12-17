import React, { useState } from 'react';
import { supportKind } from '../model/supportPresets.js';
import { BenchmarkComparison } from '../benchmarks/BenchmarkButton.jsx';
import { CAESAR_TUTORIAL_REFERENCES, pumpLoadsInReportUnits, tutorialReferenceOf } from '../benchmarks/caesarTutorialBReference.js';
import { EquipmentConnectionEditor } from './EquipmentConnectionEditor.jsx';
import { equipmentComponents, equipmentInputError, nextEquipmentId } from './equipmentEditor.js';

const EMPTY_CONFIG = { connections: [] };
const sourceMethod = 'LOAD_CASES_PCD';
const axes = ['X', 'Y', 'Z'];
const statusLabel = (value) => String(value ?? '').toLowerCase().replaceAll('_', ' ');
const formatted = (value) => Number.isFinite(value) ? Number(value.toPrecision(6)).toLocaleString('en-US', { maximumSignificantDigits: 6, useGrouping: false }) : '—';

const caseNote = (row) => typeof row === 'string' ? row : [row.caseId ?? row.id, row.status && statusLabel(row.status), row.message ?? row.diagnostic].filter(Boolean).join(' · ');

function WrenchTable({ wrench, local, coordinateSystem }) {
    const values = [
        { system: 'global', label: 'Global X / Y / Z', force: wrench?.forceN, moment: wrench?.momentNmm },
        { system: 'local', label: 'Local radial / longitudinal / circumferential', force: equipmentComponents.slice(0, 3).map((key) => local?.[key]), moment: equipmentComponents.slice(3).map((key) => local?.[key]) },
    ].filter(row => !coordinateSystem || row.system === coordinateSystem);
    return <div className="ws-table-wrap"><table className="ws-table">
        <thead>
            <tr><th className="ws-th" scope="col">Axes</th><th className="ws-th" scope="col" colSpan="3">Force (N)</th><th className="ws-th" scope="col" colSpan="3">Moment (N·mm)</th></tr>
        </thead>
        <tbody>{values.map(({ label, force, moment }) => <tr key={label}>
            <th className="ws-td" scope="row">{label}</th>
            {[...(force ?? axes), ...(moment ?? axes)].map((value, i) => <td key={i} className="ws-td font-mono">{formatted(value)}</td>)}
        </tr>)}</tbody>
    </table></div>;
}

const checkLabels = { vendor: 'Vendor', shell: 'MIST shell', flange: 'Flange', equivalentPressure: 'Equivalent pressure' };

const directFrameCase = terms => terms?.length === 1 && terms[0].factor === 1 ? terms[0].frameCase : null;

function PumpBenchmark({ record, solvedConnection, tutorial }) {
    const caseId = directFrameCase(record.terms);
    const reference = CAESAR_TUTORIAL_REFERENCES[tutorial];
    const expected = reference.pump[caseId];
    const { sourcePointMm, pointMm } = solvedConnection;
    if (!expected || !record.wrench || !sourcePointMm?.every((value, i) => value === pointMm?.[i])) return null;
    const values = pumpLoadsInReportUnits(record.wrench);
    const checks = ['FX', 'FY', 'FZ', 'MX', 'MY', 'MZ'].map((label, i) => ({
        label, units: i < 3 ? 'lbf' : 'ft·lbf', expected: expected[i], actual: values[i], difference: values[i] - expected[i],
    })).filter(check => Number.isFinite(check.expected));
    return <section className="rounded border border-slate-700 p-2">
        <h4 className="font-semibold">CAESAR II Tutorial {tutorial} · pump discharge</h4>
        <p className="text-slate-400">Global pipe loads at node 5 compared with the <a className="text-sky-300 underline" href={reference.source} target="_blank" rel="noreferrer">published baseline</a>.</p>
        <BenchmarkComparison checks={checks} testId={'3d-simplified-pump-benchmark-' + caseId} referenceLabel="CAESAR II" />
    </section>;
}

function EquipmentRecord({ record, first, coordinateSystem, solvedConnection, tutorial }) {
    const { wrench, local, checks, vendor, mist, flange, allowableSource, incomplete, terms } = record;
    const ratios = { vendor: vendor?.ratio, shell: mist?.interactionRatio, flange: flange?.ratio };
    return <details open={first} className="rounded border border-slate-700 p-2" data-testid="3d-simplified-equipment-load-record">
        <summary className="cursor-pointer font-semibold">{record.id} <span className="ml-2 font-normal text-slate-400">{statusLabel(record.status)}</span></summary>
        <div className="mt-2 space-y-2">
            {terms?.length > 0 && <p className="text-slate-300">{terms.map((term) => `${term.factor ?? 1} × ${term.frameCase ?? 'typed wrench'}`).join(' + ')}</p>}
            {record.diagnostic && <p className="text-amber-300">{record.diagnostic}</p>}
            {wrench && <>
                {wrench.pointMm && <p className="text-slate-400">Load reference point ({wrench.pointMm.map(formatted).join(', ')}) mm</p>}
                <WrenchTable wrench={wrench} local={local} coordinateSystem={coordinateSystem} />
            </>}
            {tutorial && <PumpBenchmark record={record} solvedConnection={solvedConnection} tutorial={tutorial} />}
            {checks && <dl className="flex flex-wrap gap-x-4 gap-y-1">
                {Object.entries(checks).filter(([id, check]) => checkLabels[id] && check.status !== 'NOT_APPLICABLE').map(([id, check]) => <div key={id}>
                    <dt className="text-slate-400">{checkLabels[id]}</dt>
                    <dd>{statusLabel(check.status)}{Number.isFinite(ratios[id]) && ` · ratio ${formatted(ratios[id])}`}</dd>
                </div>)}
            </dl>}
            {allowableSource && <p className="text-slate-300">Allowables from {allowableSource}</p>}
            {incomplete?.length > 0 && <p className="text-amber-300">Incomplete checks · {incomplete.map(statusLabel).join(', ')}</p>}
        </div>
    </details>;
}

function EquipmentResult({ result, connection, activeCase, tutorial }) {
    const [coordinateSystem, setCoordinateSystem] = useState('global');
    const solvedConnection = result.connections?.[connection.id];
    const records = Object.values(solvedConnection?.records ?? {});
    const direct = records.find(record => directFrameCase(record.terms) === activeCase);
    const notes = (result.caseDiagnostics ?? []).map(caseNote).filter(Boolean);
    const warnings = [...new Set([...(result.warnings ?? []), ...notes])];
    return <section className="space-y-2" aria-label="Equipment load results" data-testid="3d-simplified-equipment-load-results">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-300">
            <span className="font-semibold">{result.basis}</span><span>{statusLabel(result.status)}</span>
            {result.pcdCommit && <span className="font-mono text-slate-400" title={result.pcdCommit}>PCD {result.pcdCommit.slice(0, 8)}</span>}
        </div>
        {connection.kind === 'pump' && <div className="flex flex-wrap items-center gap-2">
            <span className="text-slate-300">Pipe load on equipment</span>
            <label>Load axes <select className="ws-select" value={coordinateSystem} onChange={e => setCoordinateSystem(e.target.value)}>
                <option value="global">Global</option><option value="local">Equipment</option>
            </select></label>
        </div>}
        {records.length > 0 ? records.map((record, i) => <EquipmentRecord key={record.id} record={record} first={direct ? record === direct : i === 0}
            coordinateSystem={connection.kind === 'pump' ? coordinateSystem : undefined} solvedConnection={solvedConnection} tutorial={tutorial} />)
            : <p className="text-slate-400">This connection has no equipment load records.</p>}
        {warnings.length > 0 && <details className="rounded border border-slate-700 p-2 text-amber-300">
            <summary className="cursor-pointer">Case diagnostics and warnings ({warnings.length})</summary>
            <ul className="mt-1 list-disc space-y-1 pl-4">{warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul>
        </details>}
    </section>;
}

export function EquipmentLoads({ state, run, activeCase, nav }) {
    const config = state.equipmentConfig ?? EMPTY_CONFIG;
    const [edited, setEdited] = useState(null);
    const [selection, setSelection] = useState({ nav: null, index: 0 });
    const [error, setError] = useState('');
    const draft = edited?.base === config ? edited.config : config;
    const editing = draft !== config;
    const connections = draft.connections ?? [];
    const requested = nav?.connectionId ? connections.findIndex(item => item.id === nav.connectionId) : -1;
    const index = Math.min(selection.nav !== nav && requested >= 0 ? requested : selection.index, connections.length - 1);
    const setSelected = index => setSelection({ nav, index });
    const connection = connections[index];
    const nodes = state.nodes ?? {};
    const members = state.segments ?? [];
    const nodeChoices = Object.entries(nodes).flatMap(([id, node]) => {
        const support = supportKind(node.supportType) || supportKind(node.type);
        return support ? [[id, `${id} (${support})`]] : [];
    });
    const correctMethod = state.supportLoadMethod === sourceMethod;
    const result = state.equipmentLoads;
    const currentResult = !editing && correctMethod && run.current && result?.revision === state.analysisRevision ? result : null;

    function edit(next) {
        setError('');
        setEdited({ base: config, config: { ...draft, connections: next } });
    }

    function add() {
        const preferred = nodeChoices.find(([id]) => id === state.selectedNodeId) ?? nodeChoices[0];
        const source = preferred ? { nodeId: preferred[0], loadSource: 'NODE_REACTION' } : { memberId: members[0]?.id, loadSource: 'MEMBER_END', end: 'START' };
        edit([...connections, { id: nextEquipmentId('Equipment ', connections), ...source, combinations: [{ id: 'Operating', terms: [{ frameCase: 'OPE', factor: 1 }] }] }]);
        setSelected(connections.length);
    }

    function save() {
        const issue = equipmentInputError(draft, nodes, members);
        if (issue) { setError(issue); return; }
        try {
            state.setEquipmentConfig(draft);
            setEdited(null);
            setError('');
        } catch (err) {
            setError(err.message);
        }
    }

    return <div className="space-y-2 text-xs" data-testid="3d-simplified-equipment-loads">
        {!correctMethod && <div className="flex flex-wrap items-center gap-2">
            <span className="text-slate-300">Equipment loads use the selected model’s PCD load cases.</span>
            <button type="button" className="ws-btn ws-btn-sm ws-btn-primary" onClick={state.useBeamElementFEA}>Use Beam-element FEA (PCD)</button>
        </div>}
        <div className="flex flex-wrap items-end gap-2">
            {connection && <label className="grid gap-1"><span className="ws-label">Equipment connection</span>
                <select className="ws-select" value={index} onChange={(e) => setSelected(Number(e.target.value))}>
                    {connections.map((item, i) => <option key={i} value={i}>{item.id || 'Unnamed connection'}</option>)}
                </select>
            </label>}
            <button type="button" className="ws-btn ws-btn-sm" disabled={!members.length} onClick={add}>Add connection</button>
            {editing && <>
                <button type="button" className="ws-btn ws-btn-sm ws-btn-primary" onClick={save}>Apply configuration</button>
                <button type="button" className="ws-btn ws-btn-sm" onClick={() => { setEdited(null); setError(''); }}>Discard edits</button>
            </>}
        </div>
        {error && editing && <p className="text-amber-300" role="alert">{error}</p>}
        {connection && <details open={editing} className="space-y-2 rounded border border-slate-700 p-2">
            <summary className="cursor-pointer font-semibold">Connection configuration</summary>
            <EquipmentConnectionEditor connection={connection} nodes={nodes} members={members} nodeChoices={nodeChoices}
                update={(patch) => edit(connections.map((item, i) => i === index ? { ...item, ...patch } : item))}
                remove={() => edit(connections.filter((_, i) => i !== index))} />
        </details>}
        {editing ? <p className="text-slate-400">Apply the configuration to update equipment results.</p>
            : !connection ? <p className="text-slate-400">{members.length ? 'Add a connection to recover loads at a restrained node or member end.' : 'Add a pipe model to configure equipment loads.'}</p>
            : currentResult ? <EquipmentResult result={currentResult} connection={connection} activeCase={activeCase}
                tutorial={connection.loadSource === 'NODE_REACTION' && connection.nodeId === '5'
                    ? tutorialReferenceOf(nodes['5']?.benchmarkReference, 'pump') : null} />
            : correctMethod && <p className="text-slate-400">{run.text}</p>}
    </div>;
}
