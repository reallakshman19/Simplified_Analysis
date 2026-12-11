import React,{useMemo} from 'react';
import {Html} from '@react-three/drei';
import {useAnalysisStore} from '../AnalysisStore';
import {useAdvancedView} from './viewStore.js';
import {useViewOptions} from '../view/viewOptions.js';
import {visibility,insideSection} from './section.js';
import {equipmentMarkers,equipmentColors} from './equipmentMarkers.js';
import {primaryRunState} from '../professional/runStatus.js';
import {visibleHit} from './SectionPlanes.jsx';
export function EquipmentControls(){const show=useAdvancedView(s=>s.showEquipment),set=useAdvancedView(s=>s.setShowEquipment);return <label className="text-xs"><input data-testid="3d-simplified-equipment-markers" type="checkbox" checked={show} onChange={e=>set(e.target.checked)}/> Equipment checks</label>;}
export function EquipmentMarkers(){
 const state=useAnalysisStore(),{hidden,isolated,section,showEquipment}=useAdvancedView(),scale=useViewOptions(s=>s.symbolScale);
 const shown=useMemo(()=>visibility(state.nodes,state.segments,hidden,isolated),[state.nodes,state.segments,hidden,isolated]);
 const markers=useMemo(()=>showEquipment?equipmentMarkers(state,primaryRunState(state).current,shown):[],[state,showEquipment,shown]);
 const select=(e,m)=>{if(!visibleHit(e))return;e.stopPropagation();const s=useAnalysisStore.getState();if(s.activeTool!=='select')return;if(m.kind==='nozzle')s.setSelectedNode(m.id);else s.selectSegments([m.id]);s.requestCamera('selected');};
 return markers.filter(m=>insideSection(m.pos,section)).map(m=><group key={`${m.kind}:${m.id}`} position={m.pos} userData={{equipment:m.kind,id:m.id,state:m.state}}><mesh onClick={e=>select(e,m)}><sphereGeometry args={[m.od*.7*scale,12,8]}/><meshBasicMaterial color={equipmentColors[m.state]} wireframe/></mesh><Html position={[0,m.od*scale,0]} style={{pointerEvents:'none',whiteSpace:'nowrap'}}><span data-testid={`3d-simplified-marker-${m.kind}-${m.id}`} className="text-xs bg-slate-900" style={{color:equipmentColors[m.state]}}>{m.kind} {m.id}: {m.state}</span></Html></group>);
}
