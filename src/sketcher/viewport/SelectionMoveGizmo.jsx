import React,{useEffect,useMemo,useRef} from 'react';
import {TransformControls} from '@react-three/drei';
import {useSketchStore} from '../SketcherStore';
import {selectedNodeIds} from '../commands/nodePatchHistory.js';
import {previewTransform} from '../commands/transformPreview.js';
export function SelectionMoveGizmo({preserveRigid}){
 const nodes=useSketchStore(s=>s.nodes),segments=useSketchStore(s=>s.segments),selectedItems=useSketchStore(s=>s.selectedItems),selectedNodeId=useSketchStore(s=>s.selectedNodeId),selectedSegmentId=useSketchStore(s=>s.selectedSegmentId);
 const preview=useSketchStore(s=>s.transformPreview),target=useRef(null),gesture=useRef(null);
 const center=useMemo(()=>{
   const ids=[...selectedNodeIds({nodes,segments,selectedItems,selectedNodeId,selectedSegmentId})];
   if(!ids.length)return null;return [0,1,2].map(i=>ids.reduce((sum,id)=>sum+nodes[id].pos[i],0)/ids.length);
 },[nodes,segments,selectedItems,selectedNodeId,selectedSegmentId]);
 useEffect(()=>{if(!preview&&target.current&&center&&!gesture.current)target.current.position.set(...center);},[preview,center]);
 if(!center)return null;
 const begin=()=>{if(!target.current)return;const state=useSketchStore.getState();gesture.current={state,start:[...center]};useSketchStore.setState({transformPreview:null});};
 const change=()=>{
   const g=gesture.current;if(!g||!target.current)return;const state=useSketchStore.getState();
   if(state.interactionMode==='view'||state.interactionEpoch!==g.state.interactionEpoch||state.nodes!==g.state.nodes||state.segments!==g.state.segments)return;
   const delta=target.current.position.toArray().map((v,i)=>v-g.start[i]);
   const p=previewTransform(g.state,{kind:'translate',delta,preserveRigid,source:'gizmo'});
   useSketchStore.setState({transformPreview:p});
 };
 const end=()=>{gesture.current=null;};
 return <><group ref={target} position={center}/><TransformControls object={target} mode="translate" onMouseDown={begin} onObjectChange={change} onMouseUp={end}/></>;
}
