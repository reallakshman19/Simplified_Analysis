import {coverageMessage} from '../advanced/windCoverage.js';
import {convertDisplay} from '../advanced/units.js';
import {segmentsAt} from '../advanced/modelIndex.js';
import {odMm} from './vectorMath.js';
import {supportKind} from '../model/supportPresets.js';
export const validMove=d=>d&&['dx_mm','dy_mm','dz_mm'].every(k=>Number.isFinite(d[k]));
export const magnitude=d=>validMove(d)?Math.hypot(d.dx_mm,d.dy_mm,d.dz_mm):null;
export function resultCases(supportLoads,codeStress){
  const support=!supportLoads?.pending&&!supportLoads?.failed?supportLoads?.loadCases?.cases??[]:[];
  const code=codeStress?.status==='done'?codeStress.cases??[]:[];
  const categories=[...(codeStress?.status==='done'?codeStress.code??[]:[]),...(!supportLoads?.pending&&!supportLoads?.failed?supportLoads?.loadCases?.code??[]:[])];
  const ids=new Map();
  for(const c of [...support,...code]) if(c.id && (Array.isArray(c.rows)&&c.rows.length || Object.values(c.nodeDisplacements??{}).some(validMove))) {
    const previous=ids.get(c.id);if(!previous||!Object.values(previous.nodeDisplacements??{}).some(validMove)&&Object.values(c.nodeDisplacements??{}).some(validMove))ids.set(c.id,c);
  }
  for(const c of categories)if(['SUS','OPE','OCC'].includes(c.id)&&c.rows?.length&&!ids.has(c.id))ids.set(c.id,{id:c.id,label:c.label??c.id});
  return [...ids.values()];
}
export function resolveCase(supportLoads,codeStress,requested){
  const cases=resultCases(supportLoads,codeStress),current=pickCase(cases,requested),id=current?.id;
  const loads=supportLoads&&!supportLoads.pending&&!supportLoads.failed?supportLoads:null;
  const code=codeStress?.status==='done'?codeStress:null;
  const support=loads?.loadCases?.cases?.find(c=>c.id===id),stress=code?.cases?.find(c=>c.id===id);
  const hasMove=c=>Object.values(c?.nodeDisplacements??{}).some(validMove);
  const movement=hasMove(support)?support:hasMove(stress)?stress:null;
  const ds=movement?.nodeDisplacements??(!current&&Object.values(loads?.frame?.nodeDisplacements??{}).some(validMove)?loads.frame.nodeDisplacements:null);
  return {cases,current,ds,supportLoads:loads,movementSource:movement?(movement===support?loads.methodId??'Support loads':'CODE_PCD'):ds?loads.methodId??'Frame':null,
    supportAvailable:!!(support?.rows?.length||!loads?.loadCases&&loads?.supportReactions?.length),fallback:requested&&requested!==id?`Requested ${requested} unavailable; showing ${id??'no case'}.`:null};
}
export const pickCase=(cases,id)=>cases.find(c=>c.id===id)??cases.find(c=>c.id==='OPE')??cases.find(c=>c.id==='SUS')??cases[0]??null;
export function pickStressCategory(categories, caseId, explicit) {
  const related = caseId === 'OPE' ? 'EXP' : caseId;
  return categories.find(category => category.id === explicit)
    ?? categories.find(category => category.id === related) ?? categories[0] ?? null;
}
export const maxMove=ds=>Object.values(ds??{}).reduce((a,d)=>Math.max(a,magnitude(d)??0),0);
export const movementOfSegment=(s,ds)=>{const a=magnitude(ds?.[s.startNode]),b=magnitude(ds?.[s.endNode]);return a===null||b===null?null:Math.max(a,b);};
export const MOVEMENT_COLORS=['#3b82f6','#06b6d4','#22c55e','#f59e0b','#ef4444'];
export const moveColor=(v,max)=>!Number.isFinite(v)||v<0?'#475569':MOVEMENT_COLORS[max>0?Math.min(4,Math.floor(v/max*5)):0];
export const STRESS_COLORS=['#32cd32','#ffff00','#ff0000'];
export const TYPE_COLORS={PIPE:'#60a5fa',ELBOW:'#4ade80',BEND:'#4ade80',TEE:'#f472b6',VALVE:'#fb923c',FLANGE:'#c084fc',REDUCER:'#fcd34d',SUPPORT:'#94a3b8',RIGID:'#f0abfc'};
export function legRatio(r,sa){return Number.isFinite(r?.ratio)?r.ratio:Number.isFinite(r?.Sb_psi)&&sa>0?r.Sb_psi/sa:null;}
export function legendFor({colorMode,calcMethod,codeStress,legResults=[],maxMove_mm,caseId,segments=[],deflectScale,unitSystem='si'}){
  if(colorMode==='disp'){const d=convertDisplay(maxMove_mm,'length',unitSystem),maximum=d.value;return {title:`Movement ${caseId??'—'} (${d.unit})`,items:maximum===0?[{color:MOVEMENT_COLORS[0],label:'0 — zero movement'}]:maximum===null?[{color:'#475569',label:'No movement data'}]:MOVEMENT_COLORS.map((color,i)=>({color,label:Number.isFinite(maximum)?`${(maximum*i/5).toPrecision(3)}–${(maximum*(i+1)/5).toPrecision(3)}`:'—'})),note:deflectScale?`Drawn ×${deflectScale}`:'Grey: no movement data'};}
  if(colorMode==='stress'){const code=calcMethod==='CODE_PCD';return {title:code?'B31.3 code stress':'Per-leg stress',items:['< 0.5','0.5–< 1.0','≥ 1.0'].map((label,i)=>({label,color:STRESS_COLORS[i]})).concat({color:'#475569',label:'No ratio'}),note:code?(codeStress?.status==='running'?'Running':codeStress?.status==='failed'?'Solve failed':!codeStress?'Not run':(coverageMessage(codeStress?.windCoverage)||'Grey: no ratio or allowable source')):'Ratio = Sb / Sa'};}
  const types=[...new Set(segments.map(s=>s.rigid?'RIGID':s.compType??'PIPE'))];return {title:'Component type',items:types.map(t=>({label:t,color:TYPE_COLORS[t]??TYPE_COLORS.PIPE}))};
}
export function nodeRadius(id,node,segments){const od=segmentsAt(segments,id).map(odMm).filter(x=>Number.isFinite(x)&&x>0);if(!od.length)return null;return Math.max(15,Math.max(...od)*(['free','node'].includes(node.type)&&!node.supportType?.trim()?0.35:supportKind(node.supportType||node.type)?0.53:0.6));}
export const labelVisible=(mode,count,support,active)=>active||(mode==='auto'?(count<=60||support):mode==='all'||(mode==='supports'&&support));
