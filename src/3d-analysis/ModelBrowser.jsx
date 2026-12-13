import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, Crosshair, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { useAnalysisStore } from './AnalysisStore';
import { supportKind } from './model/supportPresets.js';
import { uxmlSourceKinds } from '../core/geometry/adapters/uxmlSupportEvidence.js';
import { stagedSupportName } from '../sketcher/adapters/stagedSupportRecognition.js';
import { componentShape } from './view/modelAppearance.js';

const PAGE_SIZES = [50, 100, 250];

function BrowserGroup({ title, rows, total, pageSize, kind, selected, filter, onSelect }) {
  const [expanded, setExpanded] = useState(true);
  const [page, setPage] = useState(0);
  const lastPage = Math.max(0, Math.ceil(rows.length / pageSize) - 1);
  const currentPage = Math.min(page, lastPage);
  const firstRow = currentPage * pageSize;
  const count = filter ? `${rows.length} of ${total}` : total;
  return (
    <section className={expanded ? 'flex flex-1 min-h-0 flex-col' : 'shrink-0'}
      data-testid={`3d-simplified-browser-section-${kind === 'node' ? 'nodes' : 'pipes'}`}>
      <div className="shrink-0 bg-slate-800">
        <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}
          className="flex w-full items-center gap-1.5 px-2 py-1.5 text-left text-xs text-slate-100 hover:bg-slate-700">
          {expanded ? <ChevronDown size={12} aria-hidden="true" /> : <ChevronRight size={12} aria-hidden="true" />}
          {title} ({count})
        </button>
        {expanded && lastPage > 0 && (
          <div className="flex items-center justify-between px-2 py-1 text-xs text-slate-300">
            <button type="button" aria-label={`Previous ${title.toLowerCase()} page`} disabled={currentPage === 0}
              onClick={() => setPage(currentPage - 1)} className="ws-btn ws-btn-sm"><ChevronLeft size={12} aria-hidden="true" /></button>
            <span>{firstRow + 1}–{Math.min(firstRow + pageSize, rows.length)} of {rows.length}</span>
            <button type="button" aria-label={`Next ${title.toLowerCase()} page`} disabled={currentPage === lastPage}
              onClick={() => setPage(currentPage + 1)} className="ws-btn ws-btn-sm"><ChevronRight size={12} aria-hidden="true" /></button>
          </div>
        )}
      </div>
      {expanded && <div className="min-h-0 overflow-y-auto">
        <ul className="m-0 list-none p-0">
          {rows.slice(firstRow, firstRow + pageSize).map((row) => (
            <li key={row.id}>
              <button type="button" data-testid={`3d-simplified-browser-row-${kind}-${row.id}`}
                aria-pressed={selected(row.id)} title={row.label}
                className={`block w-full truncate px-3 py-1.5 text-left text-xs hover:bg-slate-700 ${selected(row.id) ? 'bg-sky-900/60 text-sky-100' : 'text-slate-300'}`}
                onClick={(event) => onSelect(row.id, kind, event.ctrlKey || event.metaKey || event.shiftKey)}
                onDoubleClick={() => onSelect(row.id, kind, false, true)}>
                {row.label}
              </button>
            </li>
          ))}
        </ul>
        {rows.length === 0 && <p className="m-0 px-3 py-2 text-xs text-slate-400">{filter ? 'No matches' : `No ${title.toLowerCase()}`}</p>}
      </div>}
    </section>
  );
}

export function ModelBrowser({ onInspect }) {
  const nodes = useAnalysisStore((state) => state.nodes);
  const segments = useAnalysisStore((state) => state.segments);
  const selectedNodeId = useAnalysisStore((state) => state.selectedNodeId);
  const selectedSegmentIds = useAnalysisStore((state) => state.selectedSegmentIds);
  const [collapsed, setCollapsed] = useState(false);
  const [search, setSearch] = useState('');
  const [pageSize, setPageSize] = useState(100);
  const filter = search.trim().toLowerCase();
  const nodeRows = useMemo(() => Object.entries(nodes).map(([id, node]) => {
    const name = node.label && node.label !== id ? `${id} · ${node.label}` : id;
    const assigned = supportKind(node.supportType || node.type);
    const type = assigned || node.type || 'node';
    const source = [...new Set((node.rawProperties?.sketcherSourceMeta?.sourceSupportEvidence || []).filter(e => e.classification).map(e => stagedSupportName(e.classification.kind)))];
    source.push(...uxmlSourceKinds(node.meta?.uxmlSupportRecords || node.rawProperties?.sketcherSourceMeta?.uxmlSupportRecords));
    if (source.length) return { id, label: `${name} · ${source.join(' / ')} (source)${assigned ? ` · ${assigned} assigned` : ''}` };
    return { id, label: `${name} · ${type}` };
  }), [nodes]);
  const segmentRows = useMemo(() => segments.map((segment) => ({
    id: segment.id,
    label: `${segment.id} · ${segment.startNode} → ${segment.endNode} · ${componentShape(segment.compType) || 'PIPE'}`,
    material: segment.material,
  })), [segments]);
  const matchingNodes = useMemo(() => filter ? nodeRows.filter(({ label }) => label.toLowerCase().includes(filter)) : nodeRows, [nodeRows, filter]);
  const matchingSegments = useMemo(() => filter ? segmentRows.filter(({ label, material }) => `${label} ${material || ''}`.toLowerCase().includes(filter)) : segmentRows, [segmentRows, filter]);

  function select(id, kind, multi, zoom = false) {
    const { setSelectedNode, toggleSegmentSelection, setCameraViewMode } = useAnalysisStore.getState();
    if (kind === 'node') setSelectedNode(id);
    else toggleSegmentSelection(id, multi);
    if (zoom) setCameraViewMode('selected');
    onInspect?.();
  }

  return (
    <aside data-testid="3d-simplified-model-browser" aria-label="Model Browser"
      className={`flex min-h-0 shrink-0 flex-col border-r border-slate-700 bg-slate-900 ${collapsed ? 'w-10' : 'w-[clamp(10rem,15vw,17rem)]'}`}>
      <div className="flex items-center gap-2 p-2">
        <button type="button" data-testid="3d-simplified-browser-toggle" aria-expanded={!collapsed}
          aria-label={collapsed ? 'Show Model Browser' : 'Hide Model Browser'} title={collapsed ? 'Show Model Browser' : 'Hide Model Browser'}
          className="ws-btn ws-btn-sm px-1" onClick={() => setCollapsed(!collapsed)}>
          {collapsed ? <PanelLeftOpen size={14} aria-hidden="true" /> : <PanelLeftClose size={14} aria-hidden="true" />}
        </button>
        {!collapsed && <h3 className="m-0 text-xs font-semibold">Model Browser</h3>}
        {!collapsed && <button type="button" aria-label="Zoom to model selection" title="Zoom to model selection"
          disabled={!selectedNodeId && !selectedSegmentIds.size} className="ws-btn ws-btn-sm ml-auto px-1"
          onClick={() => useAnalysisStore.getState().setCameraViewMode('selected')}><Crosshair size={13} aria-hidden="true" /></button>}
      </div>
      {!collapsed && <>
        <input type="search" aria-label="Search model" data-testid="3d-simplified-browser-search" value={search}
          placeholder="Search" className="ws-input mx-2 mb-2 min-w-0" onChange={(event) => setSearch(event.target.value)} />
        <label className="mb-2 flex items-center gap-2 px-2 text-xs">Rows per group
          <select className="ws-select" aria-label="Model browser page size" value={pageSize} onChange={(event) => setPageSize(Number(event.target.value))}>
            {PAGE_SIZES.map((value) => <option key={value} value={value}>{value}</option>)}
          </select>
        </label>
        <div className="flex min-h-0 flex-1 flex-col">
          <BrowserGroup key={`nodes-${filter}-${pageSize}`} title="Nodes" rows={matchingNodes} total={nodeRows.length}
            kind="node" pageSize={pageSize} filter={filter} selected={(id) => id === selectedNodeId} onSelect={select} />
          <BrowserGroup key={`pipes-${filter}-${pageSize}`} title="Pieces" rows={matchingSegments} total={segmentRows.length}
            kind="pipe" pageSize={pageSize} filter={filter} selected={(id) => selectedSegmentIds.has(id)} onSelect={select} />
        </div>
      </>}
    </aside>
  );
}
