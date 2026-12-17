import {segmentById} from '../advanced/modelIndex.js';
import {odMm,wallMm,norm,sub} from './vectorMath.js';
import {magnitude,legRatio,resolveCase} from './resultView.js';
import {isImperial} from '../advanced/units.js';
import {primaryRunState} from '../professional/runStatus.js';
import {supportKind} from '../model/supportPresets.js';
const fmt=(v,d=1)=>Number.isFinite(v)?v.toLocaleString('en-US',{maximumFractionDigits:d}):'—';
export function hoverLines({kind,id,state,unitSystem='si',arc,caseId}){
 const si=!isImperial(unitSystem),lengthUnit=si?'mm':'in',k=si?1:1/25.4,forceUnit=si?'N':'lbf',fk=si?1:1/4.4482216153;
 const fresh=!state.viewRun||primaryRunState(state).current;const view=resolveCase(fresh?state.viewSupportLoads:null,fresh?state.codeStress:null,caseId),cs=view.current,ds=view.ds;
 if(kind==='elbow'&&arc)return [`Elbow ${id} · R ${fmt(arc.R_mm*k)} ${lengthUnit} · ${fmt(arc.angleRad*180/Math.PI)}°`,...(arc.solverReason?[`Display only: ${arc.solverReason}`]:[])];
 if(kind==='pipe'){
  const s=segmentById(state.segments,id);if(!s)return [];const a=state.nodes[s.startNode]?.pos,b=state.nodes[s.endNode]?.pos;
  const lines=[`Pipe ${id} · ${fmt(odMm(s)*k)} × ${fmt(wallMm(s)*k,2)} ${lengthUnit} · ${s.material||'Material unknown'} · L ${fmt(a&&b?norm(sub(a,b))*k:NaN)} ${lengthUnit}`];
  const code=fresh&&state.codeStress?.status==='done'?state.codeStress.ratios?.[id]:null,r=fresh?legRatio(state.legResults?.find(r=>r.legId===id||r.id===id),state.params?.Sa_psi):null;
  const governing=(state.codeStress?.code??[]).flatMap(c=>(c.rows??[]).filter(row=>row.segmentId===id&&Number.isFinite(row.ratio)&&Math.abs(row.ratio-code)<1e-9).map(row=>`${c.id??c.category}${Number.isFinite(row.position_mm)?` @ ${fmt(row.position_mm*k)} ${lengthUnit}`:''}`));
  if(Number.isFinite(code))lines.push(`Code stress worst ${fmt(code,3)}${governing.length?` (${[...new Set(governing)].join(' / ')})`:state.codeStress?.code?.length?' · governing location unavailable':''}${state.codeStress?.windCoverage&&state.codeStress.windCoverage.state!=='complete'?' (incomplete wind coverage)':''}`);if(Number.isFinite(r))lines.push(`Per-leg ratio ${fmt(r,3)}`);
  const moves=[magnitude(ds?.[s.startNode]),magnitude(ds?.[s.endNode])];if(moves.every(Number.isFinite))lines.push(`${cs?.id??'Frame'} move ${fmt(Math.max(...moves)*k,3)} ${lengthUnit}`);return lines;
 }
 const n=state.nodes[id];if(!n)return [];const support=supportKind(n.supportType||n.type);const lines=[`Node ${n.label||id} · ${support||n.type||'Node'}${Number.isFinite(n.frictionFactor)?` · μ ${n.frictionFactor}`:''}`];
 const row=view.supportLoads?.loadCases?.cases?.find(c=>c.id===cs?.id)?.rows?.find(r=>r.nodeId===id);
 if(row?.F_N){const f=['X','Y','Z'].filter(a=>Number.isFinite(row.F_N[a])).map(a=>`F${a.toLowerCase()} ${fmt(row.F_N[a]*fk)}`).join(' ');if(f)lines.push(`${cs.id} ${f} ${forceUnit}`);}
 const d=ds?.[id];if(magnitude(d)!==null)lines.push(`${cs?.id??'Frame'} move ${['x','y','z'].map(a=>`d${a} ${fmt(d[`d${a}_mm`]*k,3)}`).join(' ')} ${lengthUnit}`);return lines;
}
