import React, { useEffect } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { useAnalysisStore } from './AnalysisStore';
import { useViewOptions } from './view/viewOptions.js';

export function MarqueeOverlay() {
    const rect = useViewOptions((s) => s.marqueeRect);
    return rect && <div data-testid="3d-calc-marquee-overlay" aria-hidden="true"
        className="pointer-events-none fixed z-20 border-2 border-dashed border-sky-400 bg-sky-400/20" style={rect} />;
}

export const MarqueeZoom = () => {
    const { camera, gl, scene, controls, invalidate } = useThree();
    const activeTool = useAnalysisStore(s => s.activeTool);
    const setActiveTool = useAnalysisStore(s => s.setActiveTool);

    useEffect(() => {
        if (activeTool !== 'marquee') return;
        const setRect = useViewOptions.getState().setMarqueeRect;
        const wasEnabled = controls?.enabled;
        if (controls) controls.enabled = false;
        let startPoint = null;
        const show = (e) => setRect({
            left: Math.min(startPoint.x, e.clientX), top: Math.min(startPoint.y, e.clientY),
            width: Math.abs(startPoint.x - e.clientX), height: Math.abs(startPoint.y - e.clientY),
        });

        const handlePointerDown = (e) => {
            if (e.button !== 0 || startPoint) return;
            startPoint = { x: e.clientX, y: e.clientY, pointer: e.pointerId };
            show(e);
        };

        const handlePointerMove = (e) => {
            if (startPoint?.pointer === e.pointerId) show(e);
        };

        const finishDrag = () => {
            startPoint = null;
            setRect(null);
            setActiveTool('select');
        };

        const handlePointerUp = (e) => {
            if (!startPoint || startPoint.pointer !== e.pointerId) return;

            const endPoint = { x: e.clientX, y: e.clientY };

            // Check if user just clicked instead of dragging
            const dist = Math.sqrt(Math.pow(endPoint.x - startPoint.x, 2) + Math.pow(endPoint.y - startPoint.y, 2));

            if (dist > 10) {
                // We have a box. We need to find what's inside or calculate the new view bounds.
                const rect = gl.domElement.getBoundingClientRect();

                // Convert screen space box center to NDC
                const boxCenterX = (startPoint.x + endPoint.x) / 2;
                const boxCenterY = (startPoint.y + endPoint.y) / 2;

                const ndcX = ((boxCenterX - rect.left) / rect.width) * 2 - 1;
                const ndcY = -((boxCenterY - rect.top) / rect.height) * 2 + 1;

                // Raycast from the center of the marquee box
                const raycaster = new THREE.Raycaster();
                raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), camera);

                // Find intersections with all objects in the scene
                const hit = raycaster.intersectObjects(scene.children, true)
                    .find(({ object }) => object.isInstancedMesh || object.userData.isSegment);
                const previousTarget = controls?.target ?? new THREE.Vector3();
                const targetPlane = new THREE.Plane()
                    .setFromNormalAndCoplanarPoint(camera.getWorldDirection(new THREE.Vector3()), previousTarget);
                const targetPos = hit?.point ?? raycaster.ray.intersectPlane(targetPlane, new THREE.Vector3());

                if (targetPos) {
                    // Calculate zoom ratio based on the larger dimension of the marquee box
                    const boxWidth = Math.abs(endPoint.x - startPoint.x);
                    const boxHeight = Math.abs(endPoint.y - startPoint.y);

                    const maxScreenDim = Math.max(rect.width, rect.height);
                    const maxBoxDim = Math.max(boxWidth, boxHeight);

                    const zoomRatio = maxScreenDim / maxBoxDim;

                    if (camera.isPerspectiveCamera) {
                        // Move camera closer along its current direction vector
                        const offset = camera.position.clone().sub(previousTarget).divideScalar(zoomRatio);
                        camera.position.copy(targetPos).add(offset);
                    } else if (camera.isOrthographicCamera) {
                        camera.zoom *= zoomRatio;
                        camera.updateProjectionMatrix();
                        camera.position.add(new THREE.Vector3().subVectors(targetPos, previousTarget));
                    }

                    if (controls) {
                        controls.target.copy(targetPos);
                        controls.update();
                    }
                    invalidate();
                }
            }

            finishDrag();
        };

        const handlePointerCancel = (e) => {
            if (startPoint?.pointer === e.pointerId) finishDrag();
        };
        const canvas = gl.domElement;
        canvas.addEventListener('pointerdown', handlePointerDown);
        window.addEventListener('pointermove', handlePointerMove);
        window.addEventListener('pointerup', handlePointerUp);
        window.addEventListener('pointercancel', handlePointerCancel);

        return () => {
            canvas.removeEventListener('pointerdown', handlePointerDown);
            window.removeEventListener('pointermove', handlePointerMove);
            window.removeEventListener('pointerup', handlePointerUp);
            window.removeEventListener('pointercancel', handlePointerCancel);
            setRect(null);
            if (controls) controls.enabled = wasEnabled;
        };
    }, [activeTool, camera, gl, scene, controls, setActiveTool, invalidate]);
    return null;
};
