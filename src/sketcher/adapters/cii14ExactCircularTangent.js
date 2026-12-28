// Recover general circular tangent geometry from explicit source vertex,
// two ports, radius and declared turn. Radius never shrinks. Correction
// bound is source display precision, not an engineering closure allowance.
const sub=(a,b)=>a.map((v,i)=>v-b[i]),norm=v=>Math.hypot(...v),dot=(a,b)=>a.reduce((x,v,i)=>x+v*b[i],0);
const unit=v=>{const l=norm(v);return l>0?v.map(x=>x/l):null;};
const plus=(a,b,k=1)=>a.map((v,i)=>v+k*b[i]);
export const CII_TANGENT_ROUNDING_MM=.002;
export function exactCiiCircularTangent(a,b,vertex,angleDegrees,radius,od){
 if(![a,b,vertex].every(v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite))||![angleDegrees,radius,od].every(Number.isFinite)||!(angleDegrees>0&&angleDegrees<180&&radius>od/2&&od>0))return null;
 const u=unit(sub(a,vertex)),v=unit(sub(b,vertex));if(!u||!v)return null;
 const sweep=Math.PI-Math.acos(Math.max(-1,Math.min(1,dot(u,v)))),bis=unit(plus(u,v));
 if(!bis||!(sweep>0&&sweep<Math.PI))return null;
 const t=radius*Math.tan(sweep/2),center=plus(vertex,bis,radius/Math.cos(sweep/2)),arrival=plus(vertex,u,t),departure=plus(vertex,v,t);
 const displacementMm=[norm(sub(arrival,a)),norm(sub(departure,b))];
 const declaredT=radius*Math.tan(angleDegrees*Math.PI/360);
 if(displacementMm.some(d=>d>CII_TANGENT_ROUNDING_MM)||Math.abs(declaredT-t)>CII_TANGENT_ROUNDING_MM)return null;
 return {arrival,departure,center,radius,od,start:unit(sub(arrival,center)),end:unit(sub(departure,center)),sweep,sourceAngleDegrees:angleDegrees,takeoutMm:t,portCorrectionMm:displacementMm,basis:'EXACT_NATIVE_RADIUS_GENERAL_TANGENT_WITH_DISPLAY_ROUNDING'};
}
