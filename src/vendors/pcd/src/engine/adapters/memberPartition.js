// A computational subdivision is not a new physical component.
const finite=Number.isFinite,lerp=(a,b,t)=>a+(b-a)*t;
export function sectionBasis(s){const m=s.meta??{};return {od:m.pipe?.od_mm??m.od_mm??s.diameter,wall:m.pipe?.wall_mm??m.wall_mm??s.thickness,endOd:m.outletOdMm,endWall:m.outletWallMm};}
export function sliceSection(s,t0,t1){
 const p=sectionBasis(s),m=s.meta??{};
 if(String(s.type).toUpperCase()!=='REDUCER'||![p.od,p.wall,p.endOd,p.endWall].every(finite))return s;
 const od=lerp(p.od,p.endOd,t0),wall=lerp(p.wall,p.endWall,t0);
 return {...s,diameter:od,thickness:wall,meta:{...m,od_mm:od,wall_mm:wall,outletOdMm:lerp(p.od,p.endOd,t1),outletWallMm:lerp(p.wall,p.endWall,t1),...(m.pipe?{pipe:{...m.pipe,od_mm:od,wall_mm:wall}}:{})}};
}
export function parentMember(s){
 const p=s.meta?.sourceSection;if(!p)return s;const m=s.meta;
 return {...s,diameter:p.od,thickness:p.wall,meta:{...m,od_mm:p.od,wall_mm:p.wall,outletOdMm:p.endOd,outletWallMm:p.endWall,...(m.pipe?{pipe:{...m.pipe,od_mm:p.od,wall_mm:p.wall}}:{})}};
}
export function partitionMember(s,t0,t1){
 const m=s.meta??{},f=t1-t0,child=sliceSection(s,t0,t1);
 return {...child,meta:{...child.meta,sourceSection:sectionBasis(s),sourceInterval:[t0,t1],...(finite(m.physicalLengthMm)?{physicalLengthMm:m.physicalLengthMm*f}:{}),...(m.arc?{arc:{...m.arc,sweepRad:m.arc.sweepRad*f}}:{})}};
}
