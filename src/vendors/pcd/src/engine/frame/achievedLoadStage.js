import {pressureAtLoadFactor} from './pressureStress.js';
import {resolvePressureThrusts} from './pressureThrust.js';
// Match section recovery and equilibrium to the actual accepted load state,
// not the originally requested full-load vectors.
export function recoverAchievedLoadStage({contact,els,rigidMass,thrust,rhs,mechanical,settings,geometry,index,mf,tf}){
 const m=contact.history?.mechanicalFactor??1,t=contact.history?.thermalFactor??1;
 if(m===1&&t===1)return {mf,tf,mechanical,rhs,thrustRecords:thrust.records};
 for(const e of els){
  e.distributed=e.distributed.map(v=>v*m);e.variation=e.variation.map(row=>row.map(v=>v*m));
  e.distributedNodal=e.distributedNodal.map(v=>v*m);
  e.pressure=pressureAtLoadFactor(e.pressure,m);e.pressureStrain*=m;e.thermalStrain*=t;e.strain=e.pressureStrain+e.thermalStrain;
  if(e.endCondition)e.pl=e.pl.map((v,i)=>m*e.mechanicalLocal[i]+t*(v-e.mechanicalLocal[i]));
  else{const EA=e.kl[0][0]*e.L;e.pl=e.distributedNodal.map((v,i)=>v+(i===0?-EA*e.strain:i===6?EA*e.strain:0));}
 }
 for(const mass of Object.values(rigidMass)){mass.force=mass.force.map(v=>v*m);mass.moment=mass.moment.map(v=>v*m);}
 const thrustRecords=m===1?thrust.records:resolvePressureThrusts({...settings,caseMechanicalFactor:mf*m},index,3,settings.pressureGeometry??geometry).records;
 return {mf:mf*m,tf:tf*t,mechanical:mechanical.map(v=>v*m),rhs:rhs.map((v,i)=>m*mechanical[i]+t*(v-mechanical[i])),thrustRecords};
}
