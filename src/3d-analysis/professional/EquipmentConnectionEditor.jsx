import React from 'react';
import { equipmentAxes, equipmentCases, equipmentComponents, nextEquipmentId } from './equipmentEditor.js';

const xyz = ['X', 'Y', 'Z'];
const zero = [0, 0, 0];
const shellFields = [
    ['radiusMm', 'Shell radius (mm)'], ['wallMm', 'Shell wall (mm)'],
    ['nozzleRadiusMm', 'Nozzle radius (mm)'], ['designStressMPa', 'Design stress (MPa)'],
];
const flangeFields = [
    ['ratingPsi', 'Rating (psi)'], ['gasketDiameterMm', 'Gasket diameter (mm)'],
    ['designPressureMPa', 'Design pressure (MPa)'], ['F_M', 'Moment factor'],
];

function NumberInput({ value, onChange, ...props }) {
    return <input type="number" step="any" className="ws-input w-full font-mono" value={value ?? ''} {...props}
        onChange={(e) => {
            if (!e.target.validity.badInput) onChange(e.target.value === '' ? null : e.target.valueAsNumber);
        }} />;
}

function VectorInput({ label, value, onChange }) {
    return <fieldset>
        <legend className="ws-label">{label}</legend>
        <div className="grid grid-cols-3 gap-1">
            {xyz.map((axis, i) => <label key={axis} className="flex items-center gap-1">
                <span className="text-slate-400">{axis}</span>
                <NumberInput aria-label={`${label} ${axis}`} value={value?.[i]} onChange={(v) => onChange(xyz.map((_, j) => i === j ? v : value?.[j] ?? null))} />
            </label>)}
        </div>
    </fieldset>;
}

function SourceSelect({ label, value, choices, onChange, required = false }) {
    return <label className="grid gap-1">
        <span className="ws-label">{label}</span>
        <select className="ws-select" value={value ?? ''} onChange={(e) => onChange(e.target.value)}>
            {!required && <option value="">Select…</option>}
            {value && !choices.some(([id]) => id === value) && <option value={value}>Unavailable · {value}</option>}
            {choices.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select>
    </label>;
}

function CheckInputs({ label, fields, value, onChange, children }) {
    return <fieldset className="rounded border border-slate-700 p-2">
        <legend className="px-1"><label className="flex items-center gap-1">
            <input type="checkbox" checked={Boolean(value)} onChange={(e) => onChange(e.target.checked ? {} : undefined)} /> {label}
        </label></legend>
        {value && <><div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
            {fields.map(([key, name]) => <label key={key} className="grid gap-1">
                <span className="ws-label">{name}</span>
                <NumberInput value={value[key]} min="0" onChange={(v) => onChange({ ...value, [key]: v ?? undefined })} />
            </label>)}
        </div>{children}</>}
    </fieldset>;
}

function FlangeRatingInputs({ flange, update }) {
    return <details className="mt-2">
        <summary className="cursor-pointer text-slate-300">Catalog pressure rating inputs</summary>
        <div className="mt-1 grid gap-2 sm:grid-cols-3">
            <label className="grid gap-1"><span className="ws-label">Class</span>
                <input className="ws-input" value={flange.class ?? ''} onChange={(e) => update({ class: e.target.value || undefined })} />
            </label>
            <label className="grid gap-1"><span className="ws-label">Material group</span>
                <input className="ws-input" value={flange.materialGroup ?? ''} onChange={(e) => update({ materialGroup: e.target.value || undefined })} />
            </label>
            <label className="grid gap-1"><span className="ws-label">Temperature (°F)</span>
                <NumberInput value={flange.temperatureF} onChange={(temperatureF) => update({ temperatureF: temperatureF ?? undefined })} />
            </label>
        </div>
        <label className="mt-2 flex items-center gap-1"><input type="checkbox" checked={flange.allowScreeningTable === true}
            onChange={(e) => update({ allowScreeningTable: e.target.checked })} /> Allow a generic class screening rating</label>
    </details>;
}

function AllowableInputs({ connection, update }) {
    const { allowables = {}, allowableSource, interactionMethod } = connection;
    function changeLimit(component, direction, value) {
        const previous = allowables[component];
        const limits = typeof previous === 'number' ? { positive: previous, negative: previous } : { ...previous };
        limits[direction] = value ?? undefined;
        update({ allowables: { ...allowables, [component]: limits.positive == null && limits.negative == null ? undefined : limits } });
    }
    return <details className="rounded border border-slate-700 p-2">
        <summary className="cursor-pointer font-semibold">Vendor allowables</summary>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
            <label className="grid gap-1"><span className="ws-label">Allowable source</span>
                <input className="ws-input w-full" value={allowableSource ?? ''} placeholder="Vendor document or drawing reference" onChange={(e) => update({ allowableSource: e.target.value })} />
            </label>
            <SourceSelect label="Interaction rule" required value={interactionMethod ?? 'max'} onChange={(value) => update({ interactionMethod: value })}
                choices={[["max", "Maximum component"], ["linear", "Linear sum"], ["srss", "Root sum of squares"]]} />
        </div>
        <div className="mt-2 ws-table-wrap"><table className="ws-table">
            <thead><tr>{['Local component', 'Positive limit', 'Negative limit magnitude'].map((name) => <th key={name} className="ws-th" scope="col">{name}</th>)}</tr></thead>
            <tbody>{equipmentComponents.map((component) => <tr key={component}>
                <th className="ws-td" scope="row">{component.replace('_', '')} ({component.startsWith('F') ? 'N' : 'N·mm'})</th>
                {['positive', 'negative'].map((direction) => <td className="ws-td" key={direction}>
                    <NumberInput min="0" aria-label={`${component} ${direction} limit`}
                        value={typeof allowables[component] === 'number' ? allowables[component] : allowables[component]?.[direction]}
                        onChange={(value) => changeLimit(component, direction, value)} />
                </td>)}
            </tr>)}</tbody>
        </table></div>
    </details>;
}

function CombinationEditor({ combination, onChange, onRemove }) {
    const { terms = [] } = combination;
    const updateTerm = (i, term) => onChange({ ...combination, terms: terms.map((value, index) => index === i ? term : value) });
    return <fieldset className="space-y-2 rounded border border-slate-700 p-2">
        <legend className="px-1 font-semibold">Load combination</legend>
        <div className="flex flex-wrap items-end gap-2">
            <label className="grid gap-1"><span className="ws-label">Combination name</span>
                <input className="ws-input" value={combination.id ?? ''} onChange={(e) => onChange({ ...combination, id: e.target.value })} />
            </label>
            <SourceSelect label="Combination mode" required value={combination.mode ?? 'SIGNED_COMBINATION'}
                onChange={(mode) => onChange({ ...combination, mode })}
                choices={[["SIGNED_COMBINATION", "Signed combination"], ["STATE_RANGE", "State range (OPE − SUS)"]]} />
            <button type="button" className="ws-btn ws-btn-sm ml-auto" onClick={onRemove}>Remove combination</button>
        </div>
        {terms.map((term, i) => <div key={i} className="space-y-2 border-t border-slate-700 pt-2">
            <div className="flex flex-wrap items-end gap-2">
                <SourceSelect label={`Load term ${i + 1}`} required value={term.frameCase || 'typed'}
                    choices={[...equipmentCases.map((id) => [id, id]), ['typed', 'Typed wrench']]}
                    onChange={(value) => updateTerm(i, value === 'typed' ? { factor: term.factor, wrench: { forceN: zero, momentNmm: zero } } : { factor: term.factor, frameCase: value })} />
                <label className="grid w-24 gap-1"><span className="ws-label">Factor</span>
                    <NumberInput value={term.factor} onChange={(factor) => updateTerm(i, { ...term, factor })} />
                </label>
                <button type="button" className="ws-btn ws-btn-sm" onClick={() => onChange({ ...combination, terms: terms.filter((_, index) => index !== i) })}>Remove term</button>
            </div>
            {term.wrench && <div className="grid gap-2 lg:grid-cols-3">
                <VectorInput label="Typed global force (N)" value={term.wrench.forceN ?? zero}
                    onChange={(forceN) => updateTerm(i, { ...term, wrench: { ...term.wrench, forceN } })} />
                <VectorInput label="Typed global moment (N·mm)" value={term.wrench.momentNmm ?? zero}
                    onChange={(momentNmm) => updateTerm(i, { ...term, wrench: { ...term.wrench, momentNmm } })} />
                {term.wrench.pointMm && <VectorInput label="Typed load point (mm)" value={term.wrench.pointMm}
                    onChange={(pointMm) => updateTerm(i, { ...term, wrench: { ...term.wrench, pointMm } })} />}
                <label className="flex items-center gap-1"><input type="checkbox" checked={Boolean(term.wrench.pointMm)}
                    onChange={(e) => updateTerm(i, { ...term, wrench: { ...term.wrench, pointMm: e.target.checked ? zero : undefined } })} /> Specify a typed load point</label>
            </div>}
        </div>)}
        <button type="button" className="ws-btn ws-btn-sm" onClick={() => onChange({ ...combination, terms: [...terms, { frameCase: 'OPE', factor: 1 }] })}>Add load term</button>
    </fieldset>;
}

export function EquipmentConnectionEditor({ connection, nodes, members, nodeChoices, update, remove }) {
    const { combinations = [], orientation, pointMm } = connection;
    const isMember = connection.loadSource === 'MEMBER_END';
    const selectedMember = members.find((member) => member.id === connection.memberId);
    const referenceNodeId = isMember ? selectedMember?.[connection.end === 'END' ? 'endNode' : 'startNode'] : connection.nodeId;
    const defaultPoint = nodes[referenceNodeId]?.pos ?? zero;
    return <div className="space-y-2">
        <div className="flex flex-wrap items-end gap-2">
            <label className="grid gap-1"><span className="ws-label">Connection name</span>
                <input className="ws-input" value={connection.id ?? ''} onChange={(e) => update({ id: e.target.value })} />
            </label>
            <SourceSelect label="Equipment type" value={connection.kind ?? 'generic'} required
                choices={[["generic", "General equipment"], ["pump", "Pump nozzle"]]}
                onChange={(kind) => update({ kind: kind === 'pump' ? kind : undefined })} />
            <SourceSelect label="Load source" required value={isMember ? 'MEMBER_END' : 'NODE_REACTION'}
                choices={[["NODE_REACTION", "Node reaction"], ["MEMBER_END", "Member end"]]}
                onChange={(loadSource) => update(loadSource === 'MEMBER_END'
                    ? { loadSource, memberId: members[0]?.id ?? '', end: 'START', nodeId: undefined }
                    : { loadSource: 'NODE_REACTION', nodeId: nodeChoices[0]?.[0] ?? '', memberId: undefined, end: undefined })} />
            {isMember ? <>
                <SourceSelect label="Member" value={connection.memberId} choices={members.map((s) => [s.id, `${s.id} (${s.startNode} → ${s.endNode})`])}
                    onChange={(memberId) => update({ memberId })} />
                <SourceSelect label="Member end" value={connection.end} choices={[["START", "Start"], ["END", "End"]]} onChange={(end) => update({ end })} />
            </> : <SourceSelect label="Restrained node" value={connection.nodeId} choices={nodeChoices} onChange={(nodeId) => update({ nodeId })} />}
            <button type="button" className="ws-btn ws-btn-sm ml-auto" onClick={remove}>Remove connection</button>
        </div>
        <details className="rounded border border-slate-700 p-2">
            <summary className="cursor-pointer font-semibold">Reference point and nozzle axes</summary>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
                <div className="space-y-1">
                    <label className="flex items-center gap-1"><input type="checkbox" checked={Boolean(pointMm)}
                        onChange={(e) => update({ pointMm: e.target.checked ? [...defaultPoint] : undefined })} /> Specify a reference point</label>
                    {pointMm && <VectorInput label="Reference point (mm)" value={pointMm} onChange={(value) => update({ pointMm: value })} />}
                </div>
                <div className="space-y-1">
                    <label className="flex items-center gap-1"><input type="checkbox" checked={Boolean(orientation)}
                        onChange={(e) => update({ orientation: e.target.checked ? equipmentAxes : undefined })} /> Specify nozzle axes</label>
                    {orientation ? ['radial', 'longitudinal'].map((axis) => <VectorInput key={axis} label={axis === 'radial' ? 'Radial direction' : 'Longitudinal direction'}
                        value={orientation[axis] ?? equipmentAxes[axis]} onChange={(value) => update({ orientation: { ...orientation, [axis]: value } })} />)
                        : <p className="text-slate-400">Radial +X, longitudinal +Z</p>}
                </div>
            </div>
        </details>
        {combinations.map((combination, i) => <CombinationEditor key={i} combination={combination}
            onChange={(value) => update({ combinations: combinations.map((combo, index) => index === i ? value : combo) })}
            onRemove={() => update({ combinations: combinations.filter((_, index) => index !== i) })} />)}
        <button type="button" className="ws-btn ws-btn-sm" onClick={() => update({ combinations: [...combinations, { id: nextEquipmentId('Case ', combinations), terms: [{ frameCase: 'OPE', factor: 1 }] }] })}>Add load combination</button>
        <AllowableInputs connection={connection} update={update} />
        <details className="rounded border border-slate-700 p-2">
            <summary className="cursor-pointer font-semibold">Shell and flange screening</summary>
            <div className="mt-2 space-y-2">
                <CheckInputs label="MIST shell" fields={shellFields} value={connection.shell} onChange={(shell) => update({ shell })} />
                <CheckInputs label="Flange" fields={flangeFields} value={connection.flange} onChange={(flange) => update({ flange })}>
                    {connection.flange && <FlangeRatingInputs flange={connection.flange} update={(patch) => update({ flange: { ...connection.flange, ...patch } })} />}
                </CheckInputs>
            </div>
        </details>
    </div>;
}
