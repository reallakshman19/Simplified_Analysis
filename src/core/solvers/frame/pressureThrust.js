// Explicit pressure boundary loads, not inferred from pipe geometry or applied automatically at every joint.
export function resolvePressureThrusts(settings,nodeIds,dimensions){
 const loads=new Map(),records=[],warnings=[];
 for(const [index,p] of (settings.pressureThrusts??[]).entries()){
  const valid=v=>typeof v==='number'&&Number.isFinite(v);
  const area=p.effectiveAreaMm2??(valid(p.boreMm)&&p.boreMm>0?Math.PI*p.boreMm**2/4:null),d=p.direction;
  if(!nodeIds.has(p.nodeId)||!valid(p.pressureMPa)||p.pressureMPa<0||!valid(area)||area<=0||!Array.isArray(d)||d.length!==dimensions||!d.every(valid)||!(Math.hypot(...d)>0)||!valid(p.factor??1)){
   warnings.push('Pressure thrust '+(p.id??index)+': invalid node, pressure, effective area, direction or factor; load unavailable.');continue;
  }
  const magnitude=p.pressureMPa*area*(p.factor??1),norm=Math.hypot(...d),forceN=d.map(v=>magnitude*v/norm);
  if(!forceN.every(valid)){warnings.push('Pressure thrust '+(p.id??index)+': nonfinite force.');continue;}
  const previous=loads.get(p.nodeId)??Array(dimensions).fill(0);loads.set(p.nodeId,previous.map((v,i)=>v+forceN[i]));
  records.push({id:p.id??String(index),nodeId:p.nodeId,pressureMPa:p.pressureMPa,effectiveAreaMm2:area,forceN,factor:p.factor??1});
 }
 return {loads,records,warnings};
}
