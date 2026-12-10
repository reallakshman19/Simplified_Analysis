import React, { useMemo } from 'react';
import { Line } from '@react-three/drei';
import { Waves } from 'lucide-react';
import { useAnalysisStore } from './AnalysisStore';
import { useAppStore } from '../store/appStore';
import { useViewOptions } from './view/viewOptions.js';
import { autoScale, deflectedPoints, largestMovement } from './view/deflectedShape.js';

/** Node movements of the frame's weight case, when the chosen support-load method is a frame. */
function useFrameMovement() {
  const supportLoads = useAppStore((s) => s.activeReportContext?.result?.supportLoads);
  const nodes = useAnalysisStore((s) => s.nodes);
  return useMemo(() => {
    const displacements = supportLoads?.pending ? null : supportLoads?.frame?.nodeDisplacements;
    if (!displacements || !Object.keys(displacements).length) return null;
    const scale = autoScale(Object.values(nodes).map((n) => n.pos), displacements);
    return scale ? { displacements, scale, largest_mm: largestMovement(displacements) } : null;
  }, [supportLoads, nodes]);
}

/** HUD button: show or hide the deflected shape, with its scale. */
export function DeflectedShapeToggle() {
  const movement = useFrameMovement();
  const show = useViewOptions((s) => s.showDeflected);
  const toggle = useViewOptions((s) => s.toggleDeflected);
  const title = movement
    ? `Weight case from the frame: largest movement ${movement.largest_mm.toFixed(2)} mm, drawn ×${movement.scale}. Between nodes the line follows the end movements only.`
    : 'Pick a frame support-load method (Frame (PCD) or Frame) to see the deflected shape.';
  return (
    <button
      type="button"
      data-testid="3d-simplified-deflected-toggle"
      data-scale={movement?.scale ?? ''}
      disabled={!movement}
      onClick={toggle}
      title={title}
      className={`ws-btn ws-btn-sm ${show && movement ? 'ws-btn-success' : ''}`}
    >
      <Waves size={12} aria-hidden="true" />
      <span>{movement ? `Deflected ×${movement.scale}` : 'Deflected'}</span>
    </button>
  );
}

/** The deflected shape, drawn in the canvas over the model. */
export function DeflectedShape() {
  const movement = useFrameMovement();
  const show = useViewOptions((s) => s.showDeflected);
  const nodes = useAnalysisStore((s) => s.nodes);
  const segments = useAnalysisStore((s) => s.segments);
  const lines = useMemo(() => {
    if (!show || !movement) return [];
    const { displacements, scale } = movement;
    return segments.flatMap((s) => {
      const a = nodes[s.startNode], b = nodes[s.endNode];
      if (!a || !b) return [];
      const points = deflectedPoints(a.pos, b.pos, displacements[s.startNode], displacements[s.endNode], scale);
      return points.length > 1 ? [{ id: s.id, points }] : [];
    });
  }, [show, movement, nodes, segments]);
  return lines.map((l) => <Line key={l.id} points={l.points} color="#f59e0b" lineWidth={3} depthTest={false} renderOrder={10} />);
}
