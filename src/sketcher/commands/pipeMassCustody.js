// Explicit straight-pipe total mass belongs to retained pipe length only.
export function retainedPipeProperties(properties={},fraction){
 const p={...properties};
 if(!Number.isFinite(fraction)||fraction<0||fraction>1)return p;
 for(const k of ['massKg','componentWeight_kg'])if(Number.isFinite(p[k])){p[k]*=fraction;p.sourceSplitMassBasis='UNIFORM_STRAIGHT_PIPE_LENGTH_FRACTION';}
 if(Number.isFinite(p.component?.componentWeight_kg)){p.component={...p.component,componentWeight_kg:p.component.componentWeight_kg*fraction};p.sourceSplitMassBasis='UNIFORM_STRAIGHT_PIPE_LENGTH_FRACTION';}
 return p;
}
export function newCatalogueComponentProperties(properties={},weight){
 const p={...properties};delete p.massKg;delete p.massBasis;delete p.sourceSplitMassBasis;
 if(p.component){p.component={...p.component};delete p.component.componentWeight_kg;delete p.component.weightIncludesBody;delete p.component.componentLength_mm;}
 p.componentWeight_kg=Number.isFinite(weight)&&weight>=0?weight:null;
 return p;
}
