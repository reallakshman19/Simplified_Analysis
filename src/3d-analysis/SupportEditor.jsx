import React from 'react';
import {NativePtsContactReview} from '../sketcher/NativePtsContactReview.jsx';
import { useAnalysisStore } from './AnalysisStore';
import { DOF_KEYS, explicitFlags, extraHeld, pipeAxesAt, resolveRestraint, supportKind } from './model/supportPresets.js';
import { HANGER_PRESET, supportOptionLabel } from './view/supportTool.js';

const N_PER_LBF = 4.4482216152605;
const N_PER_MM_PER_LB_PER_IN = N_PER_LBF / 25.4;
const TYPES = [['', 'None'], ['anchor', 'Anchor'], ['rest', 'Rest'], ['guide', 'Guide'], ['spring', 'Spring'], [HANGER_PRESET, supportOptionLabel(HANGER_PRESET)]];
const HELD = { anchor: 'all six directions', rest: 'vertical only', guide: 'vertical and sideways across the pipe', spring: 'vertical, through its spring rate in the frame methods; other methods treat it as a rest' };

function NumberField({ id, label, unit, value, onChange, note }) {
  return (
    <label className="grid gap-0.5">
      <span className="ws-label">{label} ({unit})</span>
      <input
        data-testid={`3d-simplified-support-${id}`}
        type="number"
        step="any"
        min="0"
        value={value ?? ''}
        onChange={(e) => {
          if (e.target.validity.badInput) return;
          onChange(e.target.value === '' ? null : Number(e.target.value));
        }}
        className="ws-input w-full font-mono"
      />
      {note && <span className="text-[10px] text-slate-500 leading-snug">{note}</span>}
    </label>
  );
}

/** Support type, the six directions it holds, spring rate, gap and friction (step S4a). */
export default function SupportEditor({ nodeId, node, isSI }) {
  const setNodeSupport = useAnalysisStore((s) => s.setNodeSupport);
  const setSpringPreloadFromWeight = useAnalysisStore((s) => s.setSpringPreloadFromWeight);
  const [presetNote, setPresetNote] = React.useState('');
  const segments = useAnalysisStore((s) => s.segments);
  const nodes = useAnalysisStore((s) => s.nodes);
  const verticalAxis = useAnalysisStore((s) => s.verticalAxis);
  const supportLoadMethod = useAnalysisStore((s) => s.supportLoadMethod);
  const kind = supportKind(node.supportType) || supportKind(node.type);
  const hanger = kind === 'spring' && node.springMount === 'hanger';
  const anchorSpringRates = kind === 'anchor' ? node.anchorSpringRates : null;
  const context = { verticalAxis, pipeAxes: pipeAxesAt(nodeId, segments, (id) => nodes[id]?.pos) };
  const given = explicitFlags(node.restraint);
  const held = resolveRestraint(kind, node.restraint, context);
  const bilateral=node.bilateralVerticalAxis;
  const extra = extraHeld(kind, held, context);
  const hasVerticalContact = supportLoadMethod === 'LOAD_CASES_PCD' && (kind === 'rest' || kind === 'guide') && held[verticalAxis.toLowerCase()];
  const edit = (patch) => setNodeSupport(nodeId, patch);
  const toUnit = (v, factor) => (v == null ? null : Number((v / factor).toPrecision(6)));

  return (
    <div className="pt-2 border-t border-slate-800 space-y-1.5" data-testid="3d-simplified-support-editor">
      <NativePtsContactReview node={node}/>
      <label className="grid gap-0.5">
        <span className="text-[11px] font-semibold text-slate-300">Support preset</span>
        <select data-testid="3d-simplified-support-type" className="ws-select w-full py-1 px-2" value={hanger ? HANGER_PRESET : kind || ''} onChange={(e) => edit({ type: e.target.value })}>
          {TYPES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      {kind && (
        <>
          <p className="m-0 text-[11px] text-slate-400 leading-snug">
            {anchorSpringRates
              ? 'Enter an anchor spring rate in each flexible direction. Clearing a rate makes that direction rigid.'
              : bilateral&&kind!=='spring'?('Source: two-way hold on '+bilateral+'. It can react in either direction and needs zero gap. Tangential friction uses the reaction magnitude in Load cases (PCD).'):(<>A {kind} holds {HELD[kind]}; vertical is {verticalAxis}. A box you change wins over the type.</>)}
          </p>
          {anchorSpringRates ? <div className="grid grid-cols-2 gap-1.5" data-testid="3d-simplified-anchor-spring-rates">
            {DOF_KEYS.filter(axis => axis in anchorSpringRates).map(axis => {
              const rotational = axis.length === 2;
              const factor = rotational ? (isSI ? 1000 : N_PER_LBF * 25.4 * 180 / Math.PI)
                : (isSI ? 1 : N_PER_MM_PER_LB_PER_IN);
              const unit = rotational ? (isSI ? 'N·m/rad' : 'in·lbf/deg') : (isSI ? 'N/mm' : 'lbf/in');
              return <NumberField key={axis} id={`anchor-spring-${axis}`} label={`${axis.toUpperCase()} rate`} unit={unit}
                value={toUnit(anchorSpringRates[axis], factor)}
                onChange={value => edit({ anchorSpringRates: { [axis]: value == null ? null : value * factor } })} />;
            })}
          </div> : <div className="grid grid-cols-6 gap-1">
            {DOF_KEYS.map((k) => (
              <label key={k} className={`flex flex-col items-center text-[10px] ${k in given ? 'text-sky-300' : 'text-slate-400'}`}>
                <span>{k.toUpperCase()}</span>
                <input data-testid={`3d-simplified-support-flag-${k}`} type="checkbox" checked={held[k]} onChange={(e) => edit({ restraint: { [k]: e.target.checked } })} />
              </label>
            ))}
          </div>}
          {!anchorSpringRates && Object.keys(given).length > 0 && (
            <button type="button" data-testid="3d-simplified-support-preset" className="ws-btn ws-btn-sm ws-btn-ghost" onClick={() => edit({ restraint: null })}>
              Use the {kind} preset
            </button>
          )}
          {extra.length > 0 && (
            <p className="m-0 text-[11px] text-amber-300 leading-snug" data-testid="3d-simplified-support-extra-held">
              This {kind} also holds {extra.map((k) => k.toUpperCase()).join(', ')}. That holds back heat growth and can raise anchor and nozzle loads.
              {hasVerticalContact && ` If the ${verticalAxis} contact lifts off, the other checked directions remain restrained.`}
            </p>
          )}
          {kind === 'spring' && (
            <div className="grid grid-cols-2 gap-1.5">
              {hanger && <label className="col-span-2 grid gap-0.5">
                <span className="ws-label">Hanger tag</span>
                <input className="ws-input" key={`${nodeId}:${node.supportTag ?? ''}`} defaultValue={node.supportTag ?? ''}
                  placeholder={`SH-${nodeId}`} onBlur={e => {
                    if (e.target.value.trim() !== (node.supportTag ?? '')) edit({ supportTag: e.target.value });
                  }} />
              </label>}
              <NumberField id="spring" label="Spring rate" unit={isSI ? 'N/mm' : 'lb/in'}
                value={toUnit(node.spring_N_per_mm, isSI ? 1 : N_PER_MM_PER_LB_PER_IN)}
                onChange={(v) => edit({ spring_N_per_mm: v == null ? null : v * (isSI ? 1 : N_PER_MM_PER_LB_PER_IN) })} />
            </div>
          )}
          {kind === 'spring' && (
            <>
              <NumberField id="spring-preload" label="Installed load" unit={isSI ? 'N' : 'lb'}
                value={toUnit(node.spring_preload_N, isSI ? 1 : N_PER_LBF)}
                onChange={(v) => { setPresetNote(''); edit({ spring_preload_N: v == null ? null : v * (isSI ? 1 : N_PER_LBF) }); }}
                note="Variable spring cold load: a nonnegative upward force in every case with weight; the positive rate adds k × movement. Explicit zero means zero installed load; empty means no preset." />
              <button type="button" data-testid="3d-simplified-support-spring-preset" className="ws-btn ws-btn-sm ws-btn-ghost"
                onClick={() => setPresetNote(setSpringPreloadFromWeight(nodeId)?.message || '')}>
                Set to carry the weight
              </button>
              {presetNote && <p className="m-0 text-[11px] text-slate-400 leading-snug" data-testid="3d-simplified-support-spring-preset-note">{presetNote}</p>}
            </>
          )}
          {kind !== 'anchor' && !hanger && (
            <div className="grid grid-cols-2 gap-1.5">
              {!bilateral&&<NumberField id="gap" label="Gap" unit={isSI ? 'mm' : 'in'} value={toUnit(node.gap_mm, isSI ? 1 : 25.4)}
                onChange={(v) => edit({ gap_mm: v == null ? null : v * (isSI ? 1 : 25.4) })} note="Rest or guide: clearance under the pipe. Used by Load cases (PCD)." />}
              <NumberField id="friction" label="Friction μ" unit="-" value={node.frictionFactor ?? null}
                onChange={(v) => edit({ frictionFactor: v })} note="Rest or guide: sliding force up to μ × N. Used by Load cases (PCD)." />
            </div>
          )}
        </>
      )}
    </div>
  );
}
