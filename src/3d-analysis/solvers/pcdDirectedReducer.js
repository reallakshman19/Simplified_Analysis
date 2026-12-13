// Only verified two-port source geometry is handed to the existing PCD tapered member path.
const close=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=1e-6;
const validSection=(od,wall)=>Number.isFinite(od)&&Number.isFinite(wall)&&wall>0&&od>2*wall;
export function bindDirectedReducer(segment,member,notes){
  const r=member?.sourceReducer;
  if(!r){
    if(member?.type==='REDUCER-CONCENTRIC'&&member?.sourceProcess?.format==='UXML')
      notes.push(member.id+': no directed reducer outlet in this input. Reimport the source if available; current frame is a constant-section screening model.');
    return segment;
  }
  const p=member.sourceProcess;
  if(r.version!==1||r.source!=='CAESAR_ACCDB'||r.sourceId!==member.id||member.type!=='REDUCER-CONCENTRIC'||
    r.startNode!==member.startNode||r.endNode!==member.endNode||
    r.startNode!==segment.startNodeId||r.endNode!==segment.endNodeId||
    !close(r.spanMm,member.length_mm)||!close(r.inletOdMm,segment.meta.pipe?.od_mm)||!close(r.inletWallMm,segment.meta.pipe?.wall_mm)||
    !validSection(r.outletOdMm,r.outletWallMm)||
    !p||![p.metalDensity_kg_m3,p.fluidDensity_kg_m3,p.insulation_mm,p.insulationDensity_kg_m3].every(x=>Number.isFinite(x)&&x>=0)||
    !(p.metalDensity_kg_m3>0)||!segment.meta.sourceProcess){
    notes.push(member.id+': directed reducer section is stale or incomplete; no taper was applied. This case remains a screening model.');
    return segment;
  }
  // Do not pass the straight-pipe lumped mass. PCD integrates the tapered wall,
  // lumen and insulation from the two real sections and the declared densities.
  const {massKg:_straightMass,...meta}=segment.meta;
  notes.push(member.id+': directed reducer outlet used ('+r.wallBasis+').');
  return {...segment,type:'REDUCER',meta:{...meta,outletOdMm:r.outletOdMm,outletWallMm:r.outletWallMm,
    densityKgM3:p.metalDensity_kg_m3,fluidDensityKgM3:p.fluidDensity_kg_m3,
    insulationMm:p.insulation_mm,insulationDensityKgM3:p.insulationDensity_kg_m3}};
}
