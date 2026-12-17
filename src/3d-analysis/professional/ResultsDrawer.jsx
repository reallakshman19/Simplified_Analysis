
import React, { useEffect, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { coverageMessage } from '../advanced/windCoverage.js';
import FlangeCheckTable from '../FlangeCheckTable.jsx';
import ModesPanel from '../ModesPanel.jsx';
import { NozzleResults } from '../workspace/NozzleResults.jsx';
import { EquipmentLoads } from './EquipmentLoads.jsx';
import { SupportReactions } from './SupportReactions.jsx';
import { HangerResults } from './HangerResults.jsx';
import { NodalStressPanel } from './NodalStressPanel.jsx';
import { resultTabs } from '../workspace/navigation.js';
import { ResultTable } from '../workspace/ResultTable.jsx';
import { FloatingWindow } from '../workspace/FloatingWindow.jsx';
import { useProfessionalView } from './useProfessionalView.js';
import { columns, movementRows, supportRows, codeCategories, codeRows, sortedRows } from './resultRows.js';
import { tableCsv } from './csv.js';
import { selectResult } from '../view/meshInteraction.js';
import { downloadTextFile } from '../../core/pcfx/pcfxFileUtils.js';
import { supportKind } from '../model/supportPresets.js';
import { useViewOptions } from '../view/viewOptions.js';
import { pickStressCategory } from '../view/resultView.js';

const initialSort = { key: null, desc: false };

export function ResultsDrawer({ nav, open, setOpen, height, setHeight, model, onHangerLocate,
  workspace, floating, onPopOut, onDock }) {
  const [tab, setTab] = useState('movements');
  const [sort, setSort] = useState(initialSort);
  const [filter, setFilter] = useState('all');
  const category = useViewOptions(state => state.stressCategory);
  const setCategory = useViewOptions(state => state.setStressCategory);
  const [detail, setDetail] = useState(null);
  const { state, run, view } = useProfessionalView();
  const specialist = ['flanges', 'nozzles', 'equipment', 'modes'].includes(tab);

  function choose(next) {
    setTab(next);
    setSort(initialSort);
    setFilter('all');
    if (next !== 'supports') setDetail(value => value === 'reactions' || value === 'hangers' ? null : value);
  }

  useEffect(() => {
    if (!nav?.tab) return;
    choose(nav.tab);
    if (nav.category) setCategory(nav.category);
    if (nav.detail) setDetail(nav.detail);
  }, [nav, setCategory]);

  const code = run.current ? codeCategories(state.codeStress, view.supportLoads, state.calcMethod) : [];
  const picked = pickStressCategory(code, view.current?.id, category);
  const reported = tab === 'supports' && !view.supportLoads?.loadCases;
  const caseLabel = view.current?.id ?? 'Reported';
  const source = specialist ? []
    : tab === 'movements' ? movementRows(view.ds)
    : tab === 'supports' ? supportRows(view.supportLoads, view.current?.id, state.verticalAxis)
    : picked ? codeRows(code, picked.id) : [];
  const hasFixedDofs = tab === 'supports' && source.some(r => r.fixedDofs != null);
  let cols = columns[tab] ?? [];
  if (tab === 'supports') cols = cols.filter(([key]) =>
    (key !== 'reported' || reported) && (key !== 'fixedDofs' || hasFixedDofs));
  if (tab === 'stress' && source.some(r => r.coverage)) cols = [...cols, ['coverage', 'Wind coverage']];
  const rows = sortedRows(source, sort.key, sort.desc, filter);
  const sourceCase = tab === 'stress' ? picked?.id ?? 'none' : reported ? 'reported' : view.current?.id ?? 'reported';
  const supportStatus = state.viewSupportLoads?.pending ? 'Updating support loads…'
    : state.viewSupportLoads?.failed ? 'Support load run failed'
    : view.current?.contactConverged === false ? 'Contact did not converge'
    : view.supportAvailable ? 'Current · ' + view.supportLoads.methodId : 'Support loads unavailable for selected case';
  const provenance = tab === 'stress' ? (state.calcMethod === 'CODE_PCD' ? 'Stress method: B31.3 code stress' : 'Support-load code results')
    : tab === 'movements' ? (view.ds ? (view.movementSource ?? 'Movement source') + ' · ' + (view.current?.id ?? 'weight case') : 'Movement unavailable for selected case')
    : supportStatus;
  const coverage = run.current && coverageMessage(tab === 'stress' && state.calcMethod === 'CODE_PCD'
    ? state.codeStress?.windCoverage : view.supportLoads?.loadCases?.windCoverage);
  const toggleDetail = name => setDetail(current => current === name ? null : name);
  const hasHangers = Object.values(state.nodes).some(node => supportKind(node.supportType || node.type) === 'spring');

  return (
    <FloatingWindow workspace={workspace} open={floating} docked={!floating} onClose={onDock}
      id="calc3d-results-window" title="Results" closeLabel="Dock results" width={900} height={520}
      testId="3d-simplified-results-drawer" bodyClassName="@container flex flex-col"
      dockStyle={{ height: open ? height : 32, maxHeight: '55%' }}>
      <div className="flex shrink-0 items-center gap-2 px-2 py-1">
        {!floating && <button type="button" data-testid="3d-simplified-results-drawer-toggle" className="ws-btn ws-btn-sm"
          aria-expanded={open} onClick={() => setOpen(value => !value)}>
          {open ? '▾' : '▸'} Results
        </button>}
        <button type="button" hidden={floating} data-testid="3d-simplified-results-pop-out" className={floating ? 'hidden' : 'ws-btn ws-btn-sm'}
          title="Pop out results" aria-label="Pop out results" onClick={onPopOut}>
          <ExternalLink size={14} aria-hidden="true" />
        </button>
        {open && <>
          {!floating && <label className="text-xs">Height <input aria-label="Results dock height" type="range" min="180" max="480"
            value={height} onChange={event => setHeight(Number(event.target.value))} /></label>}
          {!specialist && <>
            <span className="text-xs text-slate-300">{rows.length} rows · SI engineering table</span>
            <button type="button" data-testid="3d-simplified-results-csv" className="ws-btn ws-btn-sm ml-auto" disabled={!rows.length}
              onClick={() => downloadTextFile('3d-calc-' + tab + '-' + sourceCase + '.csv', tableCsv(cols, rows), 'text/csv;charset=utf-8')}>CSV (SI)</button>
          </>}
        </>}
      </div>
      {open && <>
        <div className="flex shrink-0 gap-1 overflow-x-auto px-2 pb-1">
          {resultTabs.map(([id, label]) => (
            <button type="button" key={id} data-testid={'3d-simplified-results-tab-' + id}
              aria-pressed={id === tab} className={'ws-btn ws-btn-sm' + (id === tab ? ' ws-btn-primary' : '')}
              onClick={() => choose(id)}>{label}</button>
          ))}
        </div>
        <div className="flex shrink-0 items-center gap-1 overflow-x-auto whitespace-nowrap border-y border-slate-800 px-2 py-1 text-xs">
          {tab === 'supports' && (
            <button type="button" className={'ws-btn ws-btn-sm' + (detail === 'reactions' ? ' ws-btn-primary' : '')}
              aria-expanded={detail === 'reactions'} aria-controls={detail === 'reactions' ? 'calc3d-support-reactions' : undefined}
              onClick={() => toggleDetail('reactions')}>Support Reactions</button>
          )}
          {tab === 'supports' && hasHangers && <button type="button" className={'ws-btn ws-btn-sm' + (detail === 'hangers' ? ' ws-btn-primary' : '')}
            aria-expanded={detail === 'hangers'} aria-controls={detail === 'hangers' ? 'calc3d-hanger-results' : undefined}
            onClick={() => toggleDetail('hangers')}>Hangers</button>}
          <button type="button" className={'ws-btn ws-btn-sm' + (detail === 'summary' ? ' ws-btn-primary' : '')}
            aria-expanded={detail === 'summary'} aria-controls={detail === 'summary' ? 'calc3d-nodal-stress' : undefined}
            onClick={() => toggleDetail('summary')}>Nodal Stress Summary</button>
          {tab === 'stress' && picked && (
            <label>Code category <select aria-label="Code category" className="ws-select" value={picked.id}
              onChange={event => setCategory(event.target.value)}>{code.map(c => <option key={c.id}>{c.id}</option>)}</select></label>
          )}
          {tab === 'stress' && picked?.id === 'EXP' && <span>OPE − SUS</span>}
          {tab === 'stress' && category && picked && picked.id !== category && (
            <span role="status" data-testid="3d-simplified-category-fallback" className="text-amber-300">Requested {category} unavailable; showing {picked.id}.</span>
          )}
          {!specialist && tab !== 'stress' && <span>{reported ? 'Weight-only support loads' : `${caseLabel} (toolbar)`}</span>}
          {!specialist && tab !== 'movements' && (
            <label>Filter <select aria-label="Result filter" className="ws-select" value={filter} onChange={event => setFilter(event.target.value)}>
              <option value="all">All</option>
              {tab === 'stress' ? <option value="ratio">Ratio ≥ 0.8</option> : <option value="lifted">Lifted off</option>}
            </select></label>
          )}
          {!specialist && <span className="text-slate-400">{run.current ? provenance : run.text}</span>}
          {coverage && <span className="text-amber-300">{coverage}</span>}
          {state.loadCases?.includeFriction === false && <span className="text-amber-300">Friction off</span>}
        </div>
        {tab === 'stress' && detail !== 'summary' && (state.codeStress?.ratioBasis || view.supportLoads?.loadCases?.ratioBasis) && (
          <p className="px-2 py-1 text-xs text-amber-300">{state.codeStress?.ratioBasis || view.supportLoads.loadCases.ratioBasis}</p>
        )}
        <div className="flex flex-1 min-h-0 flex-col @min-[620px]:flex-row">
          <div className="flex flex-1 min-w-0 min-h-0 flex-col">
            {specialist ? (
              <div className="flex-1 min-h-0 overflow-auto p-2">
                {tab === 'flanges' ? (run.current ? <FlangeCheckTable /> : <p className="text-xs">No current flange results.</p>)
                  : tab === 'nozzles' ? <NozzleResults checks={state.nozzleChecks} current={run.current} selectedNodeId={state.selectedNodeId} />
                  : tab === 'equipment' ? <EquipmentLoads state={state} run={run} activeCase={view.current?.id} nav={nav} /> : <ModesPanel />}
              </div>
            ) : <ResultTable tab={tab} rows={rows} cols={cols} sort={sort} setSort={setSort} state={state} onLocate={selectResult} />}
          </div>
          {detail && (detail !== 'hangers' || hasHangers) && (
            <div className="order-first flex-1 min-w-0 min-h-0 overflow-auto border-b border-slate-700 bg-slate-950/40
              @min-[620px]:order-none @min-[620px]:w-[46%] @min-[620px]:flex-none @min-[620px]:border-b-0 @min-[620px]:border-l">
              {detail === 'reactions'
                ? <SupportReactions model={model} state={state} current={run.current} />
                : detail === 'hangers' ? <HangerResults state={state} current={run.current} onLocate={onHangerLocate} />
                : <NodalStressPanel state={state} current={run.current} supportLoads={view.supportLoads} />}
            </div>
          )}
        </div>
      </>}
    </FloatingWindow>
  );
}
