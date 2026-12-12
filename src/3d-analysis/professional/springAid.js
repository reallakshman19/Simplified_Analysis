export function springAid({hot_N, travel_mm, rate_N_mm, limitPct=25}) {
  if(!Number.isFinite(hot_N)||hot_N<=0||!Number.isFinite(travel_mm)||!Number.isFinite(limitPct)||limitPct<=0||limitPct>100)return null;
  const maxRate=travel_mm===0?null:hot_N*limitPct/100/Math.abs(travel_mm);
  if(!Number.isFinite(rate_N_mm)||rate_N_mm<=0)return {hot_N,travel_mm,maxRate,cold_N:null,variationPct:null,within:null};
  const cold_N=hot_N+rate_N_mm*travel_mm,variationPct=Math.abs(rate_N_mm*travel_mm)/hot_N*100;
  return {hot_N,travel_mm,maxRate,cold_N,variationPct,within:cold_N>0&&variationPct<=limitPct+1e-10};
}
export function springCaseInputs(loads,nodeId,axis){
  if(loads?.pending||loads?.failed||!['X','Y','Z'].includes(axis))return null;
  const cases=loads?.loadCases?.cases??[],sus=cases.find(c=>c.id==='SUS'),ope=cases.find(c=>c.id==='OPE');
  const rows=ope?.rows?.filter(r=>r.nodeId===nodeId)??[];
  if(rows.length!==1)return null;
  const key=`d${axis.toLowerCase()}_mm`,hot_N=rows[0].F_N?.[axis],a=sus?.nodeDisplacements?.[nodeId]?.[key],b=ope?.nodeDisplacements?.[nodeId]?.[key];
  if(![hot_N,a,b].every(Number.isFinite))return null;
  return {hot_N,travel_mm:b-a};
}

export function solvedSpringCase(loads, nodeId, axis) {
  const input = springCaseInputs(loads, nodeId, axis);
  if (!input) return null;
  const cases = loads.loadCases.cases;
  if (cases.some(c => (c.id === 'SUS' || c.id === 'OPE') && c.contactConverged === false)) return null;
  const coldRows = cases.find(c => c.id === 'SUS')?.rows?.filter(row => row.nodeId === nodeId) ?? [];
  const cold_N = coldRows.length === 1 ? coldRows[0].F_N?.[axis] : null;
  if (!Number.isFinite(cold_N)) return null;
  return { ...input, cold_N,
    variationPct: input.hot_N > 0 ? 100 * Math.abs(cold_N - input.hot_N) / input.hot_N : null };
}
