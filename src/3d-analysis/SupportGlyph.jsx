import {visibleHit} from './advanced/sectionHit.js';
import React,{useEffect,useMemo} from 'react';
import {hoverMesh,clearHover,openContext} from './view/meshInteraction.js';
import { Html } from '@react-three/drei';
import { useAnalysisStore } from './AnalysisStore';
import { useViewOptions } from './view/viewOptions.js';
import { supportDisplay } from './model/supportDisplay.js';
import { pickGeometry,symbolGeometry } from '../core/graphics/symbolGeometry.js';
import { upVector } from './view/cameraMath.js';
import { useAdvancedView } from './advanced/viewStore.js';
export function SupportGlyph({id,node,onProperties}){
  const segments=useAnalysisStore(s=>s.segments),nodes=useAnalysisStore(s=>s.nodes),verticalAxis=useAnalysisStore(s=>s.verticalAxis);
  const scale=useViewOptions(s=>s.symbolScale),show=useViewOptions(s=>s.showSupportTags);
  const showHangers=useAdvancedView(s=>s.showHangers),activeTool=useAnalysisStore(s=>s.activeTool);
  const display=useMemo(()=>supportDisplay({id,node,nodes,segments,verticalAxis,scale}),[id,node,nodes,segments,verticalAxis,scale]);
  // The same symbol keeps its geometry when an unrelated part of the model changes.
  const shape=display?JSON.stringify(display.items):'';
  const geometry=useMemo(()=>display?.items.length?{draw:symbolGeometry(display.items),pick:pickGeometry(display.items,.2*display.s)}:null,[shape]);
  useEffect(()=>()=>{geometry?.draw?.dispose();geometry?.pick?.dispose();},[geometry]);
  if(!display)return null;const {tagAt,tag,kind,held,hanger,families}=display;
  if(hanger&&!showHangers)return null;
  const select=e=>{if(!visibleHit(e))return false;e.stopPropagation();const st=useAnalysisStore.getState();if(st.activeTool==='support')st.setNodeSupport(id,{type:useViewOptions.getState().supportToolKind});st.setSelectedNode(id);if(hanger&&st.activeTool==='select')onProperties?.();return true;};
  return <group position={node.pos} userData={{supportGlyph:id,kind,held,families}} onClick={select} onPointerMove={e=>hoverMesh(e,'support',id)} onPointerOut={()=>clearHover('support',id)} onContextMenu={e=>openContext(e,'support',id)} onDoubleClick={e=>{if(select(e))useAnalysisStore.getState().requestCamera('selected');}}>
    {geometry?.draw&&<mesh geometry={geometry.draw}><meshBasicMaterial vertexColors toneMapped={false}/></mesh>}
    {geometry?.pick&&<mesh geometry={geometry.pick} visible={false}><meshBasicMaterial/></mesh>}
    {show&&<Html position={upVector(verticalAxis).map(x=>x*tagAt)} center zIndexRange={[6,0]} style={{pointerEvents:hanger&&activeTool==='select'?'auto':'none'}}>
      {hanger?<button type="button" data-testid={`3d-simplified-support-tag-${id}`} aria-label={`Open hanger ${tag}`} disabled={activeTool!=='select'}
        className="text-[11px] font-medium whitespace-nowrap rounded border border-amber-600/70 bg-slate-900 text-amber-200 px-1.5"
        onPointerDown={e=>e.stopPropagation()} onClick={e=>{e.stopPropagation();useAnalysisStore.getState().setSelectedNode(id);onProperties?.();}}>{tag}</button>
        :<div data-testid={`3d-simplified-support-tag-${id}`} className="text-[10px] whitespace-nowrap bg-slate-900 text-slate-100 px-1 rounded">{tag}{geometry?'':display.od_mm>0?'':' · OD unavailable'}</div>}
    </Html>}
  </group>;
}
