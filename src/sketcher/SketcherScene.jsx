import React, { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useSketchStore } from './SketcherStore';
import SketcherAnnotations from './SketcherAnnotations';
import { DraggableNode } from './DraggableNode';
export const InteractivePlane = ({ isAltHeld }) => {
    const workingPlane = useSketchStore(s=>s.workingPlane);
    const setDraftingState = useSketchStore(s=>s.setDraftingState);
    const draftingState = useSketchStore(s=>s.draftingState);
    const snapNodeId = useSketchStore(s=>s.snapNodeId);
    const nodes = useSketchStore(s=>s.nodes);
    
    // Adjust invisible plane rotation and position based on working plane and Alt state
    let rotation = [0, 0, 0];
    const elevation = useSketchStore(s => s.workingElevation);
    const position = workingPlane === 'XY' ? [0,0,elevation] : workingPlane === 'XZ' ? [0,elevation,0] : [elevation,0,0];
    const isDrawingAndAlt = draftingState.isDrawing && isAltHeld && draftingState.startNodeId && nodes[draftingState.startNodeId];

    // DO NOT rotate the plane when Alt is held.
    // The OrthographicCamera rays are parallel to the depth axis.
    // Rotating the plane 90 degrees makes it edge-on, meaning the rays never intersect it.
    // We must keep the plane facing the camera, and map the mouse's in-plane movement to the depth axis instead.

    // Standard in-plane rotations
    if (workingPlane === 'XZ') rotation = [-Math.PI/2, 0, 0];
    if (workingPlane === 'YZ') rotation = [0, Math.PI/2, 0];

    const handlePointerMove = (e) => {
        if (draftingState.isDrawing) {
            let targetPoint = e.point;

            if (isDrawingAndAlt) {
                 // Alt Key Out-of-Plane Locking
                 // Since the plane is NOT rotated, e.point gives us movement in the current viewing plane.
                 // We take the cursor's movement in the screen Y axis (or X axis depending on the view)
                 // and apply that exact distance to the depth axis instead.
                 const startVec = new THREE.Vector3(...nodes[draftingState.startNodeId].pos);

                 if (workingPlane === 'XY') {
                     // Use the cursor's Y position in the XY plane to dictate Z depth
                     // e.point.y - startVec.y gives us the drag distance.
                     targetPoint = new THREE.Vector3(startVec.x, startVec.y, startVec.z + (e.point.y - startVec.y));
                 } else if (workingPlane === 'XZ') {
                     // Cursor's Z position (which maps to screen Y in the top-down XZ view) dictates Y height
                     targetPoint = new THREE.Vector3(startVec.x, startVec.y + (e.point.z - startVec.z), startVec.z);
                 } else if (workingPlane === 'YZ') {
                     // Cursor's Z position dictates X depth
                     targetPoint = new THREE.Vector3(startVec.x + (e.point.z - startVec.z), startVec.y, startVec.z);
                 }
            } else if (e.shiftKey && draftingState.startNodeId && nodes[draftingState.startNodeId]) {
                 // Orthogonal locking with Shift key
                const startPos = nodes[draftingState.startNodeId].pos;
                // e.point is natively mapped to the rotated plane.
                // Depending on the working plane, we align the moving point to the X or Y of the e.point,
                // but we map back to the global coordinate depending on which axis the difference is greater.
                // e.point represents intersection on the Three.js global axis.
                const startVec = new THREE.Vector3(...startPos);

                const diffX = Math.abs(e.point.x - startVec.x);
                const diffY = Math.abs(e.point.y - startVec.y);
                const diffZ = Math.abs(e.point.z - startVec.z);

                if (workingPlane === 'XY') {
                    targetPoint = diffX > diffY
                        ? new THREE.Vector3(e.point.x, startVec.y, startVec.z)
                        : new THREE.Vector3(startVec.x, e.point.y, startVec.z);
                } else if (workingPlane === 'XZ') {
                    targetPoint = diffX > diffZ
                        ? new THREE.Vector3(e.point.x, startVec.y, startVec.z)
                        : new THREE.Vector3(startVec.x, startVec.y, e.point.z);
                } else if (workingPlane === 'YZ') {
                    targetPoint = diffY > diffZ
                        ? new THREE.Vector3(startVec.x, e.point.y, startVec.z)
                        : new THREE.Vector3(startVec.x, startVec.y, e.point.z);
                }
            }

            // If snapped, use the exact node position for phantom visual, else use plane pos
            if (snapNodeId && nodes[snapNodeId] && !e.shiftKey) { // OSNAP overrides shift lock ideally, or shift disables osnap. Let's say OSNAP takes precedence if close, but shift disables it here.
                const n = nodes[snapNodeId];
                setDraftingState({ currentPos: new THREE.Vector3(...n.pos) });
            } else {
                setDraftingState({ currentPos: targetPoint });
            }
        }
    };

    const handleClick = (e) => {
        e.stopPropagation();
        useSketchStore.getState().handleInteractionClick(e.point, snapNodeId, e.shiftKey, isAltHeld);
    };

    // Right click or Escape to cancel drawing
    useEffect(() => {
        const handleKeyDown = (e) => {
            if (e.key === 'Escape' && draftingState.isDrawing) {
                setDraftingState({ isDrawing: false, startNodeId: null, currentPos: null });
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [draftingState.isDrawing, setDraftingState]);

    return (
        <mesh 
            position={position}
            rotation={rotation} 
            visible={false} 
            onPointerMove={handlePointerMove}
            onClick={handleClick}

        >
            <planeGeometry args={[100000, 100000]} />
            <meshBasicMaterial side={THREE.DoubleSide} />
        </mesh>
    );
};


// ── Elbow Fitting ─────────────────────────────────────────────────────
// Rendered at a node where exactly 2 segments meet (or node.type === 'elbow').
// Shows: body sphere + two directional stubs + a torus ring in the bend plane.
const ElbowFitting = ({ nodePos, dirs, pipeR, isSelected }) => {
    const bodyColor  = isSelected ? '#f59e0b' : '#7c3aed';  // violet
    const stubColor  = isSelected ? '#fbbf24' : '#8b5cf6';
    const torusColor = isSelected ? '#fde68a' : '#a78bfa';
    const stubLen    = pipeR * 3.5;

    // Torus in the plane of the bend
    const d1 = dirs[0], d2 = dirs[1];
    const bendNormal = d1.clone().cross(d2);
    const bnLen = bendNormal.length();
    const torusQ = bnLen > 0.001
        ? new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), bendNormal.normalize())
        : new THREE.Quaternion();

    return (
        <group position={nodePos}>
            {/* Body sphere at the vertex */}
            <mesh>
                <sphereGeometry args={[pipeR * 2.0, 20, 20]} />
                <meshBasicMaterial color={bodyColor} />
            </mesh>

            {/* Torus ring in the bend plane */}
            {bnLen > 0.001 && (
                <mesh quaternion={torusQ}>
                    <torusGeometry args={[pipeR * 1.5, pipeR * 0.35, 10, 32]} />
                    <meshBasicMaterial color={torusColor} />
                </mesh>
            )}

            {/* Two directional stubs */}
            {dirs.map((dir, i) => {
                const midOff = dir.clone().multiplyScalar(stubLen / 2);
                const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
                return (
                    <mesh key={i} position={midOff.toArray()} quaternion={q}>
                        <cylinderGeometry args={[pipeR, pipeR, stubLen, 12]} />
                        <meshBasicMaterial color={stubColor} />
                    </mesh>
                );
            })}
        </group>
    );
};

// ── Tee Fitting ────────────────────────────────────────────────────────
// Rendered at a node where exactly 3 segments meet (or node.type === 'tee').
// Shows: body sphere + three directional stubs + equatorial disc.
const TeeFitting = ({ nodePos, dirs, pipeR, isSelected }) => {
    const bodyColor = isSelected ? '#f59e0b' : '#065f46';   // dark green
    const stubColor = isSelected ? '#fbbf24' : '#10b981';
    const ringColor = isSelected ? '#fde68a' : '#34d399';
    const stubLen   = pipeR * 3.0;

    // Ring disc — try to orient it flat in the dominant plane of the 3 connections
    const avg = dirs.reduce((acc, d) => acc.clone().add(d), new THREE.Vector3()).normalize();
    const discQ = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), avg.length() > 0.001 ? avg : new THREE.Vector3(0, 1, 0));

    return (
        <group position={nodePos}>
            {/* Body sphere */}
            <mesh>
                <sphereGeometry args={[pipeR * 2.4, 20, 20]} />
                <meshBasicMaterial color={bodyColor} />
            </mesh>

            {/* Equatorial ring disc */}
            <mesh quaternion={discQ}>
                <torusGeometry args={[pipeR * 2.0, pipeR * 0.3, 8, 36]} />
                <meshBasicMaterial color={ringColor} />
            </mesh>

            {/* Three directional stubs */}
            {dirs.map((dir, i) => {
                const midOff = dir.clone().multiplyScalar(stubLen / 2);
                const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
                return (
                    <mesh key={i} position={midOff.toArray()} quaternion={q}>
                        <cylinderGeometry args={[pipeR, pipeR, stubLen, 12]} />
                        <meshBasicMaterial color={stubColor} />
                    </mesh>
                );
            })}
        </group>
    );
};

// ── GraphRenderer ──────────────────────────────────────────────────────
export const GraphRenderer = ({ is3D, editable = true, onContext, selectedOnlyLabels = false }) => {
    const nodes = useSketchStore(s => s.nodes);
    const segments = useSketchStore(s => s.segments);
    const draftingState = useSketchStore(s => s.draftingState);
    const activeTool = useSketchStore(s => s.activeTool);
    const selectedSegmentId = useSketchStore(s => s.selectedSegmentId);
    const setSelectedSegmentId = useSketchStore(s => s.setSelectedSegmentId);
    const selectedNodeId = useSketchStore(s => s.selectedNodeId);
    const selectedItems = useSketchStore(s => s.selectedItems);
    const selectedSegments = useMemo(() => new Set(selectedItems.segments), [selectedItems.segments]);

    // Build node → connected segments map
    const nodeConnections = useMemo(() => {
    const map = {};
    segments.forEach(seg => {
        if (!map[seg.startNode]) map[seg.startNode] = [];
        if (!map[seg.endNode])   map[seg.endNode]   = [];
        map[seg.startNode].push({ seg, isStart: true });
        map[seg.endNode].push({ seg, isStart: false });
    });
    return map;
    }, [segments]);

    return (
        <group>
            {/* ── Draggable interaction nodes ── */}
            {Object.entries(nodes).map(([id, node]) => (
                <DraggableNode key={id} id={id} node={node} is3D={is3D} editable={editable} onContext={onContext} />
            ))}

            {/* ── Pipe segments ── */}
            {segments.map(seg => {
                const n1 = nodes[seg.startNode];
                const n2 = nodes[seg.endNode];
                if (!n1 || !n2) return null;

                const startVec = new THREE.Vector3(...n1.pos);
                const endVec   = new THREE.Vector3(...n2.pos);
                const diff     = endVec.clone().sub(startVec);
                const length   = diff.length();
                if (length < 1) return null;

                const bore   = seg.properties?.bore || 100;
                const pipeR  = is3D ? bore / 2 : 40;
                const isSelected = selectedSegmentId === seg.id || selectedSegments.has(seg.id);

                // Shorten pipe cylinder to leave room for fitting spheres at each end
                const startNodeType = nodes[seg.startNode]?.type;
                const endNodeType   = nodes[seg.endNode]?.type;
                const fittingTypes  = ['elbow', 'tee'];
                const startFit = fittingTypes.includes(startNodeType);
                const endFit   = fittingTypes.includes(endNodeType);
                const stubLen  = pipeR * 3.0;
                const trimStart = startFit ? stubLen : 0;
                const trimEnd   = endFit   ? stubLen : 0;
                const trimmedLen = length - trimStart - trimEnd;
                if (trimmedLen < 1) return null;

                const dir = diff.clone().normalize();
                const trimmedStart = startVec.clone().addScaledVector(dir, trimStart);
                const mid = trimmedStart.clone().addScaledVector(dir, trimmedLen / 2);
                const quaternion = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);

                let color = isSelected ? '#f59e0b' : '#94a3b8';
                if (seg.properties?.type === 'FITTING_LEG') color = '#32cd32';

                return (
                    <mesh key={seg.id} position={mid.toArray()} quaternion={quaternion}
                        onClick={(e) => {
                            if (!editable || activeTool !== 'select') return;
                            e.stopPropagation();
                            useSketchStore.getState().setSelectedItems({nodes:[],segments:[]});
                            setSelectedSegmentId(seg.id);
                        }} onContextMenu={(e) => { if (!editable) return; e.stopPropagation(); setSelectedSegmentId(seg.id); onContext?.(e, 'segment'); }}>
                        <cylinderGeometry args={[pipeR, pipeR, trimmedLen, 10]} />
                        <meshBasicMaterial color={color} />
                    </mesh>
                );
            })}

            {/* ── Node-based fittings ── */}
            {Object.entries(nodes).map(([id, node]) => {
                const conns = nodeConnections[id] || [];
                const nodePos = node.pos;
                const connectedBores = conns.map(c => {
                    return c.seg?.properties?.od_mm || c.seg?.properties?.bore || 100;
                });
                const bore = connectedBores.length > 0 ? Math.max(...connectedBores) : 100;
                const pipeR  = is3D ? bore / 2 : 40;
                const isNodeSel = selectedNodeId === id;

                // Direction vectors FROM this node to each connected node
                const dirs = conns.map(({ seg, isStart }) => {
                    const otherId = isStart ? seg.endNode : seg.startNode;
                    const other   = nodes[otherId];
                    if (!other) return null;
                    return new THREE.Vector3(...other.pos)
                        .sub(new THREE.Vector3(...nodePos))
                        .normalize();
                }).filter(Boolean);

                if (node.type === 'elbow' && dirs.length >= 2) {
                    return (
                        <ElbowFitting
                            key={`elbow-${id}`}
                            nodePos={nodePos}
                            dirs={dirs.slice(0, 2)}
                            pipeR={pipeR}
                            isSelected={isNodeSel}
                        />
                    );
                }

                if (node.type === 'tee' && dirs.length >= 3) {
                    return (
                        <TeeFitting
                            key={`tee-${id}`}
                            nodePos={nodePos}
                            dirs={dirs.slice(0, 3)}
                            pipeR={pipeR}
                            isSelected={isNodeSel}
                        />
                    );
                }

                return null;
            })}

            <SketcherAnnotations is3D={is3D} selectedOnly={selectedOnlyLabels} />

            {/* Phantom Drawing Segment */}
            {editable && draftingState.isDrawing && draftingState.startNodeId && draftingState.currentPos && nodes[draftingState.startNodeId] && (
                <PhantomSegment startPos={nodes[draftingState.startNodeId].pos} endPos={useSketchStore.getState().resolve3DPoint(draftingState.currentPos)} />
            )}
        </group>
    );
};


const PhantomSegment = ({ startPos, endPos }) => {
    const startVec = new THREE.Vector3(...startPos);
    const endVec = new THREE.Vector3(...endPos);
    const diff = endVec.clone().sub(startVec);
    const length = diff.length();
    if (length < 1) return null;

    const mid = startVec.clone().add(diff.clone().multiplyScalar(0.5));
    const quaternion = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), diff.normalize());

    return (
        <mesh position={mid} quaternion={quaternion}>
            <cylinderGeometry args={[40, 40, length, 8]} />
            <meshBasicMaterial color="#3b82f6" transparent opacity={0.5} />
        </mesh>
    );
};

