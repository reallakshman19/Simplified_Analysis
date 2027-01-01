import {incidentEndpointHit,traceCanvasPick,nodePressOwner} from './endpointPick.js';
import {movedBeyondClick} from '../commands/contextExactEdit.js';
import {BlindFlangeBodies} from './BlindFlangeBodies.jsx';
import {ComponentSymbolBodies} from './ComponentSymbolBodies.jsx';
import {drawnByProtocol,hasCatalogueEnvelope,hasComponentSymbol,hasExactBody,hasWeldNeckBody,pipeOd} from './componentSymbols.js';
import {SupportSymbols} from './SupportSymbols.jsx';
import {supportDiameters,supportMembership} from './supportSymbols.js';
import {blindDiskDimensions} from '../commands/blindFlangeDisk.js';
import {createLocalSelection} from './localSelection.js';
import {AuthoredProfileBodies} from './AuthoredProfileBodies.jsx';
import {hasAuthoredProfile} from '../commands/authoredRevolvedProfile.js';
import {changedColorSlots} from './colorSlots.js';
import {localRenderPoint,renderOrigin} from './localRenderOrigin.js';
import {SourceElbowBodies} from './SourceElbowBodies.jsx';
import {sourceElbowRenderGroups} from './sourceElbowGrouping.js';
import {projectedIncidentEndpoint} from './screenPick.js';
import {segmentVisualRadius} from './segmentVisualRadius.js';
import {useSketchViewportStore} from './viewportUiStore.js';
import React, { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { useSketchStore } from '../SketcherStore';
import {CatalogueEnvelopeBodies,ValveDimensionWitnesses} from './CatalogueEnvelopeBodies.jsx';
import {WeldNeckBodies} from './WeldNeckBodies';
import {refreshInstanceIndex,indexedInstanceRaycast,indexedPipeInstanceRaycast,PIPE_SIDE_COUNT} from './instancePicking.js';
import {previewTransform,commitTransform} from '../commands/transformPreview.js';
import {buildSegmentAdjacency,changedNodePositions,affectedSegmentSlots,nodeSlots,groupNodeEntries,entryLayout,entryDirtySlots,reusePipeRenderEntries} from './renderIndex.js';

import {updateSpatialChunks} from './spatialRenderChunks.js';
import {projectPipeChunkNodes} from './pipeChunkNodes.js';
import {visibilityChangedSlots,visibleInstance} from './visibilitySlots.js';
const indexesByLayout=new WeakMap();
function indexFor(entries,idFor){const layout=entryLayout(entries);let index=indexesByLayout.get(layout);if(!index){index=new Map(entries.map((e,i)=>[idFor(e),i]));indexesByLayout.set(layout,index);}return index;}
const axisY = new THREE.Vector3(0, 1, 0);
const silentRaycast = () => {};
// Supports take the protocol's colours; an anchor's ball stays red so it is not read as a line stop.
const nodeColor = {anchor:'#ef4444',support:'#f8c34a',rest:'#f8c34a',guide:'#18d5c0',spring:'#d273ff',elbow:'#3b82f6',fitting:'#3b82f6',supportHold:'#a78bfa',free:'#ffa500'};

// Full rebuild only on structural changes; local edits enlarge conservative bounds.
function updateMatrices(m,slots,full,write){
  if(!slots.length&&!full)return;
  if(full)m.instanceMatrix.clearUpdateRanges();
  if(!full&&!m.geometry.boundingSphere)m.geometry.computeBoundingSphere();
  const sphere=new THREE.Sphere();
  for(const i of slots){
    const matrix=write(i);m.setMatrixAt(i,matrix);
    if(!full){
      m.instanceMatrix.addUpdateRange(i*16,16);
      if(m.boundingSphere)m.boundingSphere.union(sphere.copy(m.geometry.boundingSphere).applyMatrix4(matrix));
    }
  }
  m.instanceMatrix.needsUpdate=true;
  if(full||!m.boundingSphere)m.computeBoundingSphere();
  refreshInstanceIndex(m,slots,full);
}
function useInstanceColors(mesh,entries,colorFor,invalidate,activeIds,snapId,idFor,baseKey){
 const previous=useRef(null);
 const index=indexFor(entries,idFor);
 useLayoutEffect(()=>{
   const m=mesh.current,old=previous.current,entryChanges=old?entryDirtySlots(old.entries,entries):null,full=!old||old.mesh!==m||old.index!==index||old.baseKey!==baseKey||entryChanges===null;
   const slots=full?entries.map((_,i)=>i):[...changedColorSlots(index,old.activeIds,activeIds),...entryChanges];
   if(!full&&old.snapId!==snapId)for(const id of [old.snapId,snapId])if(index.has(id))slots.push(index.get(id));
   const color=new THREE.Color();if(full&&m.instanceColor)m.instanceColor.clearUpdateRanges();
   for(const i of new Set(slots)){m.setColorAt(i,color.set(colorFor(entries[i])));if(!full)m.instanceColor.addUpdateRange(i*3,3);}
   if(slots.length){m.instanceColor.needsUpdate=true;invalidate();}
   previous.current={mesh:m,index,entries,activeIds,snapId,baseKey};
 },[mesh,entries,colorFor,invalidate,index,activeIds,snapId,baseKey]);
}
const nodeIdFor=e=>e[0],pipeIdFor=e=>e.id;
// Group by primitive; instanceId maps back to the original engineering ID.
// A support's click area is 0.85 of the pipe OD against the ball's 0.53, so a pipe running towards the viewer does not cover it.
function supportBall(radius){const g=new THREE.SphereGeometry(radius,16,10),pick=new THREE.SphereGeometry(radius*.85/.53,16,10);g.computeBoundingSphere();pick.computeBoundingSphere();g.userData.pick=pick;return g;}
const SUPPORTS=new Set(['anchor','support','rest','guide','spring','supportHold']);
const NodeBatch=React.memo(function NodeBatch({ entries, type, is3D, editable, onContext,scope,diameters }) {
  const mesh = useRef(null);
  const drag = useRef(null);
  const nonSelectDown = useRef(false);
  const invalidate = useThree(s=>s.invalidate);
  const localIndex=indexFor(entries,nodeIdFor);
  const selectLocal=useMemo(()=>createLocalSelection(localIndex,'nodes'),[localIndex]);
  const selectedSet=useSketchStore(selectLocal);
  const snapped=useSketchStore(s=>localIndex.has(s.snapNodeId)?s.snapNodeId:null);
  const hovered=useSketchViewportStore(s=>localIndex.has(s.hoveredEntity?.kind==='node'?s.hoveredEntity.id:null)?s.hoveredEntity.id:null);
  const highlighted=snapped||hovered;
  const size = is3D ? 100 : 50;
  const pickIdentity=useMemo(()=>({sketchNodeIds:entries.map(e=>e[0]),sketchNodePickRadius:size}),[entries,size]);
  const ball=useMemo(()=>SUPPORTS.has(type)?supportBall(size*.75):null,[type,size]);useEffect(()=>()=>ball?.dispose(),[ball]);
  const previous=useRef(null);
  useLayoutEffect(()=>{
    const m=mesh.current,old=previous.current;
    const changed=old&&old.mesh===m&&old.size===size&&(!SUPPORTS.has(type)||old.diameters===diameters)?(entryDirtySlots(old.entries,entries)??nodeSlots(old.entries,entries)):null;
    const slots=changed===null?entries.map((_,i)=>i):[...new Set([...changed,...visibilityChangedSlots(indexFor(entries,nodeIdFor),old.scope,scope)])],matrix=new THREE.Matrix4();
    const origin=changed===null?renderOrigin(entries[0]?.[1]?.pos):old.origin;
    if(changed===null){m.position.set(...origin);m.updateMatrixWorld(true);}
    updateMatrices(m,slots,changed===null,i=>{
      const [id,node]=entries[i];if(!visibleInstance(id,scope))return matrix.makeScale(0,0,0);
      // A support ball stands just proud of its pipe, so the symbol's arrowheads stay visible.
      const od=SUPPORTS.has(type)?diameters.get(id):null,k=od?.53*od/(size*.75):1;
      return matrix.makeScale(k,k,k).setPosition(...localRenderPoint(node.pos,origin));
    });
    previous.current={mesh:m,entries,size,origin,scope,diameters};if(slots.length)invalidate();
  },[entries,size,invalidate,scope,diameters,type]);
  useInstanceColors(mesh,entries,([id])=>selectedSet.has(id)?'#38bdf8':id===highlighted?'#fde047':nodeColor[type]||nodeColor.free,invalidate,selectedSet,highlighted,nodeIdFor,type);
  const idAt=e=>entries[e.instanceId]?.[0];
  const down=e=>{
    nonSelectDown.current=false;
    if(e.button!==0)return;
    const id=idAt(e);if(!id)return;
    const s=useSketchStore.getState();
    if(s.measureMode)return;
    e.stopPropagation();
    traceCanvasPick('node-down',e,s);
    nodePressOwner.clear();
    if(s.activeTool!=='select'){nonSelectDown.current=true;s.handleInteractionClick(e.point,id,e.shiftKey,e.altKey);return;}
    s.setSelectedItems({nodes:[],segments:[]});s.setSelectedNodeId(id);
    nodePressOwner.begin(e,useSketchStore.getState(),id);
    if(s.interactionMode==='view'||useSketchViewportStore.getState().orbitMode)return;
    const start=[...s.nodes[id].pos];
    const normal=s.workingPlane==='XY'?[0,0,1]:s.workingPlane==='XZ'?[0,1,0]:[1,0,0];
    const plane=new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3(...normal),new THREE.Vector3(...start));
    const hit=e.ray.intersectPlane(plane,new THREE.Vector3());
    if(!hit)return;
    useSketchStore.setState({transformPreview:null});
    drag.current={id,start,normal,plane,origin:[e.nativeEvent?.clientX??e.clientX,e.nativeEvent?.clientY??e.clientY],moved:false,offset:hit?new THREE.Vector3(...start).sub(hit):new THREE.Vector3(),base:useSketchStore.getState()};
    e.target.setPointerCapture(e.pointerId);
  };
  const move=e=>{
    const d=drag.current;if(!d)return;e.stopPropagation();
    if(!d.moved&&!movedBeyondClick(d.origin,e.nativeEvent??e))return;d.moved=true;
    const hit=e.ray.intersectPlane(d.plane,new THREE.Vector3());if(!hit){useSketchStore.setState({transformPreview:null});return;}
    const pos=hit.add(d.offset).toArray();const axes=[0,1,2].filter(i=>!d.normal[i]);
    if(e.shiftKey){const [a,b]=axes;if(Math.abs(pos[a]-d.start[a])>=Math.abs(pos[b]-d.start[b]))pos[b]=d.start[b];else pos[a]=d.start[a];}
    const s=useSketchStore.getState();
    if(s.interactionMode==='view'||s.interactionEpoch!==d.base.interactionEpoch||s.nodes!==d.base.nodes||s.segments!==d.base.segments||s.selectedNodeId!==d.id){cancel();return;}
    const delta=pos.map((v,i)=>v-d.start[i]);
    // Direct graphical drag is one connected transaction; do not stretch a rigid port.
    const preview=previewTransform(s,{kind:'translate',delta,preserveRigid:true,source:'node-drag'});
    useSketchStore.setState({transformPreview:preview});
  };
  const cancel=()=>{nodePressOwner.clear();drag.current=null;const s=useSketchStore.getState();if(s.transformPreview?.command.source==='node-drag')useSketchStore.setState({transformPreview:null});};
  const up=e=>{if(!drag.current)return;e.stopPropagation();move(e);drag.current=null;e.target.releasePointerCapture(e.pointerId);
    const s=useSketchStore.getState(),p=s.transformPreview;
    if(p?.command.source!=='node-drag')return;
    const next=commitTransform(s,p);
    if(next){const warnings=p.supportIds.length?['Graphical move changed '+p.supportIds.length+' support locations; restraint definitions were not changed.']:[];useSketchStore.setState({...next,...(warnings.length?{importWarnings:[...s.importWarnings,...warnings]}:{})});}
    else useSketchStore.setState({transformPreview:null});
  };
  // The press selects the node; without onClick the release would hand the selection to the pipe behind it.
  const handlers=editable?{raycast:indexedInstanceRaycast,onClick:e=>{const s=useSketchStore.getState(),id=idAt(e);if(s.measureMode)return;if(nonSelectDown.current){nonSelectDown.current=false;e.stopPropagation();return;}traceCanvasPick('node-click',e,s);if(s.activeTool==='select'&&id){e.stopPropagation();const owned=nodePressOwner.consume(e,s);if(owned)return;if(s.selectedNodeId!==id){s.setSelectedItems({nodes:[],segments:[]});s.setSelectedNodeId(id);}}},onPointerDown:down,onPointerMove:move,onPointerUp:up,onPointerCancel:cancel,onContextMenu:e=>{const id=idAt(e);if(id){e.stopPropagation();const s=useSketchStore.getState();s.setSelectedItems({nodes:[],segments:[]});s.setSelectedNodeId(id);onContext?.(e,'node');}}}:{raycast:silentRaycast};
  return <instancedMesh key={entries.length} ref={mesh} args={[undefined,undefined,entries.length]} userData={pickIdentity} {...handlers}>
    {SUPPORTS.has(type)?<primitive object={ball} attach="geometry"/>:<octahedronGeometry args={[size,0]}/>}
    <meshBasicMaterial/>
  </instancedMesh>;
});

const PipeBatch=React.memo(function PipeBatch({ entries, nodes, editable, onContext,scope,stressColors }) {
  const {camera,gl}=useThree();
  const layout=entryLayout(entries);
  const adjacency=useMemo(()=>buildSegmentAdjacency(entries),[layout]);
  const mesh=useRef(null), invalidate=useThree(s=>s.invalidate);
  const pickIdentity=useMemo(()=>({sketchPipeEntries:entries}),[entries]);
  const localIndex=indexFor(entries,pipeIdFor);
  const selectLocal=useMemo(()=>createLocalSelection(localIndex,'segments'),[localIndex]);
  const selectedSet=useSketchStore(selectLocal);
  const hoveredSegId=useSketchViewportStore(s=>localIndex.has(s.hoveredEntity?.kind==='segment'?s.hoveredEntity.id:null)?s.hoveredEntity.id:null);
  const previous=useRef(null);
  useLayoutEffect(()=>{
    const m=mesh.current,old=previous.current,dirty=old?entryDirtySlots(old.entries,entries):null,full=!old||old.mesh!==m||dirty===null;
    const geometryDirty=full?[]:dirty.filter(i=>old.entries[i].radius!==entries[i].radius);
    const slots=full?entries.map((_,i)=>i):[...new Set([...geometryDirty,...affectedSegmentSlots(adjacency,changedNodePositions(old.nodes,nodes)),...visibilityChangedSlots(indexFor(entries,pipeIdFor),old.scope,scope)])];
    const matrix=new THREE.Matrix4(),q=new THREE.Quaternion();
    const origin=full?renderOrigin(nodes[entries[0]?.startNode]?.pos):old.origin;
    if(full){m.position.set(...origin);m.updateMatrixWorld(true);}
    updateMatrices(m,slots,full,i=>{
      const item=entries[i],pa=nodes[item.startNode]?.pos,pb=nodes[item.endNode]?.pos;
      if(!pa||!pb||!visibleInstance(item.id,scope))return matrix.makeScale(0,0,0);
      const a=new THREE.Vector3(...localRenderPoint(pa,origin)),b=new THREE.Vector3(...localRenderPoint(pb,origin)),d=b.clone().sub(a),length=d.length();
      if(!length)return matrix.makeScale(0,0,0).setPosition(a);
      q.setFromUnitVectors(axisY,d.normalize());
      return matrix.compose(a.lerp(b,.5),q,new THREE.Vector3(item.radius,length,item.radius));
    });
    previous.current={mesh:m,entries,nodes,origin,scope};if(slots.length)invalidate();
  },[entries,nodes,adjacency,invalidate,scope]);
  useInstanceColors(mesh,entries,item=>stressColors?(stressColors.get(item.id)??'#64748b'):selectedSet.has(item.id)?'#f59e0b':item.id===hoveredSegId?'#7dd3fc':item.fitting?'#32cd32':item.unknownOD?'#b4a284':'#94a3b8',invalidate,selectedSet,hoveredSegId,pipeIdFor,stressColors??'pipe');
  const pick=(e,context)=>{const item=entries[e.instanceId],id=item?.id,s=useSketchStore.getState();if(s.measureMode||!id||(!context&&s.activeTool!=='select'))return;traceCanvasPick('pipe-click',e,s);if(!context&&nodePressOwner.consume(e,s)){e.stopPropagation();return;}const a=s.nodes[item.startNode]?.pos,b=s.nodes[item.endNode]?.pos;if(!a||!b||a.every((v,i)=>v===b[i]))return;e.stopPropagation();s.setSelectedItems({nodes:[],segments:[]});const endpoints=[item.startNode,item.endNode],rect=gl.domElement.getBoundingClientRect();const endpoint=projectedIncidentEndpoint({endpoints,nodes:s.nodes,camera,size:{width:rect.width,height:rect.height},pointerPx:{x:e.clientX-rect.left,y:e.clientY-rect.top}})??incidentEndpointHit({endpoints,pipeDistance:e.distance,pipeRadius:item.radius,hits:e.intersections});
    if(endpoint&&s.nodes[endpoint]){s.setSelectedNodeId(endpoint);if(context)onContext?.(e,'node');return;}
    s.setSelectedSegmentId(id,e.point?.toArray?.());if(context)onContext?.(e,'segment');};
  return <instancedMesh key={entries.length} ref={mesh} args={[undefined,undefined,entries.length]} userData={pickIdentity} {...(editable?{raycast:indexedPipeInstanceRaycast,onClick:e=>pick(e,false),onContextMenu:e=>pick(e,true)}:{raycast:silentRaycast})}>
    <cylinderGeometry args={[1,1,1,PIPE_SIDE_COUNT]}/><meshBasicMaterial/>
  </instancedMesh>;
});
export const BatchedSketchGeometry=React.memo(function BatchedSketchGeometry({nodes,segments,is3D,editable,onContext,nodeScope=null,segmentScope=null,chunkSize=0,stressColors=null}){
  const gridSize=useSketchStore(s=>s.gridSize);
  // This radius is a display symbol, not an inferred engineering diameter.
  const schematicRadius=gridSize*.4;
  // Support membership and pipe sizes change with topology only, not while a node is dragged.
  const supportRef=useRef(null);
  const supportKey=useMemo(()=>{const next=supportMembership(nodes,supportRef.current);supportRef.current=next;return next.key;},[nodes]);
  const diameters=useMemo(()=>supportDiameters(nodes,segments,s=>2*(is3D?pipeOd(s)/2||schematicRadius:schematicRadius)),[supportKey,segments,is3D,schematicRadius]);
  const grouped=useRef(null);
  const groups=useMemo(()=>{const next=groupNodeEntries(nodes,grouped.current);grouped.current=next;return next.groups;},[nodes]);
  const nodePartition=useRef({});
  const nodeChunks=useMemo(()=>{const next={};for(const [type,entries] of Object.entries(groups))next[type]=updateSpatialChunks(entries,e=>e[1].pos,chunkSize,nodePartition.current[type]);nodePartition.current=next;return next;},[groups,chunkSize]);
  const elbowSegments=useMemo(()=>segments.filter(s=>s.properties?.sourceElbowArc||s.properties?.editedElbowArc),[segments]);
  const lastElbows=useRef(null);
  const elbowGroups=useMemo(()=>{const next=is3D?sourceElbowRenderGroups(elbowSegments,nodes,lastElbows.current):null;lastElbows.current=next;return next;},[elbowSegments,nodes,is3D]);
  // Preserve pipe instance-array identity when an elbow pose changes but its
  // physical/schematic membership does not.
  const elbowMembership=elbowGroups?[...elbowGroups.ids].join('\u0000'):'';
  const pipeSegments=useMemo(()=>is3D?segments.filter(s=>!hasExactBody(s)&&!hasComponentSymbol(s)&&!elbowGroups.ids.has(s.id)):segments,[segments,is3D,elbowMembership]);
  const blindDisks=useMemo(()=>is3D?segments.filter(s=>!hasAuthoredProfile(s)&&blindDiskDimensions(s)&&(!segmentScope||segmentScope.has(s.id))):[],[segments,is3D,segmentScope]);
  const symbolSegments=useMemo(()=>is3D?segments.filter(s=>drawnByProtocol(s)&&!elbowGroups.ids.has(s.id)&&(!segmentScope||segmentScope.has(s.id))):[],[segments,is3D,segmentScope,elbowMembership]);
  const envelopeSegments=useMemo(()=>is3D?segments.filter(s=>!hasAuthoredProfile(s)&&hasCatalogueEnvelope(s)):[],[segments,is3D]);
  const visibleEnvelopes=useMemo(()=>segmentScope?envelopeSegments.filter(s=>segmentScope.has(s.id)):envelopeSegments,[envelopeSegments,segmentScope]);
  const wnSegments=useMemo(()=>is3D?segments.filter(s=>!hasAuthoredProfile(s)&&hasWeldNeckBody(s)):[],[segments,is3D]);
  const previousPipes=useRef(null);
  const pipes=useMemo(()=>{const next=pipeSegments.map(s=>{
    const od=Number(s.properties?.pipe?.od_mm??s.properties?.od_mm??s.od_mm??s.properties?.pipeOdMm??s.pipeOdMm);
    return {id:s.id,startNode:s.startNode,endNode:s.endNode,radius:segmentVisualRadius(s,is3D,schematicRadius),unknownOD:is3D&&!(od>0&&Number.isFinite(od)),fitting:(s.properties?.type??s.type)==='FITTING_LEG'};
  });const stable=reusePipeRenderEntries(previousPipes.current,next);previousPipes.current=stable;return stable;},[pipeSegments,is3D,schematicRadius]);
  const pipePartition=useRef(null);
  const pipeChunks=useMemo(()=>{const next=updateSpatialChunks(pipes,e=>{const a=nodes[e.startNode]?.pos,b=nodes[e.endNode]?.pos;return a&&b?a.map((v,i)=>(v+b[i])/2):a??b??[0,0,0];},chunkSize,pipePartition.current);pipePartition.current=next;return next.chunks;},[pipes,chunkSize]);
  const pipeProjection=useRef(null);
  const localPipeNodes=useMemo(()=>{const next=projectPipeChunkNodes(pipeChunks,nodes,pipeProjection.current);pipeProjection.current=next;return next.projections;},[pipeChunks,nodes]);
  const authoredProfiles=useMemo(()=>is3D?segments.filter(s=>hasAuthoredProfile(s)&&(!segmentScope||segmentScope.has(s.id))):[],[segments,is3D,segmentScope]);
  const valveSegments=useMemo(()=>segments.filter(s=>s.properties?.valveDisplayEnvelope&&(!segmentScope||segmentScope.has(s.id))),[segments,segmentScope]);
  const visibleWn=useMemo(()=>segmentScope?wnSegments.filter(s=>segmentScope.has(s.id)):wnSegments,[wnSegments,segmentScope]);
  const visibleElbows=useMemo(()=>elbowGroups&&(segmentScope?new Map([...elbowGroups.groups].map(([key,items])=>[key,items.filter(x=>segmentScope.has(x.id))]).filter(([,items])=>items.length)):elbowGroups.groups),[elbowGroups,segmentScope]);
  return <group>{Object.entries(nodeChunks).flatMap(([type,part])=>part.chunks.map((entries,i)=><NodeBatch key={type+':'+i} {...{entries,type,is3D,editable,onContext,diameters}} scope={nodeScope}/>))}<SupportSymbols {...{nodes,segments,diameters}}/>{pipeChunks.map((entries,i)=><PipeBatch key={i} entries={entries} nodes={localPipeNodes[i]} editable={editable} onContext={onContext} scope={segmentScope} stressColors={stressColors}/>)}{is3D&&<ValveDimensionWitnesses segments={valveSegments} nodes={nodes}/>}<ComponentSymbolBodies segments={symbolSegments} {...{nodes,editable,onContext}} allSegments={segments}/><BlindFlangeBodies segments={blindDisks} {...{nodes,editable,onContext}}/><AuthoredProfileBodies segments={authoredProfiles} {...{nodes,editable,onContext}}/><CatalogueEnvelopeBodies segments={visibleEnvelopes} {...{nodes,editable,onContext}}/><WeldNeckBodies segments={visibleWn} {...{nodes,editable,onContext}}/>{visibleElbows&&<SourceElbowBodies groups={visibleElbows} {...{editable,onContext}}/>}</group>;
});
