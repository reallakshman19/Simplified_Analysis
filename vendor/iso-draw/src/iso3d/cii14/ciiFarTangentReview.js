// Explicit CII14 far tangent placement. The source converter identifies
// the original corner as a support station but the physical location is
// the far tangent. Never infer relocation for unrelated source supports.
export function ciiFarTangentWitness(doc,graph,component,corner,options){
 const native=options?.native;
 if(!options?.relocateFarTangent||!doc.cii14SourceReview||native?.status!=='VERIFIED_ORIGINAL_BYTES')return null;
 const a=component.rawAttributes??{},station=Number(a['CII-TO-NODE']),element=Number(a['CII-ELEMENT']);
 if(a.SOURCE!=='cii-to-uxml'||a['CII-ELEMENT-TYPE']!=='BEND'||station!==Number(corner.meta?.ciiStationId)||corner.restraint&&corner.restraint!=='FREE')return null;
 const rawBend=native.bends?.rows.find(r=>r.element===element);
 if(!rawBend||Math.abs(rawBend.radiusMm-Number(a['BEND-RADIUS-MM']))>1e-6)return null;
 const original=graph.diagnostics?.some(d=>d.code==='CII_UXML_RESTRAINT_AT_BEND_CORNER'&&String(d.message).match(/bend(?:s)? (?:ends|end) at:\s*([0-9,\s]+)/i)?.[1].split(/[,\s]+/).includes(String(station)));
 if(!original)return null;
 const byId=new Map(graph.anchors.map(x=>[x.id,x])),supports=graph.supports.filter(s=>Number(byId.get(s.supportAnchorId)?.meta?.ciiStationId)===station);
 const rows=native.rows.filter(r=>r.node===station),rawCodes=supports.flatMap(s=>[s.restraint,...(s.restraint?.additionalRestraints??[])]).map(r=>r?.ciiRestraintCode);
 if(!supports.length||!rows.length||rows.some(r=>r.cnode!==0||!rawCodes.includes(r.type))||rawCodes.some(code=>!rows.some(r=>r.type===code)))return null;
 return {station,element,sourceSha256:native.sourceSha256,sourceRadiusMm:rawBend.radiusMm,supportIds:supports.map(s=>s.id),nativeLines:rows.map(r=>r.line)};
}
export function validateCiiFarCarrier(graph,component,portsOnRays){
 const records=new Map(graph.components.map(c=>[c.id,c.rawAttributes])),a=component.rawAttributes,
  before=records.get(portsOnRays[0].seg.meta?.sourceComponentId),after=records.get(portsOnRays[1].seg.meta?.sourceComponentId);
 return before?.['CII-ELEMENT']===a['CII-ELEMENT']&&before?.['CII-TO-NODE']===a['CII-TO-NODE']&&after?.['CII-FROM-NODE']===a['CII-TO-NODE'];
}
