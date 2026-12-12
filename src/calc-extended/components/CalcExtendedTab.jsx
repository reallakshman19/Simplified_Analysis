import React, { useEffect, useRef, useState } from 'react';
import { FlaskConical, FolderOpen, Save } from 'lucide-react';
import { useExtendedStore } from '../store/useExtendedStore';
import { usePipeSolverMockSession } from '../store/usePipeSolverMockSession.js';
import { PIPE_SOLVER_MOCKS, PIPE_SOLVER_DEBUG_MOCKS, PIPE_SOLVER_REGRESSION_MOCKS } from '../mocks/pipeSolverMocks.js';
import { downloadPipeSolverProjectFile, openPipeSolverProjectFile } from '../project/pipeSolverProjectPersistence.js';
import { usePipeRackStore } from '../../piperack/store/usePipeRackStore.js';
import { useAppStore } from '../../store/appStore';
import Retired3DSolverNotice from './Retired3DSolverNotice.jsx';
import { is3DSolverProject, openIn3DCalc } from '../project/openIn3DCalc.js';
import PipeRackTab from '../../piperack/components/PipeRackTab';
import {EquipmentLoadsPanel} from './EquipmentLoadsPanel.jsx';
import {IntegratedEngineeringPanel} from './IntegratedEngineeringPanel.jsx';
import Bundle2DSolverView from './Bundle2DSolverView';
import ConfigDatabaseTab from './ConfigDatabaseTab';
import GlobalDebugTab from './GlobalDebugTab';
import RvmWorkspaceTab from './RvmWorkspaceTab';

const styles = {
  container: {
    display: 'flex',
    flexDirection: 'column',
    flex: 1,
    minHeight: 0,
    width: '100%',
    backgroundColor: '#020617',
    color: '#e2e8f0',
    overflow: 'hidden',
  },
  subNav: {
    display: 'flex',
    alignItems: 'center',
    background: '#0f172a',
    borderBottom: '1px solid #1e293b',
    padding: '0 16px',
    height: '42px',
    flexShrink: 0,
    gap: '4px',
    minWidth: 0,
    overflowX: 'auto',
    overflowY: 'hidden',
  },
  subTab: (isActive) => ({
    padding: '0 14px',
    height: '100%',
    display: 'flex',
    alignItems: 'center',
    cursor: 'pointer',
    color: isActive ? '#38bdf8' : '#94a3b8',
    borderBottom: isActive ? '2px solid #3b82f6' : '2px solid transparent',
    fontWeight: isActive ? '600' : '500',
    fontSize: '12.5px',
    userSelect: 'none',
    flexShrink: 0,
  }),
  toggleWrapper: {
    marginLeft: 'auto',
    flexShrink: 0,
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    fontSize: '12px',
    color: '#94a3b8',
  },
  select: {
    background: '#091020',
    color: '#f8fafc',
    border: '1px solid #334155',
    borderRadius: '6px',
    padding: '4px 9px',
    fontSize: '12px',
  },
};

export function CalcExtendedTab() {
  const { activeSubTab, setActiveSubTab, methodology, setMethodology, importFromCanonicalGeometry } = useExtendedStore();
  const currentBenchmarkMock = useAppStore(state => state.currentBenchmarkMock);
  const activeCanonicalGeometry = useAppStore(state => state.activeCanonicalGeometry);
  const { fixture, subtab: mockSubTab, load, restore } = usePipeSolverMockSession();
  const [showMocks, setShowMocks] = useState(false);
  const [openingProject, setOpeningProject] = useState(false);
  const [projectStatus, setProjectStatus] = useState('');
  const [projectError, setProjectError] = useState('');
  const fileInputRef = useRef(null);
  const isMockActive = Boolean(fixture || currentBenchmarkMock);
  const mockChoices = activeSubTab === 'debug' ? PIPE_SOLVER_DEBUG_MOCKS : [
    ...(PIPE_SOLVER_MOCKS[activeSubTab] ?? []),
    ...PIPE_SOLVER_REGRESSION_MOCKS.filter(item => item.id.startsWith(activeSubTab === 'piperack' ? 'rack-' : `${activeSubTab}-`) && item.id !== '2d-sketcher-l'),
  ];

  function selectSubTab(subtab) {
    if (fixture && subtab !== mockSubTab && subtab !== 'debug') restore();
    setShowMocks(false);
    setProjectError('');
    setActiveSubTab(subtab);
  }

  async function openAnalysisWorkspace(equipment = false) {
    setProjectError('');
    try {
      if (equipment) {
        const { useAnalysisStore } = await import('../../3d-analysis/AnalysisStore.js');
        useAnalysisStore.getState().requestEquipmentWorkspace();
      }
      useAppStore.getState().setActiveTab('3d-analysis');
    } catch (error) {
      setProjectError(error instanceof Error ? error.message : String(error));
    }
  }

  function handleSaveProject() {
    setProjectError('');
    setProjectStatus('');
    try {
      const { filename } = downloadPipeSolverProjectFile();
      setProjectStatus(`Saved ${filename}`);
    } catch (error) {
      setProjectError(error instanceof Error ? error.message : String(error));
    }
  }

  async function handleOpenProjectChange(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || openingProject) return;
    setOpeningProject(true);
    setProjectError('');
    setProjectStatus('');
    try {
      // S9b: 3D Solver projects open in 3D Calc, where the 3D Solver moved.
      const text = await file.text();
      if (is3DSolverProject(text)) {
        await openIn3DCalc(text, file.name || 'the project file');
        return;
      }
      const result = await openPipeSolverProjectFile(file);
      if (!result.ok) {
        setProjectError(result.error || 'Failed to open Pipe Solver project.');
        return;
      }
      setShowMocks(false);
      setProjectStatus(`Opened ${file.name || 'project file'} (${result.project.projectVariant})`);
    } catch (error) {
      setProjectError(error instanceof Error ? error.message : String(error));
    } finally {
      setOpeningProject(false);
    }
  }

  function changeMethodology(event) {
    if (event.target.value === methodology) return;
    setMethodology(event.target.value);
    usePipeRackStore.setState({ results: null, spatialProjectResult: null });
  }

  // Auto-import geometry from the Phase 2/3 canonical geometry store.
  // Calc Extended no longer reads non-existent appStore.nodes/appStore.segments.
  useEffect(() => {
    if (!fixture && !currentBenchmarkMock && activeCanonicalGeometry !== useExtendedStore.getState().syncedCanonicalGeometry) {
      importFromCanonicalGeometry(activeCanonicalGeometry, 'calc-extended-active-canonical');
    }
  }, [importFromCanonicalGeometry, activeCanonicalGeometry, currentBenchmarkMock, fixture]);


  return (
    <div style={styles.container}>
      <div style={styles.subNav}>
        {[['workspace', 'Workspace'], ['2d', '2D Solver'], ['piperack', 'Pipe Rack Calc'], ['config', 'Config & DB'], ['debug', 'Debug Steps']].map(([id, label]) => (
          <button key={id} type="button" data-testid={`pipe-solver-subtab-${id}`} aria-pressed={activeSubTab === id}
            style={{ ...styles.subTab(activeSubTab === id), background: 'transparent', borderTop: 0, borderLeft: 0, borderRight: 0, whiteSpace: 'nowrap' }}
            onClick={() => selectSubTab(id)}>{label}</button>
        ))}
        <button type="button" className="ws-btn ws-btn-sm" data-testid="pipe-solver-open-3d-calc"
          onClick={() => openAnalysisWorkspace()}>3D Calc · Beam-element FEA (PCD)</button>
        <button type="button" className="ws-btn ws-btn-sm" data-testid="pipe-solver-open-equipment-in-3d-calc"
          onClick={() => openAnalysisWorkspace(true)}>Equipment Loads in 3D Calc</button>

        <div style={styles.toggleWrapper}>
          <label htmlFor="pipe-solver-methodology">Methodology</label>
          <select id="pipe-solver-methodology" data-testid="pipe-solver-methodology" style={styles.select} value={methodology} onChange={changeMethodology}>
            <option value="GUIDED_CANTILEVER">Guided Cantilever + MIST</option>
            <option value="2D_BUNDLE">Simp. 2D Bundle Equations</option>
          </select>
        </div>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', padding: '7px 16px', background: '#0b1120', borderBottom: '1px solid #1e293b', color: '#e2e8f0', flexShrink: 0 }}>
        <div role="group" aria-label="Legacy calculations" className="flex flex-wrap items-center gap-1 text-xs">
          <span className="text-slate-400">Legacy calculations</span>
          {[['spatial-frame', 'Spatial Frame'], ['equipment', 'Equipment Loads']].map(([id, label]) => (
            <button key={id} type="button" data-testid={`pipe-solver-subtab-${id}`} aria-pressed={activeSubTab === id}
              className={`ws-btn ws-btn-sm ${activeSubTab === id ? 'ws-btn-primary' : ''}`} onClick={() => selectSubTab(id)}>{label}</button>
          ))}
        </div>
        <button
          type="button"
          data-testid="pipe-solver-save-project"
          disabled={isMockActive || openingProject}
          title={isMockActive ? 'Return to project before saving' : 'Save Pipe Solver project file'}
          onClick={handleSaveProject}
          className="ws-btn ws-btn-sm"
        >
          <Save size={14} aria-hidden="true" /> Save Project
        </button>
        <button
          type="button"
          data-testid="pipe-solver-open-project"
          disabled={openingProject}
          onClick={() => fileInputRef.current?.click()}
          className="ws-btn ws-btn-sm"
        >
          <FolderOpen size={14} aria-hidden="true" /> Open Project
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          data-testid="pipe-solver-open-project-input"
          onChange={handleOpenProjectChange}
          style={{ display: 'none' }}
        />
        <button type="button" data-testid="pipe-solver-load-mock" aria-expanded={showMocks}
          onClick={() => setShowMocks(value => !value)} className="ws-btn ws-btn-sm">
          <FlaskConical size={14} aria-hidden="true" /> Load mock
        </button>
        {fixture && <>
          <span data-testid="pipe-solver-active-mock" role="status" className="ws-badge ws-badge-sim">{fixture.label} · [SIMULATED]</span>
          <button type="button" data-testid="pipe-solver-return" className="ws-btn ws-btn-sm" onClick={() => { restore(); setShowMocks(false); setProjectError(''); setProjectStatus(''); }}>Return to project</button>
        </>}
        {showMocks && mockChoices.map(mock => (
          <button key={mock.id} type="button" data-testid={`pipe-solver-mock-${mock.id}`} className="ws-btn ws-btn-sm ws-btn-primary"
            onClick={() => { load(activeSubTab, mock); setShowMocks(false); setProjectError(''); setProjectStatus(''); }}>{mock.label}</button>
        ))}
        {projectStatus && (
          <span data-testid="pipe-solver-project-status" role="status" style={{ fontSize: '12px', color: '#86efac' }}>
            {projectStatus}
          </span>
        )}
        {projectError && (
          <span data-testid="pipe-solver-project-error" role="alert" style={{ fontSize: '12px', color: '#fca5a5' }}>
            {projectError}
          </span>
        )}
      </div>

      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        {/* Mount only the active workspace: no hidden WebGL contexts or calculation effects */}
        <div className="subtab-content" style={{ display: activeSubTab === 'workspace' ? 'flex' : 'none', flex: 1, flexDirection: 'column', height: '100%' }}>
          {activeSubTab === 'workspace' && <RvmWorkspaceTab />}
        </div>
        <div className="subtab-content" style={{ display: activeSubTab === '2d' ? 'flex' : 'none', flex: 1, flexDirection: 'column', height: '100%' }}>
          {activeSubTab === '2d' && <Bundle2DSolverView />}
        </div>
        <div className="subtab-content" style={{ display: activeSubTab === '3d' ? 'flex' : 'none', flex: 1, flexDirection: 'column', height: '100%' }}>
          {activeSubTab === '3d' && <Retired3DSolverNotice />}
        </div>
        <div className="subtab-content" style={{ display: activeSubTab === 'equipment' ? 'flex' : 'none', flex: 1, flexDirection: 'column', height: '100%' }}>{activeSubTab==='equipment'&&<EquipmentLoadsPanel />}</div>
        {activeSubTab==='spatial-frame'&&<IntegratedEngineeringPanel/>}
        <div className="subtab-content" style={{ display: activeSubTab === 'piperack' ? 'flex' : 'none', flex: 1, flexDirection: 'column', height: '100%' }}>
          {activeSubTab === 'piperack' && <PipeRackTab />}
        </div>
        <div className="subtab-content" style={{ display: activeSubTab === 'config' ? 'flex' : 'none', flex: 1, flexDirection: 'column', height: '100%' }}>
          {activeSubTab === 'config' && <ConfigDatabaseTab />}
        </div>
        <div className="subtab-content" style={{ display: activeSubTab === 'debug' ? 'flex' : 'none', flex: 1, flexDirection: 'column', height: '100%' }}>
          {activeSubTab === 'debug' && <GlobalDebugTab />}
        </div>
      </div>
    </div>
  );
}
