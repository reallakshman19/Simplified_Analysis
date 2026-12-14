// BM3/1001-P only: the saved baseline K is from P1 with cold modulus.
export function bm3ElbowStiffness({project,caseNumber,settings,bend,member,meta}){
 if(project.name!=='1001-P'||project.edition!=='B31_3_2018_APPENDIX_D'||!settings||settings.pressure==='RECORDED')return {bend};
 const pressure=settings.pressure==='SOURCE_1001P'?({4:'PMAX',5:'PMAX',6:'P1'}[caseNumber]):settings.pressure;
 const modulus=settings.pressure==='SOURCE_1001P'||pressure==='OFF'?'EC':settings.modulus;
 const unavailable=reason=>({bend,receipt:{pressureBasis:pressure,modulusBasis:modulus,retained:true,reason}});
 if(!['PMAX','OFF','HYDRO'].includes(pressure)&&!/^P[1-9]$/u.test(pressure??''))return unavailable('Unrecognized pressure selection.');
 if(modulus!=='EC'&&!/^EH[1-9]$/u.test(modulus??''))return unavailable('Unrecognized modulus selection.');
 if(bend.flangedEnds?.count!==0||bend.declaredK!=null)return unavailable('Only unflanged bends without declared K overrides can be recalculated.');
 const valid=v=>Number.isFinite(v)&&v>=0;
 const slots=bend.elbowPressureInputs?.slotsMPa??member.pressuresMPa;
 const p1=slots?.[0];
 const available=(slots??[]).slice(0,9).flatMap((p,i)=>valid(p)?[[p,i+1]]:[]);
 let entry=pressure==='PMAX'?available.reduce((max,j)=>!max||j[0]>max[0]?j:max,null)
  :pressure==='OFF'?[0,null]:pressure==='HYDRO'?[bend.elbowPressureInputs?.hydroMPa,null]
  :[slots?.[Number(pressure.slice(1))-1],Number(pressure.slice(1))];
 // Older reviewed projections carry the independent full-slot maximum for case SIF reporting.
 if(pressure==='PMAX'&&!bend.elbowPressureInputs){
  const p=bend.caseSifBasis?.maximum?.pressureMPa,slot=bend.caseSifBasis?.maximumSlot;
  if(!valid(p)||!Number.isInteger(slot)||slot<1||slot>9||entry&&p<entry[0])return unavailable('PMax not verified from all source pressure slots.');
  entry=[p,slot];
 }
 const E0=member.E_MPa,E=modulus==='EC'?E0:bend.elbowHotModuliMPa?.[Number(modulus.slice(2))-1];
 const t=meta.pipe?.wall_mm,od=meta.pipe?.od_mm,R=meta.elbow?.radius_mm;
 if(!entry||!valid(entry[0])||!valid(p1))return unavailable('Selected pressure or P1 is unavailable in the original source.');
 if(![E,E0,t,od,R,bend.k].every(Number.isFinite)||!(E>0&&E0>0&&t>0&&od>2*t&&R>od/2&&bend.k>1))return unavailable('Selected modulus or bend geometry is unavailable.');
 const r=(od-t)/2,C=6*(r/t)**(7/3)*(R/r)**(1/3);
 const p=entry[0], k=p===p1&&E===E0?bend.k:Math.max(1,bend.k*(1+C*p1/E0)/(1+C*p/E));
 const ratio=bend.k/k, b=bend.rigidity;
 if(![b?.EIy_Nmm2,b?.EIz_Nmm2,k].every(x=>Number.isFinite(x)&&x>0))return unavailable('Bend rigidity is unavailable.');
 return {bend:{...bend,k,rigidity:{...b,EIy_Nmm2:b.EIy_Nmm2*ratio,EIz_Nmm2:b.EIz_Nmm2*ratio}},
  receipt:{pressureBasis:pressure,slot:entry[1],pressureMPa:p,modulusBasis:modulus,modulusMPa:E,source:settings.pressure==='SOURCE_1001P'?'Reviewed 1001-P load case settings':'Selected for this replay'}};
}

