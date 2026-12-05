import {createCalculationReport,reportToMarkdown} from './createCalculationReport.js';
import {rowsToCsv} from './exportCsvTables.js';
export function integratedResultRows(result){
 const rows=[];
 const append=(scope,caseId,f)=>{
  for(const [id,n] of Object.entries(f?.nodeResults??{}))rows.push({scope,caseId,kind:'node',id,ux_mm:n.displacement[0],uy_mm:n.displacement[1],uz_mm:n.displacement[2],rx_rad:n.displacement[3],ry_rad:n.displacement[4],rz_rad:n.displacement[5],Fx_N:n.reaction[0],Fy_N:n.reaction[1],Fz_N:n.reaction[2],Mx_Nmm:n.reaction[3],My_Nmm:n.reaction[4],Mz_Nmm:n.reaction[5]});
  for(const [id,e] of Object.entries(f?.elementResults??{}))rows.push({scope,caseId,kind:'element',id,length_mm:e.lengthMm,mass_kg:e.mass.totalKg,nominal_end_equivalent_stress_MPa:e.nominalEndEquivalentStressMPa,nominal_max_equivalent_stress_MPa:e.nominalMaxEquivalentStressMPa,governing_position_mm:e.governingPositionMm,...Object.fromEntries(e.localEndForces.map((v,i)=>['localEnd'+i,v]))});
 };
 if(result.frame)append('network',result.primaryCase??'primary',result.frame);
 for(const [id,f] of Object.entries(result.equipment?.frames??{}))if(id!==result.primaryCase)append('network',id,f);
 for(const [id,f] of Object.entries(result.rack?.frameResults??{}))append('rack',id,f);
 for(const c of Object.values(result.equipment?.connections??{}))for(const r of Object.values(c.records))rows.push({scope:'equipment',caseId:r.id,kind:'nozzle',id:c.id,status:r.status,Fr_N:r.local?.F_r,Fl_N:r.local?.F_l,Fc_N:r.local?.F_c,Mr_Nmm:r.local?.M_r,Ml_Nmm:r.local?.M_l,Mc_Nmm:r.local?.M_c,vendorStatus:r.vendor?.status,vendorRatio:r.vendor?.ratio,shellStatus:r.mist?.status,shellRatio:r.mist?.interactionRatio,flangeStatus:r.flange?.legacyStatus,flangeRatio:r.flange?.ratio,equivalentPressureStatus:r.flange?.equivalentPressureStatus,equivalent_psi:r.flange?.totalEquivalentPsi,rating_psi:r.flangeBasis?.ratingPsi});
 for(const g of Object.values(result.rack?.supportGroups??{}))rows.push({scope:'rack',kind:'support-group',id:g.id,station_mm:g.stationMm,elevation_mm:g.elevationMm,Fx_N:g.forceN[0],Fy_N:g.forceN[1],Fz_N:g.forceN[2],Mx_Nmm:g.momentNmm[0],My_Nmm:g.momentNmm[1],Mz_Nmm:g.momentNmm[2]});
 return rows;
}
export function createIntegratedEngineeringReport(input,result,provenance=null){
 const rows=integratedResultRows(result).map(row=>provenance?{...provenance,...row}:row);
 const report=createCalculationReport({title:'Integrated engineering calculations',module:'integrated-engineering',input:provenance?{...input,calculationProvenance:provenance}:input,result:{...result,status:result.status==='UNDEFINED'?'MISSING_DATA':'SCREENING_ONLY',calculationExecutionStatus:result.status,methodId:'INTEGRATED_ENGINEERING_PROJECT',unitSystem:'metric',formulaTrace:[{name:'Spatial frame equilibrium',expression:'K u = F mechanical + F thermal'},{name:'Wrench transfer',expression:'M_B = M_A + (r_A - r_B) × F'},{name:'Flange equivalent pressure',expression:'P_eq = P_D + EL/(πG³)'}]},notes:result.assumptions});
 return {report,rows,csv:rowsToCsv(rows),markdown:(provenance?'Calculation freshness: '+provenance.freshness+' · Input revision: '+provenance.inputRevision+'\n\n':'')+reportToMarkdown(report)};
}
