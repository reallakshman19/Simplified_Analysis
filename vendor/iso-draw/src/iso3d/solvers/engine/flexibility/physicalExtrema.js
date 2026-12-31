// Continuous physical section evaluation with interval-wise numerical extrema search.
// Numerical search is not a certified upper bound; explicit left/right cuts are preserved.
import {physicalRecoveryBasis,sectionAt} from './recovery.js';
import {pressureCombinedStress} from '../frame/pressureStress.js';
import {physicalSection} from './physicalMember.js';
const QUANTITIES=['axialN','shearYN','shearZN','torsionNmm','bendingYNmm','bendingZNmm','bendingNmm','nominalAxialMPa','nominalBendingMPa','nominalEquivalentStressMPa','intensifiedBendingMPa','intensifiedEquivalentStressMPa'];
export function physicalExtrema(record,options={}){
 const basis=physicalRecoveryBasis(record);if(!basis)return null;
 const {el,w}=basis,L=el.path.L,steps=options.extremaIntervals??24,tol=options.extremaStationTolerance??1e-8;
 if(!Number.isInteger(steps)||steps<4||steps>512||!Number.isFinite(tol)||tol<=0||tol>=.1)throw Error('Invalid extrema search settings');
 const pressure=record.input?.pressure,combined=!!pressure&&pressure.axialMembraneMPa!==null&&!el.m.rigid&&!el.m.section?.end&&!!el.m.section;
 const keys=combined?[...QUANTITIES,'pressureCombinedVMMPa']:QUANTITIES;
 const cuts=[...new Set([0,L,...el.points.map(p=>p.stationMm)])].sort((a,b)=>a-b),quantities=Object.fromEntries(keys.map(k=>[k,{min:null,max:null}])),cache=new Map();
 function at(s,side='RIGHT'){const key=s+':'+side;if(!cache.has(key)){
  const row=sectionAt(el,w,s,side);
  if(combined){const p=physicalSection(el.m,s/L);row.pressureCombinedVMMPa=pressureCombinedStress({A:p.A,Z:p.I/(p.OD/2),nominalOD:p.OD},{axialN:row.axialN,torsionNmm:row.torsionNmm,bendingResultantNmm:row.bendingNmm},pressure)?.governing?.vonMisesMPa??null;}
  cache.set(key,row);
 }return cache.get(key);}
 function accept(k,p){const v=p[k];if(!Number.isFinite(v))return;const row=quantities[k],a={value:v,stationMm:p.stationMm,side:p.side};if(!row.min||v<row.min.value)row.min=a;if(!row.max||v>row.max.value)row.max=a;}
 function optimize(k,lo,hi,sign){const value=s=>sign*at(s)[k],phi=(Math.sqrt(5)-1)/2;let x=hi-phi*(hi-lo),y=lo+phi*(hi-lo),a=value(x),b=value(y);
  for(let i=0;i<80&&hi-lo>tol*L;i++){if(a>b){hi=y;y=x;b=a;x=hi-phi*(hi-lo);a=value(x);}else{lo=x;x=y;a=b;y=lo+phi*(hi-lo);b=value(y);}}return at((lo+hi)/2);}
 for(const cut of cuts){for(const side of ['LEFT','RIGHT']){const p=at(cut,side);for(const k of keys)accept(k,p);}}
 for(let j=1;j<cuts.length;j++){const a=cuts[j-1],b=cuts[j],samples=Array.from({length:steps+1},(_,i)=>at(i===0?a:i===steps?b:a+(b-a)*i/steps,i===steps?'LEFT':'RIGHT'));
  for(const k of keys){for(const p of samples)accept(k,p);for(let i=1;i<steps;i++){const l=samples[i-1][k],v=samples[i][k],r=samples[i+1][k];if(![l,v,r].every(Number.isFinite))continue;
   const eps=64*Number.EPSILON*Math.max(1,Math.abs(l),Math.abs(v),Math.abs(r));
   if(v>=l&&v>=r&&Math.max(v-l,v-r)>eps)accept(k,optimize(k,samples[i-1].stationMm,samples[i+1].stationMm,1));
   if(v<=l&&v<=r&&Math.max(l-v,r-v)>eps)accept(k,optimize(k,samples[i-1].stationMm,samples[i+1].stationMm,-1));
  }}
 }
 return {basis:'NUMERICAL_CONTINUOUS_SECTION_SEARCH',certifiedBound:false,intervalsPerLoadRegion:steps,stationTolerance:tol,evaluations:cache.size,quantities};
}
