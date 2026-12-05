import React, { useState } from 'react';
import { useAppStore } from '../../store/appStore';
import { usePipeSolverMockSession } from '../../calc-extended/store/usePipeSolverMockSession.js';
import { BenchmarkFixturePanel } from '../../benchmarking/BenchmarkFixturePanel';
import RackInputsDock from './RackInputsDock';
import {RackProjectPanel} from './RackProjectPanel.jsx';
import RackVisualizer from './RackVisualizer';
import RackResultsGrid from './RackResultsGrid';
import SectionCreatorTab from './SectionCreatorTab';

export default function PipeRackTab() {
  const [expanded, setExpanded] = useState(true);
  const mock = useAppStore((state) => state.currentBenchmarkMock);
  const workflowMock = usePipeSolverMockSession((state) => state.subtab === 'piperack');

  if (!workflowMock && mock?.launchMode === 'rack') {
    return (
      <div className="ws-page custom-scrollbar">
        <BenchmarkFixturePanel mock={mock} />
      </div>
    );
  }

  return (
    <div className="flex flex-1 min-h-0 flex-col w-full bg-[#020617] text-slate-200 overflow-hidden relative">
      <div className="flex flex-1 min-h-0 border-b border-slate-800 overflow-hidden">
        <aside className="w-[340px] shrink-0 border-r border-slate-800 bg-[#0f172a] overflow-y-auto custom-scrollbar">
          <RackInputsDock />
          <RackProjectPanel />
        </aside>
        <div className="flex-1 min-w-0 relative bg-[#020617]">
          <RackVisualizer />
        </div>
      </div>

      <div
        className={`bg-[#0f172a] overflow-hidden shrink-0 transition-all ${
          expanded ? 'h-[32%] min-h-[200px] p-3.5' : 'h-11 px-3.5 py-2'
        }`}
      >
        <RackResultsGrid expanded={expanded} onToggle={() => setExpanded(!expanded)} />
      </div>

      <SectionCreatorTab />
    </div>
  );
}
