import React from 'react';
import SourceMechanicsEditor from './SourceMechanicsEditor.jsx';
import ComponentStiffnessEditor from './ComponentStiffnessEditor.jsx';
import { useAnalysisStore } from './AnalysisStore';
import { caseList, caseTemperatures, fromF, fromPsig, PRESSURE_UNITS, TEMPERATURE_UNITS, toF, toPsig } from './model/loadCases.js';

const shown = (v) => Number(Number(v).toFixed(3));
const UNIT_LABEL = { F: '°F', C: '°C', psig: 'psig', barg: 'barg' };

function ValueWithUnit({ id, label, value, unit, units, onValue, onUnit }) {
  return (
    <label className="grid gap-1">
      <span className="ws-label">{label}</span>
      <span className="flex gap-1">
        <input
          data-testid={`3d-simplified-case-${id}`}
          type="number"
          step="any"
          value={shown(value)}
          onChange={(e) => {
            if (e.target.validity.badInput || e.target.value === '') return;
            onValue(Number(e.target.value));
          }}
          className="ws-input w-full font-mono"
        />
        <select data-testid={`3d-simplified-case-${id}-unit`} className="ws-select py-1 px-1" value={unit} onChange={(e) => onUnit(e.target.value)}>
          {units.map((u) => <option key={u} value={u}>{UNIT_LABEL[u]}</option>)}
        </select>
      </span>
    </label>
  );
}

/**
 * Load cases (step S4b): install and operating temperature, design pressure and an optional
 * occasional g-load. The OPE temperature is the one temperature every method uses.
 */
export default function LoadCaseEditor({ isSI }) {
  const params = useAnalysisStore((s) => s.params);
  const loadCases = useAnalysisStore((s) => s.loadCases);
  const setLoadCases = useAnalysisStore((s) => s.setLoadCases);
  const segments=useAnalysisStore(s=>s.segments);
  const method=useAnalysisStore(s=>s.supportLoadMethod);
  const supportLoads=useAnalysisStore(s=>s.supportLoads);
  const requested=loadCases?.tangentialStiffnessNPerMm;
  const applied=method==='LOAD_CASES_PCD'&&!supportLoads?.pending&&!supportLoads?.failed
    ?supportLoads?.loadCases?.cases?.filter(c=>c.tangentialStiffness?.requestedNPerMm===requested&&requested!=null)??[]:[];
  const processMembers=segments.filter(s=>s.rawProperties?.sourceProcess?.format==='UXML');
  const prefer = isSI ? 'C' : 'F';
  const edit = (patch) => setLoadCases(patch, prefer);
  const { install, operating } = caseTemperatures(params, loadCases, prefer);
  const pressure = loadCases?.pressure || { value: 0, unit: 'psig' };
  const occ = loadCases?.occasional || { enabled: false, gx: 0, gy: 0, gz: 0 };
  const cases = caseList(params, loadCases);
  const deltaUnit = operating.unit;
  const deltaText = (dF) => `${shown(deltaUnit === 'C' ? (dF * 5) / 9 : dF)} ${UNIT_LABEL[deltaUnit]}`;
  const temp = (key, t) => ({
    value: t.value, unit: t.unit, units: TEMPERATURE_UNITS,
    onValue: (value) => edit({ [key]: { value, unit: t.unit } }),
    onUnit: (unit) => edit({ [key]: { value: fromF(toF(t), unit), unit } }),
  });

  return (
    <div className="ws-card" data-testid="3d-simplified-load-cases">
      <div className="ws-card-header">
        <span>Load cases</span>
        <span className="font-mono text-[11px] text-emerald-300" data-testid="3d-simplified-case-exp-delta">
          {loadCases?.useMemberProcess?'PCD EXP: varies by member':`EXP ΔT: ${deltaText(params.deltaT_F)}`}
        </span>
      </div>
      <div className="p-3 space-y-2.5">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <ValueWithUnit id="install" label="Ambient / installation temperature" {...temp('install', install)} />
          <ValueWithUnit id="operating" label="Global operating temperature (OPE)" {...temp('operating', operating)} />
          <ValueWithUnit id="pressure" label="Global design pressure" value={pressure.value} unit={pressure.unit} units={PRESSURE_UNITS}
            onValue={(value) => edit({ pressure: { value } })}
            onUnit={(unit) => edit({ pressure: { value: fromPsig(toPsig(pressure), unit), unit } })} />
        </div>
        {pressure.axialBasis === 'MEMBRANE_ONLY' && <p className="text-slate-400">Pressure contributes membrane stress. Axial pressure elongation is omitted.</p>}
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1.5">
            <input data-testid="3d-simplified-case-occ-enabled" type="checkbox" checked={occ.enabled} onChange={(e) => edit({ occasional: { enabled: e.target.checked } })} />
            <span>Occasional case (OCC): SUS + g-load</span>
          </label>
          {occ.enabled && ['gx', 'gy', 'gz'].map((k) => (
            <label key={k} className="flex items-center gap-1">
              <span className="ws-label">{k.slice(1).toUpperCase()} (g)</span>
              <input data-testid={`3d-simplified-case-occ-${k}`} type="number" step="any" value={occ[k]} className="ws-input w-16 font-mono"
                onChange={(e) => { if (!e.target.validity.badInput && e.target.value !== '') edit({ occasional: { [k]: Number(e.target.value) } }); }} />
            </label>
          ))}
          <label className="flex items-center gap-1.5 ml-auto">
            <span className="ws-label">Elbows in Load cases (PCD)</span>
            <select data-testid="3d-simplified-case-elbows" className="ws-select py-1 px-1" value={loadCases?.elbows ?? 'ARCS'} onChange={(e) => edit({ elbows: e.target.value })}>
              <option value="ARCS">{loadCases?.useMemberProcess?'Declared source elbow arcs':'LR elbow arcs (R = 1.5 NPS)'}</option>
              <option value="CHORDS">Sharp corners (chords)</option>
            </select>
          </label>
        </div>
        {(processMembers.length>0||loadCases?.useMemberProcess)&&<div className="space-y-1 border border-slate-700 rounded p-2 text-[11px]">
          <label className="flex items-center gap-2"><input type="checkbox" checked={loadCases?.useMemberProcess===true}
            onChange={e=>edit({useMemberProcess:e.target.checked})} data-testid="3d-calc-source-member-process" />
            <span>Use imported member temperatures and pressures (Load cases (PCD))</span></label>
          <p>{processMembers.filter(s=>Number.isFinite(s.rawProperties.sourceProcess.temperature_C)&&Number.isFinite(s.rawProperties.sourceProcess.pressure_MPa)).length}/{segments.length} members have both inputs. Install temperature still comes from this editor. Other methods keep the global settings.</p>
          {loadCases?.useMemberProcess&&<label className="flex items-center gap-2"><input type="checkbox" data-testid="3d-calc-pts-grade-curves" checked={loadCases?.usePtsSourceGradeCurves===true} onChange={e=>edit({usePtsSourceGradeCurves:e.target.checked})}/><span>Match PTS A106-B screening curves (exact straight source pipes only; source and project installation temperatures must match; not code qualified)</span></label>}
        </div>}
        {(processMembers.length>0||loadCases?.sourceMechanics)&&<SourceMechanicsEditor value={loadCases?.sourceMechanics} active={loadCases?.useMemberProcess===true} onEdit={edit} />}
        <details className="space-y-1 border border-slate-700 rounded p-2 text-[11px]">
          <summary>Contact friction settings</summary>
          <label className="grid gap-1">Tangential friction stiffness (N/mm)
            <input data-testid="3d-tangential-friction-stiffness" type="number" min="0" step="any" placeholder="Legacy rigid stick"
              className="ws-input w-44 font-mono" value={loadCases?.tangentialStiffnessNPerMm??''}
              onChange={e=>{const raw=e.target.value,value=Number(raw);if(!e.target.validity.badInput&&(raw===''||Number.isFinite(value)&&value>0&&Number.isFinite(1/value)))edit({tangentialStiffnessNPerMm:raw===''?null:value});}}/>
          </label>
          {method==='LOAD_CASES_PCD'&&requested!=null&&<div className="space-y-0.5" data-testid="3d-applied-tangential-friction-stiffness">
            <p className="font-semibold">Effective settings · Tangential friction stiffness</p>
            {!applied.length&&<p>No current solved receipt.</p>}
            {applied.map(({id,tangentialStiffness:s})=><p key={id} data-testid={'3d-effective-tangent-'+id}>{id}: {s.appliedNPerMm!=null
              ?s.appliedNPerMm+' N/mm at '+s.activeContacts+' contact(s)'
              :s.activeContacts==null?'not verified (contact did not converge)':'not used (no loaded friction contacts)'}</p>)}
          </div>}
          <p>Blank keeps the existing rigid-stick model. Enter a positive stiffness to allow elastic slip before the friction limit. This is not the normal support stiffness.</p>
          <p>Load cases (PCD) scales each support's friction coefficient. Blank keeps it unchanged (×1). Zero disables friction, not normal contact.</p>
          {method!=='LOAD_CASES_PCD'&&<p>Not applied by the active support-load method.</p>}
          <div className="flex flex-wrap gap-2">
            {cases.filter(c=>c.id!=='EXP').map(c=><label key={c.id} className="grid gap-1">{c.id} friction multiplier
              <input data-testid={'3d-case-friction-'+c.id} type="number" min="0" step="any" placeholder="1"
                className="ws-input w-20 font-mono" value={loadCases?.frictionMultipliers?.[c.id]??''}
                onChange={e=>{
                  const raw=e.target.value, value=Number(raw);
                  if(!e.target.validity.badInput&&(raw===''||Number.isFinite(value)&&value>=0))
                    edit({frictionMultipliers:{[c.id]:raw===''?null:value}});
                }}/>
            </label>)}
          </div>
        </details>
        <ComponentStiffnessEditor segments={segments} loadCases={loadCases} onEdit={edit} />
        <table className="w-full text-[11px]">
          <thead><tr className="text-slate-400 text-left"><th>Case</th><th>Loads</th><th>Used by</th></tr></thead>
          <tbody>
            {cases.map((c) => (
              <tr key={c.id} data-testid={`3d-simplified-case-row-${c.id}`} className="border-t border-slate-800 align-top">
                <td className="font-mono text-sky-300 pr-2">{c.id}</td>
                <td className="pr-2">{c.loads}{c.id==='EXP'?(loadCases?.useMemberProcess?' (PCD uses member temperatures)':` (ΔT ${deltaText(c.deltaT_F)})`):''}</td>
                <td className="text-slate-400">{c.usedBy}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="m-0 text-[10px] text-slate-500 leading-snug">
          Load cases (PCD) uses the pressure, the occasional case and the elbow arcs; the other methods use the OPE temperature only.
        </p>
      </div>
    </div>
  );
}
