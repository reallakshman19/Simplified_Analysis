import {visibleHit} from './advanced/sectionHit.js';
import React,{useMemo} from 'react';
import * as THREE from 'three';
import {hoverMesh,clearHover,openContext} from './view/meshInteraction.js';
import { Html } from '@react-three/drei';
import { useAnalysisStore } from './AnalysisStore';
import { useViewOptions } from './view/viewOptions.js';
import { supportDisplay } from './model/supportDisplay.js';
import { upVector } from './view/cameraMath.js';
import { useAdvancedView } from './advanced/viewStore.js';
const v=a=>new THREE.Vector3(...a),Y=new THREE.Vector3(0,1,0),Z=new THREE.Vector3(0,0,1);
const Paint=({color})=><meshBasicMaterial color={color} toneMapped={false}/>;
function Arrow({p,s}){
  const from=v(p.from),d=v(p.to).sub(from),length=d.length(),head=Math.min(.4*s,length*.5),q=new THREE.Quaternion().setFromUnitVectors(Y,d.normalize());
  return <group position={from} quaternion={q}><mesh position={[0,(length-head)/2,0]}><cylinderGeometry args={[.075*s,.075*s,length-head,12]}/><Paint color={p.color}/></mesh><mesh position={[0,length-head/2,0]}><coneGeometry args={[.175*s,head,16]}/><Paint color={p.color}/></mesh></group>;
}
function Coil({p,s}){
  const path=useMemo(()=>{const from=v(p.from),d=v(p.to).sub(from),q=new THREE.Quaternion().setFromUnitVectors(Y,d.clone().normalize());return new THREE.CatmullRomCurve3(Array.from({length:81},(_,i)=>{const t=i/80,ang=2*Math.PI*p.turns*t;return new THREE.Vector3(p.radius*Math.cos(ang),d.length()*t,p.radius*Math.sin(ang)).applyQuaternion(q).add(from);}));},[p]);
  return <mesh><tubeGeometry args={[path,80,.06*s,8,false]}/><Paint color={p.color}/></mesh>;
}
function Part({p,s}){
  if(p.type==='arrow')return <Arrow p={p} s={s}/>;
  if(p.type==='coil')return <Coil p={p} s={s}/>;
  if(p.type==='rod'){
    const start=v(p.from),end=v(p.to),dir=end.clone().sub(start),length=dir.length();
    return <mesh position={start.lerp(end,.5)} quaternion={new THREE.Quaternion().setFromUnitVectors(Y,dir.normalize())}><cylinderGeometry args={[.045*s,.045*s,length,8]}/><Paint color={p.color}/></mesh>;
  }
  if(p.type==='box')return <mesh><boxGeometry args={p.size}/><meshBasicMaterial color="#1e90ff" transparent opacity={.55} toneMapped={false}/></mesh>;
  if(p.type==='plate')return <mesh position={p.center} quaternion={new THREE.Quaternion().setFromUnitVectors(Y,v(p.normal))}><boxGeometry args={p.size}/><Paint color="#94a3b8"/></mesh>;
  return <mesh quaternion={new THREE.Quaternion().setFromUnitVectors(Z,v(p.axis))}><torusGeometry args={[p.radius,p.tube??.06*s,8,32]}/><Paint color={p.color??'#94a3b8'}/></mesh>;
}
export function SupportGlyph({id,node,onProperties}){
  const segments=useAnalysisStore(s=>s.segments),nodes=useAnalysisStore(s=>s.nodes),verticalAxis=useAnalysisStore(s=>s.verticalAxis);
  const scale=useViewOptions(s=>s.symbolScale),show=useViewOptions(s=>s.showSupportTags);
  const showHangers=useAdvancedView(s=>s.showHangers),activeTool=useAnalysisStore(s=>s.activeTool);
  const display=useMemo(()=>supportDisplay({id,node,nodes,segments,verticalAxis,scale}),[id,node,nodes,segments,verticalAxis,scale]);
  if(!display)return null;const {s,parts,tag,kind,held,hanger}=display;
  if(hanger&&!showHangers)return null;
  const select=e=>{if(!visibleHit(e))return false;e.stopPropagation();const st=useAnalysisStore.getState();if(st.activeTool==='support')st.setNodeSupport(id,{type:useViewOptions.getState().supportToolKind});st.setSelectedNode(id);if(hanger&&st.activeTool==='select')onProperties?.();return true;};
  return <group position={node.pos} userData={{supportGlyph:id,kind,held}} onClick={select} onPointerMove={e=>hoverMesh(e,'support',id)} onPointerOut={()=>clearHover('support',id)} onContextMenu={e=>openContext(e,'support',id)} onDoubleClick={e=>{if(select(e))useAnalysisStore.getState().requestCamera('selected');}}>
    {parts.map((p,i)=><Part key={i} p={p} s={s}/>)}
    {show&&<Html position={upVector(verticalAxis).map(x=>x*(Number.isFinite(s)?(hanger?2.65:1.3)*s:0))} center zIndexRange={[6,0]} style={{pointerEvents:hanger&&activeTool==='select'?'auto':'none'}}>
      {hanger?<button type="button" data-testid={`3d-simplified-support-tag-${id}`} aria-label={`Open hanger ${tag}`} disabled={activeTool!=='select'}
        className="text-[11px] font-medium whitespace-nowrap rounded border border-amber-600/70 bg-slate-900 text-amber-200 px-1.5"
        onPointerDown={e=>e.stopPropagation()} onClick={e=>{e.stopPropagation();useAnalysisStore.getState().setSelectedNode(id);onProperties?.();}}>{tag}</button>
        :<div data-testid={`3d-simplified-support-tag-${id}`} className="text-[10px] whitespace-nowrap bg-slate-900 text-slate-100 px-1 rounded">{tag}{parts.length?'':' · OD unavailable'}</div>}
    </Html>}
  </group>;
}
