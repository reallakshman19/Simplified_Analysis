import React from 'react';
import { Sliders } from 'lucide-react';
import { useAnalysisStore } from './AnalysisStore';
import SegmentInspector from './SegmentInspector.jsx';
import NodeInspector from './NodeInspector.jsx';

/** The properties inspector in the dock: the selected segment(s) or node, else a hint. */
export const ComponentPanel = () => {
  const hasSegments = useAnalysisStore((s) => s.selectedSegmentIds.size > 0);
  const selectedNodeId = useAnalysisStore((s) => s.selectedNodeId);
  if (hasSegments) return <SegmentInspector />;
  if (selectedNodeId) return <NodeInspector />;

  return (
    <div className="ws-card" data-testid="3d-simplified-properties-panel">
      <div className="ws-card-header">
        <span className="flex items-center gap-1.5">
          <Sliders size={13} className="text-slate-400" aria-hidden="true" />
          <span>Properties Inspector</span>
        </span>
      </div>
      <div className="p-3 text-xs text-slate-400">
        Select a segment or node in the 3D viewport or results table to inspect and edit properties.
      </div>
    </div>
  );
};
