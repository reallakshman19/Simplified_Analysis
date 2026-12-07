import React, { useMemo, useState } from 'react';
import {
  Anchor,
  ArrowDown,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  MousePointerClick,
  Play,
  RotateCcw,
} from 'lucide-react';
import { Canvas } from '@react-three/fiber';
import { OrbitControls, Html } from '@react-three/drei';
import * as THREE from 'three';
import { useExtendedStore } from '../store/useExtendedStore';
import { pipeSolverReportInput, usePipeSolverMockSession } from '../store/usePipeSolverMockSession.js';
import { runExtendedSolver } from '../solver/ExtendedSolver';
import { validateExtendedTwoAnchorRoute } from '../solver/extendedTopologyValidation.js';
import { publishActiveReportContext } from '../../reporting/publishActiveReportContext.js';
import DebugConsole from './DebugConsole';
import { getUnitLabel, formatUnit, projectDisplayUnit, inputFromDisplay, inputForDisplay } from '../utils/units';
import { StatusBadge } from '../../ui';

const NodeMesh = ({ node, isAnchor1, isAnchor2, onClick }) => (
  <mesh position={[node.x, node.y, node.z]} onClick={(e) => { e.stopPropagation(); onClick(node.id); }}>
    <sphereGeometry args={[0.5, 16, 16]} />
    <meshStandardMaterial color={isAnchor1 ? '#ef4444' : isAnchor2 ? '#f59e0b' : '#94a3b8'} />
    {(isAnchor1 || isAnchor2) && (
      <Html position={[0, 1, 0]} center zIndexRange={[5, 0]}>
        <div className="text-white bg-slate-950/90 border border-slate-700 px-1.5 py-0.5 text-[10px] rounded font-mono whitespace-nowrap">
          {isAnchor1 ? 'Anchor 1' : 'Anchor 2'}
        </div>
      </Html>
    )}
  </mesh>
);

const SegmentMesh = ({ start, end, results, heatmapMode }) => {
  const vecStart = new THREE.Vector3(start.x, start.y, start.z);
  const vecEnd = new THREE.Vector3(end.x, end.y, end.z);
  const dist = vecStart.distanceTo(vecEnd);
  if (dist <= 1e-6) return null;
  const mid = new THREE.Vector3().addVectors(vecStart, vecEnd).multiplyScalar(0.5);

  const axis = new THREE.Vector3().subVectors(vecEnd, vecStart).normalize();
  const up = new THREE.Vector3(0, 1, 0);
  const quaternion = new THREE.Quaternion().setFromUnitVectors(up, axis);

  let color = '#cbd5e1';
  if (results && results.axes) {
    let primaryAxis = 'X';
    if (Math.abs(axis.y) > 0.5) primaryAxis = 'Y';
    if (Math.abs(axis.z) > 0.5) primaryAxis = 'Z';

    const res = results.axes[primaryAxis];
    const ratio = heatmapMode === 'STRESS'
      ? res?.stress != null && res.maxStress > 0 ? Math.abs(res.stress) / res.maxStress : null
      : results.mist?.interactionRatio;
    if (Number.isFinite(ratio)) {
      if (ratio < 0.75) color = '#10b981';
      else if (ratio < 1.0) color = '#f59e0b';
      else color = '#ef4444';
    }
  }

  return (
    <mesh position={mid} quaternion={quaternion}>
      <cylinderGeometry args={[0.2, 0.2, dist, 8]} />
      <meshStandardMaterial color={color} />
    </mesh>
  );
};

export default function DashboardView() {
  const {
    methodology,
    calculationStatus,
    heatmapMode,
    setHeatmapMode,
    setAnchor,
    inputs,
    vessel,
    boundaryMovement,
    constraints,
    results,
    nodes,
    segments,
    anchors,
    pulledSettings,
    setResults,
  } = useExtendedStore();

  const fixture = usePipeSolverMockSession((state) => (state.subtab === '3d' ? state.fixture : null));
  const unitSystem = projectDisplayUnit(pulledSettings.projectUnitSystem);
  const [resultsExpanded, setResultsExpanded] = useState(true);
  const hasGeometry = nodes.length > 0 || segments.length > 0;
  const routeCheck = useMemo(
    () =>
      hasGeometry
        ? validateExtendedTwoAnchorRoute(nodes, segments, anchors, { requireAnchors: false })
        : { ok: true, code: null, reason: null },
    [hasGeometry, nodes, segments, anchors],
  );
  const geometryUnsupported = hasGeometry && !routeCheck.ok;
  const canRun = !geometryUnsupported && ['READY', 'CALCULATED'].includes(calculationStatus);

  const handleNodeClick = (nodeId) => {
    if (!anchors.anchor1) setAnchor(1, nodeId);
    else if (!anchors.anchor2 && anchors.anchor1 !== nodeId) setAnchor(2, nodeId);
  };

  const handleRun = () => {
    if (!canRun) {
      setResults(null);
      return;
    }

    const payload = {
      nodes,
      segments,
      anchors,
      inputs: { ...inputs, frictionFactor: inputs.frictionFactor ?? pulledSettings.rackFrictionFactor },
      vessel,
      boundaryMovement,
      constraints,
      methodology,
      shortDropLimit_ft: pulledSettings.shortDropLimit_ft,
    };

    const res = runExtendedSolver(payload);
    setResults(res);

    publishActiveReportContext({
      moduleId: 'calc-extended',
      title: '3D Pipe Solver Screening Calculation Sheet',
      input: pipeSolverReportInput(payload, fixture),
      result: res,
      settings: pulledSettings,
      settingsHash: null,
      benchmarkStatus: fixture ? 'MOCK_LOADED' : 'NOT_RUN',
      fallbackMethodId:
        methodology === '2D_BUNDLE'
          ? '2D_BUNDLE_GUIDED_CANTILEVER'
          : 'GUIDED_CANTILEVER_MIST',
    });
  };

  const dockRow = 'flex justify-between items-center gap-2 text-xs text-slate-300';
  const dockInput = 'ws-input w-28 py-1 px-2 font-mono text-xs';
  const dockSelect = 'ws-select w-32 py-1 px-2 text-xs';

  return (
    <div className="flex flex-1 min-h-0 w-full overflow-hidden bg-[#020617] text-slate-200">
      {/* LEFT DOCK */}
      <aside className="w-[310px] shrink-0 bg-[#0f172a] border-r border-slate-800 overflow-y-auto custom-scrollbar">
        <div className="p-3 flex flex-col gap-3 min-h-full">
        <div className="ws-card p-3 space-y-2">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Piping Inputs</div>
          <div className={dockRow}>
            <span>Material:</span>
            <select
              className={dockSelect}
              value={inputs.material}
              onChange={(e) => useExtendedStore.getState().updateInput('material', e.target.value)}
            >
              <option>Carbon Steel</option>
              <option>Austenitic Stainless Steel 18 Cr 8 Ni</option>
            </select>
          </div>
          <div className={dockRow}>
            <span>Size (in):</span>
            <input
              type="number"
              className={dockInput}
              value={inputs.pipeSize}
              onChange={(e) => useExtendedStore.getState().updateInput('pipeSize', Number(e.target.value))}
            />
          </div>
          <div className={dockRow}>
            <span>Schedule:</span>
            <select
              className={dockSelect}
              value={inputs.schedule}
              onChange={(e) => useExtendedStore.getState().updateInput('schedule', e.target.value)}
            >
              <option>40</option>
              <option>80</option>
            </select>
          </div>
          <div className={dockRow}>
            <span>T_Operate ({getUnitLabel(unitSystem, 'temp')}):</span>
            <input
              type="number"
              className={dockInput}
              value={inputForDisplay(unitSystem, 'temp', inputs.tOperate)}
              onChange={(e) =>
                useExtendedStore
                  .getState()
                  .updateInput('tOperate', inputFromDisplay(unitSystem, 'temp', e.target.value))
              }
            />
          </div>
        </div>

        <div className="ws-card p-3 space-y-2">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Mechanical &amp; Mfg</div>
          <div className={dockRow}>
            <span>Friction (μ):</span>
            <input
              type="number"
              step="0.01"
              className={`${dockInput} ${methodology === 'GUIDED_CANTILEVER' ? 'opacity-50' : ''}`}
              disabled={methodology === 'GUIDED_CANTILEVER'}
              title={methodology === 'GUIDED_CANTILEVER' ? 'Only applicable in 2D Bundle Method' : ''}
              value={inputs.frictionFactor ?? pulledSettings.rackFrictionFactor}
              onChange={e=>useExtendedStore.getState().updateInput('frictionFactor',Number(e.target.value))}
            />
          </div>
          <div className={dockRow}>
            <span>Corr. Allow ({getUnitLabel(unitSystem, 'shortLength')}):</span>
            <input
              type="number"
              step="0.01"
              className={dockInput}
              value={inputForDisplay(unitSystem, 'shortLength', inputs.corrosionAllowance)}
              onChange={(e) =>
                useExtendedStore
                  .getState()
                  .updateInput('corrosionAllowance', inputFromDisplay(unitSystem, 'shortLength', e.target.value))
              }
            />
          </div>
          <div className={dockRow}>
            <span>Mill Tol (%):</span>
            <input
              type="number"
              step="0.1"
              className={dockInput}
              value={inputs.millTolerance}
              onChange={(e) => useExtendedStore.getState().updateInput('millTolerance', Number(e.target.value))}
            />
          </div>
          <div className={dockRow}>
            <span>T_Install ({getUnitLabel(unitSystem, 'temp')}):</span>
            <input
              type="number"
              className={dockInput}
              value={inputForDisplay(unitSystem, 'temp', inputs.tInstall ?? 70)}
              onChange={(e) =>
                useExtendedStore.getState().updateInput('tInstall', inputFromDisplay(unitSystem, 'temp', e.target.value))
              }
            />
          </div>
          <div className={dockRow}>
            <span>Allow Stress ({getUnitLabel(unitSystem, 'pressure')}):</span>
            <input
              type="number"
              step="100"
              className={dockInput}
              value={inputForDisplay(unitSystem, 'pressure', constraints.maxStress)}
              onChange={(e) =>
                useExtendedStore.getState().updateConstraint('maxStress', inputFromDisplay(unitSystem, 'pressure', e.target.value))
              }
            />
          </div>
        </div>

        <div className="ws-card p-3 space-y-2">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Boundary Movement (Anchor 1)
          </div>
          {['x', 'y', 'z'].map((axis) => (
            <div key={axis} className={dockRow}>
              <span>
                {axis.toUpperCase()} ({getUnitLabel(unitSystem, 'shortLength')}):
              </span>
              <input
                type="number"
                step="0.1"
                className={dockInput}
                value={inputForDisplay(unitSystem, 'shortLength', boundaryMovement[axis])}
                onChange={(e) =>
                  useExtendedStore
                    .getState()
                    .updateBoundaryMovement(axis, inputFromDisplay(unitSystem, 'shortLength', e.target.value))
                }
              />
            </div>
          ))}
        </div>

        <div className="ws-card p-3 space-y-2">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Vessel &amp; Nozzle (MIST)
          </div>
          <div className={dockRow}>
            <span>Vessel OD ({getUnitLabel(unitSystem, 'shortLength')}):</span>
            <input
              type="number"
              step="0.1"
              className={dockInput}
              value={inputForDisplay(unitSystem, 'shortLength', vessel.vesselOD)}
              onChange={(e) =>
                useExtendedStore
                  .getState()
                  .updateVessel('vesselOD', inputFromDisplay(unitSystem, 'shortLength', e.target.value))
              }
            />
          </div>
          <div className={dockRow}>
            <span>Vessel Thk ({getUnitLabel(unitSystem, 'shortLength')}):</span>
            <input
              type="number"
              step="0.1"
              className={dockInput}
              value={inputForDisplay(unitSystem, 'shortLength', vessel.vesselThk)}
              onChange={(e) =>
                useExtendedStore
                  .getState()
                  .updateVessel('vesselThk', inputFromDisplay(unitSystem, 'shortLength', e.target.value))
              }
            />
          </div>
          <div className={dockRow}>
            <span>Nozzle Rad ({getUnitLabel(unitSystem, 'shortLength')}):</span>
            <input
              type="number"
              step="0.1"
              className={dockInput}
              value={inputForDisplay(unitSystem, 'shortLength', vessel.nozzleRad)}
              onChange={(e) =>
                useExtendedStore
                  .getState()
                  .updateVessel('nozzleRad', inputFromDisplay(unitSystem, 'shortLength', e.target.value))
              }
            />
          </div>
          <div className={dockRow}>
            <span>Design Prs ({getUnitLabel(unitSystem, 'pressure')}):</span>
            <input
              type="number"
              step="1"
              className={dockInput}
              value={vessel.designPress == null ? '' : inputForDisplay(unitSystem, 'pressure', vessel.designPress)}
              onChange={(event) => {
                const value = event.target.value;
                const pressure = value === '' ? null : inputFromDisplay(unitSystem, 'pressure', value);
                useExtendedStore.getState().updateVessel('designPress', pressure);
              }}
            />
          </div>
          <div className={dockRow}>
            <span>Flange Cls (#):</span>
            <select
              className={dockSelect}
              value={vessel.flangeClass}
              onChange={(e) => useExtendedStore.getState().updateVessel('flangeClass', Number(e.target.value))}
            >
              <option>150</option>
              <option>300</option>
              <option value="600">600 (No Gasket DB)</option>
            </select>
          </div>
          <div className={dockRow}>
            <span>Flange F_M (-):</span>
            <input
              type="number"
              step="0.1"
              min="0.1"
              className={dockInput}
              value={vessel.F_M ?? 1}
              onChange={(e) => {
                const val = e.target.value;
                useExtendedStore.getState().updateVessel('F_M', val === '' ? undefined : Number(val));
              }}
            />
          </div>
          <label className="flex items-center justify-between gap-2 text-xs text-slate-300 cursor-pointer select-none pt-0.5">
            <span>Flange Check Applicable:</span>
            <input
              type="checkbox"
              className="accent-blue-500 cursor-pointer"
              checked={vessel.flangeCheckApplicable !== false}
              onChange={(e) => useExtendedStore.getState().updateVessel('flangeCheckApplicable', e.target.checked)}
            />
          </label>
          <p className="m-0 text-[10px] text-slate-400 leading-snug">
            Flange DB scope: B16.5 Group 1.1 CS, Cls 150/300, NPS 2–10, 100–700 °F.
          </p>
        </div>

        <div className="ws-card p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Vendor Nozzle Loads
            </span>
            {vessel.vendorNozzleLoads && (
              <button
                type="button"
                className="text-[10px] text-sky-400 hover:underline bg-transparent border-0 p-0 cursor-pointer"
                onClick={() => useExtendedStore.getState().updateVessel('vendorNozzleLoads', null)}
              >
                Clear
              </button>
            )}
          </div>
          {[
            ['F_r', 'force', `F_r (${getUnitLabel(unitSystem, 'force')})`],
            ['M_l', 'moment', `M_l (${getUnitLabel(unitSystem, 'moment')})`],
            ['M_c', 'moment', `M_c (${getUnitLabel(unitSystem, 'moment')})`],
          ].map(([field, unitType, label]) => {
            const rawVal = vessel.vendorNozzleLoads?.[field];
            return (
              <div key={field} className={dockRow}>
                <span>{label}:</span>
                <input
                  type="number"
                  step="10"
                  placeholder="Screening"
                  className={dockInput}
                  value={rawVal == null ? '' : inputForDisplay(unitSystem, unitType, rawVal)}
                  onChange={(e) => {
                    const txt = e.target.value;
                    const current = vessel.vendorNozzleLoads ? { ...vessel.vendorNozzleLoads } : { F_r: null, M_l: null, M_c: null };
                    current[field] = txt === '' ? null : inputFromDisplay(unitSystem, unitType, txt);
                    const hasAny = ['F_r', 'M_l', 'M_c'].some((k) => current[k] != null);
                    useExtendedStore.getState().updateVessel('vendorNozzleLoads', hasAny ? current : null);
                  }}
                />
              </div>
            );
          })}
          <p className="m-0 text-[10px] text-slate-400 leading-snug">
            Leave blank for piping-screening only; enter vendor loads to qualify MIST &amp; Koves.
          </p>
        </div>

        <div className="ws-card p-3 space-y-2">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Import Geometry</div>
          <button
            type="button"
            className="ws-btn ws-btn-sm w-full text-sky-300 border-sky-500/40"
            onClick={() => {
              usePipeSolverMockSession.getState().restore();
              useExtendedStore.getState().importFrom3DViewer();
            }}
          >
            <ArrowDown size={13} aria-hidden="true" />
            <span>Pull from 3D Viewer</span>
          </button>
          <button
            type="button"
            className="ws-btn ws-btn-sm w-full text-violet-300 border-violet-500/40"
            onClick={() => {
              usePipeSolverMockSession.getState().restore();
              useExtendedStore.getState().importFrom2DSketcher();
            }}
          >
            <ArrowDown size={13} aria-hidden="true" />
            <span>Pull from 2D Sketcher</span>
          </button>
        </div>

        {geometryUnsupported && (
          <div
            role="alert"
            data-testid="3d-geometry-alert"
            className="rounded-md bg-red-950/70 border border-red-500/70 text-red-200 p-2.5 text-xs"
          >
            {routeCheck.reason}
          </div>
        )}

        <button
          type="button"
          data-testid="run-3d-calculation"
          className={`ws-btn w-full py-2.5 font-bold mt-auto ${
            geometryUnsupported ? 'ws-btn-danger' : 'ws-btn-success'
          }`}
          onClick={handleRun}
          disabled={!canRun}
        >
          {geometryUnsupported ? (
            'UNSUPPORTED GEOMETRY'
          ) : calculationStatus === 'AWAITING_ANCHORS' ? (
            'AWAITING ANCHORS'
          ) : (
            <>
              <Play size={13} aria-hidden="true" />
              <span>Run Calculation</span>
            </>
          )}
        </button>
        </div>
      </aside>

      {/* MAIN CONTENT */}
      <div className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden">
        <div className="flex-1 min-h-[150px] relative isolate bg-[#020617] border-b border-slate-800">
          {/* Top-Left Anchor Tools HUD */}
          <div
            className="absolute top-3 left-3 z-20 rounded-lg bg-slate-900/90 backdrop-blur-md border border-slate-700/90 p-2.5 space-y-2"
            style={{ boxShadow: 'var(--ws-shadow-hud)' }}
          >
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
              <Anchor size={12} className="text-sky-400" aria-hidden="true" />
              <span>R3F Tools</span>
            </div>
            <div className="text-xs text-slate-200 flex items-center gap-1.5">
              {!anchors.anchor1 || !anchors.anchor2 ? (
                <>
                  <MousePointerClick size={13} className="text-amber-400" aria-hidden="true" />
                  <span>Click nodes to set Anchors</span>
                </>
              ) : (
                <>
                  <CheckCircle2 size={13} className="text-emerald-400" aria-hidden="true" />
                  <span>Anchors Set</span>
                </>
              )}
            </div>
            <button
              type="button"
              className="ws-btn ws-btn-sm ws-btn-danger w-full"
              onClick={() => {
                setAnchor(1, null);
                setAnchor(2, null);
                setResults(null);
              }}
            >
              <RotateCcw size={12} aria-hidden="true" />
              <span>Reset Anchors</span>
            </button>
          </div>

          {/* Top-Right Heatmap Mode Switcher */}
          <div
            className="absolute top-3 right-3 z-20 flex items-center gap-1.5 rounded-lg bg-slate-900/90 backdrop-blur-md border border-slate-700/90 p-1.5"
            style={{ boxShadow: 'var(--ws-shadow-hud)' }}
          >
            <button
              type="button"
              aria-pressed={heatmapMode === 'STRESS'}
              className={`ws-btn ws-btn-sm whitespace-nowrap ${heatmapMode === 'STRESS' ? 'ws-btn-primary' : ''}`}
              onClick={() => setHeatmapMode('STRESS')}
            >
              STRESS HEATMAP
            </button>
            <button
              type="button"
              aria-pressed={heatmapMode === 'SHELL'}
              className={`ws-btn ws-btn-sm whitespace-nowrap ${
                heatmapMode === 'SHELL'
                  ? 'bg-violet-700 hover:bg-violet-600 border-violet-500 text-violet-50'
                  : ''
              }`}
              onClick={() => setHeatmapMode('SHELL')}
            >
              SHELL HEATMAP
            </button>
          </div>

          <Canvas camera={{ position: [50, 50, 50], fov: 60 }}>
            <ambientLight intensity={0.5} />
            <pointLight position={[100, 100, 100]} />
            <OrbitControls />
            <gridHelper args={[100, 10]} />
            <axesHelper args={[20]} />

            {segments.map((seg) => {
              const s1 = nodes.find((n) => n.id === seg.startNodeId);
              const s2 = nodes.find((n) => n.id === seg.endNodeId);
              if (!s1 || !s2) return null;
              return (
                <SegmentMesh
                  key={seg.id}
                  start={s1}
                  end={s2}
                  results={results}
                  heatmapMode={heatmapMode}
                />
              );
            })}

            {nodes.map((node) => (
              <NodeMesh
                key={node.id}
                node={node}
                isAnchor1={anchors.anchor1 === node.id}
                isAnchor2={anchors.anchor2 === node.id}
                onClick={handleNodeClick}
              />
            ))}
          </Canvas>
          <DebugConsole />
        </div>

        {/* Bottom Results Drawer */}
        <div
          className={`bg-[#0f172a] overflow-y-auto custom-scrollbar transition-all shrink-0 ${
            resultsExpanded ? 'max-h-[45%] min-h-[210px] p-3.5' : 'h-11 px-3.5 py-2 overflow-hidden'
          }`}
        >
          <div
            role="button"
            tabIndex={0}
            className="flex flex-wrap justify-between items-center gap-2 mb-3 cursor-pointer select-none"
            onClick={() => setResultsExpanded(!resultsExpanded)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                setResultsExpanded(!resultsExpanded);
              }
            }}
          >
            <div className="text-sm font-bold text-slate-100 flex items-center gap-1.5">
              {resultsExpanded ? <ChevronDown size={15} className="text-sky-400" /> : <ChevronRight size={15} className="text-sky-400" />}
              <span>3D Screening Results (Guided Cantilever + MIST + Koves)</span>
            </div>
            <div className="text-xs text-slate-400 flex items-center gap-2 flex-wrap">
              <span>
                Status:{' '}
                <span data-testid="extended-result-status" className="text-sky-300 font-bold font-mono">
                  [{geometryUnsupported ? 'UNSUPPORTED_GEOMETRY' : results?.status ?? calculationStatus}]
                </span>
              </span>
              {!geometryUnsupported && results && (
                <span className="text-emerald-300 font-medium">
                  — Method: {results.meta.methodologyUsed} ({results.methodId})
                </span>
              )}
            </div>
          </div>

          {!geometryUnsupported && results && resultsExpanded && (
            <div className="grid grid-cols-1 xl:grid-cols-[1.45fr_1fr] gap-3">
              {/* Left DataGrid (Piping Stress / Axes) */}
              <div className="ws-card">
                <div className="ws-card-header text-sky-300">
                  1. PIPING STRESS SCREENING (Global Reactions)
                </div>
                <div className="ws-table-wrap border-0 rounded-none">
                  <table className="ws-table">
                    <thead>
                      <tr>
                        <th className="ws-th">Axis</th>
                        <th className="ws-th">Δ ({getUnitLabel(unitSystem, 'shortLength')})</th>
                        <th className="ws-th">B ({getUnitLabel(unitSystem, 'length')})</th>
                        <th className="ws-th">Force ({getUnitLabel(unitSystem, 'force')})</th>
                        <th className="ws-th">Stress ({getUnitLabel(unitSystem, 'pressure')})</th>
                        <th className="ws-th">STATUS</th>
                      </tr>
                    </thead>
                    <tbody>
                      {['X', 'Y', 'Z'].map((axis) => {
                        const row = results.axes[axis];
                        if (!row) return null;
                        return (
                          <tr key={axis}>
                            <td className="ws-td font-mono text-sky-300">{axis}-Ax</td>
                            <td className="ws-td font-mono">{formatUnit(unitSystem, 'shortLength', row.delta, 3)}</td>
                            <td className="ws-td font-mono">{formatUnit(unitSystem, 'length', row.bendingLeg, 1)}</td>
                            <td className="ws-td font-mono">{formatUnit(unitSystem, 'force', row.force, 0)}</td>
                            <td className="ws-td font-mono">{formatUnit(unitSystem, 'pressure', row.stress, 0)}</td>
                            <td className="ws-td">
                              <StatusBadge status={row.status === 'PASS' ? 'PASSED' : row.status} label={row.status} />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                {results.diagnostics.map(({ code, message }, index) => (
                  <p key={`${code}-${index}`} role="alert" className="m-0 px-3 py-2 text-xs text-red-300 border-t border-slate-800">
                    {message}
                  </p>
                ))}
              </div>

              {/* Right Evaluation Blocks (MIST & Flange) */}
              <div className="flex flex-col gap-3">
                <div className="ws-card">
                  <div className="ws-card-header text-violet-300">
                    2. VESSEL SHELL SCREENING (MIST)
                  </div>
                  <div className="p-3 grid grid-cols-2 gap-2 text-xs">
                    <div>
                      K-Factor: <span className="font-mono text-slate-100">{results.mist?.K ? results.mist.K.toFixed(0) : '-'}</span>
                    </div>
                    <div>
                      Ratio: <span className="font-mono text-slate-100">{results.mist?.interactionRatio?.toFixed(3) ?? '—'}</span>
                    </div>
                    <div className="col-span-2 flex items-center gap-2">
                      <span>STATUS:</span>
                      <StatusBadge
                        status={results.mist?.status === 'PASS' ? 'PASSED' : results.mist?.status}
                        label={results.mist?.status || 'N/A'}
                      />
                    </div>
                    {results.mist?.diagnostic && (
                      <p className="col-span-2 m-0 text-amber-300 text-xs">{results.mist.diagnostic}</p>
                    )}
                  </div>
                </div>

                <div className="ws-card">
                  <div className="ws-card-header text-amber-300">
                    3. FLANGE LEAKAGE SCREENING (Koves)
                  </div>
                  <div className="p-3 grid grid-cols-2 gap-2 text-xs">
                    <div>
                      Eq Load:{' '}
                      <span className="font-mono text-slate-100">
                        {Number.isFinite(results.flange?.equivalentLoad) ? results.flange.equivalentLoad.toExponential(2) : '-'}
                      </span>
                    </div>
                    <div>
                      Capacity:{' '}
                      <span className="font-mono text-slate-300">
                        {Number.isFinite(results.flange?.allowableCapacity) ? results.flange.allowableCapacity.toExponential(2) : '-'}
                      </span>
                    </div>
                    <div>
                      Rating:{' '}
                      <span className="font-mono text-slate-100">
                        {Number.isFinite(results.flange?.ratingPsi)
                          ? `${formatUnit(unitSystem, 'pressure', results.flange.ratingPsi, 0)} ${getUnitLabel(unitSystem, 'pressure')}`
                          : '-'}
                      </span>
                    </div>
                    <div>
                      Gasket G:{' '}
                      <span className="font-mono text-slate-100">
                        {Number.isFinite(results.flange?.gasketG_in) ? `${results.flange.gasketG_in} in` : '-'}
                      </span>
                    </div>
                    {results.flange?.basis?.materialGroup && (
                      <div className="col-span-2 text-slate-400 text-[11px]">
                        Basis: {results.flange.basis.materialGroup} · Cls {results.flange.basis.flangeClass ?? '—'}# ·{' '}
                        {Number.isFinite(results.flange.basis.lookupTemperature_F)
                          ? `${results.flange.basis.lookupTemperature_F} °F`
                          : '—'}{' '}
                        · F_M {results.flange.basis.F_M ?? 1} · {results.flange.loadSource || 'SCREENING'}
                      </div>
                    )}
                    <div className="col-span-2 flex items-center gap-2">
                      <span>STATUS:</span>
                      <StatusBadge
                        status={results.flange?.status === 'PASS' ? 'PASSED' : results.flange?.status}
                        label={results.flange?.status || 'N/A'}
                      />
                    </div>
                    {results.flange?.diagnostic && (
                      <p className="col-span-2 m-0 text-red-300 text-xs">{results.flange.diagnostic}</p>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
