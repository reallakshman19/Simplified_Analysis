import React,{useState} from 'react';import {useSketchStore} from '../SketcherStore.js';import {reviewWaterState,reviewStraightPressure} from './physicalInputScreen.js';
const fields=[['pressureMPa','Internal pressure MPa(g)'],['allowableMPa','S allowable MPa'],['qualityFactor','E quality'],['weldStrengthFactor','W weld factor'],['coefficientY','Y coefficient'],['corrosionMm','Total allowance mm'],['millTolerancePct','Mill tolerance %']];
const fmt=x=>Number.isFinite(x)?x.toPrecision(7):'—';
export function PhysicalInputScreenPanel({segmentId}){
 const member=useSketchStore(s=>s.segments.find(m=>m.id===segmentId)),[water,setWater]=useState({temperatureC:'',absoluteMPa:'',source:'',pureWater:false}),[pressure,setPressure]=useState({source:'',edition:'',zeroExternal:false,...Object.fromEntries(fields.map(([k])=>[k,'']))}),[waterResult,setWaterResult]=useState(null),[pressureResult,setPressureResult]=useState(null);
 const changeW=(k,v)=>{setWater(w=>({...w,[k]:v}));setWaterResult(null);},changeP=(k,v)=>{setPressure(p=>({...p,[k]:v}));setPressureResult(null);};
 const wr=waterResult,pr=pressureResult?.member===member?pressureResult.result:null;
 if(!member)return null;
 return <details className="rounded border border-slate-700 p-2" data-testid="iso08-input-screen"><summary>Pressure / water property diagnostics</summary>
 <details><summary>Water density (IF97)</summary><p>Pure water only; no default phase, pressure datum or fluid assignment.</p>
 <label><input type="checkbox" checked={water.pureWater} onChange={e=>changeW('pureWater',e.target.checked)}/> Confirm pure water</label>
 {['temperatureC','absoluteMPa','source'].map((k,i)=><label className="block" key={k}>{['Water temperature °C','Water absolute MPa','Water state source'][i]}<input className="ws-input w-full" aria-label={['Water temperature °C','Water absolute MPa','Water state source'][i]} value={water[k]} onChange={e=>changeW(k,e.target.value)}/></label>)}
 <button className="ws-btn ws-btn-sm" onClick={()=>setWaterResult(reviewWaterState(water))}>Review density</button>
 {wr&&<div data-testid="iso08-water-result">{wr.status} · {wr.message}{wr.calculation&&<p>{fmt(wr.calculation.densityKgM3)} kg/m³ · IAPWS R7-97(2012)</p>}</div>}</details>
 <details><summary>Straight pipe pressure equation</summary><p>Explicit supplied equation parameters only. No engineering/code approval.</p>
 <label><input type="checkbox" checked={pressure.zeroExternal} onChange={e=>changeP('zeroExternal',e.target.checked)}/> Confirm zero external gauge pressure</label>
 {[...fields,['edition','Named code edition'],['source','Allowable and factor source']].map(([k,l])=><label className="block" key={k}>{l}<input className="ws-input w-full" aria-label={l} value={pressure[k]} onChange={e=>changeP(k,e.target.value)}/></label>)}
 <button className="ws-btn ws-btn-sm" onClick={()=>setPressureResult({member,result:reviewStraightPressure(member,pressure)})}>Review pressure wall</button>
 {pr&&<div data-testid="iso08-pressure-result">{pr.status} · {pr.message}{pr.calculation&&<p>Pressure thickness {fmt(pr.calculation.pressureThicknessMm)} mm · Required nominal {fmt(pr.calculation.requiredNominalMm)} mm · Effective wall {fmt(pr.calculation.effectiveWallMm)} mm · equation ratio {fmt(pr.calculation.utilization)} · bounded capacity {fmt(pr.calculation.pressureCapacityMPa)} MPa</p>}</div>}</details></details>;
}
