import React, { useEffect } from 'react';
import { useAnalysisStore } from '../AnalysisStore';
import { acceptsCatalogRigid } from '../model/catalogRigid.js';
import { selectResult } from './meshInteraction.js';
import { SUPPORT_OPTIONS, supportOptionLabel } from './supportTool.js';
import { useViewOptions } from './viewOptions.js';

export function ContextMenu({ onRigids, onCatalogRigid }) {
  const context = useViewOptions(state => state.context);
  const close = useViewOptions(state => state.setContext);
  useEffect(() => {
    if (!context) return;
    const outside = event => {
      if (!event.target.closest('[data-testid="3d-simplified-context-menu"]')) close(null);
    };
    const wheel = () => close(null);
    window.addEventListener('pointerdown', outside, true);
    window.addEventListener('wheel', wheel, true);
    return () => {
      window.removeEventListener('pointerdown', outside, true);
      window.removeEventListener('wheel', wheel, true);
    };
  }, [context, close]);
  if (!context) return null;

  const { kind, id, point, x, y } = context;
  const pipe = kind === 'pipe';
  const state = useAnalysisStore.getState();
  const segment = pipe && state.segments.find(item => item.id === id);
  const rigid = segment?.rigid === true;
  const act = fn => {
    fn();
    close(null);
  };
  const split = type => state.splitSegmentAtPoint(id, { x: point[0], y: point[1], z: point[2] }, type);
  const applySupport = type => {
    if (pipe) split(type);
    else {
      state.setNodeSupport(id, { type });
      state.setSelectedNode(id);
    }
  };
  const editRigid = () => {
    if (!rigid) onCatalogRigid?.({ id, point });
    else if (state.setSegmentRigid(id, false)) {
      state.selectSegments([id]);
      onRigids?.();
    }
  };
  return (
    <div role="menu" data-testid="3d-simplified-context-menu"
      className="fixed z-50 rounded bg-slate-900 border border-slate-600 p-1 flex flex-col text-xs"
      style={{ left: Math.min(x, Math.max(0, window.innerWidth - 210)), top: Math.min(y, Math.max(0, window.innerHeight - 315)) }}>
      <button className="ws-btn" data-testid="3d-simplified-ctx-zoom" onClick={() => act(() => selectResult(id, pipe ? 'pipe' : 'node'))}>Zoom to</button>
      {SUPPORT_OPTIONS.map(type => <button key={type} disabled={pipe && !type} className="ws-btn"
        data-testid={`3d-simplified-ctx-support-${type || 'none'}`} onClick={() => act(() => applySupport(type))}>
        {type ? `Support: ${supportOptionLabel(type)}` : 'Remove support'}
      </button>)}
      {(rigid || acceptsCatalogRigid(segment)) && <button className="ws-btn" data-testid="3d-simplified-ctx-rigid"
        onClick={() => act(editRigid)}>{rigid ? 'Clear rigid assignment' : 'Add rigid…'}</button>}
      {pipe && <button className="ws-btn" data-testid="3d-simplified-ctx-split" onClick={() => act(() => split(''))}>Split pipe here</button>}
      <button className="ws-btn" data-testid="3d-simplified-ctx-sketcher"
        onClick={() => act(() => document.querySelector('[data-testid="3d-simplified-edit-in-sketcher"]')?.click())}>Edit in Sketcher</button>
    </div>
  );
}
