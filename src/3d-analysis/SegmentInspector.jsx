import React from 'react';
import { Sliders, X } from 'lucide-react';
import { useAnalysisStore } from './AnalysisStore';
import { resolveEffectivePipeSection } from '../core/solvers/gc3d/GC3DCalcEngine.js';
import Field from './InspectorField.jsx';
import SegmentEndOffset from './SegmentEndOffset.jsx';
import SegmentSectionInfo from './SegmentSectionInfo.jsx';
import { segmentSymbol } from './model/segmentSymbol.js';
import { symbolSizesNote } from '../core/graphics/componentSymbol.js';

/** The selected segment(s): material, pipe size, end-node offset, section properties, SIF. Split out of ComponentPanel.jsx (S4a). */
export default function SegmentInspector() {
  const selectedSegmentIds = useAnalysisStore((s) => s.selectedSegmentIds);
  const segments = useAnalysisStore((s) => s.segments);
  const fittingData = useAnalysisStore((s) => s.fittingData);
  const updateSegmentProperty = useAnalysisStore((s) => s.updateSegmentProperty);
  const clearSelection = useAnalysisStore((s) => s.clearSelection);
  const globalParams = useAnalysisStore((s) => s.params);
  const nodes = useAnalysisStore((s) => s.nodes);
  const verticalAxis = useAnalysisStore((s) => s.verticalAxis);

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
  const drawn = symbolSizesNote(segmentSymbol(firstSeg, nodes[firstSeg.startNode]?.pos, nodes[firstSeg.endNode]?.pos, segments, verticalAxis));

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
            {drawn && <p data-testid="3d-simplified-symbol-sizes" className="m-0 text-[11px] text-slate-400">Picture only: {drawn}.</p>}
            {Number.isFinite(firstSeg.operating?.temperature_C) &&
              <Field label="Operating temperature override" value={firstSeg.operating.temperature_C} unit="°C" />}
            {Number.isFinite(firstSeg.operating?.pressure_barg) &&
              <Field label="Operating pressure override" value={firstSeg.operating.pressure_barg} unit="bar(g)" />}
            {firstSeg.reducerOutlet && <div className="grid grid-cols-2 gap-1.5">
              <Field label="Outlet OD" value={firstSeg.reducerOutlet.od_mm} unit="mm" />
              <Field label="Outlet wall" value={firstSeg.reducerOutlet.wall_mm} unit="mm" />
            </div>}

            <SegmentEndOffset segment={firstSeg} />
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

        <SegmentSectionInfo effective={effective} data={data} single={selectedSegmentIds.size === 1} />
      </div>
    </div>
  );
}
