import {finitePoint} from '../view/vectorMath.js';
// Absolute elevation is relative to model origin, not survey datum.
export function measure(a,b,axis,unit='mm') {
  const i=['X','Y','Z'].indexOf(axis);if(!finitePoint(a)||!finitePoint(b)||i<0||!['mm','in'].includes(unit))return null;
  const k=unit==='in'?25.4:1,d=b.map((v,j)=>(v-a[j])/k);
  return {unit,delta:d,distance:Math.hypot(...d),elevationA:a[i]/k,elevationB:b[i]/k,elevationChange:d[i]};
}
