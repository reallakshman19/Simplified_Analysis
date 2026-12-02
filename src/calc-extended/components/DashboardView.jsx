import React, { useMemo, useState } from 'react';
import { useExtendedStore } from '../store/useExtendedStore';
import { pipeSolverReportInput, usePipeSolverMockSession, usePipeSolverSettings } from '../store/usePipeSolverMockSession.js';
import { runExtendedSolver } from '../solver/ExtendedSolver';
import { validateExtendedTwoAnchorRoute } from '../solver/extendedTopologyValidation.js';
import { publishActiveReportContext } from '../../reporting/publishActiveReportContext.js';

import { Canvas } from '@react-three/fiber';
import { OrbitControls, Html } from '@react-three/drei';
import * as THREE from 'three';
import DebugConsole from './DebugConsole';
import { getUnitLabel, formatUnit, projectDisplayUnit, inputFromDisplay, inputForDisplay } from '../utils/units';

const styles = {
  layout: { display: 'flex', width: '100%', height: '100%', overflow: 'hidden' },
  leftDock: { width: '320px', background: '#0f172a', borderRight: '1px solid #1e293b', padding: '16px', display: 'flex', flexDirection: 'column', gap: '16px', overflowY: 'auto', flexShrink: 0 },
  mainContent: { flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' },
  canvasContainer: { flex: 1, minHeight: 120, position: 'relative', isolation: 'isolate', background: '#020617', borderBottom: '1px solid #1e293b' },
  resultsContainer: { height: '40%', minHeight: '300px', padding: '16px', background: '#0f172a', overflowY: 'auto' },
  section: { background: '#1e293b', padding: '12px', borderRadius: '8px', border: '1px solid #334155' },
  header: { fontSize: '12px', color: '#94a3b8', textTransform: 'uppercase', marginBottom: '12px', fontWeight: 'bold' },
  row: { display: 'flex', justifyContent: 'space-between', marginBottom: '8px', fontSize: '12px', alignItems: 'center' },
  input: { background: '#0f172a', border: '1px solid #334155', color: '#e2e8f0', padding: '4px', borderRadius: '4px', width: '100px' },
  button: { width: '100%', padding: '12px', background: '#3b82f6', color: 'white', border: 'none', borderRadius: '6px', cursor: 'pointer', fontWeight: 'bold', marginTop: 'auto' },
  table: { width: '100%', borderCollapse: 'collapse', marginTop: '8px', background: '#0f172a', borderRadius: '8px', overflow: 'hidden' },
  th: { background: '#1e293b', padding: '8px', textAlign: 'left', fontSize: '11px', color: '#94a3b8', borderBottom: '1px solid #334155' },
  td: { padding: '8px', borderBottom: '1px solid #1e293b', fontSize: '12px' },
  statusBadge: (pass) => ({ background: pass ? '#064e3b' : '#7f1d1d', color: pass ? '#34d399' : '#fca5a5', padding: '4px 8px', borderRadius: '4px', fontSize: '11px', fontWeight: 'bold' }),
  toolsPanel: { position: 'absolute', top: '16px', left: '16px', background: 'rgba(15,23,42,0.8)', padding: '12px', borderRadius: '8px', zIndex: 30, border: '1px solid #1e293b' },
  topRightPanel: { position: 'absolute', top: '16px', right: '16px', display: 'flex', gap: '8px', zIndex: 30 }
};

const NodeMesh = ({ node, isAnchor1, isAnchor2, onClick }) => (
  <mesh position={[node.x, node.y, node.z]} onClick={(e) => { e.stopPropagation(); onClick(node.id); }}>
    <sphereGeometry args={[0.5, 16, 16]} />
    <meshStandardMaterial color={isAnchor1 ? '#ef4444' : isAnchor2 ? '#f59e0b' : '#94a3b8'} />
    {(isAnchor1 || isAnchor2) && (
      <Html position={[0, 1, 0]} center>
        <div style={{ color: 'white', background: '#000', padding: '2px 4px', fontSize: '10px', borderRadius: '4px' }}>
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

  let color = '#cbd5e1'; // Light grey high-contrast default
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
  const { methodology, calculationStatus, heatmapMode, setHeatmapMode, setAnchor, inputs, vessel, boundaryMovement, constraints, results, nodes, segments, anchors, setResults } = useExtendedStore();
  const fixture = usePipeSolverMockSession(state => state.subtab === '3d' ? state.fixture : null);
  const engineeringDefaults = usePipeSolverSettings();
  const unitSystem = projectDisplayUnit(engineeringDefaults.projectUnitSystem);
  const [resultsExpanded, setResultsExpanded] = useState(true);
  const hasGeometry = nodes.length > 0 || segments.length > 0;
  const routeCheck = useMemo(
    () => (hasGeometry ? validateExtendedTwoAnchorRoute(nodes, segments, anchors, { requireAnchors: false }) : { ok: true, code: null, reason: null }),
    [hasGeometry, nodes, segments, anchors]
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

    const payload = { nodes, segments, anchors, inputs: { ...inputs, frictionFactor: engineeringDefaults.rackFrictionFactor }, vessel, boundaryMovement, constraints, methodology, shortDropLimit_ft: engineeringDefaults.shortDropLimit_ft };

    const res = runExtendedSolver(payload);
    setResults(res);

    // Publish active report context
    publishActiveReportContext({
      moduleId: 'calc-extended',
      title: '3D Pipe Solver Screening Calculation Sheet',
      input: pipeSolverReportInput(payload, fixture),
      result: res,
      settings: engineeringDefaults,
      settingsHash: null,
      benchmarkStatus: fixture ? 'MOCK_LOADED' : 'NOT_RUN',
      fallbackMethodId: methodology === '2D_BUNDLE'
        ? '2D_BUNDLE_GUIDED_CANTILEVER'
        : 'FLUOR_GUIDED_CANTILEVER_MIST',
    });
  };

  return (
    <div style={styles.layout}>
      {/* LEFT DOCK */}
      <div style={styles.leftDock}>
        <div style={styles.section}>
          <div style={styles.header}>Piping Inputs</div>
          <div style={styles.row}><span>Material:</span> <select style={styles.input} value={inputs.material} onChange={e => useExtendedStore.getState().updateInput('material', e.target.value)}><option>Carbon Steel</option><option>Austenitic Stainless Steel 18 Cr 8 Ni</option></select></div>
          <div style={styles.row}><span>Size (in):</span> <input type="number" style={styles.input} value={inputs.pipeSize} onChange={e => useExtendedStore.getState().updateInput('pipeSize', Number(e.target.value))} /></div>
          <div style={styles.row}><span>Schedule:</span> <select style={styles.input} value={inputs.schedule} onChange={e => useExtendedStore.getState().updateInput('schedule', e.target.value)}><option>40</option><option>80</option></select></div>
          <div style={styles.row}><span>T_Operate ({getUnitLabel(unitSystem, 'temp')}):</span> <input type="number" style={styles.input} value={inputForDisplay(unitSystem, 'temp', inputs.tOperate)} onChange={e => useExtendedStore.getState().updateInput('tOperate', inputFromDisplay(unitSystem, 'temp', e.target.value))} /></div>
        </div>

        <div style={styles.section}>
          <div style={styles.header}>Mechanical & Mfg</div>
          <div style={styles.row}>
            <span>Friction (μ):</span>
            <input type="number" step="0.01"
              style={{ ...styles.input, opacity: methodology === 'FLUOR' ? 0.5 : 1 }}
              disabled={methodology === 'FLUOR'}
              title={methodology === 'FLUOR' ? "Only applicable in 2D Bundle Method" : ""}
              value={engineeringDefaults.rackFrictionFactor} readOnly />
          </div>
          <div style={styles.row}><span>Corr. Allow ({getUnitLabel(unitSystem, 'shortLength')}):</span> <input type="number" step="0.01" style={styles.input} value={inputForDisplay(unitSystem, 'shortLength', inputs.corrosionAllowance)} onChange={e => useExtendedStore.getState().updateInput('corrosionAllowance', inputFromDisplay(unitSystem, 'shortLength', e.target.value))} /></div>
          <div style={styles.row}><span>Mill Tol (%):</span> <input type="number" step="0.1" style={styles.input} value={inputs.millTolerance} onChange={e => useExtendedStore.getState().updateInput('millTolerance', Number(e.target.value))} /></div>
        </div>

        <div style={styles.section}>
          <div style={styles.header}>Boundary Movement (Anchor 1)</div>
          <div style={styles.row}><span>X ({getUnitLabel(unitSystem, 'shortLength')}):</span> <input type="number" step="0.1" style={styles.input} value={inputForDisplay(unitSystem, 'shortLength', boundaryMovement.x)} onChange={e => useExtendedStore.getState().updateBoundaryMovement('x', inputFromDisplay(unitSystem, 'shortLength', e.target.value))} /></div>
          <div style={styles.row}><span>Y ({getUnitLabel(unitSystem, 'shortLength')}):</span> <input type="number" step="0.1" style={styles.input} value={inputForDisplay(unitSystem, 'shortLength', boundaryMovement.y)} onChange={e => useExtendedStore.getState().updateBoundaryMovement('y', inputFromDisplay(unitSystem, 'shortLength', e.target.value))} /></div>
          <div style={styles.row}><span>Z ({getUnitLabel(unitSystem, 'shortLength')}):</span> <input type="number" step="0.1" style={styles.input} value={inputForDisplay(unitSystem, 'shortLength', boundaryMovement.z)} onChange={e => useExtendedStore.getState().updateBoundaryMovement('z', inputFromDisplay(unitSystem, 'shortLength', e.target.value))} /></div>
        </div>

        <div style={styles.section}>
          <div style={styles.header}>Vessel & Nozzle (MIST)</div>
          <div style={styles.row}><span>Vessel OD ({getUnitLabel(unitSystem, 'shortLength')}):</span> <input type="number" step="0.1" style={styles.input} value={inputForDisplay(unitSystem, 'shortLength', vessel.vesselOD)} onChange={e => useExtendedStore.getState().updateVessel('vesselOD', inputFromDisplay(unitSystem, 'shortLength', e.target.value))} /></div>
          <div style={styles.row}><span>Vessel Thk ({getUnitLabel(unitSystem, 'shortLength')}):</span> <input type="number" step="0.1" style={styles.input} value={inputForDisplay(unitSystem, 'shortLength', vessel.vesselThk)} onChange={e => useExtendedStore.getState().updateVessel('vesselThk', inputFromDisplay(unitSystem, 'shortLength', e.target.value))} /></div>
          <div style={styles.row}><span>Nozzle Rad ({getUnitLabel(unitSystem, 'shortLength')}):</span> <input type="number" step="0.1" style={styles.input} value={inputForDisplay(unitSystem, 'shortLength', vessel.nozzleRad)} onChange={e => useExtendedStore.getState().updateVessel('nozzleRad', inputFromDisplay(unitSystem, 'shortLength', e.target.value))} /></div>
          <div style={styles.row}>
            <span>Design Prs ({getUnitLabel(unitSystem, 'pressure')}):</span>
            <input
              type="number"
              step="1"
              style={styles.input}
              value={vessel.designPress == null ? '' : inputForDisplay(unitSystem, 'pressure', vessel.designPress)}
              onChange={event => {
                const value = event.target.value;
                const pressure = value === '' ? null : inputFromDisplay(unitSystem, 'pressure', value);
                useExtendedStore.getState().updateVessel('designPress', pressure);
              }}
            />
          </div>
          <div style={styles.row}><span>Flange Cls (#):</span> <select style={styles.input} value={vessel.flangeClass} onChange={e => useExtendedStore.getState().updateVessel('flangeClass', Number(e.target.value))}><option>150</option><option>300</option><option>600</option></select></div>
        </div>

        <div style={styles.section}>
          <div style={styles.header}>Import Geometry</div>
          <button style={{ ...styles.button, background: '#1e293b', color: '#38bdf8', padding: '8px', marginBottom: '8px', fontSize: '12px', border: '1px solid #38bdf8' }} onClick={() => {
            usePipeSolverMockSession.getState().restore();
            useExtendedStore.getState().importFrom3DViewer();
          }}>
            ↓ Pull from 3D Viewer
          </button>
          <button style={{ ...styles.button, background: '#1e293b', color: '#a78bfa', padding: '8px', marginBottom: '8px', fontSize: '12px', border: '1px solid #a78bfa' }} onClick={() => {
            usePipeSolverMockSession.getState().restore();
            useExtendedStore.getState().importFrom2DSketcher();
          }}>
            ↓ Pull from 2D Sketcher
          </button>
        </div>

        {geometryUnsupported && (
          <div role="alert" data-testid="3d-geometry-alert" style={{ background: '#7f1d1d', color: '#fca5a5', padding: '10px', borderRadius: '6px', fontSize: '12px', border: '1px solid #ef4444' }}>
            {routeCheck.reason}
          </div>
        )}

        <button
          data-testid="run-3d-calculation"
          style={{ ...styles.button, background: geometryUnsupported ? '#7f1d1d' : '#10b981', opacity: canRun ? 1 : 0.5, cursor: canRun ? 'pointer' : 'not-allowed' }}
          onClick={handleRun}
          disabled={!canRun}
        >
          {geometryUnsupported ? 'UNSUPPORTED GEOMETRY' : calculationStatus === 'AWAITING_ANCHORS' ? 'AWAITING ANCHORS' : 'RUN CALCULATION ►'}
        </button>
      </div>

      {/* MAIN CONTENT */}
      <div style={styles.mainContent}>

        <div style={styles.canvasContainer}>
          <div style={styles.toolsPanel}>
            <div style={{ color: '#94a3b8', fontSize: '12px', fontWeight: 'bold', marginBottom: '8px' }}>R3F TOOLS:</div>
            <div style={{ color: '#e2e8f0', fontSize: '12px', marginBottom: '8px' }}>
              {(!anchors.anchor1 || !anchors.anchor2) ? '👉 Click nodes to set Anchors' : '✅ Anchors Set'}
            </div>
            <button style={{ ...styles.button, background: '#ef4444', fontSize: '11px', padding: '6px' }} onClick={() => { setAnchor(1, null); setAnchor(2, null); setResults(null); }}>Reset Anchors</button>
          </div>

          <div style={styles.topRightPanel}>
            <button aria-pressed={heatmapMode === 'STRESS'} style={{ ...styles.button, background: heatmapMode === 'STRESS' ? '#3b82f6' : '#1e293b', padding: '6px 12px', fontSize: '12px' }} onClick={() => setHeatmapMode('STRESS')}>STRESS HEATMAP</button>
            <button aria-pressed={heatmapMode === 'SHELL'} style={{ ...styles.button, background: heatmapMode === 'SHELL' ? '#a78bfa' : '#1e293b', padding: '6px 12px', fontSize: '12px' }} onClick={() => setHeatmapMode('SHELL')}>SHELL HEATMAP</button>
          </div>

          <Canvas camera={{ position: [50, 50, 50], fov: 60 }}>
            <ambientLight intensity={0.5} />
            <pointLight position={[100, 100, 100]} />
            <OrbitControls />
            <gridHelper args={[100, 10]} />
            <axesHelper args={[20]} />

            {segments.map(seg => {
              const s1 = nodes.find(n => n.id === seg.startNodeId);
              const s2 = nodes.find(n => n.id === seg.endNodeId);
              if (!s1 || !s2) return null;
              return <SegmentMesh key={seg.id} start={s1} end={s2} results={results} heatmapMode={heatmapMode} />;
            })}

            {nodes.map(node => (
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

        <div style={{ ...styles.resultsContainer, height: resultsExpanded ? 'auto' : '48px', minHeight: resultsExpanded ? '300px' : '48px', overflow: 'hidden' }}>
          <div
            style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', cursor: 'pointer' }}
            onClick={() => setResultsExpanded(!resultsExpanded)}
          >
            <div style={{ fontSize: '16px', fontWeight: 'bold', color: '#f8fafc', display: 'flex', alignItems: 'center', gap: '8px' }}>
              {resultsExpanded ? '▼' : '▶'} 3D Screening Results (Guided Cantilever + MIST + Koves)
            </div>
            <div style={{ color: '#94a3b8', fontSize: '12px' }}>
              Status: <span data-testid="extended-result-status" style={{ color: '#38bdf8', fontWeight: 'bold' }}>[{geometryUnsupported ? 'UNSUPPORTED_GEOMETRY' : (results?.status ?? calculationStatus)}]</span>
              {!geometryUnsupported && results && <span style={{ marginLeft: '12px', color: '#10b981' }}>— Method: {results.meta.methodologyUsed} ({results.methodId})</span>}
            </div>
          </div>

          {!geometryUnsupported && results && resultsExpanded && (
            <div style={{ display: 'flex', gap: '16px' }}>

              {/* Left DataGrid (Piping Stress / Axes) */}
              <div style={{ flex: 1.5, background: '#020617', padding: '12px', borderRadius: '8px', border: '1px solid #1e293b' }}>
                <div style={{ fontSize: '13px', fontWeight: 'bold', color: '#38bdf8', marginBottom: '8px' }}>1. PIPING STRESS SCREENING (Global Reactions)</div>
                <table style={styles.table}>
                  <thead>
                    <tr>
                      <th style={styles.th}>Axis</th>
                      <th style={styles.th}>Δ ({getUnitLabel(unitSystem, 'shortLength')})</th>
                      <th style={styles.th}>B ({getUnitLabel(unitSystem, 'length')})</th>
                      <th style={styles.th}>Force ({getUnitLabel(unitSystem, 'force')})</th>
                      <th style={styles.th}>Stress ({getUnitLabel(unitSystem, 'pressure')})</th>
                      <th style={styles.th}>STATUS</th>
                    </tr>
                  </thead>
                  <tbody>
                    {['X', 'Y', 'Z'].map(axis => {
                      const row = results.axes[axis];
                      if (!row) return null;
                      return (
                        <tr key={axis}>
                          <td style={styles.td}>{axis}-Ax</td>
                          <td style={styles.td}>{formatUnit(unitSystem, 'shortLength', row.delta, 3)}</td>
                          <td style={styles.td}>{formatUnit(unitSystem, 'length', row.bendingLeg, 1)}</td>
                          <td style={styles.td}>{formatUnit(unitSystem, 'force', row.force, 0)}</td>
                          <td style={styles.td}>{formatUnit(unitSystem, 'pressure', row.stress, 0)}</td>
                          <td style={styles.td}><span style={styles.statusBadge(row.status === 'PASS')}>{row.status}</span></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                {results.diagnostics.map(({ code, message }, index) => <p key={`${code}-${index}`} role="alert" style={{ color: '#fca5a5', fontSize: '12px' }}>{message}</p>)}
              </div>

              {/* Right Evaluation Blocks (MIST & Flange) */}
              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '16px' }}>
                <div style={{ background: '#020617', padding: '12px', borderRadius: '8px', border: '1px solid #1e293b' }}>
                  <div style={{ fontSize: '13px', fontWeight: 'bold', color: '#a78bfa', marginBottom: '8px' }}>2. VESSEL SHELL SCREENING (MIST)</div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', fontSize: '12px' }}>
                    <div>K-Factor: <span style={{ color: '#e2e8f0' }}>{results.mist?.K ? results.mist.K.toFixed(0) : '-'}</span></div>
                    <div>Ratio: <span style={{ color: '#e2e8f0' }}>{results.mist?.interactionRatio?.toFixed(3) ?? '—'}</span></div>
                    <div style={{ gridColumn: 'span 2' }}>STATUS: <span style={styles.statusBadge(results.mist?.status === 'PASS')}>{results.mist?.status || 'N/A'}</span></div>
                  </div>
                  {results.mist?.diagnostic && <p style={{ color: '#fbbf24', fontSize: '12px' }}>{results.mist.diagnostic}</p>}
                </div>

                <div style={{ background: '#020617', padding: '12px', borderRadius: '8px', border: '1px solid #1e293b' }}>
                  <div style={{ fontSize: '13px', fontWeight: 'bold', color: '#f59e0b', marginBottom: '8px' }}>3. FLANGE LEAKAGE SCREENING (Koves)</div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', fontSize: '12px' }}>
                    <div>Eq Load: <span style={{ color: '#e2e8f0' }}>{Number.isFinite(results.flange?.equivalentLoad) ? results.flange.equivalentLoad.toExponential(2) : '-'}</span></div>
                    <div>Capacity: <span style={{ color: '#94a3b8' }}>{Number.isFinite(results.flange?.allowableCapacity) ? results.flange.allowableCapacity.toExponential(2) : '-'}</span></div>
                    <div>Rating: <span style={{ color: '#e2e8f0' }}>{Number.isFinite(results.flange?.ratingPsi) ? `${formatUnit(unitSystem, 'pressure', results.flange.ratingPsi, 0)} ${getUnitLabel(unitSystem, 'pressure')}` : '-'}</span></div>
                    <div>Gasket G: <span style={{ color: '#e2e8f0' }}>{Number.isFinite(results.flange?.gasketG_in) ? `${results.flange.gasketG_in} in` : '-'}</span></div>
                    {results.flange?.basis?.materialGroup && (
                      <div style={{ gridColumn: 'span 2', color: '#94a3b8', fontSize: '11px' }}>
                        Basis: {results.flange.basis.materialGroup} · Cls {results.flange.basis.flangeClass ?? '—'}# · {Number.isFinite(results.flange.basis.lookupTemperature_F) ? `${results.flange.basis.lookupTemperature_F} °F` : '—'}
                      </div>
                    )}
                    <div style={{ gridColumn: 'span 2' }}>STATUS: <span style={styles.statusBadge(results.flange?.status === 'PASS')}>{results.flange?.status || 'N/A'}</span></div>
                  </div>
                  {results.flange?.diagnostic && <p style={{ color: '#fca5a5', fontSize: '12px' }}>{results.flange.diagnostic}</p>}
                </div>
              </div>

            </div>
          )}
        </div>
      </div>
    </div>
  );
}
