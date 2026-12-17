export const stiffnessChoiceKey=d=>JSON.stringify([
  d.sourceComponentId,d.source,d.owner?.type,d.owner?.od_mm,d.owner?.wall_mm,d.owner?.lengthMm,d.section?.od_mm,d.section?.wall_mm,
]);
export const isStiffnessSection=(od,wall)=>Number.isFinite(od)&&Number.isFinite(wall)&&wall>0&&od>2*wall;
export function normalizeStiffnessChoices(raw,notes=[]){
  if(!raw||typeof raw!=='object'||Array.isArray(raw))return {};
  const out=[];
  for(const [key,value] of Object.entries(raw)){
    if(!key.startsWith('[')||!value||typeof value!=='object')continue;
    if(value.mode==='PIPE')out.push([key,{mode:'PIPE'}]);
    else if(value.mode==='OVERRIDE'&&isStiffnessSection(value.section?.od_mm,value.section?.wall_mm))
      out.push([key,{mode:'OVERRIDE',section:{od_mm:value.section.od_mm,wall_mm:value.section.wall_mm}}]);
    else notes.push('An invalid component stiffness choice was ignored. Review Params before running.');
  }
  return Object.fromEntries(out);
}
