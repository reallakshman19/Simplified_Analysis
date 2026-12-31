/** Source identity and authority are different facts. Generated exchange IDs must not
 * confer a family-density estimate on an authored member with unknown dry mass. */
const ATTR='PIPETOOLS-SOURCE-DENSITY-SCREENING';
const OWNER='pipetools-iso3d';
export const isoSourceComponents=doc=>new Map((doc?.sourceMap?.graph?.components??[]).map(c=>[c.id,c]));
export function isoSourceDensityScreening(seg,components=new Map()) {
  const m=seg.meta??{};
  if(typeof m.sourceDensityScreening==='boolean')return m.sourceDensityScreening;
  const component=components.get(m.sourceComponentId);
  if(!component)return false;
  const raw={...component.derived?.engineeringAttributes,...component.rawAttributes};
  if(Object.hasOwn(raw,ATTR))return raw[ATTR]===true;
  return raw.SOURCE!==OWNER; // Legacy external-source screening; generated exchanges never acquire it.
}

// Preserve a declared screening preference, not a resolved density or computed mass.
export function writeIsoDryMassAuthority(meta){
  return {
    [ATTR]: meta.sourceDensityScreening===true,
    ...(meta.dryMassUnavailable===true?{'PIPETOOLS-DRY-MASS-UNAVAILABLE':true}:{}),
    ...Object.fromEntries(Object.entries(textFields).filter(([,key])=>typeof meta[key]==='string'&&meta[key].trim()).map(([attr,key])=>[attr,meta[key]])),
  };
}
const textFields={
  'PIPETOOLS-DRY-MASS-BASIS':'massBasis',
  'PIPETOOLS-DRY-MASS-SOURCE':'massSource',
  'PIPETOOLS-DRY-MASS-SOURCE-ROW':'massSourceRow',
  'PIPETOOLS-DRY-MASS-WEIGHT-KEY':'massWeightKey',
  'PIPETOOLS-DRY-MASS-SCOPE':'massScope',
};
export function readIsoDryMassAuthority(raw){
  return {
    ...(Object.hasOwn(raw,ATTR)?{sourceDensityScreening:raw[ATTR]===true}:{}),
    ...(raw['PIPETOOLS-DRY-MASS-UNAVAILABLE']===true?{dryMassUnavailable:true}:{}),
    ...Object.fromEntries(Object.entries(textFields).filter(([attr])=>typeof raw[attr]==='string'&&raw[attr].trim()).map(([attr,key])=>[key,raw[attr]])),
  };
}

// Generated elbows declare their own mass inputs, including missing and explicit zero.
// Reconstructing tangent geometry must not copy a pipe's weight or process mass.
const massKeys=['massKg','weightKg','massKgPerM','densityKgM3','sourceDensityScreening',
  'dryMassUnavailable','fluidDensityKgM3','insulationMm','insulationDensityKgM3',...Object.values(textFields)];
export function restoreGeneratedElbowMass(inherited,declared,component){
  if(component.rawAttributes?.SOURCE!==OWNER)return inherited;
  const out={...inherited};
  for(const key of massKeys){delete out[key];if(Object.hasOwn(declared,key))out[key]=declared[key];}
  return out;
}
