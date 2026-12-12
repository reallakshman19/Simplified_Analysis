import {useAdvancedView} from '../advanced/viewStore.js';
import {visibility,insideSection} from '../advanced/section.js';
import React,{useEffect,useState,useMemo} from 'react';
import {Html,Line} from '@react-three/drei';
import {useAnalysisStore} from '../AnalysisStore';
import {useResultView} from '../view/useResultView.js';
import {useViewOptions} from '../view/viewOptions.js';
import {viewNow} from '../view/viewClock.js';
import {autoScale,deflectedPoints} from '../view/deflectedShape.js';
import {validMove} from '../view/resultView.js';
import {thermalFactor,thermalLabels,operatingCase} from './thermalView.js';
import {primaryRunState} from './runStatus.js';
function useOperating(){const v=useResultView(),current=useAnalysisStore(s=>primaryRunState(s).current),nodes=useAnalysisStore(s=>s.nodes),scale=useViewOptions(s=>s.deflectScale);const ope=current?operatingCase(v.cases):null;const ds=ope?.nodeDisplacements;return {ds,scale:ds?(scale??autoScale(Object.values(nodes).map(n=>n.pos),ds)):0};}
export function ThermalControl(){const {ds,scale}=useOperating(),{animateThermal,setAnimateThermal,thermalPeriod,setThermalPeriod}=useViewOptions();return <div className="flex gap-1 items-center text-xs"><button type="button" className="ws-btn ws-btn-sm" data-testid="3d-simplified-thermal-animate" aria-pressed={animateThermal&&!!ds&&scale>0} onClick={()=>setAnimateThermal(!animateThermal)} disabled={!ds||!(scale>0)}>{animateThermal?'Stop animation':'Animate OPE'}</button><label>Cycle s <input className="ws-input w-14" type="number" min="0.1" step="0.1" value={thermalPeriod} onChange={e=>setThermalPeriod(Number(e.target.value))}/></label></div>;}
export function ThermalGrowth(){const {ds,scale}=useOperating(),nodes=useAnalysisStore(s=>s.nodes),segments=useAnalysisStore(s=>s.segments),animate=useViewOptions(s=>s.animateThermal),period=useViewOptions(s=>s.thermalPeriod),[elapsed,setElapsed]=useState(0);const ready=animate&&!!ds&&scale>0;const {hidden,isolated,section}=useAdvancedView(),shown=useMemo(()=>visibility(nodes,segments,hidden,isolated),[nodes,segments,hidden,isolated]);
useEffect(()=>{if(!ready)return;const start=viewNow();const timer=setInterval(()=>setElapsed((viewNow()-start)/1000),50);return()=>clearInterval(timer);},[ready,ds,period]);
const unitSystem=useAnalysisStore(s=>s.unitSystem);const labels=useMemo(()=>thermalLabels(nodes,segments,ds,unitSystem),[nodes,segments,ds,unitSystem]);if(!ready)return null;const factor=thermalFactor(elapsed,period,scale);return <group>{shown.segments.map(s=>{const a=nodes[s.startNode],b=nodes[s.endNode],da=ds[s.startNode],db=ds[s.endNode];return a&&b&&validMove(da)&&validMove(db)?<Line key={s.id} points={deflectedPoints(a.pos,b.pos,da,db,factor)} color="#fbbf24" lineWidth={3}/>:null})}{labels.filter(l=>shown.nodes[l.id]&&insideSection(l.pos,section)).map(l=><Html key={l.id} position={l.pos.map((x,i)=>x+factor*l.move[['dx_mm','dy_mm','dz_mm'][i]])} style={{pointerEvents:'none',whiteSpace:'nowrap',color:'white',fontSize:10,background:'#0f172a'}}>{l.label}</Html>)}</group>;
}
