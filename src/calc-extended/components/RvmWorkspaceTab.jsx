/**
 * Functionality: React workspace shell for receiving 3D_Viewer selected-geometry
 * packages from file input, pending browser storage, or postMessage handoff.
 * Parameters: current Zustand workspace store actions/state. Outputs: imported
 * package summary, object table, diagnostics, and isolated cloned workspace data.
 * Fallback: import errors are shown in the workspace status line.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Download, Inbox, Trash2, Upload } from 'lucide-react';
import { useRvmWorkspaceStore } from '../store/useRvmWorkspaceStore';
import {
  PENDING_WORKSPACE_PACKAGE_STORAGE_KEY,
  RVM_SELECTED_GEOMETRY_POST_MESSAGE_TYPE,
  RVM_SELECTED_GEOMETRY_WORKSPACE_PACKAGE_SCHEMA,
  workspaceObjectRows,
} from '../workspace/rvmSelectedGeometryWorkspace';
import { StatusBadge } from '../../ui';

export default function RvmWorkspaceTab() {
  const fileInputRef = useRef(null);
  const [statusMessage, setStatusMessage] = useState('Waiting for RVM workspace package.');
  const workspace = useRvmWorkspaceStore((state) => state.workspace);
  const summary = useRvmWorkspaceStore((state) => state.summary);
  const status = useRvmWorkspaceStore((state) => state.status);
  const lastError = useRvmWorkspaceStore((state) => state.lastError);
  const importWorkspacePackage = useRvmWorkspaceStore((state) => state.importWorkspacePackage);
  const setWorkspaceError = useRvmWorkspaceStore((state) => state.setWorkspaceError);
  const clearWorkspace = useRvmWorkspaceStore((state) => state.clearWorkspace);
  const objectRows = useMemo(() => workspaceObjectRows(workspace, 250), [workspace]);

  const importPackageWithStatus = useCallback(
    (packageJson, importSource) => {
      try {
        importWorkspacePackage(packageJson, importSource);
        setStatusMessage(`Imported RVM workspace package from ${importSource}.`);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        setWorkspaceError(message);
        setStatusMessage(message);
      }
    },
    [importWorkspacePackage, setWorkspaceError],
  );

  useEffect(() => {
    function handleMessage(event) {
      const data = event.data || {};
      if (data.type !== RVM_SELECTED_GEOMETRY_POST_MESSAGE_TYPE) return;
      const packageJson = data.packageJson || data.package || data.payload;
      importPackageWithStatus(packageJson, `postMessage:${event.origin || 'unknown'}`);
    }

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [importPackageWithStatus]);

  async function handleFileChange(event) {
    const file = event.target.files?.[0] || null;
    if (!file) return;
    try {
      const rawText = await file.text();
      const packageJson = JSON.parse(rawText);
      importWorkspacePackage(packageJson, `file:${file.name}`);
      setStatusMessage(`Imported ${file.name}.`);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setWorkspaceError(message);
      setStatusMessage(message);
    } finally {
      event.target.value = '';
    }
  }

  function importPendingPackage() {
    try {
      const packageJson = readPendingWorkspacePackage();
      importWorkspacePackage(packageJson, 'browser-storage:pending');
      setStatusMessage('Imported pending RVM workspace package.');
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setWorkspaceError(message);
      setStatusMessage(message);
    }
  }

  function exportWorkspaceSnapshot() {
    if (!workspace) return;
    const blob = new Blob([JSON.stringify(workspace, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${workspace.source?.sourceFileName || 'rvm'}_simplified_analysis_workspace.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function clearImportedWorkspace() {
    clearWorkspace();
    setStatusMessage('Workspace cleared.');
  }

  const effectiveStatus = lastError || statusMessage;

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[#020617] text-slate-200 overflow-hidden">
      <div className="ws-toolbar">
        <span className="text-xs font-bold text-slate-100 mr-2">RVM Workspace</span>
        <button type="button" className="ws-btn ws-btn-sm" onClick={() => fileInputRef.current?.click()}>
          <Upload size={13} aria-hidden="true" />
          <span>Import JSON</span>
        </button>
        <button type="button" className="ws-btn ws-btn-sm" onClick={importPendingPackage}>
          <Inbox size={13} aria-hidden="true" />
          <span>Pending</span>
        </button>
        <button type="button" className="ws-btn ws-btn-sm" onClick={exportWorkspaceSnapshot} disabled={!workspace}>
          <Download size={13} aria-hidden="true" />
          <span>Export</span>
        </button>
        <button type="button" className="ws-btn ws-btn-sm" onClick={clearImportedWorkspace}>
          <Trash2 size={13} className="text-red-400" aria-hidden="true" />
          <span>Clear</span>
        </button>
        <input ref={fileInputRef} type="file" accept=".json" className="hidden" onChange={handleFileChange} />
        <span
          className={`ml-auto max-w-[38%] truncate text-xs font-medium ${
            status === 'error' ? 'text-red-300' : 'text-sky-300'
          }`}
        >
          {effectiveStatus}
        </span>
      </div>

      <div className="flex-1 min-h-0 grid grid-cols-[280px_minmax(0,1fr)] overflow-hidden">
        <aside className="min-h-0 overflow-y-auto border-r border-slate-800 bg-[#0b1120] p-3 space-y-4 custom-scrollbar">
          <section className="space-y-2">
            <div className="text-[11px] font-bold text-sky-300 uppercase tracking-wider">Import Summary</div>
            <div className="grid grid-cols-2 gap-2">
              {metric('Objects', summary?.objects)}
              {metric('Pipes', summary?.pipes)}
              {metric('Supports', summary?.supports)}
              {metric('Branches', summary?.branches)}
              {metric('Resolved', summary?.resolved)}
              {metric('Conflicts', summary?.conflicts)}
            </div>
          </section>

          <section className="space-y-1">
            <div className="text-[11px] font-bold text-sky-300 uppercase tracking-wider mb-1.5">Source</div>
            {metaRow('Schema', workspace?.schema || RVM_SELECTED_GEOMETRY_WORKSPACE_PACKAGE_SCHEMA)}
            {metaRow('Model', workspace?.source?.sourceModelName || '-')}
            {metaRow('File', workspace?.source?.sourceFileName || '-')}
            {metaRow('Scope', workspace?.source?.scopeMode || '-')}
            {metaRow('Imported', workspace?.importedAt || '-')}
            {metaRow('Hash', workspace?.packageHash || '-')}
          </section>

          <section className="space-y-1">
            <div className="text-[11px] font-bold text-sky-300 uppercase tracking-wider mb-1.5">Diagnostics</div>
            {diagnosticRows(summary?.diagnostics)}
          </section>
        </aside>

        <main className="min-h-0 overflow-auto p-3 custom-scrollbar">
          {workspace ? (
            renderObjectTable(objectRows, summary?.objects || 0)
          ) : (
            <div className="ws-card p-6 text-slate-400 text-xs">No RVM workspace package imported.</div>
          )}
        </main>
      </div>
    </div>
  );
}

function readPendingWorkspacePackage() {
  const rawText =
    window.sessionStorage?.getItem(PENDING_WORKSPACE_PACKAGE_STORAGE_KEY) ||
    window.localStorage?.getItem(PENDING_WORKSPACE_PACKAGE_STORAGE_KEY) ||
    '';
  if (!rawText) throw new Error(`No pending package found at ${PENDING_WORKSPACE_PACKAGE_STORAGE_KEY}.`);
  return JSON.parse(rawText);
}

function metric(label, value) {
  return (
    <div key={label} className="ws-kpi">
      <span className="ws-kpi-label">{label}</span>
      <strong className="ws-kpi-value">{Number(value || 0)}</strong>
    </div>
  );
}

function metaRow(label, value) {
  return (
    <div key={label} className="grid grid-cols-[88px_minmax(0,1fr)] gap-2 items-start py-1.5 border-b border-slate-800/80 text-[11px]">
      <span className="text-slate-400">{label}</span>
      <span className="min-w-0 truncate font-mono text-slate-200" title={String(value || '-')}>
        {String(value || '-')}
      </span>
    </div>
  );
}

function diagnosticRows(diagnostics) {
  const rows = Array.isArray(diagnostics) ? diagnostics.slice(0, 8) : [];
  if (!rows.length) return <div className="text-xs text-slate-400 py-2">No diagnostics.</div>;
  return rows.map((row) => (
    <div
      key={row.objectId || row.objectName}
      className="grid grid-cols-[88px_minmax(0,1fr)] gap-2 items-start py-1.5 border-b border-slate-800/80 text-[11px]"
    >
      <span className="text-slate-400">{row.type || 'OBJECT'}</span>
      <span className="min-w-0 truncate text-slate-200" title={row.objectName || row.objectId || '-'}>
        {row.objectName || row.objectId || '-'}
      </span>
    </div>
  ));
}

function renderObjectTable(rows, totalCount) {
  return (
    <div className="ws-table-wrap">
      <table className="ws-table">
        <thead>
          <tr>
            <th className="ws-th">Status</th>
            <th className="ws-th">Type</th>
            <th className="ws-th">Name</th>
            <th className="ws-th">Line</th>
            <th className="ws-th">Class</th>
            <th className="ws-th">Source Path</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id || row.name}>
              <td className="ws-td">
                <StatusBadge
                  status={
                    row.status === 'resolved'
                      ? 'PASSED'
                      : row.status === 'conflict'
                        ? 'FAILED'
                        : row.status === 'review'
                          ? 'NOT_RUN'
                          : 'UNKNOWN'
                  }
                  label={row.status}
                />
              </td>
              <td className="ws-td">{row.type || '-'}</td>
              <td className="ws-td font-mono">{row.name || row.id || '-'}</td>
              <td className="ws-td font-mono">{row.lineNo || '-'}</td>
              <td className="ws-td font-mono">{row.pipingClass || '-'}</td>
              <td className="ws-td font-mono text-[11px]">{row.sourcePath || '-'}</td>
            </tr>
          ))}
          {totalCount > rows.length && (
            <tr>
              <td className="ws-td text-slate-400" colSpan={6}>
                Showing {rows.length} of {totalCount} objects.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
