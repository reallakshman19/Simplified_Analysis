import React,{useMemo} from 'react';
import {useSketchStore} from '../SketcherStore';
import {useAppStore} from '../../store/appStore.js';
import {ProtocolSymbol} from '../../components/ProtocolSymbol.jsx';
import {sketchComponentSymbol} from './componentSymbols.js';
const noPick=()=>{};
const DETAIL_LIMIT=300; // above this many parts, draw the protocol's light silhouettes
const Body=React.memo(function Body({segment,a,b,segments,verticalAxis,detailTier,editable,onContext}){
 const selected=useSketchStore(s=>s.selectedSegmentId===segment.id||s.selectedItems.segments.includes(segment.id));
 const symbol=useMemo(()=>a&&b?sketchComponentSymbol(segment,a,b,segments,verticalAxis,detailTier):null,[segment,a,b,segments,verticalAxis,detailTier]);
 // No symbol only when the part has no length: there is nothing to draw.
 if(!symbol)return null;
 const pick=(e,context)=>{const s=useSketchStore.getState();if(!context&&s.activeTool!=='select')return;e.stopPropagation();s.setSelectedItems({nodes:[],segments:[]});s.setSelectedSegmentId(segment.id);if(context)onContext?.(e,'segment');};
 return <ProtocolSymbol items={symbol} position={a} color={selected?'#f59e0b':null} {...(editable?{onClick:e=>pick(e,false),onContextMenu:e=>pick(e,true)}:{raycast:noPick})}/>;
});
export function ComponentSymbolBodies({segments,allSegments,nodes,editable,onContext}){
 const verticalAxis=useAppStore(s=>s.projectFrame.upAxis),detailTier=segments.length>DETAIL_LIMIT?'compact_5p':'engineering_3d';
 return <group>{segments.map(s=><Body key={s.id} segment={s} a={nodes[s.startNode]?.pos} b={nodes[s.endNode]?.pos} segments={allSegments} {...{verticalAxis,detailTier,editable,onContext}}/>)}</group>;
}
