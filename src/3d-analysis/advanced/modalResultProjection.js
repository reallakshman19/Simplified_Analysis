/** Project actual solved node/element/rigid-link records. Never invent geometry or vectors. */
import {finitePoint} from '../view/vectorMath.js';
export function nativeModeMesh(results){
  if(!results?.modal?.modes?.length)return null;
  const points=Object.fromEntries(Object.entries(results.nodeResults??{}).filter(([,n])=>finitePoint(n?.pointMm)).map(([id,n])=>[id,[...n.pointMm]]));
  const members=[],ids=new Set();
  if(results.omittedGeometry?.memberIds?.length||results.omittedGeometry?.nodeIds?.length)return null;
  for(const [kind,records] of [['frame',results.elementResults],['rigid',results.rigidResults]]){
    for(const [key,e] of Object.entries(records??{})){
      const id=e?.id??key;
      if(typeof id!=='string'||!id||ids.has(id)||!e?.startNodeId||!e?.endNodeId||!Object.hasOwn(points,e.startNodeId)||!Object.hasOwn(points,e.endNodeId))return null;
      ids.add(id);members.push({id,startNodeId:e.startNodeId,endNodeId:e.endNodeId,...(kind==='rigid'?{kind}: {})});
    }
  }
  // Component mesh map lists actual solver-owned children; check against projected rows.
  for(const entry of Object.values(results.componentMesh??{})){
    if(!Array.isArray(entry?.children)||entry.children.some(id=>!ids.has(id)))return null;
  }
  return members.length?{points,members}:null;
}
export function nativeModeFields(mode){
  return {shape:mode.shape??null,residual:mode.residual??null,shapeScale:mode.shapeScale??null};
}
export function currentModes(result,revision){
  return result&&!result.pending&&result.revision===revision&&Array.isArray(result.modes)?result.modes:[];
}
export const usableModeTiming=(amplitude,period)=>Number.isFinite(amplitude)&&amplitude>0&&Number.isFinite(period)&&period>0;
