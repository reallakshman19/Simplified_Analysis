import React from 'react';
import { Html, Line } from '@react-three/drei';
import { useSketchStore } from '../SketcherStore';
import { useSketchViewportStore } from './viewportUiStore.js';

export function MeasureOverlay3D() {
  const measureMode = useSketchStore((s) => s.measureMode);
  const measureStart = useSketchViewportStore((s) => s.measureStart);
  const measureEnd = useSketchViewportStore((s) => s.measureEnd);
  const measurePreview = useSketchViewportStore((s) => s.measurePreview);

  if (!measureMode || !measureStart) return null;
  const end = measureEnd || measurePreview;
  if (!end) {
    return (
      <mesh position={measureStart}>
        <sphereGeometry args={[22, 12, 12]} />
        <meshBasicMaterial color="#34d399" />
      </mesh>
    );
  }

  const dx = end[0] - measureStart[0];
  const dy = end[1] - measureStart[1];
  const dz = end[2] - measureStart[2];
  const dist = Math.hypot(dx, dy, dz);
  const mid = [(measureStart[0] + end[0]) * 0.5, (measureStart[1] + end[1]) * 0.5, (measureStart[2] + end[2]) * 0.5];

  return (
    <group>
      <mesh position={measureStart}>
        <sphereGeometry args={[20, 12, 12]} />
        <meshBasicMaterial color="#34d399" />
      </mesh>
      <mesh position={end}>
        <sphereGeometry args={[20, 12, 12]} />
        <meshBasicMaterial color="#34d399" />
      </mesh>
      {dist > 0.1 && (
        <>
          <Line points={[measureStart, end]} color="#34d399" lineWidth={2.5} dashed dashSize={90} gapSize={45} />
          <Html position={mid} style={{ pointerEvents: 'none' }} zIndexRange={[25, 0]}>
            <div className="px-2.5 py-1 rounded bg-slate-950/95 border border-emerald-400/80 text-[11px] font-mono text-emerald-100 whitespace-nowrap shadow-lg">
              <div className="font-semibold text-emerald-300">L = {dist.toFixed(1)} mm</div>
              <div className="text-[10px] text-slate-300">
                dX {dx.toFixed(1)} · dY {dy.toFixed(1)} · dZ {dz.toFixed(1)}
              </div>
            </div>
          </Html>
        </>
      )}
    </group>
  );
}
