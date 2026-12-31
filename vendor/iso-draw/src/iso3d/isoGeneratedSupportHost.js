import { isoVerticalSupport } from './isoVerticalSupport.js';

/** A generated node restraint is tied to an actual adjacent member endpoint.
 * Directional restraints must match the existing editor tangent, never an arbitrary crossing.
 */
export function generatedSupportHost(node, spans, nodes) {
  const preset = isoVerticalSupport(node.meta?.isoSupport?.preset);
  const axis = preset?.guide || preset?.stop || ['GUIDE','STOP','GUIDE_STOP'].includes(node.meta?.isoSupport?.preset) ? node.meta?.isoSupport?.tangentAxis
    : /^(?:GUIDE|STOP)_([XYZ])$/.exec(String(node.restraint))?.[1] ?? null;
  const choices=spans.filter(s=>s.startNodeId===node.id||s.endNodeId===node.id).map(s=>{
    const a=nodes.get(s.startNodeId),b=nodes.get(s.endNodeId);
    if(!a||!b)return null;
    const v=[b.x-a.x,b.y-a.y,b.z-a.z],len=Math.hypot(...v);
    if(!(len>0))return null;
    const k=axis?'XYZ'.indexOf(axis):-1;
    if(k>=0&&(!v[k]||v.some((x,i)=>i!==k&&Math.abs(x)>0.01)))return null;
    return {segment:s, candidate:{componentId:s.id,segmentId:s.id+':SEG',stationMm:s.startNodeId===node.id?0:len,distanceMm:0,confidence:'EXPLICIT_ENGINEERING'}};
  }).filter(Boolean);
  // The restraint is at the same shared physical editor node; prefer straight pipe.
  return choices.find(x=>x.segment.type==='PIPE')??choices[0]??null;
}
