import React from 'react';
import { SampleTool } from '../benchmarking/samples/SampleTool.jsx';
import { useAppStore } from '../store/appStore';
import { Layers, Activity, Settings, Table, PenTool, Home, FileText, CheckSquare, Wrench } from 'lucide-react';
import { VERSION_STRING } from '../config/version';
import { uiTabs } from '../config/uiTabs';
import { TabQualificationBadge } from '../benchmarking/TabQualificationBadge';
import { TabQualificationBanner } from '../benchmarking/TabQualificationBanner';

const TAB_ICONS = Object.freeze({
  activity: Activity,
  'check-square': CheckSquare,
  'file-text': FileText,
  home: Home,
  layers: Layers,
  'pen-tool': PenTool,
  settings: Settings,
  table: Table,
  wrench: Wrench,
});

const UTILITY_TAB_IDS = new Set(['benchmarks', 'settings', 'diagnostics']);

export const TopNav = ({ activeTab: resolvedActiveTab, isoPreviewEnabled = false, isoPreview = false, setIsoPreview = () => {} }) => {
  const { activeTab: storedActiveTab, setActiveTab } = useAppStore();
  const activeTab = resolvedActiveTab || storedActiveTab;

  return (
    <header
      className="flex items-center h-[46px] shrink-0 bg-[#0b1120] border-b border-slate-800 px-2 gap-1.5 select-none z-40"
    >
      {/* Product Emblem */}
      <div
        title={`${VERSION_STRING} — Simplified Analysis Workstation`}
        className="flex items-center gap-1.5 pr-1 font-bold text-[13px] tracking-tight text-slate-100 whitespace-nowrap shrink-0"
      >
        <div className="w-6 h-6 rounded bg-blue-600 border border-blue-400/50 flex items-center justify-center text-white text-[11px] font-extrabold shadow-sm">
          3D
        </div>
        <span className="hidden sm:inline">Calc Suite</span>
      </div>

      <div className="w-px h-5 bg-slate-700/80 shrink-0" aria-hidden="true" />

      {/* Authoritative 9-Tab Navigation Strip */}
      <nav
        aria-label="Primary navigation"
        className="flex items-center flex-1 min-w-0 h-full gap-0.5 overflow-x-auto overflow-y-hidden"
      >
        {uiTabs.map((item) => {
          const isActive = !isoPreview && activeTab === item.id;
          const isUtility = UTILITY_TAB_IDS.has(item.id);
          const Icon = TAB_ICONS[item.iconId];

          return (
            <React.Fragment key={item.id}>
              {item.id === 'benchmarks' && (
                <div className="w-px h-5 bg-slate-700/70 mx-0.5 shrink-0" aria-hidden="true" />
              )}
              <button
                type="button"
                data-testid={`nav-tab-${item.id}`}
                title={item.title}
                aria-current={isActive ? 'page' : undefined}
                onClick={() => { setIsoPreview(false); setActiveTab(item.id); }}
                className={[
                  'relative flex items-center gap-1 h-full shrink-0 whitespace-nowrap cursor-pointer border-0 border-b-2 transition-colors',
                  isUtility ? 'px-1.5 2xl:px-2.5 text-[12px]' : 'px-1.5 2xl:px-3 text-[12px] 2xl:text-[13px]',
                  isActive
                    ? 'bg-slate-800/70 text-sky-400 border-b-blue-500 font-semibold'
                    : isUtility
                      ? 'bg-transparent text-slate-400 hover:text-slate-100 hover:bg-slate-800/40 border-b-transparent font-medium'
                      : 'bg-transparent text-slate-300 hover:text-white hover:bg-slate-800/40 border-b-transparent font-medium',
                ].join(' ')}
              >
                <Icon size={13} className="shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
                <TabQualificationBadge compact tabId={item.id} />
              </button>
            </React.Fragment>
          );
        })}
        {isoPreviewEnabled && <button type="button" data-testid="nav-tab-iso-draw-preview"
          className="h-full shrink-0 whitespace-nowrap px-2 text-xs text-amber-200 border-b-2 border-amber-500/50"
          aria-current={isoPreview ? 'page' : undefined} onClick={() => setIsoPreview(true)}>
          3D Iso Draw · Preview
        </button>}
      </nav>

      {/* Right Utility Cluster: Qualification Pill + Version on Wide Viewports */}
      <div className="relative flex items-center gap-1 shrink-0 min-w-0 max-w-[55%]">
        {!isoPreview && <SampleTool />}
        {!isoPreview && <div className="hidden xl:block min-w-0"><TabQualificationBanner tabId={activeTab} /></div>}
        <span
          title={VERSION_STRING}
          className="hidden 2xl:inline-block font-mono text-[10.5px] text-slate-400 whitespace-nowrap"
        >
          {VERSION_STRING}
        </span>
      </div>
    </header>
  );
};
