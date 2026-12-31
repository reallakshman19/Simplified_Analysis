/** Display complete input categories from this sketch. Temperatures are stored in °F. */
const palette=['#38bdf8','#10b981','#f59e0b','#a855f7','#f43f5e','#14b8a6'];
const colorAt=index=>palette[index] ?? `hsl(${(index*137.508)%360} 72% ${index%2?65:47}%)`;
const number = value => (typeof value==='number' || typeof value==='string' && value.trim()) &&
  Number.isFinite(Number(value)) ? Number(value) : null;

export const isoMaterialName = seg => String(['user','catalogue'].includes(seg.meta?.materialBasis) ? seg.material ?? '' :
  seg.meta?.rawMaterial ?? seg.material ?? seg.meta?.material ?? '').trim();

function sourceTemperature2(seg,graph,components) {
  const component=components.get(seg.meta?.sourceComponentId);
  const value=number(component?.rawAttributes?.['TEMPERATURE-2'] ?? component?.derived?.engineeringAttributes?.['TEMPERATURE-2']);
  const unit=String(graph?.units?.temperature ?? '').toUpperCase();
  if(value!==null&&unit==='F')return value;
  if(value!==null&&unit==='C')return value*9/5+32;
  const c=number(component?.derived?.engineeringAttributes?.temperature2C);
  return c===null?null:c*9/5+32;
}

export function isoOverlayCategories(doc,mode,units) {
  if(!['temp','temp2','material'].includes(mode))return null;
  const graph=doc.sourceMap?.graph,profile=doc.caseInputs?.OPE2;
  const components=new Map((mode==='temp2'?graph?.components??[]:[]).map(c=>[c.id,c]));
  const values=new Map((doc.segments??[]).map(seg=>{
    const value=mode==='material'?isoMaterialName(seg) || null : mode==='temp'?number(seg.meta?.tOperate)
      : number(profile?.memberOverrides?.[seg.id]?.tOperate) ?? number(profile?.tOperate) ?? sourceTemperature2(seg,graph,components);
    return [seg.id,value];
  }));
  const distinct=[...new Set(values.values())].filter(value=>value!==null);
  distinct.sort(mode==='material'?(a,b)=>a.localeCompare(b):(a,b)=>a-b);
  const celsius=units?.tempUnit==='C';
  const label=value=>{
    if(mode==='material')return value;
    const display=celsius?Number(((value-32)*5/9).toPrecision(14)):value;
    return `${display} °${celsius?'C':'F'}`;
  };
  const entries=new Map(distinct.map((value,i)=>[value,{color:colorAt(i),label:label(value)}]));
  return {
    entries:[...entries.values()],
    bySegment:new Map([...values].map(([id,value])=>[id,entries.get(value)])),
    missing:[...values.values()].filter(value=>value===null).length,
  };
}
