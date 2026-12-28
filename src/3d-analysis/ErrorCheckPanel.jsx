import { useDeferredValue, useId, useMemo, useState } from 'react';
import { AlertCircle, AlertTriangle, ArrowLeft, ChevronDown, ChevronRight, Download, Info, LocateFixed, Search } from 'lucide-react';
import { downloadTextFile } from '../core/pcfx/pcfxFileUtils.js';

const LEVELS = {
  error: { label: 'Errors', singular: 'Error', Icon: AlertCircle, tone: 'text-rose-300', border: 'border-rose-800/70' },
  warning: { label: 'Warnings', singular: 'Warning', Icon: AlertTriangle, tone: 'text-amber-300', border: 'border-amber-800/70' },
  info: { label: 'Information', singular: 'Information', Icon: Info, tone: 'text-sky-300', border: 'border-sky-800/70' },
};
const PAGE_SIZE = 40;
const EMPTY = [];
const number = (value) => (value ?? 0).toLocaleString();
const MODEL_STATS = [['nodes', 'Nodes'], ['members', 'Pieces'], ['systems', 'Connected systems'], ['activeRestraints', 'Active restraints']];

function matches(parts, query) {
  return parts.some(part => String(part ?? '').toLowerCase().includes(query));
}

function FindingGroup({ group, findings, query, onLocate, onParams }) {
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState({ query: null, index: 0 });
  const field = useId();
  const { tone, singular, Icon } = LEVELS[group.level] ?? { tone: 'text-slate-300', singular: 'Unclassified', Icon: Info };
  const pages = Math.ceil(findings.length / PAGE_SIZE);
  const current = Math.min(query === page.query ? page.index : 0, Math.max(0, pages - 1));
  const beginning = current * PAGE_SIZE;
  const goTo = index => setPage({ query, index });

  return (
    <article data-testid={`3d-calc-error-group-${group.code}`} data-level={group.level} className="ws-card">
      <button type="button" aria-expanded={open} aria-controls={field} onClick={() => setOpen(value => !value)}
        className="flex w-full items-start gap-2 px-3 py-2.5 text-left hover:bg-slate-800/70">
        {open ? <ChevronDown size={15} className="mt-0.5 shrink-0 text-slate-400" aria-hidden="true" /> : <ChevronRight size={15} className="mt-0.5 shrink-0 text-slate-400" aria-hidden="true" />}
        <Icon size={15} className={`mt-0.5 shrink-0 ${tone}`} aria-hidden="true" />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-slate-100">{group.title}</span>
          <span className="mt-0.5 block text-xs text-slate-400">{group.category} · {group.stage}</span>
        </span>
        <span className="shrink-0 text-right text-xs">
          <span className={`block font-semibold ${tone}`}>{singular}</span>
          <span className="text-slate-400">{findings.length < group.findings.length ? `${number(findings.length)} of ` : ''}{number(group.findings.length)} {group.findings.length === 1 ? 'finding' : 'findings'}</span>
        </span>
      </button>

      <div id={field} hidden={!open}>
        {open && <div className="space-y-2 border-t border-slate-800 px-3 py-2.5">
          {group.action && <p className="rounded border border-slate-700 bg-slate-900 px-3 py-2 text-xs leading-relaxed text-slate-200">{group.action}</p>}
          <p className="break-all text-xs text-slate-400">Finding code <code className="text-slate-300">{group.code}</code></p>
          {pages > 1 && <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300" aria-label="Finding pages">
            <button type="button" className="ws-btn ws-btn-sm" disabled={!current} onClick={() => goTo(current - 1)}>Previous findings</button>
            <span aria-live="polite">{number(beginning + 1)}–{number(Math.min(beginning + PAGE_SIZE, findings.length))} of {number(findings.length)}</span>
            <button type="button" className="ws-btn ws-btn-sm" disabled={current >= pages - 1} onClick={() => goTo(current + 1)}>Next findings</button>
          </div>}
          <ul className="m-0 divide-y divide-slate-800 p-0">
            {findings.slice(beginning, beginning + PAGE_SIZE).map(({ message, location, evidence,issue }, index) => (
              <li key={beginning + index} className="flex flex-wrap items-start gap-x-3 gap-y-1 py-2 text-xs">
                <div className="min-w-0 flex-1 basis-56 break-words leading-relaxed text-slate-200">
                  <p>{message}</p>{issue&&<p data-testid="typed-issue-evidence" className="text-slate-400" data-severity={issue.severity} data-currency={issue.currency}>{issue.severity} · {issue.currency} · {issue.scope} · revision {issue.revision??'unbound'} · method {issue.method??'unbound'} · case {issue.caseId??'unbound'} · {issue.owner}</p>}
                  {issue?.repair&&<p className="text-slate-400" data-testid="issue-repair-guidance">{issue.repair.mode.replaceAll('_',' ')} · {issue.repair.instruction}</p>}
                  {evidence && Object.keys(evidence).length > 0 && <details className="mt-1.5 text-slate-400">
                    <summary className="w-fit cursor-pointer hover:text-slate-100">Evidence</summary>
                    <pre className="mt-1 max-h-44 overflow-auto rounded bg-slate-950 p-2 text-[11px] text-slate-300">{JSON.stringify(evidence, null, 2)}</pre>
                  </details>}
                </div>
                {location && onLocate && (!issue||issue.currency==="CURRENT") && <button type="button" className="ws-btn ws-btn-sm shrink-0 text-sky-200"
                  title={`Select and zoom to ${location.kind === 'node' ? 'node' : 'piece'} ${location.id}`}
                  onClick={() => onLocate(location)}><LocateFixed size={12} aria-hidden="true" /> Locate {location.id}</button>}
                {issue?.currency==="CURRENT"&&location&&onLocate&&issue.owner.startsWith('Calc ')&&issue.fields.filter(f=>f!=='loadCases.pressure').map(field=><button key={field} className="ws-btn ws-btn-sm" onClick={()=>onLocate({...location,field})}>Focus {field}</button>)}
                {issue?.currency==="CURRENT"&&issue.owner==="Calc Params"&&onParams&&<button className="ws-btn ws-btn-sm" onClick={()=>onParams(issue)}>Open Params {issue.field??''}</button>}
              </li>
            ))}
          </ul>
        </div>}
      </div>
    </article>
  );
}

function CheckBasis({ model, runStatus }) {
  const status = runStatus?.replaceAll('_', ' ').toLowerCase();
  return (
    <div className="border-b border-slate-700 bg-slate-950/50 px-4 py-2.5 text-xs">
      {model && <dl className="flex flex-wrap gap-x-5 gap-y-1 text-slate-300">
        {MODEL_STATS.map(([key, label]) => <div key={key} className="flex items-baseline gap-1.5">
          <dt>{label}</dt><dd className="font-mono font-semibold text-slate-100">{number(model[key])}</dd>
        </div>)}
      </dl>}
      <p className={`${model ? 'mt-1.5' : ''} text-slate-400`}>
        {status === 'running' ? 'Analysis is running. Solver findings appear here as they are available.'
          : !status || status === 'not run' ? 'Model checks run before solving. Use Run to check numerical stability and calculate results.'
            : <>Last analysis status <span className="font-semibold text-slate-300">{status[0].toUpperCase() + status.slice(1)}</span></>}
      </p>
    </div>
  );
}

export default function ErrorCheckPanel({ report, onLocate, onReturnToSketcher,onParams }) {
  const [severity, setSeverity] = useState('all');
  const [authority,setAuthority]=useState('all');
  const [category, setCategory] = useState('');
  const [search, setSearch] = useState('');
  const query = useDeferredValue(search.trim().toLowerCase());
  const groups = report?.groups ?? EMPTY;
  const totals = report?.totals ?? {};

  const categories = useMemo(() => [...new Set(groups.map(group => group.category))].sort(), [groups]);
  const activeCategory = categories.includes(category) ? category : '';
  const visible = useMemo(() => groups.flatMap(group => {
    if (severity !== 'all' && group.level !== severity) return [];
    if (activeCategory && group.category !== activeCategory) return [];
    const eligible=group.findings.filter(f=>authority==='all'||(authority==='HISTORICAL'||authority==='UNBOUND'?f.issue?.currency===authority:f.issue?.currency==='CURRENT'&&f.issue.severity===authority));
    if (!query || matches([group.code, group.title, group.category, group.stage, group.action], query)) return eligible.length?[{group,findings:eligible}]:[];
    const findings = eligible.filter(finding => matches([finding.message, finding.location?.id,finding.issue?.owner,...(finding.issue?.fields??[])], query));
    return findings.length ? [{ group, findings }] : [];
  }), [groups, severity, activeCategory, query,authority]);
  const shownFindings = visible.reduce((total, item) => total + item.findings.length, 0);
  const allFindings = (totals.error ?? 0) + (totals.warning ?? 0) + (totals.info ?? 0);

  function exportReport() {
    downloadTextFile('3d-calc-error-check.json', `${JSON.stringify(report, null, 2)}\n`, 'application/json');
  }

  return (
    <div className="text-slate-100">
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-700 px-4 py-2.5">
        <p className="min-w-40 flex-1 text-xs leading-relaxed text-slate-400">
          {[report?.scopeLabel, report?.calculationLabel, report?.supportMethodLabel].filter(Boolean).join(' · ') || '3D Calc model and analysis findings'}
        </p>
        {onReturnToSketcher && <button type="button" className="ws-btn ws-btn-sm" onClick={onReturnToSketcher}>
          <ArrowLeft size={13} aria-hidden="true" /> Return to Sketcher
        </button>}
        <button type="button" className="ws-btn ws-btn-sm" disabled={!report} onClick={exportReport}>
          <Download size={13} aria-hidden="true" /> Export JSON
        </button>
      </div>

      <CheckBasis model={report?.model} runStatus={report?.runStatus} />

      <div className="space-y-3 border-b border-slate-700 px-4 py-3">
        <div className="grid grid-cols-[repeat(auto-fit,minmax(128px,1fr))] gap-2" role="group" aria-label="Issue severity">
          <button type="button" aria-pressed={severity === 'all'} onClick={() => setSeverity('all')}
            className={`rounded border px-3 py-2 text-left hover:bg-slate-800 ${severity === 'all' ? 'border-sky-500 bg-slate-800' : 'border-slate-700 bg-slate-950'}`}>
            <span className="block text-xs font-medium text-slate-200">All findings</span>
            <span className="text-lg font-semibold tabular-nums">{number(allFindings)}</span>
          </button>
          {Object.entries(LEVELS).map(([level, { label, tone, border, Icon: _Icon }]) => (
            <button key={level} type="button" aria-pressed={severity === level} onClick={() => setSeverity(level)}
              className={`rounded border px-3 py-2 text-left hover:bg-slate-800 ${severity === level ? 'border-sky-500 bg-slate-800' : `${border} bg-slate-950`}`}>
              <span className={`flex items-center gap-1.5 text-xs font-medium ${tone}`}><_Icon size={13} aria-hidden="true" /> {label}</span>
              <span className={`text-lg font-semibold tabular-nums ${tone}`}>{number(totals[level])}</span>
            </button>
          ))}
        </div>
        <div className="text-xs text-slate-300" data-testid="calc-typed-issue-totals">Current authority: {report?.issueCounts?.BLOCK??0} BLOCK · {report?.issueCounts?.WARNING??0} WARNING · {report?.issueCounts?.INFO??0} INFO · {report?.issueCounts?.HISTORICAL??0} historical · {report?.issueCounts?.UNBOUND??0} unbound. Native counts above are retained; no finding implies engineering approval.</div>
        <div className="flex flex-wrap items-center gap-2">
          <select className="ws-select" aria-label="Issue authority severity" value={authority} onChange={e=>setAuthority(e.target.value)}>{['all','BLOCK','WARNING','INFO','HISTORICAL','UNBOUND'].map(x=><option key={x}>{x}</option>)}</select>
          <label className="flex min-w-40 flex-1 items-center gap-2 text-slate-400">
            <Search size={15} aria-hidden="true" />
            <input type="search" aria-label="Search findings" className="ws-input w-full"
              placeholder="Search by node, piece, message or code" value={search} onChange={event => setSearch(event.target.value)} />
          </label>
          <select aria-label="Issue category" className="ws-select max-w-full" value={activeCategory} onChange={event => setCategory(event.target.value)}>
            <option value="">All categories</option>
            {categories.map(value => <option key={value}>{value}</option>)}
          </select>
        </div>
      </div>

      <div className="px-4 py-3">
        <p data-testid="3d-calc-error-check-counts" role="status" className="mb-2 text-xs text-slate-400">
          {number(visible.length)} distinct {visible.length === 1 ? 'issue' : 'issues'} · {number(shownFindings)} {shownFindings === 1 ? 'finding' : 'findings'}
          {shownFindings < allFindings && ` shown of ${number(allFindings)}`}
        </p>
        {visible.length ? <div className="space-y-2">
          {visible.map(({ group, findings }) => <FindingGroup key={group.key} group={group} findings={findings} query={query} onLocate={onLocate} onParams={onParams} />)}
        </div> : <p className="rounded border border-slate-700 px-3 py-4 text-sm text-slate-300">
          {!report ? 'Load a model to check it.' : allFindings ? 'No findings match the current filters.' : 'The current model check found no issues.'}
        </p>}
      </div>
    </div>
  );
}
