import React,{useMemo} from 'react';
import {Html} from '@react-three/drei';
import {useAnalysisStore} from '../AnalysisStore';
import {useAdvancedView} from './viewStore.js';
import {useViewOptions} from '../view/viewOptions.js';
import {visibility,insideSection} from './section.js';
import {equipmentMarkers,equipmentColors} from './equipmentMarkers.js';
import {primaryRunState} from '../professional/runStatus.js';
import {visibleHit} from './sectionHit.js';
import {CircleGauge} from 'lucide-react';
import {equipmentNodeId} from '../model/equipmentConfig.js';
import {segmentsAt} from './modelIndex.js';
import {odMm} from '../view/vectorMath.js';
import {upVector} from '../view/cameraMath.js';
export function EquipmentControls(){const show=useAdvancedView(s=>s.showEquipment),set=useAdvancedView(s=>s.setShowEquipment);return <label className="text-xs"><input data-testid="3d-simplified-equipment-markers" type="checkbox" checked={show} onChange={e=>set(e.target.checked)}/> Equipment checks</label>;}
export function EquipmentMarkers(){
 const state=useAnalysisStore(),{hidden,isolated,section,showEquipment}=useAdvancedView(),scale=useViewOptions(s=>s.symbolScale);
 const shown=useMemo(()=>visibility(state.nodes,state.segments,hidden,isolated),[state.nodes,state.segments,hidden,isolated]);
 const markers=useMemo(()=>showEquipment?equipmentMarkers(state,primaryRunState(state).current,shown):[],[state,showEquipment,shown]);
 const select=(e,m)=>{if(!visibleHit(e))return;e.stopPropagation();const s=useAnalysisStore.getState();if(s.activeTool!=='select')return;if(m.kind==='nozzle')s.setSelectedNode(m.id);else s.selectSegments([m.id]);s.requestCamera('selected');};
 return markers.filter(m=>insideSection(m.pos,section)).map(m=><group key={`${m.kind}:${m.id}`} position={m.pos} userData={{equipment:m.kind,id:m.id,state:m.state}}><mesh onClick={e=>select(e,m)}><sphereGeometry args={[m.od*.7*scale,12,8]}/><meshBasicMaterial color={equipmentColors[m.state]} wireframe/></mesh><Html position={[0,m.od*scale,0]} style={{pointerEvents:'none',whiteSpace:'nowrap'}}><span data-testid={`3d-simplified-marker-${m.kind}-${m.id}`} className="text-xs bg-slate-900" style={{color:equipmentColors[m.state]}}>{m.kind} {m.id}: {m.state}</span></Html></group>);
}

export function PumpControls() {
 const hasPumps=useAnalysisStore(s=>s.equipmentConfig?.connections.some(connection=>connection.kind==='pump'));
 const show=useAdvancedView(s=>s.showPumpConnections),set=useAdvancedView(s=>s.setShowPumpConnections);
 return hasPumps?<label className="text-xs"><input type="checkbox" checked={show} onChange={e=>set(e.target.checked)}/> Pump connections</label>:null;
}

export function PumpMarkers({nodes,section,onSelect}) {
 const connections=useAnalysisStore(s=>s.equipmentConfig.connections),segments=useAnalysisStore(s=>s.segments);
 const axis=useAnalysisStore(s=>s.verticalAxis),activeTool=useAnalysisStore(s=>s.activeTool);
 const selectedNode=useAnalysisStore(s=>s.selectedNodeId),show=useAdvancedView(s=>s.showPumpConnections);
 const scale=useViewOptions(s=>s.symbolScale),current=useAnalysisStore(s=>primaryRunState(s).current);
 const pending=useAnalysisStore(s=>s.viewSupportLoads?.pending);
 const result=useAnalysisStore(s=>s.equipmentLoads?.revision===s.analysisRevision?s.equipmentLoads:null);
 if(!show)return null;
 const countByNode=new Map(),up=upVector(axis);
 return connections.filter(connection=>connection.kind==='pump').map(connection=>{
  const nodeId=equipmentNodeId(connection,segments),node=nodes[nodeId];
  if(!node||!insideSection(node.pos,section))return null;
  const size=scale*Math.max(100,...segmentsAt(segments,nodeId).map(odMm).filter(Number.isFinite));
  const count=countByNode.get(nodeId)??0;
  countByNode.set(nodeId,count+1);
  const side=axis==='X'?1:0;
  const pos=node.pos.map((value,i)=>value+size*(up[i]*1.25+(i===side?1.6+count:0)));
  const hasLoads=current&&Object.values(result?.connections?.[connection.id]?.records??{}).some(record=>record.wrench);
  const status=hasLoads?'Current loads':current&&pending?'Updating loads':'Loads unavailable';
  return <Html key={connection.id} position={pos} center zIndexRange={[7,1]} style={{pointerEvents:activeTool==='select'?'auto':'none'}}>
   <button type="button" className={'group ws-btn ws-btn-sm whitespace-nowrap bg-slate-900 '+(hasLoads?'text-sky-200':'text-slate-300')}
     title={`${connection.id} · ${status}`} aria-label={`Open pump loads for ${connection.id}`} disabled={activeTool!=='select'}
     data-testid={`3d-simplified-pump-marker-${connection.id}`} onPointerDown={e=>e.stopPropagation()} onClick={e=>{e.stopPropagation();onSelect(connection.id,nodeId);}}>
    <CircleGauge size={15} aria-hidden="true"/><span className={selectedNode===nodeId?'':'hidden group-hover:inline group-focus-visible:inline'}>{node.supportTag||connection.id}</span>
   </button>
  </Html>;
 });
}
