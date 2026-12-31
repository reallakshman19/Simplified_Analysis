import { isoLineNo } from './isoDesignations.js';
import { normalizeSchedule } from './solvers/engine/props/catalogBridge.js';

export function isoPieceGroup(piece) {
  const line=String(isoLineNo(piece)??'').trim();
  if(line)return {key:JSON.stringify(['line',line]),label:'Line No '+line,type:'line'};
  const od=piece.meta?.pipe?.od_mm??piece.meta?.od_mm??piece.diameter;
  const schedule=normalizeSchedule(piece.meta?.schedule??piece.meta?.pipe?.schedule);
  if(Number.isFinite(od)&&od>0&&schedule&&!['UNSPECIFIED','UNKNOWN','N/A','-'].includes(schedule)){
    return {key:JSON.stringify(['section',od,schedule]),label:od+' mm OD / Sch '+schedule,type:'section'};
  }
  return null;
}
