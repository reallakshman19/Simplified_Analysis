import {projectCaseResults} from './adapters/sketchCaseResults.js';
import {CaseResultGraphics} from './viewport/CaseResultGraphics.jsx';
import {useAnalysisStore} from '../3d-analysis/AnalysisStore.js';
import {connectionIndex} from './commands/connectionIndex.js';
import {takeLiveLabels,boundedNodeCandidates,boundedSegmentCandidates} from './viewport/labelCandidates.js';
import {limitViewportLabels} from './viewport/labelBudget.js';
import {createLabelRasterCache} from './viewport/labelRasterCache.js';
import React, { useMemo, useEffect,useRef,useLayoutEffect } from 'react';
import {useFrame} from '@react-three/fiber';
import {screenLabelLayout,worldPerScreenPixel} from './viewport/screenLabelLayout.js';
import { useSketchStore } from './SketcherStore';
import * as THREE from 'three';

// Fixed high-res canvas dimensions — text is always drawn sharp.
// The canvas pixel size is DECOUPLED from world-unit font size.
const CANVAS_H = 64;           // px — canvas height (affects DPI quality)
const FONT_PX = 28;            // px — actual rendered font size on the canvas
const labelRasterCache=createLabelRasterCache();
const PADDING_X = 14;          // px — horizontal padding inside the label background

/**
 * High-quality canvas sprite label.
 * Text is always rendered at FONT_PX, then the THREE.Sprite world-scale
 * is set by `worldHeight` (in scene mm units).
 */
const SpriteLabel = ({ position, text, pixelHeight, priority=false, color = '#f8fafc', bgAlpha = 0.7 }) => {
    const texture = useMemo(() => {
        const canvas=labelRasterCache.get(JSON.stringify([text,color,bgAlpha]),()=>{
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');

        ctx.font = `bold ${FONT_PX}px "Courier New", monospace`;
        const textW = ctx.measureText(text).width;

        canvas.width = Math.ceil(textW + PADDING_X * 2);
        canvas.height = CANVAS_H;

        // Re-apply font after canvas resize (resets context state)
        ctx.font = `bold ${FONT_PX}px "Courier New", monospace`;

        // Background pill
        const r = 8;
        ctx.fillStyle = `rgba(2, 6, 23, ${bgAlpha})`;
        ctx.beginPath();
        ctx.roundRect(0, 0, canvas.width, canvas.height, r);
        ctx.fill();

        // Text — vertically centred
        ctx.fillStyle = color;
        ctx.textBaseline = 'middle';
        ctx.fillText(text, PADDING_X, canvas.height / 2);
        return canvas;});
        const tex = new THREE.CanvasTexture(canvas);
        tex.needsUpdate = true;
        return tex;
    }, [text, color, bgAlpha]);

    useEffect(() => () => texture.dispose(), [texture]);
    // Derive world-space width from the canvas aspect ratio
    const aspect = texture.image
        ? texture.image.width / texture.image.height
        : 4;
    return (
        <sprite position={position} scale={[0,0,1]} userData={{anchor:position,aspect,pixelHeight,priority}} raycast={()=>{}}>
            <spriteMaterial map={texture} depthTest={false} transparent sizeAttenuation />
        </sprite>
    );
};

export const SketcherAnnotations = ({ is3D, selectedOnly = false,resultOverlay=false,resultView,labelBudget=0,visibleGraph }) => {
    const selectedNodeId = useSketchStore(s => s.selectedNodeId);
    const selectedSegmentId = useSketchStore(s => s.selectedSegmentId);
    const allNodes=useSketchStore(s=>s.nodes),allSegments=useSketchStore(s=>s.segments);
    const nodes=visibleGraph?.nodes??allNodes,segments=visibleGraph?.segments??allSegments;
    const selectedItems=useSketchStore(s=>s.selectedItems);
    const annotationScale = useSketchStore(s => s.annotationScale);
    const showNodeLabels = useSketchStore(s => s.showNodeLabels);
    const showLengthLabels = useSketchStore(s => s.showLengthLabels);
    const showNodeCoordinates = useSketchStore(s => s.showNodeCoordinates ?? true);
    const labelOpacity = useSketchStore(s => s.labelOpacity ?? 0.75);
    const segmentIndex=useMemo(()=>showLengthLabels&&(selectedOnly||labelBudget>0)?connectionIndex(segments).byId:null,[segments,showLengthLabels,selectedOnly,labelBudget]);
    const nodeEntries=useMemo(()=>!showNodeLabels?[]:selectedOnly?takeLiveLabels(selectedItems.nodes,selectedNodeId,id=>nodes[id]?[id,nodes[id]]:null,labelBudget):boundedNodeCandidates(nodes,selectedNodeId,labelBudget),[showNodeLabels,selectedOnly,selectedItems.nodes,selectedNodeId,nodes,labelBudget]);
    const segmentEntries=useMemo(()=>!showLengthLabels?[]:selectedOnly?takeLiveLabels(selectedItems.segments,selectedSegmentId,id=>segmentIndex.get(id),labelBudget):boundedSegmentCandidates(segments,selectedSegmentId,id=>segmentIndex?.get(id),labelBudget),[showLengthLabels,selectedOnly,selectedItems.segments,selectedSegmentId,segmentIndex,segments,labelBudget]);

    const calc=useAnalysisStore(s=>resultOverlay?s:null);
    const revision=useSketchStore(s=>s.modelRevision);
    const mapped=useMemo(()=>calc?projectCaseResults(useSketchStore.getState(),calc,resultView).rows:[],[calc,revision,resultView]);
    const visibleSpanIds=useMemo(()=>mapped.length?connectionIndex(segments).byId:null,[segments,mapped.length]);
    const visibleResultLabels=useMemo(()=>mapped.filter(r=>r.kind==='node'?nodes[r.id]&&(!selectedOnly||selectedItems.nodes.includes(r.id)||r.id===selectedNodeId):r.anchor&&visibleSpanIds.has(r.id)&&(!selectedOnly||selectedItems.segments.includes(r.id)||r.id===selectedSegmentId)).sort((a,b)=>Number(b.id===selectedNodeId||b.id===selectedSegmentId)-Number(a.id===selectedNodeId||a.id===selectedSegmentId)).slice(0,100),[mapped,nodes,visibleSpanIds,selectedOnly,selectedNodeId,selectedSegmentId,selectedItems]);
    const group=useRef(null),layoutEpoch=useRef(0),lastLayout=useRef(null);
    useLayoutEffect(()=>{layoutEpoch.current++;});
    const scratch=useMemo(()=>({p:new THREE.Vector3(),cameraPoint:new THREE.Vector3(),up:new THREE.Vector3(),ndc:new THREE.Vector3()}),[]);
    useFrame(({camera,size})=>{
      if(!group.current||!size.width||!size.height)return;
      camera.updateMatrixWorld();
      const world=camera.matrixWorld.elements,projection=camera.projectionMatrix.elements,old=lastLayout.current,epoch=layoutEpoch.current;
      if(old&&old.camera===camera&&old.width===size.width&&old.height===size.height&&old.epoch===epoch&&world.every((v,i)=>v===old.world[i])&&projection.every((v,i)=>v===old.projection[i]))return;
      lastLayout.current={camera,width:size.width,height:size.height,epoch,world:world.slice(),projection:projection.slice()};
      scratch.up.setFromMatrixColumn(camera.matrixWorld,1);
      const labels=[];
      for(const sprite of group.current.children){
        const d=sprite.userData,p=scratch.p.fromArray(d.anchor),depth=-scratch.cameraPoint.copy(p).applyMatrix4(camera.matrixWorldInverse).z;
        const unit=worldPerScreenPixel(camera.projectionMatrix.elements[5],depth,size.height,camera.isPerspectiveCamera);
        sprite.visible=false;if(!unit)continue;
        const h=d.pixelHeight,w=h*d.aspect;
        p.addScaledVector(scratch.up,unit*h);scratch.ndc.copy(p).project(camera);
        if(scratch.ndc.z < -1||scratch.ndc.z>1)continue;
        sprite.position.copy(p);sprite.scale.set(w*unit,h*unit,1);
        labels.push({id:sprite.uuid,x:(scratch.ndc.x+1)*size.width/2,y:(1-scratch.ndc.y)*size.height/2,w,h,priority:d.priority,sprite});
      }
      labels.sort((a,b)=>Number(b.priority)-Number(a.priority));
      const visible=screenLabelLayout(labels,size.width,size.height);
      for(const l of labels)l.sprite.visible=visible.has(l.id);
    });
    const limited=useMemo(()=>limitViewportLabels(nodeEntries,segmentEntries,selectedNodeId,selectedSegmentId,labelBudget),[nodeEntries,segmentEntries,selectedNodeId,selectedSegmentId,labelBudget]);
    const labelPixels=14*annotationScale; // Existing annotation scale controls screen-space size.

    return (
        <>
        {resultOverlay&&resultView?.mode!=='screen'&&<CaseResultGraphics rows={mapped} mode={resultView?.mode} scale={resultView?.scale??1} nodes={nodes} segments={segments}/>}
        <group ref={group}>
            {visibleResultLabels.map(r=><SpriteLabel key={'result-'+r.kind+'-'+r.id} position={r.anchor??nodes[r.id].pos} priority={true} text={r.id+' · '+(r.caseId?r.caseId+' · ':'')+r.label} pixelHeight={labelPixels} color={r.color??(String(r.status).toUpperCase().startsWith('FAIL')?'#f87171':r.ratio>.95?'#fbbf24':'#7dd3fc')} bgAlpha={.9}/>)}
            {/* ── Node Labels ─────────────────────────────────── */}
            {showNodeLabels && limited.nodes.map(([id, node]) => {
                const nodeTitle=node.meta?.nodeName? id+' · '+node.meta.nodeName:id;
                const labelStr = showNodeCoordinates
                    ? `${nodeTitle} (${Math.round(node.pos[0])}, ${Math.round(node.pos[1])}, ${Math.round(node.pos[2])})`
                    : nodeTitle;
                return (
                    <SpriteLabel
                        key={`label-${id}`}
                        position={node.pos}
                        priority={id===selectedNodeId}
                        text={labelStr}
                        pixelHeight={labelPixels}
                        color="#7dd3fc"   // sky-blue — distinct from white length labels
                        bgAlpha={labelOpacity}
                    />
                );
            })}

            {/* ── Segment Length Labels ────────────────────────── */}
            {showLengthLabels && limited.segments.map(seg => {
                const n1 = nodes[seg.startNode];
                const n2 = nodes[seg.endNode];
                if (!n1 || !n2) return null;

                const startVec = new THREE.Vector3(...n1.pos);
                const endVec   = new THREE.Vector3(...n2.pos);
                const diff     = endVec.clone().sub(startVec);
                const len      = diff.length();
                if (len < 1) return null;

                // Midpoint of the segment
                const mid = startVec.clone().lerp(endVec, 0.5);


                return (
                    <SpriteLabel
                        key={`len-${seg.id}`}
                        position={[mid.x, mid.y, mid.z]}
                        text={`${(len / 1000).toFixed(3)} m`}
                        priority={seg.id===selectedSegmentId}
                        pixelHeight={labelPixels}
                        color="#f8fafc"   // white
                        bgAlpha={Math.max(0.05, labelOpacity * 0.9)}
                    />
                );
            })}
        </group>
        </>
    );
};

export default SketcherAnnotations;
