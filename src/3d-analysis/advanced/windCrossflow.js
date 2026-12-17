import {finitePoint,unit,dot,mul,sub,norm} from '../view/vectorMath.js';
// Independent hand-calculation reference for PCD's documented cylinder cross-flow basis.
// Applies only to straight uniform OD segments; real engine owns arcs/reducers/rigid pieces.
export function crossflowForce({a,b,od_mm,insulation_mm,pressure_Pa,drag,direction}){
 if(!finitePoint(a)||!finitePoint(b)||!finitePoint(direction)||![od_mm,insulation_mm,pressure_Pa,drag].every(Number.isFinite)||od_mm<=0||insulation_mm<0||pressure_Pa<0||drag<0)return null;
 const delta=sub(b,a),L=norm(delta),axis=unit(delta),dir=unit(direction);if(!axis||!dir)return null;
 const perp=sub(dir,mul(axis,dot(axis,dir))),s=norm(perp),base=pressure_Pa*drag*(od_mm+2*insulation_mm)*L/1e6;
 return {force_N:base*s*s,F_N:s>1e-12?mul(perp,base*s):[0,0,0],projectedArea_m2:(od_mm+2*insulation_mm)*L*s/1e6};
}
