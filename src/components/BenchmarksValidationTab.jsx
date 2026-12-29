import React from 'react';
import { CheckSquare, Download, Play } from 'lucide-react';
import { useExtendedStore } from '../calc-extended/store/useExtendedStore';
import { BenchmarkFixturePanel } from '../benchmarking/BenchmarkFixturePanel';
import { useAppStore } from '../store/appStore';
import { getEngineeringIcon } from '../config/engineeringIcons';
import { engineeringMockCatalog, mockGroups } from '../mocks/engineeringMockCatalog';
import { uiTabs } from '../config/uiTabs';
import { TabQualificationBadge } from '../benchmarking/TabQualificationBadge';
import { tabBenchmarkSuite } from '../benchmarking/tabBenchmarkSnapshot';
import { StatusBadge } from '../ui';

function downloadQualificationEvidence() {
  const blob = new Blob([`${JSON.stringify(tabBenchmarkSuite, null, 2)}\n`], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'simplified-tab-benchmark-results.json';
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function QualificationOverview() {
  return (
    <section data-testid="tab-qualification-overview" className="ws-card p-4 mb-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="m-0 mb-1 text-sm font-bold text-slate-100">Recorded Software QA</h3>
          <p className="m-0 mb-1 text-xs text-slate-300">Tab benchmark evidence is not current model approval or engineering release.</p>
          <div data-testid="tab-qualification-semantic-hash" className="text-slate-400 font-mono text-[11px]">
            {tabBenchmarkSuite.semanticHash}
          </div>
        </div>
        <button
          data-testid="download-tab-qualification"
          onClick={downloadQualificationEvidence}
          className="ws-btn ws-btn-primary"
          type="button"
        >
          <Download size={13} aria-hidden="true" />
          <span>Download evidence JSON</span>
        </button>
      </div>

      <div className="grid gap-2.5 grid-cols-[repeat(auto-fit,minmax(230px,1fr))] mt-3.5">
        {uiTabs.map((tab) => {
          const summary = tabBenchmarkSuite.tabs.find((item) => item.tabId === tab.id);
          const results = tabBenchmarkSuite.results.filter((item) => item.tabId === tab.id);
          return (
            <details
              data-testid={`qa-tab-status-${tab.id}`}
              key={tab.id}
              className="bg-[#091020] border border-slate-700/90 rounded-lg p-3"
            >
              <summary className="flex items-center gap-2 cursor-pointer select-none">
                <strong className="text-slate-100 text-xs">{tab.label}</strong>
                <span className="ml-auto">
                  <TabQualificationBadge compact={false} tabId={tab.id} />
                </span>
              </summary>
              <div className="text-slate-400 text-[11px] mt-2.5">
                {summary?.passedCases || 0} passed · {summary?.failedCases || 0} failed · {summary?.notRunCases || 0} not run
              </div>
              {results.map((result) => (
                <div key={result.caseId} className="border-t border-slate-800 mt-2 pt-2">
                  <div className="text-slate-200 font-mono text-[10px]">{result.caseId}</div>
                  <div className="text-slate-400 text-[10px]">
                    {result.evidenceBasis} · {result.status}
                  </div>
                </div>
              ))}
            </details>
          );
        })}
      </div>
    </section>
  );
}

function MockCard({ item, latestStatus }) {
  const loadBenchmarkMock = useAppStore((state) => state.loadBenchmarkMock);
  const Icon = getEngineeringIcon(item.iconId);
  const status = latestStatus?.[item.id] || item.latestStatus || 'NOT_RUN';
  return (
    <div
      data-testid={`benchmark-card-${item.id}`}
      className="ws-card p-3.5 flex flex-col gap-2 min-h-[180px]"
    >
      <div className="flex gap-2.5 items-center">
        <div className="bg-[#091020] border border-slate-800 p-2 rounded-lg text-sky-400 shrink-0">
          <Icon size={18} />
        </div>
        <div className="min-w-0">
          <div className="text-slate-100 font-bold text-xs font-mono truncate">{item.caseId || item.id}</div>
          <div className="text-slate-300 text-xs truncate">{item.title}</div>
        </div>
      </div>

      <div className="text-slate-400 text-[11px]">Module: {item.module}</div>
      <div className="text-slate-400 text-[11px]">Method: {item.methodId}</div>
      <div className="text-slate-200 text-xs">Expected: {item.expectedSummary}</div>

      <div className="flex items-center gap-2 text-xs font-semibold">
        <span className="text-slate-400 text-[11px]">Latest status:</span>
        <StatusBadge status={status} />
      </div>

      <div className="text-slate-500 font-mono text-[10.5px] break-all">{item.benchmarkFixture}</div>

      <button
        type="button"
        data-testid={`load-benchmark-${item.id}`}
        className="ws-btn ws-btn-primary mt-auto w-full"
        onClick={() => {
          if (item.loadTargetSubTab) useExtendedStore.getState().setActiveSubTab(item.loadTargetSubTab);
          loadBenchmarkMock(item);
        }}
      >
        <Play size={12} aria-hidden="true" />
        <span>{item.launchMode === 'fixture' ? 'Run benchmark fixture' : 'Load Benchmark Mock'}</span>
      </button>
    </div>
  );
}

export function BenchmarksValidationTab() {
  const currentBenchmarkMock = useAppStore((state) => state.currentBenchmarkMock);
  const latestStatus = engineeringMockCatalog.reduce(
    (acc, item) => ({ ...acc, [item.id]: item.latestStatus }),
    {},
  );
  return (
    <div data-testid="benchmarks-validation-tab" className="ws-page custom-scrollbar">
      <div className="max-w-6xl space-y-5">
        <div className="border-b border-slate-800 pb-3">
          <h2 className="m-0 text-lg font-bold text-slate-100 flex items-center gap-2">
            <CheckSquare size={18} className="text-sky-400" aria-hidden="true" />
            <span>Benchmarks / Validation</span>
          </h2>
          <p className="m-0 mt-1 text-xs text-slate-300">
            The tab summary is recorded evidence, not a live qualification. Run the individual fixtures below to evaluate the current solver.
          </p>
        </div>

        <QualificationOverview />

        {currentBenchmarkMock && (
          <div
            data-testid="current-benchmark-mock"
            className="rounded-lg bg-amber-950/60 border border-amber-500/70 text-amber-100 px-3.5 py-2.5 text-xs"
          >
            Current benchmark mock: <b>{currentBenchmarkMock.id}</b> from {currentBenchmarkMock.benchmarkFixture}
          </div>
        )}

        {currentBenchmarkMock?.launchMode === 'fixture' && (
          <BenchmarkFixturePanel mock={currentBenchmarkMock} />
        )}

        {mockGroups.map((group) => {
          const items = engineeringMockCatalog.filter(group.match);
          return (
            <section key={group.title} className="space-y-3">
              <h3 className="m-0 text-sm font-bold text-slate-200">{group.title}</h3>
              <div className="grid grid-cols-[repeat(auto-fit,minmax(280px,1fr))] gap-3.5">
                {items.map((item) => (
                  <MockCard key={item.id} item={item} latestStatus={latestStatus} />
                ))}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
