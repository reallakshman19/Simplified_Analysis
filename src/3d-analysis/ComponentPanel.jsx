import React from 'react';
import { Sliders, X } from 'lucide-react';
import { useAnalysisStore } from './AnalysisStore';
import { useAppStore } from '../store/appStore';
import { resolveEffectivePipeSection } from '../core/solvers/gc3d/GC3DCalcEngine.js';
import { StatusBadge } from '../ui';
import NozzlePanel from './NozzlePanel.jsx';
import NodeFrameResult from './NodeFrameResult.jsx';

const Field = ({ label, value, unit }) => (
  <div className="flex justify-between items-center py-0.5 text-xs">
    <span className="text-slate-400">{label}</span>
    <span className="font-mono text-slate-100">
      {value != null ? value : '—'}
      {unit && <span className="text-slate-500 ml-1">{unit}</span>}
    </span>
  </div>
);

/** Edit project pipe dimensions and view selected segment/node properties inside the dock. */
export const ComponentPanel = () => {
  const selectedSegmentIds = useAnalysisStore((s) => s.selectedSegmentIds);
  const segments = useAnalysisStore((s) => s.segments);
  const fittingData = useAnalysisStore((s) => s.fittingData);
  const updateSegmentProperty = useAnalysisStore((s) => s.updateSegmentProperty);
  const clearSelection = useAnalysisStore((s) => s.clearSelection);

  const selectedNodeId = useAnalysisStore((s) => s.selectedNodeId);
  const nodes = useAnalysisStore((s) => s.nodes);
  const nodeResults = useAnalysisStore((s) => s.nodeResults);
  const globalParams = useAnalysisStore((s) => s.params);
  const setAnchorMovement = useAnalysisStore((s) => s.setAnchorMovement);
  const isSI = useAppStore((s) => s.engineeringDefaults.projectUnitSystem === 'metric');

  if (selectedSegmentIds.size > 0) {
    const firstSegId = Array.from(selectedSegmentIds)[0];
    const firstSeg = segments.find((s) => s.id === firstSegId);
    if (!firstSeg) return null;
    const data = fittingData[firstSeg.id];

    const handleChange = (e) => {
      const { name, value } = e.target;
      let val = value;
      if (['od_in', 'wt_in', 'corrosionAllowance_in', 'millTolerance_pct'].includes(name)) {
        if (e.target.validity.badInput) return;
        val = value === '' ? null : Number(value);
      }
      updateSegmentProperty([...selectedSegmentIds], { [name]: val });
    };

    const effective = resolveEffectivePipeSection(firstSeg, globalParams);

    return (
      <div className="ws-card" data-testid="3d-simplified-properties-panel">
        <div className="ws-card-header">
          <span className="flex items-center gap-1.5">
            <Sliders size={13} className="text-sky-400" aria-hidden="true" />
            <span>
              Segment Properties {selectedSegmentIds.size > 1 ? `(${selectedSegmentIds.size} selected)` : ''}
            </span>
          </span>
          <button
            type="button"
            onClick={clearSelection}
            title="Clear selection"
            className="ws-btn ws-btn-sm ws-btn-ghost p-1"
          >
            <X size={12} aria-hidden="true" />
          </button>
        </div>

        <div className="p-3 space-y-3 text-xs">
          {selectedSegmentIds.size === 1 && (
            <>
              <div className="grid grid-cols-2 gap-1.5">
                <div className="ws-kpi">
                  <span className="ws-kpi-label">Segment ID</span>
                  <span className="ws-kpi-value text-xs text-sky-300 truncate">{firstSeg.id}</span>
                </div>
                <div className="ws-kpi">
                  <span className="ws-kpi-label">Type / Axis</span>
                  <span className="ws-kpi-value text-xs">
                    {firstSeg.compType} · {firstSeg.axis || '—'}
                  </span>
                </div>
              </div>
              <Field label="Length" value={firstSeg.length_in?.toFixed(1)} unit="in" />

              <div className="rounded-md bg-slate-950/80 border border-slate-800 p-2">
                <div className="text-[11px] font-semibold text-slate-400 mb-1.5">
                  Adjust End Node relative to Start (mm)
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {['x', 'y', 'z'].map((axis, i) => {
                    const startNode = nodes[firstSeg.startNode];
                    const endNode = nodes[firstSeg.endNode];
                    const val =
                      startNode && endNode && startNode.pos && endNode.pos
                        ? endNode.pos[i] - startNode.pos[i]
                        : 0;
                    return (
                      <label key={axis} className="flex flex-col gap-0.5 text-[10px] text-slate-400">
                        <span>d{axis.toUpperCase()}</span>
                        <input
                          type="number"
                          value={(val || 0).toFixed(1)}
                          onChange={(e) => {
                            const newVal = parseFloat(e.target.value);
                            if (Number.isNaN(newVal)) return;
                            const currentPos = startNode.pos;
                            const currentDeltas = [
                              endNode.pos[0] - currentPos[0],
                              endNode.pos[1] - currentPos[1],
                              endNode.pos[2] - currentPos[2],
                            ];
                            currentDeltas[i] = newVal;
                            useAnalysisStore
                              .getState()
                              .adjustSegmentDelta(
                                firstSeg.id,
                                currentDeltas[0],
                                currentDeltas[1],
                                currentDeltas[2],
                              );
                          }}
                          className="ws-input w-full py-1 px-1.5 font-mono text-[11px]"
                        />
                      </label>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          <div className="grid grid-cols-1 gap-2">
            <div>
              <label className="ws-label block mb-1">Material</label>
              <input
                name="material"
                value={firstSeg.material || ''}
                onChange={handleChange}
                className="ws-input w-full"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label htmlFor="gc3d-segment-od" className="ws-label block mb-1">
                  Outside Diameter (in)
                </label>
                <input
                  id="gc3d-segment-od"
                  type="number"
                  step="any"
                  name="od_in"
                  value={firstSeg.od_in ?? ''}
                  onChange={handleChange}
                  className="ws-input w-full font-mono"
                />
              </div>

              <div>
                <label htmlFor="gc3d-segment-wall" className="ws-label block mb-1">
                  Wall Thickness (in)
                </label>
                <input
                  id="gc3d-segment-wall"
                  type="number"
                  step="any"
                  name="wt_in"
                  value={firstSeg.wt_in ?? ''}
                  onChange={handleChange}
                  className="ws-input w-full font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label htmlFor="gc3d-segment-ca" className="ws-label block mb-1">
                  Corrosion Allowance Override (in)
                </label>
                <input
                  id="gc3d-segment-ca"
                  type="number"
                  step="any"
                  min="0"
                  name="corrosionAllowance_in"
                  placeholder={String(globalParams?.corrosionAllowance_in ?? 0)}
                  value={firstSeg.corrosionAllowance_in ?? ''}
                  onChange={handleChange}
                  className="ws-input w-full font-mono"
                />
              </div>

              <div>
                <label htmlFor="gc3d-segment-mill" className="ws-label block mb-1">
                  Mill Tolerance Override (%)
                </label>
                <input
                  id="gc3d-segment-mill"
                  type="number"
                  step="0.5"
                  min="0"
                  max="99.9"
                  name="millTolerance_pct"
                  placeholder={String(globalParams?.millTolerance_pct ?? 0)}
                  value={firstSeg.millTolerance_pct ?? ''}
                  onChange={handleChange}
                  className="ws-input w-full font-mono"
                />
              </div>
            </div>
          </div>

          {effective.ok && (
            <div className="pt-2 border-t border-slate-800 space-y-1">
              <div className="text-[11px] font-semibold text-slate-300 mb-1">Calculated Section Properties</div>
              <Field label="Effective Wall (t_eff)" value={effective.effectiveWallIn.toFixed(4)} unit="in" />
              <Field label="Moment of Inertia" value={effective.I.toFixed(4)} unit="in⁴" />
              <Field label="Section Modulus" value={effective.Z.toFixed(4)} unit="in³" />
            </div>
          )}

          {data && selectedSegmentIds.size === 1 && (
            <div className="pt-2 border-t border-slate-800 space-y-1">
              <div className="text-[11px] font-semibold text-slate-300 mb-1">SIF & Flexibility</div>
              <Field label="Flexibility h" value={data.h?.toFixed(3)} unit="" />
              <Field label="SIF i_i" value={data.i_i?.toFixed(3)} unit="" />
              <Field label="Flex. Factor k" value={data.k?.toFixed(3)} unit="" />
            </div>
          )}
        </div>
      </div>
    );
  }

  if (selectedNodeId) {
    const n = nodes[selectedNodeId];
    if (!n) return null;
    const res = nodeResults.find((r) => r.nodeId === selectedNodeId);

    return (
      <div className="ws-card" data-testid="3d-simplified-properties-panel">
        <div className="ws-card-header">
          <span className="flex items-center gap-1.5">
            <Sliders size={13} className="text-sky-400" aria-hidden="true" />
            <span>Node Properties</span>
          </span>
          <button
            type="button"
            onClick={clearSelection}
            title="Clear selection"
            className="ws-btn ws-btn-sm ws-btn-ghost p-1"
          >
            <X size={12} aria-hidden="true" />
          </button>
        </div>
        <div className="p-3 space-y-2 text-xs">
          <Field label="Node ID" value={selectedNodeId} />
          <Field label="Type" value={n.type} />
          <Field label="Position (mm)" value={`[${n.pos.map((p) => (p || 0).toFixed(1)).join(', ')}]`} />

          {n.type === 'anchor' && (
            <div className="pt-2 border-t border-slate-800 space-y-1.5" data-testid="3d-simplified-anchor-movement">
              <span className="text-[11px] font-semibold text-slate-300">Imposed movement ({isSI ? 'mm' : 'in'})</span>
              <p className="m-0 text-[11px] text-slate-400 leading-snug">
                Nozzle growth or settlement at this anchor, global axes. Used by every method.
              </p>
              <div className="grid grid-cols-3 gap-1.5">
                {['x', 'y', 'z'].map((axis) => {
                  const value_in = n.imposedMovement_in?.[axis] ?? 0;
                  return (
                    <label key={axis} className="grid gap-0.5">
                      <span className="ws-label">{axis.toUpperCase()}</span>
                      <input
                        data-testid={`3d-simplified-anchor-movement-${axis}`}
                        type="number"
                        step="any"
                        value={isSI ? Number((value_in * 25.4).toFixed(3)) : value_in}
                        onChange={(e) => {
                          if (e.target.validity.badInput) return;
                          const raw = e.target.value === '' ? 0 : Number(e.target.value);
                          if (!Number.isFinite(raw)) return;
                          setAnchorMovement(selectedNodeId, { [axis]: isSI ? raw / 25.4 : raw });
                        }}
                        className="ws-input w-full font-mono"
                      />
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          {n.type === 'anchor' && <NozzlePanel nodeId={selectedNodeId} node={n} isSI={isSI} />}

          <NodeFrameResult nodeId={selectedNodeId} />

          {res && (
            <div className="pt-2 border-t border-slate-800 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-slate-300">Analysis Result</span>
                <StatusBadge status={res.result || 'UNKNOWN'} />
              </div>
              <Field label="Combined Stress SE" value={(res.SE_psi || 0).toFixed(0)} unit="psi" />
              <Field label="Allowable SA" value={(res.SA_psi || 0).toFixed(0)} unit="psi" />
              <Field label="Ratio" value={(res.ratio || 0).toFixed(3)} />
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="ws-card" data-testid="3d-simplified-properties-panel">
      <div className="ws-card-header">
        <span className="flex items-center gap-1.5">
          <Sliders size={13} className="text-slate-400" aria-hidden="true" />
          <span>Properties Inspector</span>
        </span>
      </div>
      <div className="p-3 text-xs text-slate-400">
        Select a segment or node in the 3D viewport or results table to inspect and edit properties.
      </div>
    </div>
  );
};
