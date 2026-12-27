// Explicit pressure state identity for mechanical range interpretation, not a code equation.
const finite=Number.isFinite;
export function nominalPressureIdentity(p,settings={}){
 const raw=p?.ownership??p?.axialBasis??p?.pressureAxialBasis??settings.pressureAxialBasis??null;
 const ownership=raw==='MEMBRANE'?'MEMBRANE_ONLY':raw==='ALREADY_IN_FRAME'?'AXIAL_INCLUDED_IN_FRAME':raw;
 return {internalMPa:p?.internalMPa??p?.P??p?.pressureMPa??settings.pressureMPa??null,externalMPa:p?.externalMPa??null,ownership,surfaces:settings.pressureSurfaces??[]};
}
export function nominalRangePressure(cold,hot,coldSettings={},hotSettings={}){
 const from=nominalPressureIdentity(cold,coldSettings),to=nominalPressureIdentity(hot,hotSettings);
 const valid=p=>finite(p.internalMPa)&&p.internalMPa>=0,known=[from,to].every(valid),oneSided=valid(from)!==valid(to),invalid=[from,to].some(p=>p.internalMPa!=null&&!valid(p)||p.externalMPa!=null&&(!finite(p.externalMPa)||p.externalMPa<0));
 const changed=JSON.stringify(from.surfaces)!==JSON.stringify(to.surfaces)||known&&(from.internalMPa!==to.internalMPa||(from.externalMPa??0)!==(to.externalMPa??0)||(from.internalMPa>0||to.internalMPa>0)&&from.ownership!==to.ownership);
 const unsupported=invalid||[from,to].some(p=>p.externalMPa>0||p.internalMPa>0&&!['MEMBRANE_ONLY','CLOSED_END_EXTENSION','AXIAL_INCLUDED_IN_FRAME'].includes(p.ownership));
 return {from,to,state:changed?'CHANGED':unsupported?'UNSUPPORTED':known?'UNCHANGED':'UNSPECIFIED',warnings:[...(changed?['Pressure or axial ownership changes across endpoints; only the mechanical signed force range is recovered.']:[]),...(unsupported?['Applicable pressure ownership or external-pressure recovery incomplete.']:[]),...(oneSided?['One endpoint pressure is unspecified; common pressure state cannot be established.']:[])]};
}
