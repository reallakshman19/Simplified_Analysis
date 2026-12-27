/**
 * Per-tab qualification evidence pill and expandable detail popover.
 *
 * Functionality: makes generated qualification status and evidence access
 * visible inside every tab without stealing a full-width header strip.
 * Inputs: active tab identifier.
 * Output: compact top-bar status pill with expandable evidence summary and QA link.
 * Fallback: missing results display Not Run through the badge component.
 */

import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, ExternalLink, ShieldCheck } from 'lucide-react';
import { useAppStore } from '../store/appStore';
import { VERSION_STRING } from '../config/version';
import { TabQualificationBadge } from './TabQualificationBadge';
import { tabBenchmarkSuite } from './tabBenchmarkSnapshot';

export function TabQualificationBanner({ tabId }) {
  const setActiveTab = useAppStore((state) => state.setActiveTab);
  const [popoverOpen, setPopoverOpen] = useState(false);
  const containerRef = useRef(null);
  const tabSummary = tabBenchmarkSuite.tabs.find((tab) => tab.tabId === tabId);
  const caseCount = tabSummary?.caseIds?.length || 0;

  useEffect(() => {
    if (!popoverOpen) return undefined;
    const handlePointerDown = (event) => {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setPopoverOpen(false);
      }
    };
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') setPopoverOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [popoverOpen]);

  return (
    <div
      ref={containerRef}
      data-testid="tab-qualification-banner"
      className="relative flex items-center gap-1.5 px-2 py-1 rounded-md bg-slate-900/95 border border-slate-700/90 shrink-0"
    >
      <TabQualificationBadge compact={false} tabId={tabId} />

      <button
        type="button"
        aria-expanded={popoverOpen}
        aria-label={`Recorded tab benchmark details: ${caseCount} required evidence case${caseCount === 1 ? '' : 's'}`}
        title="Recorded software benchmark (not a live model test)"
        onClick={() => setPopoverOpen((open) => !open)}
        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] font-medium text-slate-300 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
      >
        <span className="font-mono">{caseCount}c</span>
        <ChevronDown size={12} className={`transition-transform ${popoverOpen ? 'rotate-180' : ''}`} />
      </button>

      {tabId !== 'benchmarks' && (
        <button
          data-testid="open-tab-qualification-evidence"
          onClick={() => {
            setPopoverOpen(false);
            setActiveTab('benchmarks');
          }}
          title="View recorded qualification evidence in QA tab"
          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] font-semibold text-sky-300 hover:text-sky-200 hover:bg-sky-950/70 border border-sky-500/30 transition-colors cursor-pointer whitespace-nowrap"
          type="button"
        >
          <span>Evidence</span>
          <ExternalLink size={11} aria-hidden="true" />
        </button>
      )}

      {popoverOpen && (
        <div
          role="dialog"
          aria-label="Tab qualification evidence summary"
          className="absolute right-0 top-[calc(100%+8px)] w-80 rounded-lg bg-slate-900 border border-slate-700 p-3 z-50 text-xs text-slate-200"
          style={{ boxShadow: 'var(--ws-shadow-popover)' }}
        >
          <div className="flex items-center justify-between gap-2 pb-2 mb-2 border-b border-slate-800">
            <div className="flex items-center gap-1.5 font-semibold text-slate-100">
              <ShieldCheck size={14} className="text-sky-400" />
              <span>Software Benchmark Evidence</span>
            </div>
            <span className="font-mono text-[10px] text-slate-400">{VERSION_STRING}</span>
          </div>
          <p className="m-0 mb-2 text-[11px] text-slate-300 leading-relaxed">
            Recorded software benchmark (not a live model test):{' '}
            <strong className="text-slate-100">
              {caseCount} required evidence case{caseCount === 1 ? '' : 's'}
            </strong>
            .
          </p>
          <p className="m-0 mb-2 text-[11px] text-amber-200">
            Software QA only. It does not qualify the current model, override HOLD or approve an engineering release.
          </p>
          {tabSummary?.caseIds?.length > 0 && (
            <div className="mb-2 flex flex-wrap gap-1">
              {tabSummary.caseIds.map((caseId) => (
                <span
                  key={caseId}
                  className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-950 border border-slate-800 text-slate-300"
                >
                  {caseId}
                </span>
              ))}
            </div>
          )}
          <div className="text-[10px] font-mono text-slate-400 truncate" title={tabBenchmarkSuite.semanticHash}>
            Hash: {tabBenchmarkSuite.semanticHash}
          </div>
        </div>
      )}
    </div>
  );
}
