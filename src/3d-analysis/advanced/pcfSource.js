import {finitePoint} from '../view/vectorMath.js';
/** Filter only records the native PCF route cannot represent. Keep original source untouched.
 * Reject ambiguous duplicate IDs, invalid endpoints, and ID-less segments, not engineering edits.
 */
export function pcfSource(nodes={},segments=[]){
  const issues=[],validNodes=Object.fromEntries(Object.entries(nodes).filter(([id,n])=>{
    const ok=!!id&&finitePoint(n?.pos);
    if(!ok)issues.push(`${id||'(missing node ID)'}: invalid coordinate; node omitted.`);
    return ok;
  }));
  const counts=new Map();for(const s of segments)counts.set(s?.id,(counts.get(s?.id)??0)+1);
  const good=segments.filter(s=>{
    const id=s?.id;
    let reason=null;
    if(typeof id!=='string'||!id.trim())reason='missing member identity';
    else if(counts.get(id)!==1)reason='ambiguous duplicate member identity';
    else if(!Object.hasOwn(validNodes,s.startNode)||!Object.hasOwn(validNodes,s.endNode))reason='invalid or missing endpoint';
    if(reason){issues.push(`${id??'(missing member ID)'}: ${reason}; member omitted.`);return false;}
    return true;
  });
  const linked=new Set(good.flatMap(s=>[s.startNode,s.endNode]));
  const retained=Object.fromEntries(Object.entries(validNodes).filter(([id])=>{
    if(linked.has(id))return true;
    issues.push(`${id}: disconnected after export preparation; node omitted.`);return false;
  }));
  return {nodes:retained,segments:good,issues:[...new Set(issues)],omittedNodes:Object.keys(nodes).length-Object.keys(retained).length,omittedMembers:segments.length-good.length};
}
export function mergePcfLoss(raw,prepared){
  return {...prepared,issues:[...new Set([...raw.issues,...prepared.issues])],omittedNodes:raw.omittedNodes+prepared.omittedNodes,omittedMembers:raw.omittedMembers+prepared.omittedMembers};
}
