import { finitePoint, odMm } from '../view/vectorMath.js';
import { modelIndex } from './modelIndex.js';
// Status comes from the specialist check, never inferred from a general stress ratio.
export function markerState(kind, check, current, pending=false) {
  if(!current) return 'unavailable';
  if(pending) return 'pending';
  const status=check?.status;
  if(kind==='flange') return status==='EXCEEDS'?'exceeds':status==='WITHIN'?(check.windCoverage&&check.windCoverage.state!=='complete'?'needs-input':'within'):status==='NEEDS_INPUT'?'needs-input':'unavailable';
  return status==='FAIL'?'exceeds':status==='PASS'?'within':status==='NOT_QUALIFIED'?'needs-input':'unavailable';
}
export const equipmentColors={within:'#22c55e',exceeds:'#ef4444','needs-input':'#f59e0b',pending:'#38bdf8',unavailable:'#64748b'};
export function equipmentMarkers(state, current, shown) {
  const {nodes,segments,flangeChecks,nozzleChecks,solverDiagnostics}=state;
  const flangeRows=new Map((flangeChecks?.rows??[]).map(r=>[r.segmentId,r]));
  const nozzleRows=new Map((nozzleChecks??[]).map(r=>[r.nodeId,r]));
  const running=new Set((solverDiagnostics??[]).filter(d=>d.code==='NOZZLE_LOADS_RUNNING').map(d=>d.data?.nodeId));
  const result=[];const index=modelIndex(segments);
  for(const s of segments){
    if(String(s.compType??s.type).toUpperCase()!=='FLANGE'||shown&&!shown.ids.has(s.id))continue;
    const a=nodes[s.startNode]?.pos,b=nodes[s.endNode]?.pos,od=odMm(s);
    if(!finitePoint(a)||!finitePoint(b)||!(Number.isFinite(od)&&od>0))continue;
    const row=flangeRows.get(s.id);result.push({id:s.id,kind:'flange',pos:a.map((v,i)=>(v+b[i])/2),od,state:markerState('flange',row,current,flangeChecks?.pending)});
  }
  for(const [id,n] of Object.entries(nodes)){
    if(n.type!=='anchor'||!n.nozzle||!finitePoint(n.pos)||shown&&!shown.nodes[id])continue;
    const ods=(index.adjacent.get(id)??[]).map(odMm).filter(v=>Number.isFinite(v)&&v>0);
    if(!ods.length)continue;
    result.push({id,kind:'nozzle',pos:n.pos,od:Math.max(...ods),state:markerState('nozzle',nozzleRows.get(id),current,running.has(id))});
  }
  return result;
}
