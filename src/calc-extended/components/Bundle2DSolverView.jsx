import React, { useState, useCallback, useEffect, useRef, useMemo } from 'react';
import { ChevronDown, ChevronRight, Play } from 'lucide-react';
import { useAppStore } from '../../store/appStore';
import { run2DSolver } from '../../solvers/2d';
import {
  calcCantileverEndLoad,
  calcGuidedCantileverThermal,
  calcSimpleSpanPointLoad,
  calcSimpleSpanDistributedLoad,
} from '../../solvers/2d/math2d';
import { useExtendedStore } from '../store/useExtendedStore';
import {
  pipeSolverReportInput,
  usePipeSolverMockSession,
  usePipeSolverSettings,
} from '../store/usePipeSolverMockSession.js';
import { buildManual2DProfile } from '../solver/buildManual2DProfile.js';
import { run2DScreeningSolver } from '../solver/run2DScreeningSolver';
import {
  getUnitLabel,
  formatUnit,
  MetricToImperial,
  ImperialToMetric,
  projectDisplayUnit,
  inputFromDisplay,
  inputForDisplay,
} from '../utils/units';
import { prepareImported2D, importedAnchorsReady } from '../solver/imported2DWorkflow.js';
import { publishActiveReportContext } from '../../reporting/publishActiveReportContext.js';
import { StatusBadge } from '../../ui';

function isDirect2DBenchmarkPayload(payload, currentBenchmarkMock) {
  return Boolean(payload && currentBenchmarkMock?.module === '2d-math');
}

function runDirect2DBenchmark(payload) {
  const methodId = payload.methodId || payload.calculationType;
  const input = payload.input || payload.inputs || {};
  const solvers = {
    CANTILEVER_END_LOAD: calcCantileverEndLoad,
    GC_BASIC_12EI: calcGuidedCantileverThermal,
    SIMPLE_SPAN_CONCENTRATED: calcSimpleSpanPointLoad,
    SIMPLE_SPAN_DISTRIBUTED: calcSimpleSpanDistributedLoad,
  };
  return solvers[methodId]
    ? solvers[methodId](input)
    : run2DSolver({ ...payload, calculationType: methodId, inputs: input });
}

const RatioBar = ({ ratio }) => {
  const pct = Math.min(ratio * 100, 120);
  const color = ratio > 1.0 ? '#ef4444' : ratio > 0.95 ? '#f59e0b' : '#22c55e';
  return (
    <div className="relative h-1.5 bg-slate-800 rounded w-20 inline-block overflow-hidden">
      <div
        className="absolute left-0 top-0 h-full rounded transition-[width] duration-300"
        style={{ width: `${Math.min(pct, 100)}%`, background: color }}
      />
    </div>
  );
};

const FormulaTracePanel = ({ formulaTrace = [] }) => {
  const [open, setOpen] = useState(false);
  if (!formulaTrace.length) return null;
  return (
    <div className="mt-4 ws-card">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="ws-card-header w-full cursor-pointer border-0 text-left"
      >
        <span className="flex items-center gap-1.5 text-slate-300">
          {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          <span>Calculation Trace ({formulaTrace.length} steps)</span>
        </span>
      </button>
      {open && (
        <div className="p-3 max-h-80 overflow-y-auto space-y-2.5 custom-scrollbar">
          {formulaTrace.map((step, i) => (
            <div key={i} className="border-b border-slate-800 pb-2 last:border-b-0">
              <div className="text-sky-300 text-xs font-bold">{step.name}</div>
              <div className="text-amber-300 font-mono text-xs mt-0.5">{step.expression}</div>
              <div className="text-slate-400 text-[11px] font-mono mt-1 flex flex-wrap gap-x-4 gap-y-0.5">
                {Object.entries(step.values || {}).map(([k, v]) => (
                  <span key={k}>
                    {k} ={' '}
                    {typeof v === 'object'
                      ? JSON.stringify(v)
                      : typeof v === 'number'
                        ? v.toFixed(4)
                        : String(v)}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

// Interactive foreignObject input component overlaying the SVG
const EditableText = ({ x, y, valueKey, label, inputs, onUpdate, align = 'middle', width = 54 }) => {
  const xOffset = align === 'middle' ? width / 2 : align === 'end' ? width : 0;
  return (
    <foreignObject x={x - xOffset} y={y - 7} width={width} height="16" style={{ overflow: 'visible' }}>
      <div
        className="flex items-center gap-1"
        style={{
          justifyContent: align === 'middle' ? 'center' : align === 'end' ? 'flex-end' : 'flex-start',
        }}
      >
        <span className="text-[7px] font-mono text-slate-300 shrink-0">{label}</span>
        <style>{`
          .hide-spinners::-webkit-inner-spin-button, .hide-spinners::-webkit-outer-spin-button {
            -webkit-appearance: none; margin: 0;
          }
          .hide-spinners { -moz-appearance: textfield; }
        `}</style>
        <input
          type="number"
          className="hide-spinners bg-slate-900/90 border border-blue-500 text-white text-[7px] font-mono px-1 py-0.5 rounded-[2px] text-center outline-none w-7"
          value={inputs[valueKey]}
          onChange={(e) => onUpdate(valueKey, e.target.value)}
        />
      </div>
    </foreignObject>
  );
};

// 2D SVG Schematic Renderer
const Schematic2D = ({ shape, inputs, onUpdate }) => {
  const c = '#38bdf8';

  if (shape === 'L-Shape') {
    const totalW = Math.max(inputs.Vx, 1);
    const totalH = Math.max(inputs.Vy, 1);
    const maxDim = Math.max(totalW, totalH);
    const scale = 80 / maxDim;
    const w = totalW * scale;
    const h = totalH * scale;

    return (
      <svg width="300" height="260" viewBox="-14 -8 122 108" stroke={c} strokeWidth="2" fill="none" style={{ overflow: 'visible' }}>
        <path d={`M 20,80 L 20,${80 - h} L ${20 + w},${80 - h}`} />
        <circle cx="20" cy="80" r="4" fill="#ef4444" stroke="none" />
        <circle cx={20 + w} cy={80 - h} r="4" fill="#f59e0b" stroke="none" />
        <EditableText x={20 + w / 2} y={80 - h - 10} valueKey="Vx" label="Vx" inputs={inputs} onUpdate={onUpdate} />
        <EditableText x={12} y={80 - h / 2} valueKey="Vy" label="Vy" align="end" inputs={inputs} onUpdate={onUpdate} />
      </svg>
    );
  }
  if (shape === 'Z-Shape') {
    const totalW = Math.max(inputs.Vx1 + inputs.Vx2, 1);
    const totalH = Math.max(inputs.Vy, 1);
    const maxDim = Math.max(totalW, totalH);
    const scale = 80 / maxDim;
    const w1 = inputs.Vx1 * scale;
    const w2 = inputs.Vx2 * scale;
    const h = totalH * scale;

    return (
      <svg width="300" height="260" viewBox="-14 -8 122 108" stroke={c} strokeWidth="2" fill="none" style={{ overflow: 'visible' }}>
        <path d={`M 10,80 L ${10 + w1},80 L ${10 + w1},${80 - h} L ${10 + w1 + w2},${80 - h}`} />
        <circle cx="10" cy="80" r="4" fill="#ef4444" stroke="none" />
        <circle cx={10 + w1 + w2} cy={80 - h} r="4" fill="#f59e0b" stroke="none" />
        <EditableText x={10 + w1 / 2} y={90} valueKey="Vx1" label="Vx1" inputs={inputs} onUpdate={onUpdate} />
        <EditableText x={4 + w1} y={80 - h / 2} valueKey="Vy" label="Vy" align="end" inputs={inputs} onUpdate={onUpdate} />
        <EditableText x={10 + w1 + w2 / 2} y={80 - h - 10} valueKey="Vx2" label="Vx2" inputs={inputs} onUpdate={onUpdate} />
      </svg>
    );
  }
  if (shape === 'U-Loop') {
    if (inputs.W >= inputs.L) return null;
    const totalW = Math.max(inputs.L, 1);
    const totalH = Math.max(inputs.H, 1);
    const maxDim = Math.max(totalW, totalH);
    const scale = 80 / maxDim;
    const l1 = ((inputs.L - inputs.W) / 2) * scale;
    const w = inputs.W * scale;
    const h = totalH * scale;

    return (
      <svg width="300" height="260" viewBox="-14 -8 122 108" stroke={c} strokeWidth="2" fill="none" style={{ overflow: 'visible' }}>
        <path d={`M 10,80 L ${10 + l1},80 L ${10 + l1},${80 - h} L ${10 + l1 + w},${80 - h} L ${10 + l1 + w},80 L ${10 + l1 * 2 + w},80`} />
        <circle cx="10" cy="80" r="4" fill="#ef4444" stroke="none" />
        <circle cx={10 + l1 * 2 + w} cy="80" r="4" fill="#f59e0b" stroke="none" />
        <EditableText x={10 + l1 + w / 2} y={90} valueKey="L" label="L" inputs={inputs} onUpdate={onUpdate} />
        <EditableText x={10 + l1 + w / 2} y={80 - h - 10} valueKey="W" label="W" inputs={inputs} onUpdate={onUpdate} />
        <EditableText x={4 + l1} y={80 - h / 2} valueKey="H" label="H" align="end" inputs={inputs} onUpdate={onUpdate} />
      </svg>
    );
  }
  return null;
};

export default function Bundle2DSolverView() {
  const fixture = usePipeSolverMockSession((state) => (state.subtab === '2d' ? state.fixture : null));
  const analysisPayload = useAppStore((state) => (fixture ? null : state.analysisPayload));
  const currentBenchmarkMock = useAppStore((state) => (fixture ? null : state.currentBenchmarkMock));
  const engineeringDefaults = usePipeSolverSettings();
  const setActiveReportContext = useAppStore((state) => state.setActiveReportContext);
  const markResultsStale = useAppStore((state) => state.markResultsStale);
  const [benchmarkResult, setBenchmarkResult] = useState(null);

  const lastDirect2DSignatureRef = useRef(null);

  const publishLoaded2DReportContext = useCallback(
    (source = 'benchmark-auto-direct-2d', options = {}) => {
      if (!isDirect2DBenchmarkPayload(analysisPayload, currentBenchmarkMock)) {
        return false;
      }

      const signature = JSON.stringify({
        benchmarkId: currentBenchmarkMock?.id || analysisPayload?.caseId || null,
        methodId: analysisPayload?.methodId || analysisPayload?.calculationType || currentBenchmarkMock?.methodId || null,
        input: analysisPayload?.input || analysisPayload?.inputs || null,
        geometry: analysisPayload?.geometry || null,
      });

      if (!options.force && lastDirect2DSignatureRef.current === signature) {
        return true;
      }

      const solverResult = runDirect2DBenchmark({
        ...analysisPayload,
        methodId: analysisPayload?.methodId || currentBenchmarkMock?.methodId || analysisPayload?.calculationType,
      });

      const methodId =
        solverResult.methodId ||
        analysisPayload?.methodId ||
        currentBenchmarkMock?.methodId ||
        'CANTILEVER_END_LOAD';

      lastDirect2DSignatureRef.current = signature;
      setBenchmarkResult(solverResult);

      setActiveReportContext({
        source,
        benchmarkId: currentBenchmarkMock?.id || analysisPayload?.caseId || null,
        title: currentBenchmarkMock?.title || analysisPayload?.title || '2D Simplified Benchmark',
        moduleId: solverResult.moduleId || '2d-simplified-stress-check',
        methodId,
        input: analysisPayload,
        result: {
          ...solverResult,
          methodId,
          formulaIds: solverResult.formulaIds || [],
        },
        benchmarkStatus: currentBenchmarkMock ? 'MOCK_LOADED' : 'MANUAL_PAYLOAD',
        settings: {
          ...(engineeringDefaults || {}),
          projectUnitSystem: 'imperial',
          benchmarkCertificationRequired: true,
        },
        settingsHash: null,
        diagnostics: solverResult.diagnostics || [],
        warnings: solverResult.warnings || [],
      });

      return true;
    },
    [analysisPayload, currentBenchmarkMock, engineeringDefaults, setActiveReportContext],
  );

  useEffect(() => {
    publishLoaded2DReportContext('benchmark-auto-direct-2d');
  }, [publishLoaded2DReportContext]);

  const {
    methodology,
    inputs: globalInputs,
    constraints,
    manual2DProfile,
    imported2D,
    projectLoadSequence,
    pulledSettings,
    update2DShape,
    update2DDimension,
    setImported2DAnchors,
    setImported2DSpecConfirmed,
    syncImported2DFromPayload,
  } = useExtendedStore();

  const allowableStressPsi =
    Number.isFinite(constraints?.maxStress) && constraints.maxStress > 0
      ? constraints.maxStress
      : null;

  const unitSystem = projectDisplayUnit(
    (currentBenchmarkMock ? engineeringDefaults : pulledSettings).projectUnitSystem,
  );
  const imported = analysisPayload?.schemaVersion === 'simplified-2d-v1' && !currentBenchmarkMock;
  const importedRoute = useMemo(
    () =>
      imported
        ? prepareImported2D(
            analysisPayload.sourceGeometry || analysisPayload.canonicalGeometry,
            analysisPayload.plane,
          )
        : null,
    [imported, analysisPayload],
  );
  const currentImported2D = imported && imported2D.analysisPayload === analysisPayload ? imported2D : null;
  const anchors = currentImported2D?.anchors ?? importedRoute?.anchors ?? {};
  const specConfirmed = currentImported2D?.specConfirmed ?? false;
  const [error, setError] = useState('');
  const [results, setResults] = useState(null);

  useEffect(() => {
    if (!fixture && !currentBenchmarkMock && imported && imported2D?.analysisPayload !== analysisPayload) {
      syncImported2DFromPayload(analysisPayload, importedRoute);
    }
  }, [
    fixture,
    currentBenchmarkMock,
    imported,
    analysisPayload,
    importedRoute,
    imported2D?.analysisPayload,
    syncImported2DFromPayload,
  ]);

  useEffect(() => {
    setError('');
    setResults(null);
  }, [importedRoute, projectLoadSequence]);

  const { shape, geometry: geom } = manual2DProfile;
  const displayGeom = Object.fromEntries(
    Object.entries(geom).map(([k, v]) => [
      k,
      unitSystem === 'Metric' ? ImperialToMetric.ft_to_m(v) : v,
    ]),
  );

  useEffect(() => {
    setResults(null);
    setError('');
  }, [globalInputs, methodology, pulledSettings, fixture]);

  const updateGeom = (k, v) => {
    update2DDimension(k, unitSystem === 'Metric' ? MetricToImperial.m_to_ft(Number(v)) : Number(v));
    setError('');
    setResults(null);
    markResultsStale();
  };

  const isBenchmark = isDirect2DBenchmarkPayload(analysisPayload, currentBenchmarkMock);

  const handleRun = () => {
    if (publishLoaded2DReportContext('manual-evaluate-direct-2d', { force: true })) {
      return;
    }

    setError('');
    if (imported && (!importedAnchorsReady(importedRoute, anchors) || !specConfirmed)) {
      setResults(null);
      setError(
        importedRoute?.reason ||
          'Select both endpoint anchors and confirm the uniform piping specification.',
      );
      return;
    }
    let route;
    try {
      route = imported
        ? { nodes: importedRoute.nodes, segments: importedRoute.segments, anchors }
        : buildManual2DProfile(shape, geom);
    } catch (err) {
      setResults(null);
      setError(err.message);
      return;
    }

    const engineInputs = { ...globalInputs, frictionFactor: globalInputs.frictionFactor ?? pulledSettings.rackFrictionFactor };
    if (imported && Number.isFinite(analysisPayload.designTemperature_F)) {
      engineInputs.tOperate = analysisPayload.designTemperature_F;
    }

    let res;
    const screeningInput = {
      ...(imported ? {} : { shape, geometry: geom }),
      ...route,
      plane: imported ? importedRoute.plane : 'XY',
      inputs: engineInputs,
      constraints: { maxStress: allowableStressPsi },
      methodology,
    };
    try {
      res = run2DScreeningSolver(screeningInput);
    } catch (err) {
      setResults(null);
      setError(err.message);
      return;
    }

    const result = {
      ...res,
      methodology: methodology === '2D_BUNDLE' ? '2D_BUNDLE' : 'GUIDED_CANTILEVER',
      assumptions: [
        `2D Simplified Screening (${res.meta.methodologyUsed}; engine: solveSimplified2D). MIST shell and flange checks omitted; not a final code-compliance stress analysis.`,
        ...(res.assumptions || []),
      ],
    };
    setResults(result);
    publishActiveReportContext({
      moduleId: '2d-simplified-stress-check',
      title: '2D Simplified Calculation (Screening)',
      methodId: result.methodId,
      formulaIds: result.formulaIds,
      input: pipeSolverReportInput(
        {
          ...route,
          inputs: engineInputs,
          boundaryMovement: { x: 0, y: 0, z: 0 },
          constraints: { maxStress: allowableStressPsi },
          methodology,
          shortDropLimit_ft: pulledSettings.shortDropLimit_ft,
          profileShape: imported ? 'Imported route' : shape,
        },
        fixture,
      ),
      result,
      settings: pulledSettings,
      benchmarkStatus: fixture ? 'MOCK_LOADED' : 'NOT_RUN',
    });
  };

  const dockRow = 'flex justify-between items-center gap-2 text-xs text-slate-300';
  const dockInput = 'ws-input w-24 py-1 px-2 font-mono text-xs';
  const dockSelect = 'ws-select w-36 py-1 px-2 text-xs';

  return (
    <div className="flex flex-1 min-h-0 flex-col w-full bg-[#020617] text-slate-200 overflow-hidden">
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {/* Left dock */}
        <aside className="w-[340px] shrink-0 border-r border-slate-800 bg-[#0f172a] overflow-y-auto custom-scrollbar">
          <div className="p-3.5 flex flex-col gap-3 min-h-full">
          <div className="text-xs font-bold uppercase tracking-wider text-slate-300 border-b border-slate-800 pb-2">
            2D Loop Parameters
          </div>

          {isBenchmark ? (
            <div data-testid="2d-benchmark-loaded" className="ws-card p-3 space-y-2 text-xs">
              <div className="font-semibold text-amber-300">Benchmark: {currentBenchmarkMock.id}</div>
              <button
                type="button"
                className="ws-btn ws-btn-sm w-full"
                onClick={() => useAppStore.getState().clearBenchmarkMock()}
              >
                Return to project
              </button>
            </div>
          ) : imported ? (
            <div data-testid="imported-2d-model" className="ws-card p-3 space-y-2 text-xs">
              <strong className="text-sky-300 block">
                Imported {importedRoute?.plane || analysisPayload.plane} route
              </strong>
              <p className="m-0 text-slate-300 font-mono text-[11px]">
                {importedRoute?.nodes.length || 0} nodes · {importedRoute?.segments.length || 0} segments
              </p>
              {!importedRoute?.ok && (
                <p role="alert" className="m-0 text-red-300 text-xs">
                  {importedRoute?.reason}
                </p>
              )}
              {importedRoute?.ok &&
                [1, 2].map((n) => (
                  <label key={n} className={dockRow}>
                    <span>Anchor {n}</span>
                    <select
                      data-testid={`imported-2d-anchor-${n}`}
                      className={dockSelect}
                      value={anchors[`anchor${n}`] || ''}
                      onChange={(e) => {
                        setImported2DAnchors((a) => ({ ...a, [`anchor${n}`]: e.target.value }));
                        setResults(null);
                        markResultsStale();
                      }}
                    >
                      <option value="">Select endpoint</option>
                      {importedRoute.anchorOptions.map((node) => (
                        <option key={node.id} value={node.id}>
                          {node.id}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              <button
                type="button"
                className="ws-btn ws-btn-sm w-full"
                onClick={() => useAppStore.getState().setAnalysisPayload(null)}
              >
                Use manual profile instead
              </button>
            </div>
          ) : (
            <>
              <div className={dockRow}>
                <span>Profile Shape:</span>
                <select
                  aria-label="Profile Shape"
                  data-testid="pipe-solver-profile-shape"
                  className={dockSelect}
                  value={shape}
                  onChange={(e) => {
                    update2DShape(e.target.value);
                    setError('');
                    setResults(null);
                    markResultsStale();
                  }}
                >
                  <option>L-Shape</option>
                  <option>Z-Shape</option>
                  <option>U-Loop</option>
                </select>
              </div>

              <div className="ws-card p-3 space-y-2">
                <div className="text-[11px] font-bold uppercase tracking-wider text-sky-300">
                  Geometry ({getUnitLabel(unitSystem, 'length')})
                </div>
                {shape === 'L-Shape' && (
                  <>
                    <div className={dockRow}>
                      <span>Leg X (Vx):</span>
                      <input
                        data-testid="pipe-solver-profile-Vx"
                        type="number"
                        className={dockInput}
                        value={displayGeom.Vx}
                        onChange={(e) => updateGeom('Vx', e.target.value)}
                      />
                    </div>
                    <div className={dockRow}>
                      <span>Leg Y (Vy):</span>
                      <input
                        data-testid="pipe-solver-profile-Vy"
                        type="number"
                        className={dockInput}
                        value={displayGeom.Vy}
                        onChange={(e) => updateGeom('Vy', e.target.value)}
                      />
                    </div>
                  </>
                )}
                {shape === 'Z-Shape' && (
                  <>
                    <div className={dockRow}>
                      <span>Leg X1 (Vx1):</span>
                      <input
                        data-testid="pipe-solver-profile-Vx1"
                        type="number"
                        className={dockInput}
                        value={displayGeom.Vx1}
                        onChange={(e) => updateGeom('Vx1', e.target.value)}
                      />
                    </div>
                    <div className={dockRow}>
                      <span>Leg X2 (Vx2):</span>
                      <input
                        data-testid="pipe-solver-profile-Vx2"
                        type="number"
                        className={dockInput}
                        value={displayGeom.Vx2}
                        onChange={(e) => updateGeom('Vx2', e.target.value)}
                      />
                    </div>
                    <div className={dockRow}>
                      <span>Offset Leg (Vy):</span>
                      <input
                        data-testid="pipe-solver-profile-Vy"
                        type="number"
                        className={dockInput}
                        value={displayGeom.Vy}
                        onChange={(e) => updateGeom('Vy', e.target.value)}
                      />
                    </div>
                  </>
                )}
                {shape === 'U-Loop' && (
                  <>
                    <div className={dockRow}>
                      <span>Anchor Dist (L):</span>
                      <input
                        data-testid="pipe-solver-profile-L"
                        type="number"
                        className={dockInput}
                        value={displayGeom.L}
                        onChange={(e) => updateGeom('L', e.target.value)}
                      />
                    </div>
                    <div className={dockRow}>
                      <span>Loop Height (H):</span>
                      <input
                        data-testid="pipe-solver-profile-H"
                        type="number"
                        className={dockInput}
                        value={displayGeom.H}
                        onChange={(e) => updateGeom('H', e.target.value)}
                      />
                    </div>
                    <div className={dockRow}>
                      <span>Loop Width (W):</span>
                      <input
                        data-testid="pipe-solver-profile-W"
                        type="number"
                        className={dockInput}
                        value={displayGeom.W}
                        onChange={(e) => updateGeom('W', e.target.value)}
                      />
                    </div>
                  </>
                )}
              </div>
            </>
          )}

          {!isBenchmark && (
            <div className="ws-card p-3 space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Piping Spec (Global)
              </div>
              <div className={dockRow}>
                <span>Material:</span>
                <select
                  className={dockSelect}
                  value={globalInputs.material}
                  onChange={(e) => useExtendedStore.getState().updateInput('material', e.target.value)}
                >
                  <option>Carbon Steel</option>
                  <option>Austenitic Stainless Steel 18 Cr 8 Ni</option>
                </select>
              </div>
              <div className={dockRow}>
                <span>Size (in - Nominal):</span>
                <input
                  type="number"
                  className={dockInput}
                  value={globalInputs.pipeSize}
                  onChange={(e) => useExtendedStore.getState().updateInput('pipeSize', Number(e.target.value))}
                />
              </div>
              <div className={dockRow}>
                <span>Schedule:</span>
                <select
                  className={dockSelect}
                  value={globalInputs.schedule}
                  onChange={(e) => useExtendedStore.getState().updateInput('schedule', e.target.value)}
                >
                  <option>40</option>
                  <option>80</option>
                </select>
              </div>
              <div className={dockRow}>
                <span>Temp ({getUnitLabel(unitSystem, 'temp')}):</span>
                <input data-testid="pipe-solver-2d-operating-temp" aria-label="2D operating temperature"
                  type="number"
                  className={dockInput}
                  value={
                    unitSystem === 'Metric'
                      ? ImperialToMetric.F_to_C(
                          imported && Number.isFinite(analysisPayload.designTemperature_F)
                            ? analysisPayload.designTemperature_F
                            : globalInputs.tOperate,
                        )
                      : imported && Number.isFinite(analysisPayload.designTemperature_F)
                        ? analysisPayload.designTemperature_F
                        : globalInputs.tOperate
                  }
                  disabled={imported && Number.isFinite(analysisPayload.designTemperature_F)}
                  onChange={(e) =>
                    useExtendedStore
                      .getState()
                      .updateInput(
                        'tOperate',
                        unitSystem === 'Metric'
                          ? MetricToImperial.C_to_F(Number(e.target.value))
                          : Number(e.target.value),
                      )
                  }
                />
              </div>
              <div className={dockRow}>
                <span>T_Install ({getUnitLabel(unitSystem, 'temp')}):</span>
                <input
                  type="number"
                  className={dockInput}
                  value={inputForDisplay(unitSystem, 'temp', globalInputs.tInstall ?? 70)}
                  onChange={(e) =>
                    useExtendedStore
                      .getState()
                      .updateInput('tInstall', inputFromDisplay(unitSystem, 'temp', e.target.value))
                  }
                />
              </div>
              {imported && (
                <label className="flex items-start gap-2 pt-1 text-[11px] text-slate-300 cursor-pointer select-none">
                  <input
                    data-testid="imported-2d-confirm-spec"
                    type="checkbox"
                    checked={specConfirmed}
                    onChange={(e) => {
                      setImported2DSpecConfirmed(e.target.checked);
                      if (e.target.checked) return;
                      setResults(null);
                      markResultsStale();
                    }}
                    className="mt-0.5 accent-blue-500 cursor-pointer"
                  />
                  <span>Confirm this uniform pipe specification applies to the imported route.</span>
                </label>
              )}
            </div>
          )}

          {error && (
            <p role="alert" className="m-0 rounded-md bg-red-950/70 border border-red-500/70 text-red-200 p-2.5 text-xs">
              {error}
            </p>
          )}

          <button
            type="button"
            data-testid="run-2d-calculation"
            disabled={imported && (!importedAnchorsReady(importedRoute, anchors) || !specConfirmed)}
            onClick={handleRun}
            className="ws-btn ws-btn-success w-full py-2.5 font-bold mt-auto"
          >
            <Play size={13} aria-hidden="true" />
            <span>EVALUATE 2D PROFILE</span>
          </button>
          </div>
        </aside>

        {/* Right viewport */}
        <div className="flex-1 min-w-0 min-h-0 bg-[#020617] flex flex-col overflow-y-auto custom-scrollbar">
          <div className="flex-1 min-h-[220px] flex items-center justify-center border-b border-slate-800 p-4">
            {isBenchmark ? (
              <div data-testid="2d-benchmark-result" className="ws-card max-w-lg w-full">
                {benchmarkResult ? (
                  <>
                    <div className="ws-card-header">
                      <span>{benchmarkResult.methodId} — {benchmarkResult.status}</span>
                      <StatusBadge status={benchmarkResult.status} />
                    </div>
                    <dl className="p-4 m-0 grid grid-cols-2 gap-2 text-xs">
                      {Object.entries(benchmarkResult.outputs || benchmarkResult.results || {}).map(([key, value]) => (
                        <React.Fragment key={key}>
                          <dt className="text-slate-400 font-mono">{key}</dt>
                          <dd className="m-0 font-mono text-slate-100 text-right">
                            {typeof value === 'number' ? value.toPrecision(8) : String(value)}
                          </dd>
                        </React.Fragment>
                      ))}
                    </dl>
                  </>
                ) : (
                  <div className="p-6 text-center text-xs text-slate-400">Awaiting benchmark evaluation</div>
                )}
              </div>
            ) : imported ? (
              importedRoute?.ok ? (
                <div className="ws-card max-w-2xl w-full">
                  <div className="ws-card-header">
                    <span>Imported route coordinates (ft)</span>
                  </div>
                  <div className="ws-table-wrap border-0 rounded-none max-h-60">
                    <table className="ws-table">
                      <thead>
                        <tr>
                          <th className="ws-th">Node</th>
                          <th className="ws-th">X</th>
                          <th className="ws-th">Y</th>
                          <th className="ws-th">Z</th>
                        </tr>
                      </thead>
                      <tbody>
                        {importedRoute.nodes.map((node) => (
                          <tr key={node.id}>
                            <td className="ws-td font-mono text-sky-300">{node.id}</td>
                            <td className="ws-td font-mono">{node.x.toFixed(3)}</td>
                            <td className="ws-td font-mono">{node.y.toFixed(3)}</td>
                            <td className="ws-td font-mono">{node.z.toFixed(3)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : (
                <div
                  data-testid="imported-2d-unsupported"
                  className="ws-card max-w-lg p-6 text-center space-y-2 border-red-500/60"
                >
                  <h3 className="m-0 text-sm font-bold text-red-300">Unsupported 2D Route (Screening Blocked)</h3>
                  <p className="m-0 text-xs text-red-200">{importedRoute?.reason}</p>
                </div>
              )
            ) : (
              <Schematic2D shape={shape} inputs={displayGeom} onUpdate={updateGeom} />
            )}
          </div>

          {results && !isBenchmark && (
            <div data-testid="2d-calculation-results" className="p-4 shrink-0">
              <div className="flex flex-wrap items-center gap-2 text-sm font-bold text-slate-100 mb-3">
                <span>Screening Evaluation Results — {results.status}</span>
                <span className="text-emerald-300 text-xs font-medium">
                  — Method: {results.meta.methodologyUsed} ({results.methodId})
                </span>
              </div>
              {results.simplified2D?.results?.stats && (
                <div
                  data-testid="2d-simplified-breakdown"
                  className="mb-3 ws-card p-3 grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs"
                >
                  <div>
                    <span className="text-slate-400">Shape Engine: </span>
                    <span className="font-mono text-sky-300">{results.simplified2D.geometryType}</span>
                  </div>
                  <div>
                    <span className="text-slate-400">Governing Stress: </span>
                    <span className="font-mono text-slate-100">
                      {formatUnit(unitSystem, 'pressure', results.simplified2D.results.stats.Scalc, 0)}{' '}
                      {getUnitLabel(unitSystem, 'pressure')}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400">Required Leg: </span>
                    <span className="font-mono text-slate-100">
                      {Number.isFinite(results.simplified2D.results.stats.Lreq) ? formatUnit(unitSystem, 'length', results.simplified2D.results.stats.Lreq / 12, 1) : 'Unavailable'}{' '}
                      {getUnitLabel(unitSystem, 'length')}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400">Stress Ratio: </span>
                    <span className="font-mono text-slate-100">
                      {Number.isFinite(results.simplified2D.results.stats.ratio)
                        ? results.simplified2D.results.stats.ratio.toFixed(3)
                        : '—'}
                    </span>
                  </div>
                  {Number.isFinite(results.simplified2D.results.stats.Ix) && (
                    <>
                      <div>
                        <span className="text-slate-400">Kellogg k / β: </span>
                        <span className="font-mono text-violet-300">
                          {results.simplified2D.results.stats.k.toFixed(2)} /{' '}
                          {results.simplified2D.results.stats.beta.toFixed(2)}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-400">Centroid Z̅ / Ix: </span>
                        <span className="font-mono text-slate-100">
                          {formatUnit(unitSystem, 'length', results.simplified2D.results.stats.Z_bar, 2)}{' '}
                          {getUnitLabel(unitSystem, 'length')} / {results.simplified2D.results.stats.Ix.toFixed(0)} ft³
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-400">Anchor Fx: </span>
                        <span className="font-mono text-slate-100">
                          {formatUnit(unitSystem, 'force', results.simplified2D.results.stats.Fx, 0)}{' '}
                          {getUnitLabel(unitSystem, 'force')}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-400">Guide Fz: </span>
                        <span className="font-mono text-slate-100">
                          {formatUnit(unitSystem, 'force', results.simplified2D.results.stats.Fz ?? results.simplified2D.results.stats.Fy, 0)}{' '}
                          {getUnitLabel(unitSystem, 'force')}
                        </span>
                      </div>
                    </>
                  )}
                  {Number.isFinite(results.simplified2D.results.stats.S_corner1) && (
                    <>
                      <div>
                        <span className="text-slate-400">Corner 1 / 2 SRSS: </span>
                        <span className="font-mono text-violet-300">
                          {formatUnit(unitSystem, 'pressure', results.simplified2D.results.stats.S_corner1, 0)} /{' '}
                          {formatUnit(unitSystem, 'pressure', results.simplified2D.results.stats.S_corner2, 0)}{' '}
                          {getUnitLabel(unitSystem, 'pressure')}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-400">Offset Stress: </span>
                        <span className="font-mono text-slate-100">
                          {formatUnit(unitSystem, 'pressure', results.simplified2D.results.stats.Sb_offset, 0)}{' '}
                          {getUnitLabel(unitSystem, 'pressure')}
                        </span>
                      </div>
                    </>
                  )}
                </div>
              )}
              <div className="ws-table-wrap">
                <table className="ws-table">
                  <thead>
                    <tr>
                      <th className="ws-th">Axis</th>
                      <th className="ws-th">Expansion ({getUnitLabel(unitSystem, 'shortLength')})</th>
                      <th className="ws-th">Bending Leg ({getUnitLabel(unitSystem, 'length')})</th>
                      <th className="ws-th">Force ({getUnitLabel(unitSystem, 'force')})</th>
                      <th className="ws-th" title="Guide lateral force range: 3EIΔ/L³ (leg free to rotate at the far end) to 12EIΔ/L³ (both ends held against rotation). SCREENING; the Force column keeps the single 3EIΔ/L³ value.">Range 3EI–12EI ({getUnitLabel(unitSystem, 'force')}, SCREENING)</th>
                      <th className="ws-th">Stress ({getUnitLabel(unitSystem, 'pressure')})</th>
                      <th className="ws-th">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {['X', 'Y', 'Z'].map((axis) => {
                      const row = results.axes[axis];
                      if (!row || (row.netDiff === 0 && row.delta === 0 && row.status === 'PASS')) return null;
                      return (
                        <tr key={axis}>
                          <td className="ws-td font-mono text-sky-300 font-semibold">{axis}-Ax</td>
                          <td className="ws-td font-mono">{formatUnit(unitSystem, 'shortLength', row.delta, 3)}</td>
                          <td className="ws-td font-mono">{formatUnit(unitSystem, 'length', row.bendingLeg, 1)}</td>
                          <td className="ws-td font-mono">{formatUnit(unitSystem, 'force', row.force, 0)}</td>
                          <td className="ws-td font-mono">{Number.isFinite(row.forceLower) && Number.isFinite(row.forceUpper) ? `${formatUnit(unitSystem, 'force', row.forceLower, 0)} – ${formatUnit(unitSystem, 'force', row.forceUpper, 0)}` : '—'}</td>
                          <td className="ws-td font-mono">{formatUnit(unitSystem, 'pressure', row.stress, 0)}</td>
                          <td className="ws-td">
                            <div className="flex items-center gap-2">
                              {row.stress !== null && row.maxStress > 0 && (
                                <RatioBar ratio={Math.abs(row.stress) / row.maxStress} />
                              )}
                              <StatusBadge status={row.status === 'PASS' ? 'PASSED' : row.status} label={row.status} />
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {results.diagnostics.map(({ code, message }, index) => (
                <p key={`${code}-${index}`} role="alert" className="mt-2 mb-0 text-xs text-red-300">
                  {message}
                </p>
              ))}
              {results.warnings?.map((warning, i) => (
                <p key={i} className="mt-2 mb-0 text-xs text-amber-300">
                  {String(warning)}
                </p>
              ))}
              <FormulaTracePanel formulaTrace={results.formulaTrace} />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
