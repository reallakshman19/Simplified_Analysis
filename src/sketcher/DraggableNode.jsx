import React, { useState, useRef } from 'react';
import { useSketchStore } from './SketcherStore';
import * as THREE from 'three';

export const DraggableNode = ({ id, node, is3D, editable = true, onContext }) => {
    // Ensure hooks are called unconditionally

    const updateNode = useSketchStore(s => s.updateNode);
    const workingPlane = useSketchStore(s => s.workingPlane);
    const activeTool = useSketchStore(s => s.activeTool);
    const setSelectedNodeId = useSketchStore(s => s.setSelectedNodeId);
    const snapNodeId = useSketchStore(s => s.snapNodeId);
    const setSnapNodeId = useSketchStore(s => s.setSnapNodeId);
    const selectedItems = useSketchStore(s => s.selectedItems);
    const selectedNodeId = useSketchStore(s => s.selectedNodeId);

    const isSelected = selectedItems.nodes.includes(id) || selectedNodeId === id;

    const [isDragging, setIsDragging] = useState(false);
    const dragStartPos = useRef(null);

    const onPointerDown = (e) => {
        if (!editable || e.button !== 0) return;
        e.stopPropagation();

        if (activeTool === 'select') {
            useSketchStore.getState().setSelectedItems({nodes:[],segments:[]});
            setSelectedNodeId(id);
            setIsDragging(true);
            dragStartPos.current = [...node.pos];
            useSketchStore.getState().saveSnapshot();
            e.target.setPointerCapture(e.pointerId);
        } else {
            // Forward interaction click to store for drafting/anchor tools
            useSketchStore.getState().handleInteractionClick(e.point, id, e.shiftKey);
        }
    };

    const onPointerUp = (e) => {
        if (!editable || !isDragging) return;
        e.stopPropagation();
        setIsDragging(false);
        e.target.releasePointerCapture(e.pointerId);
    };

    const onPointerMove = (e) => {
        if (!isDragging || activeTool !== 'select' || !editable) return;
        e.stopPropagation();

        // Convert pointer coordinate directly to world space.
        // We use e.pointer which correctly accounts for container offsets.
        const axis = workingPlane === 'XY' ? [0,0,1] : workingPlane === 'XZ' ? [0,1,0] : [1,0,0];
        const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3(...axis),new THREE.Vector3(...dragStartPos.current));
        const vec = e.ray.intersectPlane(plane,new THREE.Vector3());
        if (!vec) return;

        const newPos = [...node.pos];

        // Constrain movement strictly to the active working plane
        // E.g., if workingPlane is XY, map Z back to original node.pos[2]
        // Since we are unprojecting from a camera that looks directly down the missing axis,
        // the unprojected vector coordinates natively map to the world axes.
        if (workingPlane === 'XY') {
            newPos[0] = vec.x;
            newPos[1] = vec.y;
        } else if (workingPlane === 'XZ') {
            newPos[0] = vec.x;
            newPos[2] = vec.z;
        } else if (workingPlane === 'YZ') {
            newPos[1] = vec.y;
            newPos[2] = vec.z;
        }

        if (e.shiftKey && dragStartPos.current) {
            const start = dragStartPos.current;
            let dx = 0, dy = 0;
            if (workingPlane === 'XY') {
                dx = Math.abs(newPos[0] - start[0]);
                dy = Math.abs(newPos[1] - start[1]);
                if (dx > dy) newPos[1] = start[1];
                else newPos[0] = start[0];
            } else if (workingPlane === 'XZ') {
                dx = Math.abs(newPos[0] - start[0]);
                dy = Math.abs(newPos[2] - start[2]);
                if (dx > dy) newPos[2] = start[2];
                else newPos[0] = start[0];
            } else if (workingPlane === 'YZ') {
                dx = Math.abs(newPos[1] - start[1]);
                dy = Math.abs(newPos[2] - start[2]);
                if (dx > dy) newPos[2] = start[2];
                else newPos[1] = start[1];
            }
        }

        updateNode(id, { pos: newPos }, true);
    };

    const isAnchor = node.type === 'anchor';
    const isSupport = node.type === 'support';
    const isGuide = node.type === 'guide';
    const isBend = node.type === 'elbow' || node.type === 'fitting'; // GraphTranslator uses 'elbow' and 'fitting'

    // Determine color
    let color = '#ffa500'; // default orange for free node
    if (isAnchor) color = '#ef4444'; // Red for anchor
    if (isSupport) color = '#10b981'; // Green for support
    if (isGuide) color = '#a855f7'; // Purple for guide
    if (isBend) color = '#3b82f6'; // Blue for bends
    if (snapNodeId === id) color = '#facc15'; // yellow snap highlight
    if (isSelected) color = '#38bdf8'; // light blue selection

    // Determine geometry scale
    const scale = is3D ? 100 : (snapNodeId === id ? 80 : 50);

    return (
        <mesh
            position={node.pos}
            onContextMenu={(e) => { if(!editable)return; e.stopPropagation();setSelectedNodeId(id);onContext?.(e,'node'); }}
            onPointerDown={onPointerDown}
            onPointerUp={onPointerUp}
            onPointerMove={onPointerMove}
            onPointerEnter={(e) => { if (!editable) return; e.stopPropagation(); setSnapNodeId(id); }}
            onPointerLeave={(e) => { if (!editable) return; e.stopPropagation(); if (snapNodeId === id) setSnapNodeId(null); }}
            userData={{ type: 'node', id: id }} // Ensure it can be targeted by Marquee if needed later
        >
            {isAnchor ? (
                // Tetrahedron resembles a Triangle/Pyramid
                <tetrahedronGeometry args={[scale * 1.5, 0]} />
            ) : isSupport ? (
                <boxGeometry args={[scale * 1.5, scale * 1.5, scale * 1.5]} />
            ) : isGuide ? (
                <cylinderGeometry args={[scale, scale, scale * 2, 16]} />
            ) : (
                <sphereGeometry args={[scale, 16, 16]} />
            )}
            <meshBasicMaterial color={color} />
        </mesh>
    );
};
