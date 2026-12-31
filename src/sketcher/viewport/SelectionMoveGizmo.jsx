import React,{useEffect,useMemo,useRef} from 'react';
import {TransformControls} from '@react-three/drei';
import {useSketchStore} from '../SketcherStore';
import {selectedNodeIds} from '../commands/nodePatchHistory.js';
import {previewTransform,commitTransform} from '../commands/transformPreview.js';
import {useSketchViewportStore} from './viewportUiStore.js';
export function SelectionMoveGizmo({preserveRigid}){
 const nodes=useSketchStore(s=>s.nodes),segments=useSketchStore(s=>s.segments),selectedItems=useSketchStore(s=>s.selectedItems),selectedNodeId=useSketchStore(s=>s.selectedNodeId),selectedSegmentId=useSketchStore(s=>s.selectedSegmentId);
 const preview=useSketchStore(s=>s.transformPreview),target=useRef(null),gesture=useRef(null);
 const center=useMemo(()=>{
   const ids=[...selectedNodeIds({nodes,segments,selectedItems,selectedNodeId,selectedSegmentId})];
   if(!ids.length)return null;return [0,1,2].map(i=>ids.reduce((sum,id)=>sum+nodes[id].pos[i],0)/ids.length);
 },[nodes,segments,selectedItems,selectedNodeId,selectedSegmentId]);
 useEffect(()=>{if(!preview&&target.current&&center&&!gesture.current)target.current.position.set(...center);},[preview,center]);
 if(!center)return null;
 const begin=()=>{
   if(!target.current)return;
   const state=useSketchStore.getState();
   gesture.current={state,start:[...center]};
   useSketchStore.setState({transformPreview:null});
   useSketchViewportStore.getState().setGizmoReadout({delta:[0,0,0],moved:0,rigidChanges:0,supportCount:0});
 };
 const change=()=>{
   const g=gesture.current;if(!g||!target.current)return;const state=useSketchStore.getState();
   if(state.interactionMode==='view'||state.interactionEpoch!==g.state.interactionEpoch||state.nodes!==g.state.nodes||state.segments!==g.state.segments){
     gesture.current=null;
     useSketchStore.setState({transformPreview:null});
     useSketchViewportStore.getState().setGizmoReadout(null);
     return;
   }
   const delta=target.current.position.toArray().map((v,i)=>Math.round((v-g.start[i])*10)/10);
   const p=previewTransform(g.state,{kind:'translate',delta,preserveRigid,source:'gizmo'});
   useSketchStore.setState({transformPreview:p});
   useSketchViewportStore.getState().setGizmoReadout(p?{delta,moved:p.result.moved,rigidChanges:p.rigidChanges?.length||0,supportCount:p.supportIds?.length||0}:null);
 };
 const end=()=>{
   const g=gesture.current;
   gesture.current=null;
   useSketchViewportStore.getState().setGizmoReadout(null);
   if(!g)return;
   const state=useSketchStore.getState(),p=state.transformPreview;
   if(p?.command.source==='gizmo'){
     const next=commitTransform(state,p);
     if(next){
       useSketchStore.setState(next);
       useSketchViewportStore.getState().setToolMessage(
         p.supportIds?.length
           ?`Moved ${p.result.moved} node(s) (${p.supportIds.length} support location(s) shifted)`
           :`Moved ${p.result.moved} node(s) [${p.command.delta.map(v=>v.toFixed(1)).join(', ')}] mm`
       );
       return;
     }
   }
   useSketchStore.setState({transformPreview:null});
 };
 return <><group ref={target} position={center}/><TransformControls object={target} mode="translate" onMouseDown={begin} onObjectChange={change} onMouseUp={end}/></>;
}
