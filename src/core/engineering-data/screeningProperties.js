import expansionRows from '../../calc-extended/db/expansion_coefficients.json' with { type: 'json' };
import modulusRows from '../../calc-extended/db/modulus_elasticity.json' with { type: 'json' };
import pipeRows from '../../calc-extended/db/pipe_properties.json' with { type: 'json' };

export { expansionRows, modulusRows, pipeRows };
export function interpolateProperty(rows, temperature, key, outside = 'clamp') {
  const sorted = (rows || []).filter(r => Number.isFinite(r.temp_F) && Number.isFinite(r[key])).slice().sort((a,b)=>a.temp_F-b.temp_F);
  if (!sorted.length || !Number.isFinite(temperature)) return { value: null, warning: 'Missing or invalid property input.' };
  const first = sorted[0], last = sorted.at(-1);
  const beyond = temperature < first.temp_F || temperature > last.temp_F;
  if (beyond && outside !== 'linear') return { value: outside === 'clamp' ? (temperature < first.temp_F ? first[key] : last[key]) : null, warning: 'Temperature outside data range: ' + outside };
  if (sorted.length === 1) return { value: first[key], warning: beyond ? 'Only one property row available.' : null };
  let i = sorted.findIndex(r => r.temp_F >= temperature);
  i = i <= 0 ? 1 : i;
  if (temperature > last.temp_F) i = sorted.length-1;
  const a=sorted[i-1], b=sorted[i];
  return { value: a[key]+(temperature-a.temp_F)/(b.temp_F-a.temp_F)*(b[key]-a[key]), warning: beyond ? 'Linear extrapolation outside data range.' : null };
}
export function thermalProperties({ material, tInstall=70, tOperate, expansion=expansionRows, modulus=modulusRows, outside='clamp' } = {}) {
  const rows=expansion.find(r=>r.material===material)?.data;
  const mod=modulus.find(r=>r.material===material)?.data;
  const a=interpolateProperty(rows,tInstall,'expansion_in_per_100ft',outside);
  const b=interpolateProperty(rows,tOperate,'expansion_in_per_100ft',outside);
  const c=interpolateProperty(mod,tOperate,'modulus_ksi',outside);
  const differential=a.value===null||b.value===null?null:b.value-a.value;
  return { installInPer100ft:a.value, operateInPer100ft:b.value, differentialInPer100ft:differential, strain:differential===null?null:differential/1200, modulusPsi:c.value===null?null:c.value*1e6, warnings:[a.warning,b.warning,c.warning].filter(Boolean) };
}
export function circularSection({ od, wall, corrosion=0, millTolerance=0 } = {}) {
  if (![od,wall,corrosion,millTolerance].every(Number.isFinite) || corrosion<0 || millTolerance<0 || millTolerance>=100) return null;
  const effectiveWall=wall*(1-millTolerance/100)-corrosion;
  const id=od-2*effectiveWall;
  if (!(od>0&&effectiveWall>0&&id>=0)) return null;
  const area=Math.PI/4*(od**2-id**2), inertia=Math.PI/64*(od**4-id**4);
  return { od,id,effectiveWall,area,inertia,sectionModulus:2*inertia/od,polarInertia:2*inertia,radiusOfGyration:Math.sqrt(inertia/area) };
}
