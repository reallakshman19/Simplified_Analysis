import React, { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { Grid } from '@react-three/drei';
import { useSketchStore } from './SketcherStore';
import { useWorkingPlaneExtent } from './viewport/useWorkingPlaneExtent';

const quantizeScale = (effZoom) => {
  if (!Number.isFinite(effZoom) || effZoom <= 0) return 1;
  if (effZoom < 0.015) return 20;
  if (effZoom < 0.06) return 10;
  if (effZoom < 0.22) return 2;
  if (effZoom > 1.2) return 0.1;
  return 1;
};

export const DynamicGrid = ({ workingPlane }) => {
  const { camera } = useThree();
  const { center, span } = useWorkingPlaneExtent(workingPlane);
  const showGrid = useSketchStore((s) => s.showGrid ?? true);
  const gridOpacity = useSketchStore((s) => s.gridOpacity ?? 0.32);

  const gridRef = useRef(null);
  const scaleBucket = useRef(quantizeScale(camera.isOrthographicCamera ? camera.zoom : 0.15));
  const [bucket, setBucket] = React.useState(scaleBucket.current);
  const centerVec = useMemo(() => new THREE.Vector3(...center), [center]);

  // Only trigger React state when crossing coarse order-of-magnitude zoom buckets,
  // avoiding per-frame React re-renders during smooth wheel/pinch zoom.
  useFrame(() => {
    const effZoom = camera.isPerspectiveCamera
      ? 1200 / Math.max(100, camera.position.distanceTo(centerVec))
      : camera.zoom;
    const next = quantizeScale(effZoom);
    if (next !== scaleBucket.current) {
      scaleBucket.current = next;
      setBucket(next);
    }
    if (gridRef.current?.material?.uniforms?.uFadeDistance) {
      gridRef.current.material.uniforms.uFadeDistance.value = Math.max(6000, span * 1.5);
    }
  });

  const axisGeo = useMemo(() => {
    const len = Math.max(2000, span * 0.25);
    const g = new THREE.BufferGeometry();
    const pos = new Float32Array([
      -len, 0, 0, len, 0, 0,
      0, -len, 0, 0, len, 0,
      0, 0, -len * 0.35, 0, 0, len * 0.35,
    ]);
    const col = new Float32Array([
      0.7, 0.2, 0.2, 0.95, 0.3, 0.3,
      0.2, 0.65, 0.25, 0.3, 0.9, 0.35,
      0.25, 0.45, 0.85, 0.4, 0.65, 1.0,
    ]);
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return g;
  }, [span]);

  React.useEffect(() => () => axisGeo.dispose(), [axisGeo]);

  if (!showGrid) return null;

  const baseSize = 1000;
  const opacityScale = Math.max(0.05, Math.min(1, gridOpacity / 0.32));

  return (
    <group>
      <Grid
        ref={gridRef}
        position={center}
        args={[span, span]}
        sectionSize={baseSize * bucket}
        cellSize={(baseSize * bucket) / 10}
        cellColor={opacityScale < 0.4 ? '#111c2d' : '#1e293b'}
        sectionColor={opacityScale > 1.2 ? '#475569' : '#334155'}
        fadeDistance={Math.max(8000, span * 1.5)}
        fadeStrength={1.2}
        rotation={
          workingPlane === 'XY'
            ? [Math.PI / 2, 0, 0]
            : workingPlane === 'XZ'
              ? [0, 0, 0]
              : [0, 0, Math.PI / 2]
        }
      />
      <lineSegments geometry={axisGeo} raycast={() => {}} renderOrder={1}>
        <lineBasicMaterial vertexColors transparent opacity={Math.min(0.85, 0.45 * opacityScale)} />
      </lineSegments>
    </group>
  );
};
