import {deriveMec21BendPressureFreeState} from './bourdonPressureFreeState.js';
import {cross,dot,mv} from './stiffness3d.js';
const zero=()=>Array(12).fill(0);
const unit=v=>{const l=Math.hypot(...v);return v.map(x=>x/l);};
// LFEA MEC-21 cumulative free state, sampled using the original bend frame
// and each mesh chord's interval. N, mm, MPa are a consistent unit system.
export function bourdonBendLoad(seg, mech, localAxes, stiffness) {
 const b=seg.meta?.bourdonArc,p=mech.pressure;
 if(!b||!p||(p.internalMPa===0&&p.externalMPa===0))return {load:zero(),applied:false};
 if(p.externalMPa!==0||p.actionOwnership||p.axialBasis!=='CLOSED_END_EXTENSION')
   return {load:zero(),applied:false,warning:'Bourdon opening unavailable for external pressure or separate axial-pressure actions.'};
 try{
  const radial=unit(b.radial),axis=unit(b.normal).map(x=>x*Math.sign(b.sweep));
  const ca=radial.map(x=>-x),a=cross(axis,radial),bb=cross(ca,a);
  const toLocal=v=>localAxes.map(row=>dot(row,row.map((_,i)=>a[i]*v[0]+bb[i]*v[1]+ca[i]*v[2])));
  const sample=f=>{
   const d=deriveMec21BendPressureFreeState({pressure:p.internalMPa,innerRadius:mech.sec.nominalSection.id/2,
    bendRadius:Math.hypot(...b.radial),elasticModulus:mech.E,secondMoment:mech.sec.nominalSection.inertia,
    poissonRatio:mech.poisson,bendAngle:f*Math.abs(b.sweep)});
   return [...toLocal(d.translationAbc),...toLocal(d.rotationAbc)];
  };
  const load=mv(stiffness,[...sample(b.from),...sample(b.to)]);
  if(!load.every(Number.isFinite))throw Error('nonfinite initial action');
  return {load,applied:true};
 }catch(e){return {load:zero(),applied:false,warning:'Bourdon opening not applied: '+e.message};}
}
