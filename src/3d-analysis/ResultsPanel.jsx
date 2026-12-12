import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { useAnalysisStore } from './AnalysisStore';
import CodeStressTable from './CodeStressTable.jsx';
import FlangeCheckTable from './FlangeCheckTable.jsx';
import { LumpedRouteResultPanel } from './LumpedRouteResultPanel';
import ModesPanel from './ModesPanel.jsx';
import SupportResults from './SupportResults.jsx';
import { isCodeStressMethod } from '../core/solvers/gc3d/calcMethods.js';

const SECTIONS = [
  ['stress', 'Stress'], ['support', 'Support loads'], ['movement', 'Movements'],
  ['flange', 'Flanges'], ['nozzle', 'Nozzles'], ['modes', 'Modes'],
];
const MOVEMENT_COLUMNS = [
  ['dx_mm', 'DX (mm)'], ['dy_mm', 'DY (mm)'], ['dz_mm', 'DZ (mm)'],
  ['rx_rad', 'RX (rad)'], ['ry_rad', 'RY (rad)'], ['rz_rad', 'RZ (rad)'],
];
const PAGE_SIZE = 50;

function MovementResults({ supportLoads }) {
  const [picked, setPicked] = useState('SUS');
  const [page, setPage] = useState(0);
  const cases = supportLoads?.loadCases?.cases;
  const activeCase = cases?.find(item => item.id === picked) ?? cases?.[0];
  const values = supportLoads?.pending ? null : activeCase?.nodeDisplacements ?? supportLoads?.frame?.nodeDisplacements;
  const entries = useMemo(() => Object.entries(values ?? {}), [values]);
  const pages = Math.ceil(entries.length / PAGE_SIZE);
  const current = Math.max(0, Math.min(page, pages - 1));
  const begin = current * PAGE_SIZE;

  return (
    <section className="ws-card" aria-label="Node movements">
      <div className="ws-card-header">Node movements</div>
      <div className="p-2 space-y-2 text-xs">
        {activeCase && <label className="flex items-center gap-2 text-slate-300">
          Case
          <select className="ws-select" value={activeCase.id} onChange={event => { setPicked(event.target.value); setPage(0); }}>
            {cases.map(item => <option key={item.id} value={item.id}>{item.label ?? item.id}</option>)}
          </select>
        </label>}
        {entries.length ? <>
          {pages > 1 && <div className="flex items-center gap-2 text-slate-300">
            <button type="button" className="ws-btn ws-btn-sm" disabled={current === 0} onClick={() => setPage(current - 1)}>Previous</button>
            <span>{begin + 1}–{Math.min(begin + PAGE_SIZE, entries.length)} of {entries.length}</span>
            <button type="button" className="ws-btn ws-btn-sm" disabled={current >= pages - 1} onClick={() => setPage(current + 1)}>Next</button>
          </div>}
          <div className="ws-table-wrap max-h-52">
            <table className="ws-table">
              <thead><tr><th className="ws-th">Node</th>{MOVEMENT_COLUMNS.map(([key, label]) => <th key={key} className="ws-th">{label}</th>)}</tr></thead>
              <tbody>{entries.slice(begin, begin + PAGE_SIZE).map(([id, movement]) => (
                <tr key={id}>
                  <td className="ws-td font-mono">
                    <button type="button" className="text-sky-300 hover:underline" onClick={() => useAnalysisStore.getState().setSelectedNode(id)}>{id}</button>
                  </td>
                  {MOVEMENT_COLUMNS.map(([key]) => <td key={key} className="ws-td font-mono">{Number.isFinite(movement[key]) ? Number(movement[key].toPrecision(6)) : '—'}</td>)}
                </tr>
              ))}</tbody>
            </table>
          </div>
        </> : <p className="text-slate-400">{supportLoads?.pending ? 'Calculating movements…' : 'No movements available. Run with a frame-based support method to calculate node movements.'}</p>}
      </div>
    </section>
  );
}

function NozzleResults() {
  const checks = useAnalysisStore(state => state.nozzleChecks);
  const select = useAnalysisStore(state => state.setSelectedNode);
  const ratio = value => Number.isFinite(value) ? value.toFixed(3) : '—';
  return (
    <section className="ws-card">
      <div className="ws-card-header">Nozzle checks</div>
      <div className="p-2 space-y-2 text-xs">
        {checks?.length ? <div className="ws-table-wrap max-h-52">
          <table className="ws-table">
            <thead><tr>{['Node', 'Status', 'MIST ratio', 'Vendor ratio', 'Load basis'].map(label => <th key={label} className="ws-th">{label}</th>)}</tr></thead>
            <tbody>{checks.map(check => <tr key={check.nodeId}>
              <td className="ws-td"><button type="button" className="text-sky-300 hover:underline" onClick={() => select(check.nodeId)}>{check.nodeId}</button></td>
              <td className="ws-td">{check.status}</td><td className="ws-td">{ratio(check.mist?.interactionRatio)}</td>
              <td className="ws-td">{ratio(check.vendor?.ratio)}</td><td className="ws-td">{check.loads?.basis}</td>
            </tr>)}</tbody>
          </table>
        </div> : <p className="text-slate-400">No nozzle check results. Configure a nozzle in an anchor’s properties and run 3D Calc.</p>}
      </div>
    </section>
  );
}

export default function ResultsPanel({ stressSection, jump }) {
  const supportLoads = useAnalysisStore(state => state.supportLoads);
  const calcMethod = useAnalysisStore(state => state.calcMethod);
  const hasFlangeResult = useAnalysisStore(state => Boolean(state.flangeChecks));
  const [open, setOpen] = useState(true);
  const [height, setHeight] = useState(240);
  const [active, setActive] = useState('stress');
  const body = useRef(null);
  const sections = useRef({});

  useEffect(() => {
    if (jump) { setOpen(true); setActive(jump.section); }
  }, [jump]);

  useEffect(() => {
    const container = body.current;
    const element = sections.current[active];
    if (open && container && element) {
      container.scrollTop += element.getBoundingClientRect().top - container.getBoundingClientRect().top;
    }
  }, [open, active, jump]);

  const content = {
    stress: <><LumpedRouteResultPanel />{stressSection}
      {!isCodeStressMethod(calcMethod) && <CodeStressTable code={supportLoads?.pending ? null : supportLoads?.loadCases?.code} />}</>,
    support: <SupportResults />,
    movement: <MovementResults supportLoads={supportLoads} />,
    flange: <section className="ws-card p-2">
      {hasFlangeResult ? <FlangeCheckTable /> : <p className="text-xs text-slate-400">No flange check results.</p>}
    </section>,
    nozzle: <NozzleResults />,
    modes: <ModesPanel />,
  };

  return (
    <section aria-label="3D Calc Results" data-testid="3d-calc-results" className="flex min-h-0 shrink-0 flex-col border-t border-slate-700 bg-slate-950"
      style={open ? { height, maxHeight: '52%' } : undefined}>
      <div className="flex shrink-0 flex-wrap items-center gap-1 px-2 py-1 bg-slate-900">
        <button type="button" aria-expanded={open} onClick={() => setOpen(value => !value)} className="ws-btn ws-btn-sm font-semibold">
          {open ? <ChevronDown size={13} /> : <ChevronRight size={13} />} Results
        </button>
        {SECTIONS.map(([id, label]) => <button key={id} type="button" className={`ws-btn ws-btn-sm ${open && active === id ? 'ws-btn-primary' : ''}`}
          aria-pressed={open && active === id} onClick={() => { setOpen(true); setActive(id); }}>{label}</button>)}
        {open && <label className="flex items-center gap-1.5 text-xs text-slate-400 sm:ml-auto">
          Height <input aria-label="Results panel height" type="range" min="130" max="480" step="10" value={height} onChange={event => setHeight(Number(event.target.value))} className="w-20" />
        </label>}
      </div>
      {open && <div ref={body} className="min-h-0 flex-1 overflow-auto px-2 space-y-2 pb-2">
        {SECTIONS.map(([id]) => (
          <div key={id} ref={element => { sections.current[id] = element; }} className="min-w-0" data-result-section={id}>
            {content[id]}
          </div>
        ))}
      </div>}
    </section>
  );
}
