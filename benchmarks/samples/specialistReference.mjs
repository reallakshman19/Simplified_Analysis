import {independentSpatial} from './BM-02/reference.mjs';
// Independent quadrature/Cholesky. Fixed thermal table points are separate from production.
export function specialistReference(id,geometry,settings,unitGeometry,unitSettings){
 if(id==='BM-12'){
  // Units meet only at fully fixed anchors: each unit solves independently, shared reactions sum.
  const expected={totalMassKg:0};
  for(let k=0;k<4;k++){const r=independentSpatial(unitGeometry,unitSettings);expected.totalMassKg+=r.totalMassKg;
   for(const [key,v] of Object.entries(r)){if(key==='totalMassKg')continue;const [kind,name,...tail]=key.split('.'),mapped=kind==='node'&&name==='N00'&&k>0?'U'+(k-1)+'-N63':'U'+k+'-'+name,newKey=[kind,mapped,...tail].join('.');
    if(tail[0]==='reaction')expected[newKey]=(expected[newKey]??0)+v;else expected[newKey]=v;
   }
  }return expected;
 }
 const g=structuredClone(geometry);
 for(const [i,e] of g.segments.entries()){
  if(id==='BM-04'){e.meta.modulusMPa=29e6*.006894757293168;e.meta.thermalStrain=-1.75/1200;}
  if(id==='BM-09'){e.meta.modulusMPa=(i>=20?29:27.7)*1e6*.006894757293168;e.meta.thermalStrain=(i>=20?-1.75:2.47)/1200;}
 }
 return independentSpatial(g,settings);
}
