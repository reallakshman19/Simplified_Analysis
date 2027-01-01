import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { useThree } from '@react-three/fiber';
import { useSketchStore } from '../SketcherStore';
import { useSketchViewportStore } from './viewportUiStore.js';
import { resolveScreenPick, formatHoverSummary } from './screenPick.js';

function workingPlaneNormal(plane) {
  if (plane === 'XZ') return new THREE.Vector3(0, 1, 0);
  if (plane === 'YZ') return new THREE.Vector3(1, 0, 0);
  return new THREE.Vector3(0, 0, 1);
}

/**
 * Unblockable DOM pointermove/pointerleave bridge on the Three.js canvas element.
 * Keeps 60fps hover tooltips, cursor coordinates, OSnap rings, rubber-band guides,
 * and Measure previews responsive even when front meshes call stopPropagation().
 */
export function ViewportPickBridge({ branchId = null, isAltHeld = false, disabled = false }) {
  const { camera, gl } = useThree();
  const altRef = useRef(isAltHeld);
  altRef.current = isAltHeld;

  useEffect(() => {
    const dom = gl?.domElement;
    if (!dom) return undefined;

    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const targetVec = new THREE.Vector3();
    const workPlane = new THREE.Plane();
    const camDir = new THREE.Vector3();

    const intersectCursorPlane = (clientX, clientY, rect, state) => {
      ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(ndc, camera);
      const normal = workingPlaneNormal(state.workingPlane);
      workPlane.set(normal, -(Number(state.workingElevation) || 0));
      if (Math.abs(raycaster.ray.direction.dot(normal)) > 0.05) {
        if (raycaster.ray.intersectPlane(workPlane, targetVec)) {
          return targetVec.clone();
        }
      }
      // Fallback to camera-facing plane through start node or origin when viewing edge-on
      const anchor = state.nodes[state.draftingState?.startNodeId]?.pos || [0, 0, 0];
      camera.getWorldDirection(camDir);
      workPlane.setFromNormalAndCoplanarPoint(camDir, new THREE.Vector3(...anchor));
      return raycaster.ray.intersectPlane(workPlane, targetVec) ? targetVec.clone() : null;
    };

    const onPointerMove = (e) => {
      const vp = useSketchViewportStore.getState();
      if (disabled) {
        vp.clearHover();
        return;
      }
      const rect = dom.getBoundingClientRect();
      if (!(rect.width > 0 && rect.height > 0)) return;
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;
      const s = useSketchStore.getState();
      // Hover is not a camera-drag action. Do not rebuild a large projection
      // index on every orbit/pan event; the next unpressed pointer move or
      // direct click still performs the current exact pick.
      if ((e.buttons & 6) || (vp.orbitMode && (e.buttons & 1))) {
        if(s.snapNodeId)s.setSnapNodeId(null);
        vp.clearHover();
        return;
      }

      const pick = resolveScreenPick({
        pointerPx: { x: px, y: py },
        camera,
        size: { width: rect.width, height: rect.height },
        nodes: s.nodes,
        segments: s.segments,
        sourceModel: s.sourceModel,
        branchId,
        hoverPass: true,
      });

      const hitPlane = intersectCursorPlane(e.clientX, e.clientY, rect, s);
      if (hitPlane) {
        vp.setCursorWorld([hitPlane.x, hitPlane.y, hitPlane.z]);
      }

      if (pick?.kind === 'node' && s.nodes[pick.id]) {
        if (s.snapNodeId !== pick.id) s.setSnapNodeId(pick.id);
        const summary = formatHoverSummary(pick, s.nodes, s.segments);
        if (summary) vp.setHover(summary, { x: px, y: py });
      } else if (pick?.kind === 'segment') {
        if (s.snapNodeId) s.setSnapNodeId(null);
        const summary = formatHoverSummary(pick, s.nodes, s.segments);
        if (summary) vp.setHover(summary, { x: px, y: py });
      } else {
        if (s.snapNodeId) s.setSnapNodeId(null);
        vp.clearHover();
      }

      if (s.measureMode && vp.measureStart && !vp.measureEnd) {
        if (pick?.kind === 'node' && s.nodes[pick.id]) {
          vp.setMeasurePreview([...s.nodes[pick.id].pos]);
        } else if (hitPlane) {
          const target = s.resolveDraftingTarget(hitPlane, null, e.shiftKey, altRef.current);
          vp.setMeasurePreview(target ? target.pos : [hitPlane.x, hitPlane.y, hitPlane.z]);
        }
      }

      if (s.draftingState?.isDrawing && hitPlane) {
        const target = s.resolveDraftingTarget(
          hitPlane,
          pick?.kind === 'node' ? pick.id : s.snapNodeId,
          e.shiftKey,
          altRef.current
        );
        if (target) {
          s.setDraftingState({ currentPos: new THREE.Vector3(...target.pos) });
        }
      }
    };

    const onPointerLeave = () => {
      useSketchViewportStore.getState().clearHover();
    };

    dom.addEventListener('pointermove', onPointerMove, { passive: true });
    dom.addEventListener('pointerleave', onPointerLeave, { passive: true });
    return () => {
      dom.removeEventListener('pointermove', onPointerMove);
      dom.removeEventListener('pointerleave', onPointerLeave);
    };
  }, [gl, camera, branchId, disabled]);

  return null;
}
