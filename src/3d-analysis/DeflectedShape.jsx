import {useAdvancedView} from './advanced/viewStore.js';
import {visibility} from './advanced/section.js';
import React,{useMemo} from 'react';
import {Line} from '@react-three/drei';
import {Waves} from 'lucide-react';
import {useAnalysisStore} from './AnalysisStore';
import {useViewOptions} from './view/viewOptions.js';
import {useResultView} from './view/useResultView.js';
import {validMove} from './view/resultView.js';
import {deflectedPoints} from './view/deflectedShape.js';
export function DeflectedShapeToggle(){const v=useResultView(),show=useViewOptions(s=>s.showDeflected),toggle=useViewOptions(s=>s.toggleDeflected),scale=useViewOptions(s=>s.deflectScale),setScale=useViewOptions(s=>s.setDeflectScale);const ready=!!v.ds&&v.maximum>0&&v.factor>0;return <div className="flex items-center gap-1 text-xs"><button type="button" data-testid="3d-simplified-deflected-toggle" data-case={v.current?.id??''} data-scale={ready?v.factor:''} disabled={!ready} onClick={toggle} className={`ws-btn ws-btn-sm ${show&&ready?'ws-btn-success':''}`}><Waves size={12}/>{ready?`Deflected${v.current?` ${v.current.id}`:''} ×${v.factor}`:'Deflected'}</button><input aria-label="Deformation scale" data-testid="3d-simplified-deflected-scale" className="ws-input w-16" type="number" min="0.01" step="any" placeholder="Auto" value={scale??''} onChange={e=>setScale(e.target.value===''?null:Number(e.target.value))}/>{!ready&&<span className="text-slate-400">{v.ds?'No nonzero movement':'Run a frame or load case'}</span>}</div>;}
export function DeflectedShape(){const v=useResultView(),show=useViewOptions(s=>s.showDeflected),nodes=useAnalysisStore(s=>s.nodes),segments=useAnalysisStore(s=>s.segments);const {hidden,isolated}=useAdvancedView(),shown=useMemo(()=>visibility(nodes,segments,hidden,isolated),[nodes,segments,hidden,isolated]);const lines=useMemo(()=>!show||!v.ds||!v.factor?[]:shown.segments.flatMap(s=>{const a=nodes[s.startNode],b=nodes[s.endNode],da=v.ds[s.startNode],db=v.ds[s.endNode];if(!a||!b||!validMove(da)||!validMove(db))return [];return [{id:s.id,points:deflectedPoints(a.pos,b.pos,da,db,v.factor)}];}),[v,show,nodes,shown]);return lines.map(l=><Line key={l.id} points={l.points} color="#f59e0b" lineWidth={3} depthTest={false} renderOrder={10}/>);}
