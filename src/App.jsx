import React, { Suspense, lazy, useState, useEffect } from 'react';
import { useAppStore } from './store/appStore';
import { TopNav } from './components/TopNav';
import { Viewer3DTab } from './components/Viewer3DTab';
import { ErrorBoundary } from './components/ErrorBoundary';
import { RACK_HANDOFF_EVENT } from './iso-migration/rackHandoff.js';
import { resolveSimplifiedTabId } from './config/uiTabs';
import './App.css';

// The start tab loads with the app; every other tab loads the first time it is opened (S1).
const named = (load, name) => lazy(() => load().then((module) => ({ default: module[name] })));
const DataTableTab = named(() => import('./components/DataTableTab'), 'DataTableTab');
const CalcExtendedTab = named(() => import('./calc-extended/components/CalcExtendedTab'), 'CalcExtendedTab');
const IsoDrawPreviewTab = lazy(() => import('./iso-migration/IsoDrawPreviewTab.jsx'));
const isoPreviewEnabled = import.meta.env.VITE_ISO_DRAW_PREVIEW === '1';
const SketcherTab = lazy(() => import('./sketcher/SketcherTab'));
const AnalysisTab = named(() => import('./3d-analysis'), 'AnalysisTab');
const ReportsTab = named(() => import('./reporting/ReportsTab'), 'ReportsTab');
const SettingsTab = named(() => import('./settings/SettingsTab'), 'SettingsTab');
const ConfigTab = named(() => import('./config/ConfigTab'), 'ConfigTab');
const BenchmarksValidationTab = named(() => import('./components/BenchmarksValidationTab'), 'BenchmarksValidationTab');
const tabLoading = <div className="p-4 text-sm text-slate-400" data-testid="tab-loading">Loading…</div>;

function App() {
  const storedActiveTab = useAppStore(state => state.activeTab);
  const activeTab = resolveSimplifiedTabId(storedActiveTab);
  const [isoPreview, setIsoPreview] = useState(false);
  const [rackProject, setRackProject] = useState(null);
  useEffect(()=>{
    if(!isoPreviewEnabled)return;
    const transfer=e=>{setRackProject(e.detail);setIsoPreview(true);};
    window.addEventListener(RACK_HANDOFF_EVENT,transfer);
    return ()=>window.removeEventListener(RACK_HANDOFF_EVENT,transfer);
  },[]);

  // Expose store for e2e testing
  if (typeof window !== 'undefined') {
    window.useAppStore = useAppStore;
  }

  const tabPanels = {
    home: <ErrorBoundary key="home"><Viewer3DTab /></ErrorBoundary>,
    pcf: <ErrorBoundary key="pcf"><DataTableTab /></ErrorBoundary>,
    sketcher: <ErrorBoundary key="sketcher"><SketcherTab /></ErrorBoundary>,
    '3d-analysis': <ErrorBoundary key="3d-analysis"><AnalysisTab /></ErrorBoundary>,
    simpAnalysis: <ErrorBoundary key="simpAnalysis"><CalcExtendedTab /></ErrorBoundary>,
    reports: <ErrorBoundary key="reports"><ReportsTab /></ErrorBoundary>,
    benchmarks: <ErrorBoundary key="benchmarks"><BenchmarksValidationTab /></ErrorBoundary>,
    settings: <ErrorBoundary key="settings"><SettingsTab /></ErrorBoundary>,
    diagnostics: <ErrorBoundary key="diagnostics"><ConfigTab /></ErrorBoundary>,
  };

  return (
    <div className="ws-shell">
      <TopNav activeTab={activeTab} isoPreviewEnabled={isoPreviewEnabled} isoPreview={isoPreview} setIsoPreview={value=>{if(!value)setRackProject(null);setIsoPreview(value);}} />
      <main
        data-testid={`tab-panel-${isoPreview ? "iso-draw-preview" : activeTab}`}
        className="flex flex-1 min-h-0 flex-col overflow-hidden bg-[var(--ws-bg-canvas)]"
      >
        <Suspense key={isoPreview ? "iso-preview" : "normal-tabs"} fallback={tabLoading}>{isoPreview && isoPreviewEnabled ? <IsoDrawPreviewTab rackProject={rackProject} clearRackProject={()=>setRackProject(null)} /> : tabPanels[activeTab]}</Suspense>
      </main>
    </div>
  );
}

export default App;
