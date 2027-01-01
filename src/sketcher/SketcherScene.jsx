import {legacyFittingEntries} from './viewport/renderIndex.js';
import {canvasSelectionFromHits,traceCanvasPick,nodePressOwner} from './viewport/endpointPick.js';
import React, { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useThree } from '@react-three/fiber';
import { useSketchStore } from './SketcherStore';
import SketcherAnnotations from './SketcherAnnotations';
import {useAnalysisStore} from '../3d-analysis/AnalysisStore.js';
import {projectCaseResults} from './adapters/sketchCaseResults.js';
import { BatchedSketchGeometry } from './viewport/BatchedSketchGeometry';
import { DraftingGuide3D } from './viewport/DraftingGuide3D.jsx';
import { MeasureOverlay3D } from './viewport/MeasureOverlay3D.jsx';
import { useSketchViewportStore } from './viewport/viewportUiStore.js';
import { resolveScreenPick } from './viewport/screenPick.js';
import { useWorkingPlaneExtent } from './viewport/useWorkingPlaneExtent';
import {scopedGraph} from './modelBranchIndex.js';
import {connectionIndex} from './commands/connectionIndex.js';
import {ProtocolSymbol} from '../components/ProtocolSymbol.jsx';
import {teeSymbol} from '../core/graphics/componentSymbol.js';
import {useAppStore} from '../store/appStore.js';
export const InteractivePlane = ({ isAltHeld, branchId = null }) => {
    const workingPlane = useSketchStore(s=>s.workingPlane);
    const setDraftingState = useSketchStore(s=>s.setDraftingState);
    const draftingState = useSketchStore(s=>s.draftingState);
    const snapNodeId = useSketchStore(s=>s.snapNodeId);
    const { camera, gl } = useThree();
    const pointerDownRef = useRef(null);
    
    
    // Adjust invisible plane rotation and position based on working plane and Alt state
    let rotation = [0, 0, 0];
    const {center:position,span} = useWorkingPlaneExtent(workingPlane);

    // DO NOT rotate the plane when Alt is held.
    // The OrthographicCamera rays are parallel to the depth axis.
    // Rotating the plane 90 degrees makes it edge-on, meaning the rays never intersect it.
    // We must keep the plane facing the camera, and map the mouse's in-plane movement to the depth axis instead.

    // Standard in-plane rotations
    if (workingPlane === 'XZ') rotation = [-Math.PI/2, 0, 0];
    if (workingPlane === 'YZ') rotation = [0, Math.PI/2, 0];

    const resolveCursor3D = (rawPt, pick, state) => {
        if (pick?.kind === 'node' && state.nodes[pick.id]) return [...state.nodes[pick.id].pos];
        const target = state.resolveDraftingTarget(rawPt, null, false, isAltHeld);
        return target ? target.pos : [rawPt.x, rawPt.y, rawPt.z];
    };

    const handleClick = (e) => {
        const down = pointerDownRef.current;
        pointerDownRef.current = null;
        if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4) return;
        if (e.delta > 4) return;
        e.stopPropagation();
        const s=useSketchStore.getState();
        const vp=useSketchViewportStore.getState();
        const rect = gl.domElement.getBoundingClientRect();
        const px = e.clientX - rect.left;
        const py = e.clientY - rect.top;
        const pick = rect.width > 0 && rect.height > 0
            ? resolveScreenPick({
                pointerPx: { x: px, y: py },
                camera,
                size: { width: rect.width, height: rect.height },
                nodes: s.nodes,
                segments: s.segments,
                sourceModel: s.sourceModel,
                branchId,
                exactIntersections: e.intersections,
                planeObject: e.object,
            })
            : null;
        if (s.measureMode) {
            const pt = resolveCursor3D(e.point, pick, s);
            if (!vp.measureStart || vp.measureEnd) vp.setMeasureStart(pt);
            else vp.setMeasureEnd(pt);
            return;
        }
        traceCanvasPick('plane-click',e,s);
        if(s.activeTool==='select'){
            if(nodePressOwner.consume(e,s))return;
            if(pick?.kind==='node'&&s.nodes[pick.id]){
                s.setSelectedItems({nodes:[],segments:[]});s.setSelectedNodeId(pick.id);return;
            }
            const selection=canvasSelectionFromHits(e.intersections,e.object);
            if(selection?.kind==='node'&&s.nodes[selection.id]){
                s.setSelectedItems({nodes:[],segments:[]});s.setSelectedNodeId(selection.id);return;
            }
            if(selection?.kind==='segment'&&connectionIndex(s.segments).byId.has(selection.id)){
                s.setSelectedItems({nodes:[],segments:[]});s.setSelectedSegmentId(selection.id,selection.point);return;
            }
            if(pick?.kind==='segment'&&connectionIndex(s.segments).byId.has(pick.id)){
                s.setSelectedItems({nodes:[],segments:[]});s.setSelectedSegmentId(pick.id,pick.point);return;
            }
            // Let an actual click on the blank plane clear selection; never recover
            // using a stale hovered node from a different position.
            s.clearSelection();return;
        }
        s.handleInteractionClick(e.point,pick?.kind==='node'?pick.id:snapNodeId,e.shiftKey,isAltHeld);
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
            onPointerDown={(e)=>{nodePressOwner.clear();pointerDownRef.current={x:e.clientX,y:e.clientY,button:e.button};}}
            onPointerCancel={()=>{nodePressOwner.clear();pointerDownRef.current=null;}}
            onClick={handleClick}

        >
            <planeGeometry args={[Math.max(span, 200000), Math.max(span, 200000)]} />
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
export const GraphRenderer = React.memo(function GraphRenderer({ is3D, editable = true, onContext, selectedOnlyLabels = false,resultOverlay=false,resultView,labelBudget=0,branchId=null,chunkSize=0 }) {
    const allNodes = useSketchStore(s => s.nodes);
    const allSegments = useSketchStore(s => s.segments);
    const source=useSketchStore(s=>s.sourceModel);
    const {nodes,segments}=useMemo(()=>scopedGraph(allNodes,allSegments,source,branchId),[allNodes,allSegments,source,branchId]);
    const stressCalc=useAnalysisStore(s=>resultOverlay&&resultView?.mode==='stress'?s:null);
    const revision=useSketchStore(s=>s.modelRevision);
    const stressColors=useMemo(()=>{
      if(!stressCalc)return null;
      const result=projectCaseResults(useSketchStore.getState(),stressCalc,resultView);
      if(result.status!=='CURRENT_CASE_RESULTS')return null;
      return new Map(result.rows.map(r=>[r.id,r.color]));
    },[stressCalc,revision,resultView]);
    // Keep one full-model GPU scene mounted while a branch is isolated.
    // Freeze hidden props (including view style) until the full graph is
    // revealed; current isolated geometry remains a separate, live projection.
    // Hidden meshes are noninteractive, not merely transparent.
    const isolated=!!branchId&&(nodes!==allNodes||segments!==allSegments);
    const full=useRef(null);
    if(!isolated)full.current={nodes:allNodes,segments:allSegments,is3D,chunkSize,stressColors};
    const cached=full.current;
    return (
        <group>
            {cached&&<group key="full-model" visible={!isolated} userData={{sketchFullLayer:true}}>
                <BatchedSketchGeometry {...cached} editable={!isolated&&editable} onContext={onContext}/>
                <LegacyNodeFittings nodes={cached.nodes} allNodes={cached.nodes} allSegments={cached.segments} is3D={cached.is3D}/>
            </group>}
            {isolated&&<group key="isolated-model" userData={{sketchIsolatedLayer:true}}>
                <BatchedSketchGeometry nodes={nodes} segments={segments} is3D={is3D} editable={editable} onContext={onContext} chunkSize={chunkSize} stressColors={stressColors}/>
                <LegacyNodeFittings nodes={nodes} allNodes={allNodes} allSegments={allSegments} is3D={is3D}/>
            </group>}
            <SketcherAnnotations is3D={is3D} selectedOnly={selectedOnlyLabels} resultOverlay={resultOverlay} resultView={resultView} labelBudget={labelBudget} visibleGraph={{nodes,segments}} />
            {editable&&<DraftingGuide3D />}
            <MeasureOverlay3D />
            {editable&&<DraftingPhantom visibleNodes={nodes}/>}
        </group>
    );
});

const LegacyNodeFittings=React.memo(function LegacyNodeFittings({nodes,allNodes,allSegments,is3D}){
 const previous=useRef(null);
 const fittingNodes=useMemo(()=>{const next=legacyFittingEntries(nodes,previous.current);previous.current=next;return next.entries;},[nodes]);
 const gridSize=useSketchStore(s=>s.gridSize),verticalAxis=useAppStore(s=>s.projectFrame.upAxis);
 const selectedNodeId=useSketchStore(s=>{const id=s.selectedNodeId,n=nodes[id];return n&&(n.type==='elbow'||n.type==='tee')?id:null;});
 if(!fittingNodes.length)return null;
 return <group>
            {fittingNodes.map(([id, node]) => {
                const conns = (connectionIndex(allSegments).byNode.get(id)||[]).map(seg=>({seg,isStart:seg.startNode===id}));
                const nodePos = node.pos;
                const connectedBores = conns.map(c => {
                    return Number(c.seg?.properties?.pipe?.od_mm??c.seg?.properties?.od_mm);
                });
                const known=connectedBores.filter(v=>Number.isFinite(v)&&v>0);
                // Legacy fitting marker is schematic, not a catalogue body.
                const pipeR = is3D&&known.length===connectedBores.length&&known.length?Math.max(...known)/2:gridSize*.4;
                const isNodeSel = selectedNodeId === id;

                // Direction vectors FROM this node to each connected node
                const dirs = conns.map(({ seg, isStart }) => {
                    const otherId = isStart ? seg.endNode : seg.startNode;
                    const other   = allNodes[otherId];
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

                if (node.type === 'tee' && is3D && conns.length === 3 && known.length === 3) {
                    const legs = conns.map(({ seg, isStart }, i) => {
                        const far = allNodes[isStart ? seg.endNode : seg.startNode]?.pos;
                        const v = far && far.map((x, k) => x - nodePos[k]), length_mm = v ? Math.hypot(...v) : 0;
                        return { dir: length_mm > 0 ? v.map(x => x / length_mm) : null, od_mm: connectedBores[i], length_mm };
                    });
                    const symbol = teeSymbol({ id, legs, verticalAxis });
                    if (symbol) return <ProtocolSymbol key={`tee-${id}`} items={symbol} position={nodePos} color={isNodeSel ? '#f59e0b' : null} raycast={() => {}} />;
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

 </group>;
});

// Isolate high-frequency pointer drafting updates from the canonical scene subtree.
function DraftingPhantom({visibleNodes}){
 const d=useSketchStore(s=>s.draftingState),start=visibleNodes[d.startNodeId]?.pos;
 if(!d.isDrawing||!start||!d.currentPos)return null;
 return <PhantomSegment startPos={start} endPos={[d.currentPos.x,d.currentPos.y,d.currentPos.z]}/>;
}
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

