import { sharedElbowPlan as planElbows } from './view/elbowGeometry.js';
import React from 'react';
import { Sliders, X } from 'lucide-react';
import { useAnalysisStore } from './AnalysisStore';
import { useAppStore } from '../store/appStore';
import { StatusBadge } from '../ui';
import Field from './InspectorField.jsx';
import AnchorMovementEditor from './AnchorMovementEditor.jsx';
import SupportEditor from './SupportEditor.jsx';
import NozzlePanel from './NozzlePanel.jsx';
import NodeFrameResult from './NodeFrameResult.jsx';

/** The selected node: support editor, anchor movement and nozzle, results. Split out of ComponentPanel.jsx (S4a). */
export default function NodeInspector() {
  const selectedNodeId = useAnalysisStore((s) => s.selectedNodeId);
  const nodes = useAnalysisStore((s) => s.nodes);
  const nodeResults = useAnalysisStore((s) => s.nodeResults);
  const clearSelection = useAnalysisStore((s) => s.clearSelection);
  const isSI = useAppStore((s) => s.engineeringDefaults.projectUnitSystem === 'metric');
  const segments=useAnalysisStore(s=>s.segments),loadCases=useAnalysisStore(s=>s.loadCases),verticalAxis=useAnalysisStore(s=>s.verticalAxis);
  const elbowPlan=React.useMemo(()=>planElbows({nodes,segments,loadCases,verticalAxis}),[nodes,segments,loadCases,verticalAxis]);
  const arc=elbowPlan.arcs.find(a=>a.corner===selectedNodeId),sharp=elbowPlan.sharp.find(a=>a.corner===selectedNodeId);
  const n = nodes[selectedNodeId];
  if (!n) return null;
  const res = nodeResults.find((r) => r.nodeId === selectedNodeId);

  return (
    <div className="ws-card" data-testid="3d-simplified-properties-panel">
      <div className="ws-card-header">
        <span className="flex items-center gap-1.5">
          <Sliders size={13} className="text-sky-400" aria-hidden="true" />
          <span>Node Properties</span>
        </span>
        <button
          type="button"
          onClick={clearSelection}
          title="Clear selection"
          className="ws-btn ws-btn-sm ws-btn-ghost p-1"
        >
          <X size={12} aria-hidden="true" />
        </button>
      </div>
      <div className="p-3 space-y-2 text-xs">
        <Field label="Node ID" value={selectedNodeId} />
        <Field label="Type" value={n.type} />
        <Field label="Position (mm)" value={`[${n.pos.map((p) => (p || 0).toFixed(1)).join(', ')}]`} />

        {arc&&<p className="text-xs text-slate-300">Elbow: R {arc.R_mm.toFixed(1)} mm, {(arc.angleRad*180/Math.PI).toFixed(1)}°. {arc.solverReason?`Display only: ${arc.solverReason}.`:'Drawn as arc; PCD arc mode uses an arc.'} Other methods use sharp corner with SIF and k.</p>}
        {sharp&&<p className="text-xs text-amber-300">Sharp corner: {sharp.reason}</p>}
        <SupportEditor nodeId={selectedNodeId} node={n} isSI={isSI} />

        {n.type === 'anchor' && <AnchorMovementEditor nodeId={selectedNodeId} node={n} isSI={isSI} />}

        {n.type === 'anchor' && <NozzlePanel nodeId={selectedNodeId} node={n} isSI={isSI} />}

        <NodeFrameResult nodeId={selectedNodeId} />

        {res && (
          <div className="pt-2 border-t border-slate-800 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-slate-300">Analysis Result</span>
              <StatusBadge status={res.result || 'UNKNOWN'} />
            </div>
            <Field label="Combined Stress SE" value={(res.SE_psi || 0).toFixed(0)} unit="psi" />
            <Field label="Allowable SA" value={(res.SA_psi || 0).toFixed(0)} unit="psi" />
            <Field label="Ratio" value={(res.ratio || 0).toFixed(3)} />
          </div>
        )}
      </div>
    </div>
  );
}
