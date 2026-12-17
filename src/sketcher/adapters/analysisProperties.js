// Structured authored values take precedence over legacy flattened fields.
export function analysisProperties(p={}){
 return {
  material:p.pipe?.material??p.material,
  materialDensity_kg_m3:p.pipe?.materialDensity_kg_m3??p.materialDensity_kg_m3,
  ratingClass:p.lineClass?.ratingClass??p.ratingClass??p.rating,
  designTemperature_C:p.operating?.designTemperature_C??p.designTemperature_C,
  designPressure_barg:p.operating?.designPressure_barg??p.designPressure_barg,
  fluidDensity_kg_m3:p.contents?.fluidDensity_kg_m3??p.fluidDensity_kg_m3,
  insulationThickness_mm:p.insulation?.thickness_mm??p.insulationThickness_mm,
  insulationDensity_kg_m3:p.insulation?.density_kg_m3??p.insulationDensity_kg_m3,
  componentWeight_kg:p.component?.componentWeight_kg??p.componentWeight_kg,
  componentLength_mm:p.component?.componentLength_mm??p.componentLength_mm
 };
}
